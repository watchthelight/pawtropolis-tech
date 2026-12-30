/**
 * Pawtropolis Tech -- web/src/lib/server/merch/products.ts
 * WHAT: Listings: draft from a supplier's item, edit, check, publish.
 * WHY: One query and one list of reasons decide whether a variant can be sold.
 *      The editor, the checklist, the shop and the checkout all ask here.
 */
// SPDX-License-Identifier: LicenseRef-ANW-1.0

import { calculateSale } from "$lib/shared/merch/pricing";
import { audit } from "./audit";
import { slugify } from "./csv";
import { inTransaction, merchDb } from "./db";
import { toReporting } from "./fx";
import { feeRule, getSettings, type MerchSettings } from "./settings";

export type ProductState = "draft" | "scheduled" | "published" | "paused" | "archived";

export interface ProductRow {
  id: number;
  source_product_id: number;
  slug: string;
  title: string;
  description: string;
  collection: string;
  materials: string;
  care: string;
  size_guide: string;
  returns_note: string;
  state: ProductState;
  publish_at: number | null;
  published_at: number | null;
  local_fields: string;
  updated_at: number;
}

export interface VariantRow {
  id: number;
  product_id: number;
  product_title: string;
  product_state: ProductState;
  slug: string;
  source_variant_id: number;
  source_product_external_id: string;
  external_id: string;
  included: number;
  price: number | null;
  approved_cost: number | null;
  floor_exception: string;
  ready_made: number;
  sku: string;
  color: string;
  size: string;
  cost: number | null;
  currency: string;
  retail: number | null;
  availability: "available" | "unavailable" | "unknown";
  design_ref: string;
  shipping_profile: string;
  weight_g: number | null;
  origin_country: string;
  hs_code: string;
  lead_days: number | null;
  checked_at: number;
  removed_at: number | null;
  kind: "designed" | "blank";
  print_provider: string;
  supplier_id: number;
  supplier_name: string;
  supplier_state: string;
  profile_id: number | null;
  artwork_approved: number | null;
  artwork_revision: number | null;
}

const VARIANT_SQL = `
  SELECT v.id, v.product_id, pr.title AS product_title, pr.state AS product_state, pr.slug, v.source_variant_id,
    p.external_id AS source_product_external_id, sv.external_id, v.included, v.price, v.approved_cost, v.floor_exception,
    v.ready_made, sv.sku, sv.color, sv.size, sv.cost, sv.currency, sv.retail, sv.availability, sv.design_ref,
    sv.shipping_profile, sv.weight_g, sv.origin_country, sv.hs_code, sv.lead_days, sv.checked_at, sv.removed_at,
    p.kind, p.print_provider, s.id AS supplier_id, s.name AS supplier_name, s.state AS supplier_state,
    sp.id AS profile_id, a.approved AS artwork_approved, a.revision AS artwork_revision
  FROM variants v
  JOIN products pr ON pr.id = v.product_id
  JOIN source_variants sv ON sv.id = v.source_variant_id
  JOIN source_products p ON p.id = sv.source_product_id
  JOIN suppliers s ON s.id = p.supplier_id
  LEFT JOIN shipping_profiles sp ON sp.supplier_id = s.id AND sp.key = sv.shipping_profile
  LEFT JOIN artworks a ON a.ref = sv.design_ref`;

export function getVariants(productId: number): VariantRow[] {
  return merchDb()
    .prepare(`${VARIANT_SQL} WHERE v.product_id = ? ORDER BY v.position, v.id`)
    .all(productId) as VariantRow[];
}

export function getVariant(id: number): VariantRow | null {
  return (
    (merchDb().prepare(`${VARIANT_SQL} WHERE v.id = ?`).get(id) as VariantRow | undefined) ?? null
  );
}

export function allVariants(): VariantRow[] {
  return merchDb()
    .prepare(`${VARIANT_SQL} WHERE pr.state <> 'archived' ORDER BY pr.title, v.position, v.id`)
    .all() as VariantRow[];
}

export interface Issue {
  key:
    | "removed"
    | "unavailable"
    | "supplier"
    | "artwork"
    | "price"
    | "cost"
    | "rate"
    | "floor"
    | "profile"
    | "blank";
  text: string;
}

/** Why a variant cannot be sold right now. Empty means it can, once its product is published. */
export function variantIssues(
  variant: VariantRow,
  settings: MerchSettings = getSettings()
): Issue[] {
  const issues: Issue[] = [];
  if (variant.supplier_state !== "connected")
    issues.push({ key: "supplier", text: `${variant.supplier_name} is disconnected` });
  if (variant.removed_at !== null)
    issues.push({ key: "removed", text: "The supplier no longer offers it" });
  else if (variant.availability !== "available") {
    issues.push({
      key: "unavailable",
      text:
        variant.availability === "unknown"
          ? "Availability is not known"
          : "Unavailable at the supplier",
    });
  }
  // A blank sells only when somebody said that it is meant to have no print.
  if (variant.kind === "blank" && !variant.ready_made)
    issues.push({ key: "blank", text: "A blank item without our art cannot be sold" });
  else if (!variant.ready_made) {
    if (!variant.design_ref) issues.push({ key: "artwork", text: "The print file is missing" });
    else if (!variant.artwork_approved)
      issues.push({ key: "artwork", text: `Artwork ${variant.design_ref} is not approved` });
  }
  if (variant.profile_id === null)
    issues.push({ key: "profile", text: "It has no shipping profile" });
  if (variant.cost === null) issues.push({ key: "cost", text: "The supplier's cost is not known" });
  else if (!toReporting(variant.cost, variant.currency))
    issues.push({ key: "rate", text: `There is no exchange rate for ${variant.currency}` });
  if (variant.price === null) issues.push({ key: "price", text: "It has no price" });
  else {
    const earned = unitEarnings(variant, variant.price, settings);
    if (
      earned &&
      // The exception was given for the cost of that day. A dearer item needs a new one.
      !(variant.floor_exception && variant.cost! <= (variant.approved_cost ?? 0)) &&
      (earned.margin === null || earned.margin < settings.marginFloorPpm)
    ) {
      issues.push({ key: "floor", text: "The margin is under the floor" });
    }
  }
  return issues;
}

/**
 * What one item earns when shipping charged and shipping paid cancel out. The
 * calculator on the Pricing page has the full version for a destination.
 */
export function unitEarnings(variant: VariantRow, price: number, settings: MerchSettings) {
  const cost = variant.cost === null ? null : toReporting(variant.cost, variant.currency);
  if (!cost) return null;
  return calculateSale({
    merchandise: price,
    discount: 0,
    shippingCharged: 0,
    tax: 0,
    costs: {
      production: cost.amount,
      printing: 0,
      shipping: 0,
      packaging: settings.packagingCost,
      supplierTax: 0,
      duties: 0,
      other: 0,
    },
    fee: feeRule(settings, "US"),
  });
}

export function isSellable(variant: VariantRow, settings?: MerchSettings): boolean {
  return (
    variant.product_state === "published" &&
    variant.included === 1 &&
    variantIssues(variant, settings).length === 0
  );
}

function freeSlug(title: string, ownId = 0): string {
  const base = slugify(title) || "item";
  const taken = merchDb().prepare("SELECT 1 FROM products WHERE slug = ? AND id <> ?");
  for (let n = 1; ; n++) {
    const slug = n === 1 ? base : `${base}-${n}`;
    if (!taken.get(slug, ownId)) return slug;
  }
}

export interface SourceItem {
  id: number;
  supplier_id: number;
  supplier_name: string;
  external_id: string;
  title: string;
  kind: "designed" | "blank";
  category: string;
  description: string;
  print_provider: string;
  size_guide: string;
  checked_at: number;
  product_id: number | null;
}

export interface SourceItemVariant {
  id: number;
  external_id: string;
  sku: string;
  color: string;
  size: string;
  cost: number | null;
  currency: string;
  retail: number | null;
  availability: string;
  design_ref: string;
  image_url: string;
  shipping_profile: string;
  weight_g: number | null;
  origin_country: string;
  hs_code: string;
  lead_days: number | null;
  checked_at: number;
  removed_at: number | null;
  listed: number;
}

export function getSourceItem(
  id: number
): { item: SourceItem; variants: SourceItemVariant[] } | null {
  const item = merchDb()
    .prepare(
      `SELECT p.*, s.name AS supplier_name, l.id AS product_id FROM source_products p
       JOIN suppliers s ON s.id = p.supplier_id LEFT JOIN products l ON l.source_product_id = p.id WHERE p.id = ?`
    )
    .get(id) as SourceItem | undefined;
  if (!item) return null;
  const variants = merchDb()
    .prepare(
      `SELECT sv.*, v.id IS NOT NULL AS listed FROM source_variants sv LEFT JOIN variants v ON v.source_variant_id = sv.id
       WHERE sv.source_product_id = ? ORDER BY sv.id`
    )
    .all(id) as SourceItemVariant[];
  return { item, variants };
}

/** Saves a private draft, or adds the chosen variants to the product that exists already. */
export function saveDraft(
  sourceProductId: number,
  sourceVariantIds: number[],
  actor: string
): number {
  return inTransaction(() => {
    const found = getSourceItem(sourceProductId);
    if (!found) throw new Error("The supplier's item is gone");
    const chosen = found.variants.filter(
      (variant) => sourceVariantIds.includes(variant.id) && variant.removed_at === null
    );
    if (chosen.length === 0) throw new Error("Choose at least one variant");
    const now = Date.now();
    let productId = found.item.product_id;
    if (productId === null) {
      productId = Number(
        merchDb()
          .prepare(
            `INSERT INTO products (source_product_id, slug, title, description, collection, size_guide, created_at, updated_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
          )
          .run(
            sourceProductId,
            freeSlug(found.item.title),
            found.item.title,
            found.item.description,
            found.item.category,
            found.item.size_guide,
            now,
            now
          ).lastInsertRowid
      );
      audit(actor, "product.create", "product", productId, { source: found.item.external_id });
    }
    const add = merchDb().prepare(
      "INSERT INTO variants (product_id, source_variant_id, approved_cost, position) VALUES (?, ?, ?, ?) ON CONFLICT (source_variant_id) DO NOTHING"
    );
    let added = 0;
    for (const variant of chosen)
      added += add.run(productId, variant.id, variant.cost, variant.id).changes;
    if (added > 0) audit(actor, "product.add_variants", "product", productId, { added });
    return productId;
  });
}

export function getProduct(id: number): ProductRow | null {
  return (
    (merchDb().prepare("SELECT * FROM products WHERE id = ?").get(id) as ProductRow | undefined) ??
    null
  );
}

const TEXT_FIELDS = [
  "title",
  "description",
  "collection",
  "materials",
  "care",
  "size_guide",
  "returns_note",
] as const;
export type ProductTexts = Record<(typeof TEXT_FIELDS)[number], string>;

export function updateTexts(id: number, texts: ProductTexts, actor: string): void {
  inTransaction(() => {
    const product = getProduct(id);
    if (!product) throw new Error("There is no such product");
    if (!texts.title.trim()) throw new Error("The title is empty");
    const changed = TEXT_FIELDS.filter((field) => texts[field].trim() !== product[field]);
    if (changed.length === 0) return;
    const local = new Set([...(JSON.parse(product.local_fields) as string[]), ...changed]);
    merchDb()
      .prepare(
        `UPDATE products SET title = @title, description = @description, collection = @collection, materials = @materials,
           care = @care, size_guide = @size_guide, returns_note = @returns_note, local_fields = @local, updated_at = @now WHERE id = @id`
      )
      .run({
        ...Object.fromEntries(TEXT_FIELDS.map((field) => [field, texts[field].trim()])),
        local: JSON.stringify([...local]),
        now: Date.now(),
        id,
      });
    audit(actor, "product.texts", "product", id, { fields: changed });
  });
}

/** A published address is in links and search engines, so changing it needs a yes. */
export function changeSlug(id: number, wanted: string, confirmed: boolean, actor: string): string {
  return inTransaction(() => {
    const product = getProduct(id);
    if (!product) throw new Error("There is no such product");
    const slug = slugify(wanted);
    if (!slug) throw new Error("The web address needs letters or numbers");
    if (slug === product.slug) return slug;
    if (product.published_at !== null && !confirmed)
      throw new Error("This address is public already. Tick the box to change it.");
    if (freeSlug(slug, id) !== slug) throw new Error("Another product has this address");
    merchDb()
      .prepare("UPDATE products SET slug = ?, updated_at = ? WHERE id = ?")
      .run(slug, Date.now(), id);
    audit(actor, "product.slug", "product", id, { from: product.slug, to: slug });
    return slug;
  });
}

/** Drafts follow the supplier's texts until somebody edits them. */
export function followSourceTexts(): void {
  const drafts = merchDb()
    .prepare(
      `SELECT l.id, l.local_fields, p.title, p.description, p.size_guide, p.category FROM products l
       JOIN source_products p ON p.id = l.source_product_id WHERE l.state = 'draft'`
    )
    .all() as Array<{
    id: number;
    local_fields: string;
    title: string;
    description: string;
    size_guide: string;
    category: string;
  }>;
  for (const row of drafts) {
    const local = new Set(JSON.parse(row.local_fields) as string[]);
    const values = {
      title: row.title,
      description: row.description,
      size_guide: row.size_guide,
      collection: row.category,
    };
    for (const [field, value] of Object.entries(values)) {
      if (!local.has(field))
        merchDb().prepare(`UPDATE products SET ${field} = ? WHERE id = ?`).run(value, row.id);
    }
  }
}

export function setIncluded(productId: number, included: number[], actor: string): void {
  inTransaction(() => {
    const before = getVariants(productId);
    const write = merchDb().prepare(
      "UPDATE variants SET included = ? WHERE id = ? AND product_id = ?"
    );
    const changed = before.filter(
      (variant) => (variant.included === 1) !== included.includes(variant.id)
    );
    for (const variant of changed) write.run(variant.included ? 0 : 1, variant.id, productId);
    if (changed.length > 0)
      audit(actor, "product.variants", "product", productId, {
        changed: changed.map((v) => v.sku),
      });
  });
}

export function setReadyMade(variantId: number, readyMade: boolean, actor: string): void {
  merchDb()
    .prepare("UPDATE variants SET ready_made = ? WHERE id = ?")
    .run(readyMade ? 1 : 0, variantId);
  audit(actor, "variant.ready_made", "variant", variantId, { readyMade });
}

export interface ArtworkRow {
  ref: string;
  name: string;
  revision: number;
  approved: number;
  approved_by: string | null;
  approved_at: number | null;
}

export function listArtworks(): Array<ArtworkRow & { variants: number }> {
  return merchDb()
    .prepare(
      "SELECT a.*, (SELECT COUNT(*) FROM source_variants v WHERE v.design_ref = a.ref) AS variants FROM artworks a ORDER BY a.ref"
    )
    .all() as Array<ArtworkRow & { variants: number }>;
}

export function approveArtwork(ref: string, approved: boolean, actor: string): void {
  merchDb()
    .prepare("UPDATE artworks SET approved = ?, approved_by = ?, approved_at = ? WHERE ref = ?")
    .run(approved ? 1 : 0, approved ? actor : null, approved ? Date.now() : null, ref);
  audit(actor, approved ? "artwork.approve" : "artwork.revoke", "artwork", ref);
}

/** The file behind a reference changed: a new revision, and it has to be approved again. */
export function newArtworkRevision(ref: string, actor: string): void {
  merchDb()
    .prepare(
      "UPDATE artworks SET revision = revision + 1, approved = 0, approved_by = NULL, approved_at = NULL WHERE ref = ?"
    )
    .run(ref);
  audit(actor, "artwork.revision", "artwork", ref);
}

export interface PriceChange {
  variantId: number;
  price: number | null;
}

/** Writes prices with their history. Nothing else in the code changes a price. */
export function setPrices(changes: PriceChange[], reason: string, actor: string): number {
  return inTransaction(() => {
    let done = 0;
    for (const change of changes) {
      const variant = getVariant(change.variantId);
      if (!variant) throw new Error("A variant in the list does not exist");
      if (change.price !== null && (!Number.isSafeInteger(change.price) || change.price <= 0))
        throw new Error("A price has to be more than zero");
      if (variant.price === change.price) continue;
      merchDb()
        .prepare(
          "UPDATE variants SET price = ?, approved_cost = ?, floor_exception = '' WHERE id = ?"
        )
        .run(change.price, variant.cost, variant.id);
      merchDb()
        .prepare(
          "INSERT INTO price_history (variant_id, old_price, new_price, reason, actor, at) VALUES (?, ?, ?, ?, ?, ?)"
        )
        .run(variant.id, variant.price, change.price, reason, actor, Date.now());
      done++;
    }
    if (done > 0)
      audit(actor, "price.change", "variants", changes.map((c) => c.variantId).join(","), {
        count: done,
        reason,
      });
    return done;
  });
}

export function allowBelowFloor(variantId: number, reason: string, actor: string): void {
  if (!reason.trim()) throw new Error("Write why this price is all right");
  merchDb()
    .prepare(
      `UPDATE variants SET floor_exception = ?,
         approved_cost = (SELECT cost FROM source_variants WHERE id = variants.source_variant_id) WHERE id = ?`
    )
    .run(reason.trim(), variantId);
  audit(actor, "price.floor_exception", "variant", variantId, { reason: reason.trim() });
}

export function priceHistory(productId?: number) {
  return merchDb()
    .prepare(
      `SELECT h.*, sv.sku, pr.title FROM price_history h JOIN variants v ON v.id = h.variant_id
       JOIN source_variants sv ON sv.id = v.source_variant_id JOIN products pr ON pr.id = v.product_id
       WHERE ? IS NULL OR v.product_id = ? ORDER BY h.id DESC LIMIT 100`
    )
    .all(productId ?? null, productId ?? null) as Array<{
    id: number;
    variant_id: number;
    old_price: number | null;
    new_price: number | null;
    reason: string;
    actor: string;
    at: number;
    sku: string;
    title: string;
  }>;
}

export interface ImageRow {
  id: number;
  product_id: number;
  file: string;
  color: string;
  alt: string;
  rights_confirmed: number;
  is_sample: number;
  width: number;
  height: number;
  position: number;
}

export function getImages(productId: number): ImageRow[] {
  return merchDb()
    .prepare("SELECT * FROM product_images WHERE product_id = ? ORDER BY position, id")
    .all(productId) as ImageRow[];
}

export function addImage(
  productId: number,
  image: {
    file: string;
    width: number;
    height: number;
    color?: string;
    alt?: string;
    sample?: boolean;
    rights?: boolean;
  },
  actor: string
): void {
  merchDb()
    .prepare(
      `INSERT INTO product_images (product_id, file, color, alt, rights_confirmed, is_sample, width, height, position)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, (SELECT COALESCE(MAX(position), 0) + 1 FROM product_images WHERE product_id = ?))`
    )
    .run(
      productId,
      image.file,
      image.color ?? "",
      image.alt ?? "",
      image.rights ? 1 : 0,
      image.sample ? 1 : 0,
      image.width,
      image.height,
      productId
    );
  audit(actor, "image.add", "product", productId);
}

export function updateImage(
  id: number,
  change: { color: string; alt: string; rights: boolean },
  actor: string
): void {
  merchDb()
    .prepare("UPDATE product_images SET color = ?, alt = ?, rights_confirmed = ? WHERE id = ?")
    .run(change.color, change.alt.trim().slice(0, 250), change.rights ? 1 : 0, id);
  audit(actor, "image.change", "image", id, { rights: change.rights });
}

export function moveImage(productId: number, imageId: number, step: -1 | 1, actor: string): void {
  inTransaction(() => {
    const ids = getImages(productId).map((image) => image.id);
    const at = ids.indexOf(imageId);
    const to = at + step;
    if (at < 0 || to < 0 || to >= ids.length) return;
    [ids[at], ids[to]] = [ids[to]!, ids[at]!];
    const write = merchDb().prepare("UPDATE product_images SET position = ? WHERE id = ?");
    ids.forEach((id, index) => write.run(index + 1, id));
    audit(actor, "image.move", "image", imageId, { to: to + 1 });
  });
}

/** Takes the picture off the product. The file stays: an old order may show it. */
export function removeImage(id: number, actor: string): void {
  merchDb().prepare("DELETE FROM product_images WHERE id = ?").run(id);
  audit(actor, "image.remove", "image", id);
}

export interface CheckPoint {
  key: string;
  ok: boolean;
  text: string;
  href: string;
}

export function openLanes(profileIds: number[]): string[] {
  if (profileIds.length === 0) return [];
  const marks = profileIds.map(() => "?").join(",");
  return merchDb()
    .prepare(
      `SELECT DISTINCT r.country FROM shipping_routes r JOIN markets m ON m.country = r.country
       WHERE r.profile_id IN (${marks}) AND r.active = 1 AND r.checked_at IS NOT NULL AND m.open = 1 AND m.reviewed_at IS NOT NULL ORDER BY 1`
    )
    .pluck()
    .all(...profileIds) as string[];
}

export function checklist(id: number): CheckPoint[] {
  const product = getProduct(id)!;
  const variants = getVariants(id).filter((variant) => variant.included);
  const images = getImages(id);
  const settings = getSettings();
  const blocked = variants
    .map((variant) => ({ variant, issues: variantIssues(variant, settings) }))
    .filter((row) => row.issues.length > 0);
  const of = (...keys: Issue["key"][]) =>
    blocked.flatMap((row) =>
      row.issues
        .filter((issue) => keys.includes(issue.key))
        .map((issue) => `${row.variant.sku}: ${issue.text}`)
    );
  // A size the supplier is out of goes live as "not available". It does not hold up the rest.
  const out = blocked.filter((row) => row.issues.some((issue) => issue.key === "unavailable"));
  const left = variants.length - out.length;
  const here = `/dashboard/merch/products/${id}`;
  const colors = [...new Set(variants.map((variant) => variant.color))];
  const bare = colors.filter(
    (color) => !images.some((image) => image.color === color || image.color === "")
  );
  const lanes = openLanes([
    ...new Set(variants.flatMap((v) => (v.profile_id === null ? [] : [v.profile_id]))),
  ]);
  const point = (key: string, problems: string[], good: string, href: string): CheckPoint => ({
    key,
    ok: problems.length === 0,
    text: problems.length === 0 ? good : problems.join(". "),
    href,
  });
  return [
    point(
      "texts",
      product.title && product.description ? [] : ["The title or the description is empty"],
      "Title and description are there",
      `${here}#texts`
    ),
    point(
      "variants",
      variants.length === 0
        ? ["No variant is included"]
        : left === 0
          ? of("removed", "unavailable", "supplier", "blank")
          : of("removed", "supplier", "blank"),
      `${left} ${left === 1 ? "variant is" : "variants are"} available${out.length > 0 ? `. Sold out: ${out.map((row) => row.variant.sku).join(", ")}` : ""}`,
      of("supplier").length > 0 ? "/dashboard/merch/suppliers" : `${here}#variants`
    ),
    point(
      "artwork",
      of("artwork"),
      "Artwork is approved for every variant",
      of("artwork").some((text) => text.includes("missing"))
        ? `${here}#variants`
        : "/dashboard/merch/products/artwork"
    ),
    point(
      "images",
      [
        ...(images.length === 0 ? ["There is no picture"] : []),
        ...(images.length > 0 && bare.length > 0 ? [`No picture for ${bare.join(", ")}`] : []),
        ...(images.some((image) => !image.alt) ? ["A picture has no description"] : []),
        ...(images.some((image) => !image.rights_confirmed)
          ? ["The right to use a picture is not confirmed"]
          : []),
      ],
      "Every color has a picture we may use",
      `${here}#images`
    ),
    point(
      "cost",
      of("cost", "rate"),
      "Every cost is known",
      of("cost").length > 0
        ? "/dashboard/merch/suppliers/import"
        : "/dashboard/merch/settings#rates"
    ),
    point(
      "price",
      of("price", "floor"),
      "Every variant has a price over the margin floor",
      `/dashboard/merch/pricing?product=${id}`
    ),
    point(
      "shipping",
      [
        ...of("profile"),
        ...(variants.length > 0 && lanes.length === 0
          ? ["There is no open country with a checked shipping rate"]
          : []),
      ],
      `Ships to ${lanes.length} ${lanes.length === 1 ? "country" : "countries"}`,
      "/dashboard/merch/shipping"
    ),
  ];
}

export function publish(id: number, at: number | null, actor: string): void {
  inTransaction(() => {
    const open = checklist(id).filter((item) => !item.ok);
    if (open.length > 0) throw new Error(`Not ready: ${open.map((item) => item.text).join(". ")}`);
    const now = Date.now();
    if (at !== null && at > now) {
      merchDb()
        .prepare(
          "UPDATE products SET state = 'scheduled', publish_at = ?, updated_at = ? WHERE id = ?"
        )
        .run(at, now, id);
      audit(actor, "product.schedule", "product", id, { at });
    } else {
      merchDb()
        .prepare(
          "UPDATE products SET state = 'published', publish_at = NULL, published_at = COALESCE(published_at, ?), updated_at = ? WHERE id = ?"
        )
        .run(now, now, id);
      audit(actor, "product.publish", "product", id);
    }
  });
}

export function setState(id: number, state: "draft" | "paused" | "archived", actor: string): void {
  merchDb()
    .prepare("UPDATE products SET state = ?, publish_at = NULL, updated_at = ? WHERE id = ?")
    .run(state, Date.now(), id);
  audit(actor, `product.${state}`, "product", id);
}

/** Publishes what is due. A product that no longer passes the checklist goes back to draft. */
export function publishDue(now = Date.now()): void {
  const due = merchDb()
    .prepare("SELECT id FROM products WHERE state = 'scheduled' AND publish_at <= ?")
    .pluck()
    .all(now) as number[];
  for (const id of due) {
    try {
      publish(id, null, "schedule");
    } catch (err) {
      setState(id, "draft", "schedule");
      audit("schedule", "product.publish_failed", "product", id, {
        reason: (err as Error).message,
      });
    }
  }
}

export function listProducts() {
  const settings = getSettings();
  const rows = merchDb()
    .prepare(
      `SELECT l.*, s.name AS supplier_name FROM products l JOIN source_products p ON p.id = l.source_product_id
       JOIN suppliers s ON s.id = p.supplier_id ORDER BY l.state = 'archived', l.updated_at DESC`
    )
    .all() as Array<ProductRow & { supplier_name: string }>;
  return rows.map((row) => {
    const variants = getVariants(row.id).filter((variant) => variant.included);
    const prices = variants.flatMap((variant) => (variant.price === null ? [] : [variant.price]));
    const issues = variants.map((variant) => variantIssues(variant, settings));
    return {
      id: row.id,
      title: row.title,
      slug: row.slug,
      state: row.state,
      supplier: row.supplier_name,
      updatedAt: row.updated_at,
      image: getImages(row.id)[0]?.file ?? null,
      variants: variants.length,
      blocked: issues.filter((list) => list.length > 0).length,
      underFloor: issues.filter((list) => list.some((issue) => issue.key === "floor")).length,
      priceFrom: prices.length ? Math.min(...prices) : null,
      priceTo: prices.length ? Math.max(...prices) : null,
    };
  });
}

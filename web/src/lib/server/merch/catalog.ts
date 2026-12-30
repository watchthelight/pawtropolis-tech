/**
 * Pawtropolis Tech -- web/src/lib/server/merch/catalog.ts
 * WHAT: Suppliers and what they offer: connect, import, sync, changes.
 * WHY: The supplier's own values are kept apart from what the shop shows. An
 *      import updates the first and never touches a price, a text or a picture
 *      the owner has set. What changed waits in a list for a decision.
 */
// SPDX-License-Identifier: LicenseRef-ANW-1.0

import { createHash } from "node:crypto";
import { audit } from "./audit";
import { merchMode } from "./config";
import { slugify, type FileContent, type RowError } from "./csv";
import { inTransaction, merchDb } from "./db";
import { followSourceTexts } from "./products";
import { seedSampleSupplier } from "./sampleData";
import { connectorFor, connectors } from "./suppliers";
import { SupplierError, type SourceProduct, type SourceVariant } from "./suppliers/types";

export interface SupplierRow {
  id: number;
  connector: string;
  name: string;
  account: string;
  store_id: string;
  currency: string;
  regions: string;
  state: "connected" | "disconnected";
  is_sample: number;
  last_sync_at: number | null;
  last_error: string | null;
  last_error_at: number | null;
}

export function listSuppliers(): Array<
  SupplierRow & { products: number; variants: number; listed: number; open_changes: number }
> {
  return merchDb()
    .prepare(
      `SELECT s.*,
        (SELECT COUNT(*) FROM source_products p WHERE p.supplier_id = s.id) AS products,
        (SELECT COUNT(*) FROM source_variants v JOIN source_products p ON p.id = v.source_product_id
          WHERE p.supplier_id = s.id AND v.removed_at IS NULL) AS variants,
        (SELECT COUNT(*) FROM products l JOIN source_products p ON p.id = l.source_product_id
          WHERE p.supplier_id = s.id AND l.state = 'published') AS listed,
        (SELECT COUNT(*) FROM source_changes c JOIN source_variants v ON v.id = c.source_variant_id
          JOIN source_products p ON p.id = v.source_product_id
          WHERE p.supplier_id = s.id AND c.state = 'open') AS open_changes
       FROM suppliers s ORDER BY s.name`
    )
    .all() as ReturnType<typeof listSuppliers>;
}

export function getSupplier(id: number): SupplierRow | null {
  return (
    (merchDb().prepare("SELECT * FROM suppliers WHERE id = ?").get(id) as
      SupplierRow | undefined) ?? null
  );
}

function ensureSupplier(
  connector: string,
  name: string,
  storeId: string,
  currency: string,
  sample: boolean
): SupplierRow {
  const account = slugify(name);
  merchDb()
    .prepare(
      `INSERT INTO suppliers (connector, name, account, store_id, currency, state, is_sample, created_at)
       VALUES (?, ?, ?, ?, ?, 'connected', ?, ?) ON CONFLICT (account, store_id) DO NOTHING`
    )
    .run(connector, name, account, storeId, currency, sample ? 1 : 0, Date.now());
  const row = merchDb()
    .prepare("SELECT * FROM suppliers WHERE account = ? AND store_id = ?")
    .get(account, storeId) as SupplierRow;
  if (row.is_sample) seedSampleSupplier(row.id, row.account);
  return row;
}

const SAMPLE_STORES: Record<string, { name: string; storeId: string }> = {
  "demo-north": { name: "Demo North", storeId: "north-01" },
  "demo-south": { name: "Demo South", storeId: "south-01" },
};

export function connectSample(key: string, actor: string): SupplierRow {
  const connector = connectorFor(key);
  const store = SAMPLE_STORES[key];
  if (!store || !connector.sample) throw new Error("This is not a sample supplier");
  return inTransaction(() => {
    const row = ensureSupplier(key, store.name, store.storeId, "USD", true);
    merchDb().prepare("UPDATE suppliers SET state = 'connected' WHERE id = ?").run(row.id);
    audit(actor, "supplier.connect", "supplier", row.id, { connector: key });
    return row;
  });
}

/** Listings of the supplier stop selling at once. Orders and history stay as they are. */
export function disconnectSupplier(id: number, actor: string): number {
  return inTransaction(() => {
    merchDb().prepare("UPDATE suppliers SET state = 'disconnected' WHERE id = ?").run(id);
    const paused = merchDb()
      .prepare(
        `UPDATE products SET state = 'paused', updated_at = ? WHERE state IN ('published','scheduled')
         AND source_product_id IN (SELECT id FROM source_products WHERE supplier_id = ?)`
      )
      .run(Date.now(), id).changes;
    audit(actor, "supplier.disconnect", "supplier", id, { paused });
    return paused;
  });
}

export function reconnectSupplier(id: number, actor: string): void {
  merchDb().prepare("UPDATE suppliers SET state = 'connected' WHERE id = ?").run(id);
  audit(actor, "supplier.reconnect", "supplier", id);
}

export interface ImportCounts {
  created: number;
  changed: number;
  unchanged: number;
  removed: number;
}

export interface ChangeLine {
  sku: string;
  field: string;
  from: string | null;
  to: string | null;
}

/** The fields whose change the owner should see. */
const WATCHED: Array<[keyof SourceVariant, string]> = [
  ["sku", "sku"],
  ["color", "color"],
  ["size", "size"],
  ["cost", "cost"],
  ["currency", "currency"],
  ["retail", "retail"],
  ["availability", "availability"],
  ["designRef", "design_ref"],
  ["imageUrl", "image_url"],
  ["shippingProfile", "shipping_profile"],
  ["weightG", "weight_g"],
  ["originCountry", "origin_country"],
  ["hsCode", "hs_code"],
  ["leadDays", "lead_days"],
];

const text = (value: unknown) => (value === null || value === undefined ? null : String(value));

function applyCatalog(
  supplier: SupplierRow,
  products: SourceProduct[],
  importId: number,
  fullList: boolean
): ImportCounts & { lines: ChangeLine[] } {
  const db = merchDb();
  const now = Date.now();
  const counts = { created: 0, changed: 0, unchanged: 0, removed: 0 };
  const lines: ChangeLine[] = [];
  const seen = new Set<number>();
  const addChange = db.prepare(
    "INSERT INTO source_changes (import_id, source_variant_id, field, old_value, new_value, at) VALUES (?, ?, ?, ?, ?, ?)"
  );
  const note = (
    variantId: number,
    sku: string,
    field: string,
    from: string | null,
    to: string | null
  ) => {
    addChange.run(importId, variantId, field, from, to, now);
    lines.push({ sku, field, from, to });
  };
  for (const product of products) {
    // The first import of a product is no change to look at. A size added later is.
    const known =
      db
        .prepare("SELECT 1 FROM source_products WHERE supplier_id = ? AND external_id = ?")
        .get(supplier.id, product.externalId) !== undefined;
    const row = db
      .prepare(
        `INSERT INTO source_products
           (supplier_id, external_id, title, kind, category, description, print_provider, size_guide, first_seen_at, checked_at)
         VALUES (@supplier, @externalId, @title, @kind, @category, @description, @printProvider, @sizeGuide, @now, @now)
         ON CONFLICT (supplier_id, external_id) DO UPDATE SET title = excluded.title, kind = excluded.kind,
           category = excluded.category, description = excluded.description,
           print_provider = excluded.print_provider, size_guide = excluded.size_guide, checked_at = excluded.checked_at
         RETURNING id`
      )
      .get({ ...product, variants: null, supplier: supplier.id, now }) as { id: number };
    for (const variant of product.variants) {
      if (variant.shippingProfile) {
        db.prepare(
          "INSERT INTO shipping_profiles (supplier_id, key, name) VALUES (?, ?, ?) ON CONFLICT DO NOTHING"
        ).run(supplier.id, variant.shippingProfile, variant.shippingProfile);
      }
      if (variant.designRef) {
        db.prepare("INSERT INTO artworks (ref, name) VALUES (?, ?) ON CONFLICT DO NOTHING").run(
          variant.designRef,
          variant.designRef
        );
      }
      const old = db
        .prepare("SELECT * FROM source_variants WHERE source_product_id = ? AND external_id = ?")
        .get(row.id, variant.externalId) as Record<string, unknown> | undefined;
      const saved = db
        .prepare(
          `INSERT INTO source_variants (source_product_id, external_id, sku, color, size, cost, currency, retail, availability,
             design_ref, image_url, shipping_profile, weight_g, origin_country, hs_code, lead_days, checked_at)
           VALUES (@product, @externalId, @sku, @color, @size, @cost, @currency, @retail, @availability,
             @designRef, @imageUrl, @shippingProfile, @weightG, @originCountry, @hsCode, @leadDays, @now)
           ON CONFLICT (source_product_id, external_id) DO UPDATE SET sku = excluded.sku, color = excluded.color,
             size = excluded.size, cost = excluded.cost, currency = excluded.currency, retail = excluded.retail,
             availability = excluded.availability, design_ref = excluded.design_ref, image_url = excluded.image_url,
             shipping_profile = excluded.shipping_profile,
             weight_g = COALESCE(excluded.weight_g, weight_g),
             origin_country = CASE WHEN excluded.origin_country = '' THEN origin_country ELSE excluded.origin_country END,
             hs_code = CASE WHEN excluded.hs_code = '' THEN hs_code ELSE excluded.hs_code END,
             lead_days = COALESCE(excluded.lead_days, lead_days),
             checked_at = excluded.checked_at, removed_at = NULL
           RETURNING *`
        )
        .get({ ...variant, product: row.id, now }) as Record<string, unknown> & { id: number };
      seen.add(saved.id);
      if (!old) {
        counts.created++;
        if (known) note(saved.id, variant.sku, "new", null, `${variant.color} / ${variant.size}`);
        continue;
      }
      const before = lines.length;
      if (old.removed_at !== null)
        note(saved.id, variant.sku, "returned", "removed", "offered again");
      for (const [, field] of WATCHED) {
        if (old[field] !== saved[field])
          note(saved.id, variant.sku, field, text(old[field]), text(saved[field]));
      }
      if (lines.length > before) counts.changed++;
      else counts.unchanged++;
    }
  }
  if (fullList) {
    const present = db
      .prepare(
        `SELECT v.id, v.sku FROM source_variants v JOIN source_products p ON p.id = v.source_product_id
         WHERE p.supplier_id = ? AND v.removed_at IS NULL`
      )
      .all(supplier.id) as Array<{ id: number; sku: string }>;
    for (const row of present) {
      if (seen.has(row.id)) continue;
      db.prepare("UPDATE source_variants SET removed_at = ? WHERE id = ?").run(now, row.id);
      note(row.id, row.sku, "removed", "offered", "removed");
      counts.removed++;
    }
  }
  followSourceTexts();
  return { ...counts, lines };
}

function recordImport(
  supplierId: number | null,
  kind: "file" | "sync",
  actor: string,
  more: {
    fileName?: string;
    fileHash?: string;
    rows?: number;
    errors?: unknown[];
    status?: "complete" | "partial" | "failed";
  }
): number {
  return Number(
    merchDb()
      .prepare(
        `INSERT INTO imports (supplier_id, kind, file_name, file_hash, status, rows_read, errors, actor, at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        supplierId,
        kind,
        more.fileName ?? null,
        more.fileHash ?? null,
        more.status ?? "complete",
        more.rows ?? 0,
        JSON.stringify(more.errors ?? []),
        actor,
        Date.now()
      ).lastInsertRowid
  );
}

function saveCounts(importId: number, counts: ImportCounts): void {
  merchDb()
    .prepare("UPDATE imports SET created = ?, changed = ?, removed = ?, unchanged = ? WHERE id = ?")
    .run(counts.created, counts.changed, counts.removed, counts.unchanged, importId);
}

export interface FileResult {
  suppliers: Array<
    { id: number; name: string; storeId: string; products: number } & ImportCounts & {
        lines: ChangeLine[];
      }
  >;
  errors: RowError[];
  rowsRead: number;
  seenBefore: boolean;
}

class DryRun extends Error {
  constructor(readonly result: FileResult) {
    super("dry run");
  }
}

/**
 * Imports the good rows of a file. The preview runs the same code and takes
 * everything back, so what it shows is what will happen.
 */
export function importFile(
  content: FileContent,
  options: {
    fileName: string;
    bytes: Uint8Array;
    fullList: boolean;
    dryRun: boolean;
    actor: string;
  }
): FileResult {
  const fileHash = createHash("sha256").update(options.bytes).digest("hex");
  try {
    return inTransaction(() => {
      const seenBefore =
        merchDb()
          .prepare("SELECT 1 FROM imports WHERE file_hash = ? AND status <> 'failed'")
          .get(fileHash) !== undefined;
      const result: FileResult = {
        suppliers: [],
        errors: content.errors,
        rowsRead: content.rowsRead,
        seenBefore,
      };
      for (const group of content.suppliers) {
        const account = slugify(group.name);
        const sample = connectors().find((c) => c.sample && c.key === account);
        const isDemo =
          account in SAMPLE_STORES ||
          group.products.some((p) => p.variants.some((v) => v.designRef.startsWith("DEMO-")));
        if (isDemo && merchMode() === "live")
          throw new Error("This file holds sample data. A live shop does not take it.");
        const supplier = ensureSupplier(
          sample?.key ?? "file",
          group.name,
          group.storeId,
          group.currency,
          sample !== undefined
        );
        if (supplier.connector !== "file" && !supplier.is_sample) {
          throw new Error(
            `${supplier.name} is connected directly. Use Sync there instead of a file.`
          );
        }
        const importId = recordImport(supplier.id, "file", options.actor, {
          fileName: options.fileName,
          fileHash,
          rows: content.rowsRead,
          errors: content.errors,
          status: content.errors.length > 0 ? "partial" : "complete",
        });
        // A file with bad rows is not a full list: the bad row may be the missing variant.
        const counts = applyCatalog(
          supplier,
          group.products,
          importId,
          options.fullList && content.errors.length === 0
        );
        saveCounts(importId, counts);
        merchDb()
          .prepare("UPDATE suppliers SET last_sync_at = ?, last_error = NULL WHERE id = ?")
          .run(Date.now(), supplier.id);
        result.suppliers.push({
          id: supplier.id,
          name: supplier.name,
          storeId: supplier.store_id,
          products: group.products.length,
          ...counts,
        });
      }
      if (options.dryRun) throw new DryRun(result);
      if (result.suppliers.length > 0) {
        audit(options.actor, "import.file", "import", options.fileName, {
          rows: content.rowsRead,
          errors: content.errors.length,
          created: result.suppliers.reduce((sum, s) => sum + s.created, 0),
        });
      }
      return result;
    });
  } catch (err) {
    if (err instanceof DryRun) return err.result;
    throw err;
  }
}

/** Reads the supplier's list. On any failure the last good data stays as it is. */
export async function syncSupplier(
  id: number,
  actor: string
): Promise<ImportCounts & { complete: boolean }> {
  const supplier = getSupplier(id);
  if (!supplier) throw new Error("There is no such supplier");
  if (supplier.state !== "connected") throw new Error("This supplier is disconnected");
  const connector = connectorFor(supplier.connector);
  if (!connector.listProducts)
    throw new SupplierError("invalid", "This supplier only sends files. Import a file instead.");
  const context = { account: supplier.account, storeId: supplier.store_id };
  let list: { products: SourceProduct[]; complete: boolean };
  try {
    list = await withRetry(() => connector.listProducts!(context));
  } catch (err) {
    const message =
      err instanceof SupplierError ? err.message : "The supplier's answer could not be read";
    inTransaction(() => {
      merchDb()
        .prepare("UPDATE suppliers SET last_error = ?, last_error_at = ? WHERE id = ?")
        .run(message, Date.now(), id);
      recordImport(id, "sync", actor, { status: "failed", errors: [{ message }] });
      audit(actor, "supplier.sync_failed", "supplier", id, { message });
    });
    throw err;
  }
  return inTransaction(() => {
    const importId = recordImport(id, "sync", actor, {
      rows: list.products.reduce((sum, p) => sum + p.variants.length, 0),
      status: list.complete ? "complete" : "partial",
    });
    const counts = applyCatalog(supplier, list.products, importId, list.complete);
    saveCounts(importId, counts);
    merchDb()
      .prepare(
        "UPDATE suppliers SET last_sync_at = ?, last_error = ?, last_error_at = ? WHERE id = ?"
      )
      .run(
        Date.now(),
        list.complete ? null : "The last list was incomplete",
        list.complete ? null : Date.now(),
        id
      );
    audit(actor, "supplier.sync", "supplier", id, {
      ...counts,
      lines: undefined,
      complete: list.complete,
    });
    return { ...counts, complete: list.complete };
  });
}

/** Repeats only what is safe to repeat: reads that failed for a passing reason. */
export async function withRetry<T>(work: () => Promise<T>, tries = 3, waitMs = 250): Promise<T> {
  for (let attempt = 1; ; attempt++) {
    try {
      return await work();
    } catch (err) {
      const passing =
        err instanceof SupplierError && (err.kind === "temporary" || err.kind === "rate_limit");
      if (!passing || attempt >= tries) throw err;
      await new Promise((resolve) =>
        setTimeout(resolve, err.retryAfterMs ?? waitMs * 2 ** (attempt - 1))
      );
    }
  }
}

export async function testSupplier(id: number): Promise<{ ok: boolean; message: string }> {
  const supplier = getSupplier(id);
  if (!supplier) return { ok: false, message: "There is no such supplier" };
  const connector = connectorFor(supplier.connector);
  if (!connector.testConnection) {
    return {
      ok: true,
      message:
        "Nothing to test: this supplier sends files. Import a current one to check the data.",
    };
  }
  try {
    const answer = await connector.testConnection({
      account: supplier.account,
      storeId: supplier.store_id,
    });
    return {
      ok: true,
      message: `${answer.storeName} answers. Permissions: ${answer.permissions.join(", ")}.`,
    };
  } catch (err) {
    return {
      ok: false,
      message:
        err instanceof SupplierError ? err.message : "The supplier's answer could not be read",
    };
  }
}

export interface ChangeRow {
  id: number;
  at: number;
  field: string;
  old_value: string | null;
  new_value: string | null;
  sku: string;
  color: string;
  size: string;
  currency: string;
  source_title: string;
  supplier_id: number;
  supplier_name: string;
  product_id: number | null;
  product_state: string | null;
  variant_id: number | null;
  price: number | null;
}

export function openChanges(supplierId?: number): ChangeRow[] {
  return merchDb()
    .prepare(
      `SELECT c.id, c.at, c.field, c.old_value, c.new_value, v.sku, v.color, v.size, v.currency,
         p.title AS source_title, s.id AS supplier_id, s.name AS supplier_name,
         l.product_id, pr.state AS product_state, l.id AS variant_id, l.price
       FROM source_changes c
       JOIN source_variants v ON v.id = c.source_variant_id
       JOIN source_products p ON p.id = v.source_product_id
       JOIN suppliers s ON s.id = p.supplier_id
       LEFT JOIN variants l ON l.source_variant_id = v.id
       LEFT JOIN products pr ON pr.id = l.product_id
       WHERE c.state = 'open' AND (? IS NULL OR s.id = ?)
       ORDER BY l.id IS NULL, c.id DESC LIMIT 500`
    )
    .all(supplierId ?? null, supplierId ?? null) as ChangeRow[];
}

/** Accepting a new cost makes it the cost the price was agreed on. */
export function decideChanges(
  ids: number[],
  decision: "accepted" | "dismissed",
  actor: string
): number {
  return inTransaction(() => {
    let done = 0;
    for (const id of ids) {
      const hit = merchDb()
        .prepare(
          "UPDATE source_changes SET state = ?, decided_by = ?, decided_at = ? WHERE id = ? AND state = 'open'"
        )
        .run(decision, actor, Date.now(), id);
      done += hit.changes;
      if (hit.changes && decision === "accepted") {
        merchDb()
          .prepare(
            `UPDATE variants SET floor_exception = CASE WHEN approved_cost IS NULL OR approved_cost <
               (SELECT cost FROM source_variants WHERE id = variants.source_variant_id) THEN '' ELSE floor_exception END,
               approved_cost = (SELECT cost FROM source_variants WHERE id = variants.source_variant_id)
             WHERE source_variant_id = (SELECT source_variant_id FROM source_changes WHERE id = ? AND field IN ('cost','currency'))`
          )
          .run(id);
      }
    }
    if (done > 0)
      audit(actor, `changes.${decision}`, "source_changes", ids.join(","), { count: done });
    return done;
  });
}

export interface BrowseFilter {
  q?: string;
  category?: string;
  availability?: string;
  imported?: "yes" | "no";
  country?: string;
  page?: number;
}
const PAGE_SIZE = 20;

export function browse(supplierId: number, filter: BrowseFilter) {
  const where = ["p.supplier_id = @supplierId"];
  if (filter.q)
    where.push(
      "(p.title LIKE @like ESCAPE '\\' OR EXISTS (SELECT 1 FROM source_variants x WHERE x.source_product_id = p.id AND x.sku LIKE @like ESCAPE '\\'))"
    );
  if (filter.category) where.push("p.category = @category");
  if (filter.availability)
    where.push(
      "EXISTS (SELECT 1 FROM source_variants x WHERE x.source_product_id = p.id AND x.removed_at IS NULL AND x.availability = @availability)"
    );
  if (filter.imported === "yes") where.push("l.id IS NOT NULL");
  if (filter.imported === "no") where.push("l.id IS NULL");
  if (filter.country) {
    where.push(`EXISTS (SELECT 1 FROM source_variants x JOIN shipping_profiles sp ON sp.supplier_id = p.supplier_id AND sp.key = x.shipping_profile
      JOIN shipping_routes r ON r.profile_id = sp.id WHERE x.source_product_id = p.id AND r.country = @country AND r.active = 1)`);
  }
  const values = {
    supplierId,
    like: `%${(filter.q ?? "").replace(/[\\%_]/g, "\\$&")}%`,
    category: filter.category ?? "",
    availability: filter.availability ?? "",
    country: filter.country ?? "",
  };
  const from = `FROM source_products p LEFT JOIN products l ON l.source_product_id = p.id WHERE ${where.join(" AND ")}`;
  const total = merchDb().prepare(`SELECT COUNT(*) ${from}`).pluck().get(values) as number;
  const page = Math.max(1, filter.page ?? 1);
  const rows = merchDb()
    .prepare(
      `SELECT p.id, p.external_id, p.title, p.kind, p.category, p.print_provider, p.checked_at, l.id AS product_id, l.state AS product_state,
         (SELECT COUNT(*) FROM source_variants v WHERE v.source_product_id = p.id AND v.removed_at IS NULL) AS variants,
         (SELECT COUNT(*) FROM source_variants v WHERE v.source_product_id = p.id AND v.removed_at IS NULL AND v.availability = 'available') AS available,
         (SELECT MIN(cost) FROM source_variants v WHERE v.source_product_id = p.id AND v.removed_at IS NULL) AS cost_from,
         (SELECT MAX(cost) FROM source_variants v WHERE v.source_product_id = p.id AND v.removed_at IS NULL) AS cost_to,
         (SELECT MIN(retail) FROM source_variants v WHERE v.source_product_id = p.id AND v.removed_at IS NULL) AS retail_from,
         (SELECT COUNT(*) FROM source_variants v WHERE v.source_product_id = p.id AND v.removed_at IS NULL AND v.design_ref = '') AS without_design,
         (SELECT MIN(currency) FROM source_variants v WHERE v.source_product_id = p.id) AS currency
       ${from} ORDER BY p.title LIMIT ${PAGE_SIZE} OFFSET ${(page - 1) * PAGE_SIZE}`
    )
    .all(values) as Array<{
    id: number;
    external_id: string;
    title: string;
    kind: string;
    category: string;
    print_provider: string;
    checked_at: number;
    retail_from: number | null;
    without_design: number;
    product_id: number | null;
    product_state: string | null;
    variants: number;
    available: number;
    cost_from: number | null;
    cost_to: number | null;
    currency: string;
  }>;
  const categories = merchDb()
    .prepare(
      "SELECT DISTINCT category FROM source_products WHERE supplier_id = ? AND category <> '' ORDER BY 1"
    )
    .pluck()
    .all(supplierId) as string[];
  return { rows, total, page, pages: Math.max(1, Math.ceil(total / PAGE_SIZE)), categories };
}

export function importHistory(supplierId?: number) {
  return merchDb()
    .prepare(
      `SELECT i.*, s.name AS supplier_name FROM imports i LEFT JOIN suppliers s ON s.id = i.supplier_id
       WHERE ? IS NULL OR i.supplier_id = ? ORDER BY i.id DESC LIMIT 50`
    )
    .all(supplierId ?? null, supplierId ?? null) as Array<{
    id: number;
    kind: string;
    file_name: string | null;
    status: string;
    rows_read: number;
    created: number;
    changed: number;
    removed: number;
    unchanged: number;
    errors: string;
    actor: string;
    at: number;
    supplier_name: string | null;
  }>;
}

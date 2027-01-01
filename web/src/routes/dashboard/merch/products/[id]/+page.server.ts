// SPDX-License-Identifier: LicenseRef-ANW-1.0
import { error } from "@sveltejs/kit";
import { requireMerch } from "$lib/server/merch/access";
import { amount, attempt, flag, id, ids, text } from "$lib/server/merch/form";
import { fetchImage, storeImage } from "$lib/server/merch/media";
import {
  addImage,
  allowBelowFloor,
  changeSlug,
  checklist,
  getImages,
  getProduct,
  getVariants,
  moveImage,
  priceHistory,
  publish,
  removeImage,
  setIncluded,
  setPrices,
  setReadyMade,
  setState,
  unitEarnings,
  updateImage,
  updateTexts,
  variantIssues,
  getSourceItem,
} from "$lib/server/merch/products";
import { getSettings } from "$lib/server/merch/settings";
import { imageHosts } from "$lib/server/merch/config";
import type { Actions, PageServerLoad } from "./$types";

export const load: PageServerLoad = ({ locals, params }) => {
  requireMerch(locals);
  const product = getProduct(Number(params.id));
  if (!product) error(404, "There is no such product");
  const settings = getSettings();
  const source = getSourceItem(product.source_product_id);
  return {
    product,
    checklist: checklist(product.id),
    images: getImages(product.id),
    variants: getVariants(product.id).map((variant) => {
      const earnings =
        variant.price === null ? null : unitEarnings(variant, variant.price, settings);
      return {
        id: variant.id,
        sku: variant.sku,
        color: variant.color,
        size: variant.size,
        included: variant.included === 1,
        price: variant.price,
        cost: variant.cost,
        currency: variant.currency,
        availability: variant.availability,
        artwork: variant.design_ref,
        blank: variant.kind === "blank",
        readyMade: variant.ready_made === 1,
        exception: variant.floor_exception,
        issues: variantIssues(variant, settings),
        contribution: earnings?.contribution ?? null,
        margin: earnings?.margin ?? null,
      };
    }),
    missing:
      source?.variants.filter((variant) => !variant.listed && variant.removed_at === null).length ??
      0,
    supplierImages:
      imageHosts().length > 0
        ? [...new Set(source?.variants.map((variant) => variant.image_url).filter(Boolean))]
        : [],
    history: priceHistory(product.id).slice(0, 15),
  };
};

type Event = Parameters<NonNullable<Actions[string]>>[0];

/** One operator check, one form and one message for every action of this page. */
const act =
  (work: (form: FormData, productId: number, actor: string) => string | Promise<string>) =>
  async (event: Event) => {
    const actor = requireMerch(event.locals).id;
    const form = await event.request.formData();
    return attempt(() => work(form, Number(event.params.id), actor));
  };

export const actions: Actions = {
  texts: act((form, product, actor) => {
    const field = (name: string) => text(form, name, 8000);
    if (!field("title")) throw new Error("The title is empty");
    updateTexts(
      product,
      {
        title: field("title").slice(0, 120),
        description: field("description"),
        collection: field("collection").slice(0, 60),
        materials: field("materials"),
        care: field("care"),
        size_guide: field("size_guide"),
        returns_note: field("returns_note"),
      },
      actor
    );
    return "Texts saved";
  }),
  slug: act(
    (form, product, actor) =>
      `The address is /products/${changeSlug(product, text(form, "slug", 100), flag(form, "confirmed"), actor)}`
  ),
  variants: act((form, product, actor) => {
    setIncluded(product, ids(form, "variant"), actor);
    return "Variants saved";
  }),
  prices: act((form, product, actor) => {
    const changes = getVariants(product).flatMap((variant) => {
      const name = `price.${variant.id}`;
      if (!form.has(name)) return [];
      return [
        {
          variantId: variant.id,
          price: text(form, name) === "" ? null : amount(form, name, variant.sku),
        },
      ];
    });
    return `${setPrices(changes, "product page", actor)} prices changed`;
  }),
  exception: act((form, _product, actor) => {
    allowBelowFloor(id(form, "variant"), text(form, "reason", 300), actor);
    return "The low price is allowed. The reason is kept.";
  }),
  readyMade: act((form, _product, actor) => {
    setReadyMade(id(form, "variant"), flag(form, "on"), actor);
    return "Saved";
  }),
  upload: act(async (form, product, actor) => {
    const files = form
      .getAll("file")
      .filter((file): file is File => file instanceof File && file.size > 0);
    if (files.length === 0) throw new Error("Choose a picture");
    if (files.length > 8) throw new Error("Eight pictures at a time");
    for (const file of files)
      addImage(
        product,
        {
          ...(await storeImage(new Uint8Array(await file.arrayBuffer()))),
          color: text(form, "color", 60),
          alt: text(form, "alt", 250),
          rights: flag(form, "rights"),
        },
        actor
      );
    return `${files.length} ${files.length === 1 ? "picture" : "pictures"} added`;
  }),
  fetch: act(async (form, product, actor) => {
    const url = text(form, "url", 2000);
    const known = getSourceItem(getProduct(product)!.source_product_id)?.variants.some(
      (variant) => variant.image_url === url
    );
    if (!known) throw new Error("This picture is not from the supplier's item");
    addImage(product, { ...(await fetchImage(url)), rights: false }, actor);
    return "Picture copied. Confirm the rights and describe it.";
  }),
  image: act((form, _product, actor) => {
    updateImage(
      id(form, "image"),
      { color: text(form, "color", 60), alt: text(form, "alt", 250), rights: flag(form, "rights") },
      actor
    );
    return "Picture saved";
  }),
  move: act((form, product, actor) => {
    moveImage(product, id(form, "image"), text(form, "step") === "up" ? -1 : 1, actor);
    return "Order changed";
  }),
  remove: act((form, _product, actor) => {
    removeImage(id(form, "image"), actor);
    return "Picture taken off";
  }),
  publish: act((form, product, actor) => {
    const when = text(form, "at");
    const at = when === "" ? null : Date.parse(`${when}Z`);
    if (at !== null && Number.isNaN(at)) throw new Error("The time is not readable");
    publish(product, at, actor);
    return at !== null && at > Date.now() ? "Scheduled" : "Published";
  }),
  state: act((form, product, actor) => {
    const state = text(form, "state");
    if (state !== "draft" && state !== "paused" && state !== "archived")
      throw new Error("Unknown state");
    setState(product, state, actor);
    return state === "archived"
      ? "Archived. Old orders keep it."
      : state === "paused"
        ? "Paused. Nobody can buy it now."
        : "Back to a private draft";
  }),
};

/**
 * Pawtropolis Tech -- web/src/lib/server/merch/sampleArt.ts
 * WHAT: Draws the product pictures of the fictional suppliers.
 * WHY: The sample file has no picture addresses. The demo needs pictures we own,
 *      and one glance has to tell that they are drawings, not products.
 */
// SPDX-License-Identifier: LicenseRef-ANW-1.0

import { merchMode } from "./config";
import { merchDb } from "./db";
import { storeDrawing } from "./media";
import { addImage, getImages, getSourceItem } from "./products";

const CLOTH: Record<string, [string, string, string]> = {
  // body, shade, line
  Pine: ["#2f6b57", "#265847", "#143529"],
  Ink: ["#2b2f4a", "#22253c", "#11131f"],
};

const paw = (x: number, y: number, size: number, turn = 0) => `
  <g transform="translate(${x} ${y}) rotate(${turn}) scale(${size / 100})">
    <g fill="#ff2bdc"><ellipse cx="-36" cy="-12" rx="13" ry="19" transform="rotate(-24 -36 -12)"/><ellipse cx="-14" cy="-36" rx="14" ry="21" transform="rotate(-8 -14 -36)"/>
    <ellipse cx="14" cy="-36" rx="14" ry="21" transform="rotate(8 14 -36)"/><ellipse cx="36" cy="-12" rx="13" ry="19" transform="rotate(24 36 -12)"/></g>
    <path d="M0-8c18 0 36 20 36 35 0 12-10 15-18 14-7-1-11-3-18-3s-11 2-18 3c-8 1-18-2-18-14C-36 12-18-8 0-8z" fill="#f8c49b"/>
    <path d="M-30 38V20h9V6h12v14h8V0h9v20h9V10h10v14h7v14c-6 4-12 3-16 2-7-1-11-3-18-3s-11 2-18 3c-4 1-8 1-12-2z" fill="#12c4f5"/>
    <g fill="#12c4f5"><rect x="-24" y="34" width="7" height="22" rx="3.5"/><rect x="-3" y="34" width="8" height="32" rx="4"/><rect x="16" y="34" width="7" height="18" rx="3.5"/></g>
  </g>`;

function hoodie([body, shade, line]: [string, string, string]): string {
  return `<g stroke="${line}" stroke-width="7" stroke-linejoin="round" stroke-linecap="round">
    <path d="M262 236 158 300 96 610l92 26 50-190v284h324V446l50 190 92-26-62-310-104-64z" fill="${body}"/>
    <path d="M290 250c-6-86 48-128 110-128s116 42 110 128c-26 42-66 62-110 62s-84-20-110-62z" fill="${shade}"/>
    <path d="M326 246c0-54 30-82 74-82s74 28 74 82c-18 28-44 42-74 42s-56-14-74-42z" fill="${line}"/>
    <path d="M300 716h200M238 690h324" fill="none"/><path d="m312 560-34 100h244l-34-100z" fill="${shade}"/>
    <path d="M366 296v84M434 296v66" stroke="#efe6d8" fill="none"/></g>${paw(400, 452, 122)}`;
}

function tee([body, , line]: [string, string, string]): string {
  return `<g stroke="${line}" stroke-width="7" stroke-linejoin="round" stroke-linecap="round">
    <path d="M286 178 150 246l-52 158 98 36 42-62v344h324V378l42 62 98-36-52-158-136-68c-20 38-64 58-114 58s-94-20-114-58z" fill="${body}"/>
    <path d="M286 178c20 38 64 58 114 58s94-20 114-58" fill="none"/><path d="M262 700h276" fill="none"/></g>${paw(400, 430, 170, -8)}`;
}

function drawing(category: string, color: string): string {
  const cloth = CLOTH[color] ?? CLOTH.Ink!;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="1200" viewBox="0 0 800 800">
    <rect width="800" height="800" fill="#dff5fd"/><path d="M0 640h70V500h90v90h60V440h100v150h70V520h90v-60h80v130h60V480h100v110h80v210H0z" fill="#bfeafa"/>
    ${/shirt|tee/i.test(category) ? tee(cloth) : hoodie(cloth)}</svg>`;
}

/** Adds one drawing per color to a draft that has no picture. Real suppliers are left alone. */
export async function addSamplePictures(
  productId: number,
  sourceProductId: number,
  actor: string
): Promise<void> {
  if (merchMode() !== "test" || getImages(productId).length > 0) return;
  const found = getSourceItem(sourceProductId);
  const sample = merchDb()
    .prepare("SELECT is_sample FROM suppliers WHERE id = ?")
    .pluck()
    .get(found?.item.supplier_id);
  if (!found || !sample) return;
  const colors = [
    ...new Set(found.variants.filter((variant) => variant.listed).map((variant) => variant.color)),
  ];
  for (const color of colors) {
    const stored = await storeDrawing(drawing(found.item.category || found.item.title, color));
    addImage(
      productId,
      {
        ...stored,
        color,
        alt: `${found.item.title} in ${color}, front. Sample drawing.`,
        sample: true,
        rights: true,
      },
      actor
    );
  }
}

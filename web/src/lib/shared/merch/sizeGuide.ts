/**
 * Pawtropolis Tech -- web/src/lib/shared/merch/sizeGuide.ts
 * WHAT: Reads a size guide written as lines with | and works out the inches.
 * WHY: The owner enters one set of numbers, and customers get both systems.
 */
// SPDX-License-Identifier: LicenseRef-ANW-1.0

export interface SizeGuide {
  header: string[];
  cm: string[][];
  inches: string[][];
}

/** Null for a text that is no table. It is then shown as it is. */
export function readSizeGuide(text: string): SizeGuide | null {
  const rows = text
    .split("\n")
    .map((line) => line.split("|").map((cell) => cell.trim()))
    .filter((cells) => cells.some(Boolean));
  const [header, ...cm] = rows;
  if (!header || header.length < 2 || cm.length === 0) return null;
  if (cm.some((row) => row.length !== header.length)) return null;
  const inch = (cell: string) =>
    cell.replace(/\d+(?:\.\d+)?/g, (number) => String(Math.round((Number(number) / 2.54) * 2) / 2));
  return { header, cm, inches: cm.map(([size, ...cells]) => [size!, ...cells.map(inch)]) };
}

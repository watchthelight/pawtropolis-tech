/**
 * Pawtropolis Tech -- web/src/lib/server/merch/csv.ts
 * WHAT: Reads and writes CSV: parser, column mapping, row checks, safe export.
 * WHY: A file is the one connection every supplier has. A wrong row is named with
 *      its line and column, and nothing of the file is guessed.
 */
// SPDX-License-Identifier: LicenseRef-ANW-1.0

import { isCurrency, parseAmount } from "$lib/shared/merch/money";
import type { Availability, SourceProduct, SourceVariant } from "./suppliers/types";

const MAX_ROWS = 5000;

export interface ColumnSpec {
  key: string;
  label: string;
  required: boolean;
  aliases: string[];
}

const column = (
  key: string,
  label: string,
  required = false,
  ...aliases: string[]
): ColumnSpec => ({
  key,
  label,
  required,
  aliases,
});

export const COLUMNS: ColumnSpec[] = [
  column("supplier", "Supplier", true, "vendor", "brand"),
  column("store_id", "Store ID", true, "store", "shop_id"),
  column("product_id", "Product ID", true, "product", "handle"),
  column("variant_id", "Variant ID", true, "variant"),
  column("sku", "SKU", true, "variant_sku"),
  column("title", "Title", true, "name", "product_name"),
  column("color", "Color", true, "colour"),
  column("size", "Size", true),
  column("cost", "Cost", true, "price_cost", "wholesale"),
  column("currency", "Currency", true),
  column("retail_price", "Suggested price", false, "retail", "price", "msrp"),
  column("availability", "Availability", true, "stock", "status"),
  column("design_ref", "Artwork reference", false, "design", "print_file"),
  column("image_url", "Picture address", false, "image"),
  column("shipping_profile", "Shipping profile", false, "shipping"),
  column("category", "Category"),
  column("description", "Description"),
  column("size_guide", "Size guide"),
  column("print_provider", "Print provider"),
  column("kind", "Kind (designed or blank)"),
  column("weight_g", "Weight in grams", false, "weight", "grams"),
  column("origin_country", "Country of origin", false, "origin"),
  column("hs_code", "HS code", false, "customs_code"),
  column("lead_days", "Production days", false, "lead_time"),
];

export const TEMPLATE_HEADER = COLUMNS.map((c) => c.key);

export interface CsvTable {
  header: string[];
  /** Data rows with the line they start on, so an error can be found in the file. */
  rows: Array<{ line: number; cells: string[] }>;
}

export class CsvError extends Error {}

/** RFC 4180: quoted fields, doubled quotes, line breaks inside quotes. */
export function parseCsv(text: string): CsvTable {
  const input = text.replace(/^\uFEFF/, "");
  if (input.includes("\uFFFD"))
    throw new CsvError("The file is not UTF-8. Save it as UTF-8 and try again.");
  const records: Array<{ line: number; cells: string[] }> = [];
  let cells: string[] = [];
  let field = "";
  let quoted = false;
  let line = 1;
  let startLine = 1;
  const endRecord = () => {
    cells.push(field);
    if (cells.some((cell) => cell.trim() !== "")) records.push({ line: startLine, cells });
    cells = [];
    field = "";
  };
  for (let i = 0; i < input.length; i++) {
    const char = input[i]!;
    if (quoted) {
      if (char === '"' && input[i + 1] === '"') {
        field += '"';
        i++;
      } else if (char === '"') quoted = false;
      else {
        if (char === "\n") line++;
        field += char;
      }
    } else if (char === '"' && field === "") quoted = true;
    else if (char === ",") {
      cells.push(field);
      field = "";
    } else if (char === "\n" || char === "\r") {
      if (char === "\r" && input[i + 1] === "\n") i++;
      endRecord();
      line++;
      startLine = line;
    } else field += char;
  }
  if (quoted) throw new CsvError(`A quote opened on line ${startLine} is never closed.`);
  if (field !== "" || cells.length > 0) endRecord();
  const header = records.shift();
  if (!header) throw new CsvError("The file is empty.");
  if (records.length === 0) throw new CsvError("The file has a header but no rows.");
  if (records.length > MAX_ROWS)
    throw new CsvError(`The file has more than ${MAX_ROWS} rows. Split it.`);
  return { header: header.cells.map((cell) => cell.trim()), rows: records };
}

/** Column key to position in the file. */
export type ColumnMap = Record<string, number>;

const simple = (name: string) =>
  name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_|_$/g, "");

export function guessMapping(header: string[]): ColumnMap {
  const names = header.map(simple);
  const map: ColumnMap = {};
  const taken = new Set<number>();
  for (const pass of ["key", "alias"] as const) {
    for (const spec of COLUMNS) {
      if (spec.key in map) continue;
      const wanted = pass === "key" ? [spec.key, simple(spec.label)] : spec.aliases;
      const at = names.findIndex((name, index) => !taken.has(index) && wanted.includes(name));
      if (at >= 0) {
        map[spec.key] = at;
        taken.add(at);
      }
    }
  }
  return map;
}

export interface RowError {
  line: number;
  column: string;
  message: string;
}

export interface FileSupplier {
  name: string;
  storeId: string;
  currency: string;
  products: SourceProduct[];
}

export interface FileContent {
  suppliers: FileSupplier[];
  errors: RowError[];
  rowsRead: number;
}

const AVAILABILITY: Record<string, Availability> = {
  available: "available",
  in_stock: "available",
  yes: "available",
  unavailable: "unavailable",
  out_of_stock: "unavailable",
  discontinued: "unavailable",
  no: "unavailable",
  unknown: "unknown",
  "": "unknown",
};

/** Supplier texts are shown as plain text. Markup is taken out, not kept. */
export function plainText(text: string, max = 5000): string {
  return text
    .replace(/<(script|style)\b[\s\S]*?<\/\1\s*>/gi, " ")
    .replace(/<\/(p|div|li|h\d)>|<br\s*\/?>/gi, "\n")
    .replace(/<[^>]*>/g, "")
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "")
    .replace(/[ \t]+/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim()
    .slice(0, max);
}

/** Checks every row. A row with an error is left out, all its errors are reported. */
export function readRows(table: CsvTable, map: ColumnMap): FileContent {
  const errors: RowError[] = [];
  for (const spec of COLUMNS) {
    if (spec.required && !(spec.key in map)) {
      errors.push({ line: 1, column: spec.key, message: `No column is chosen for ${spec.label}` });
    }
  }
  if (errors.length > 0) return { suppliers: [], errors, rowsRead: table.rows.length };

  const suppliers = new Map<string, FileSupplier>();
  const seen = new Map<string, number>();
  for (const { line, cells } of table.rows) {
    const before = errors.length;
    const fail = (key: string, message: string) => errors.push({ line, column: key, message });
    const get = (key: string) => (key in map ? (cells[map[key]!] ?? "").trim() : "");
    if (cells.length !== table.header.length) {
      fail("", `The row has ${cells.length} fields, the header has ${table.header.length}`);
      continue;
    }
    for (const spec of COLUMNS) {
      if (
        spec.required &&
        spec.key !== "availability" &&
        spec.key !== "cost" &&
        get(spec.key) === ""
      ) {
        fail(spec.key, `${spec.label} is empty`);
      }
    }
    const currency = get("currency").toUpperCase();
    const known = isCurrency(currency);
    if (currency && !known) fail("currency", `${currency} is not a currency this shop knows`);
    const amount = (key: string, required: boolean): number | null => {
      const text = get(key);
      if (text === "") {
        if (required)
          fail(key, "The cost is empty. A cost that is not known cannot be imported as zero");
        return null;
      }
      if (!known) return null;
      const value = parseAmount(text, currency);
      if (value === null || value < 0) {
        fail(key, `"${text}" is not an amount in ${currency}. Write it like 18.00`);
        return null;
      }
      return value;
    };
    const whole = (key: string): number | null => {
      const text = get(key);
      if (text === "") return null;
      if (!/^\d{1,6}$/.test(text)) {
        fail(key, `"${text}" is not a whole number`);
        return null;
      }
      return Number(text);
    };
    const cost = amount("cost", true);
    const retail = amount("retail_price", false);
    const weightG = whole("weight_g");
    const leadDays = whole("lead_days");
    const availability = AVAILABILITY[simple(get("availability"))];
    if (!availability)
      fail("availability", `"${get("availability")}" is not available, unavailable or unknown`);
    const kind = get("kind").toLowerCase() || "designed";
    if (kind !== "designed" && kind !== "blank") fail("kind", `"${kind}" is not designed or blank`);
    const origin = get("origin_country").toUpperCase();
    if (origin && !/^[A-Z]{2}$/.test(origin))
      fail("origin_country", "Use the two-letter country code");
    const imageUrl = get("image_url");
    if (imageUrl && !/^https:\/\//i.test(imageUrl))
      fail("image_url", "The address has to start with https://");

    const supplierKey = JSON.stringify([slugify(get("supplier")), get("store_id")]);
    const variantKey = JSON.stringify([supplierKey, get("product_id"), get("variant_id")]);
    const first = seen.get(variantKey);
    if (first !== undefined) fail("variant_id", `The same variant is already on line ${first}`);
    else seen.set(variantKey, line);
    if (errors.length > before) continue;

    let supplier = suppliers.get(supplierKey);
    if (!supplier) {
      supplier = { name: get("supplier"), storeId: get("store_id"), currency, products: [] };
      suppliers.set(supplierKey, supplier);
    }
    let product = supplier.products.find((p) => p.externalId === get("product_id"));
    if (!product) {
      product = {
        externalId: get("product_id"),
        title: plainText(get("title"), 200),
        kind: kind as SourceProduct["kind"],
        category: plainText(get("category"), 100),
        description: plainText(get("description")),
        printProvider: plainText(get("print_provider"), 100),
        sizeGuide: plainText(get("size_guide"), 2000),
        variants: [],
      };
      supplier.products.push(product);
    }
    const variant: SourceVariant = {
      externalId: get("variant_id"),
      sku: get("sku"),
      color: plainText(get("color"), 60),
      size: plainText(get("size"), 30),
      cost,
      currency,
      retail,
      availability: availability!,
      designRef: get("design_ref"),
      imageUrl,
      shippingProfile: get("shipping_profile"),
      weightG,
      originCountry: origin,
      hsCode: get("hs_code"),
      leadDays,
    };
    product.variants.push(variant);
  }
  return { suppliers: [...suppliers.values()], errors, rowsRead: table.rows.length };
}

export function slugify(text: string): string {
  return text
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);
}

/** Spreadsheets run a cell that starts like a formula. A leading quote stops that. */
function csvCell(value: string | number | null): string {
  if (value === null) return "";
  if (typeof value === "number") return String(value);
  // A plain negative number is a number, not a formula.
  const risky = /^[=+\-@\t\r]/.test(value) && !/^-\d+(\.\d+)?$/.test(value);
  const text = risky ? `'${value}` : value;
  return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

export function toCsv(header: string[], rows: Array<Array<string | number | null>>): string {
  return [header, ...rows].map((row) => row.map(csvCell).join(",")).join("\r\n") + "\r\n";
}

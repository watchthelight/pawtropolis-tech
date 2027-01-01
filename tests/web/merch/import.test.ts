// SPDX-License-Identifier: LicenseRef-ANW-1.0
/**
 * Pawtropolis Tech -- tests/web/merch/import.test.ts
 * WHAT: Database start, CSV files, supplier sync and what changes on a second run.
 * WHY: An import may never double a product, wipe a local edit or take a broken
 *      list for a deletion.
 */

import Database from "better-sqlite3";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import {
  browse,
  connectSample,
  decideChanges,
  disconnectSupplier,
  listSuppliers,
  openChanges,
  syncSupplier,
  testSupplier,
} from "$lib/server/merch/catalog";
import {
  guessMapping,
  parseCsv,
  plainText,
  readRows,
  TEMPLATE_HEADER,
  toCsv,
} from "$lib/server/merch/csv";
import { closeMerchDb, merchDb, prepareMerchDb } from "$lib/server/merch/db";
import { allVariants, getProduct, setPrices, updateTexts } from "$lib/server/merch/products";
import { connectors } from "$lib/server/merch/suppliers";
import { setSampleScenario } from "$lib/server/merch/suppliers/sample";
import { ACTOR, closeShop, DEMO_FILE, draft, importText, openShop, sku } from "./_shop.js";

const count = (table: string) => merchDb().prepare(`SELECT COUNT(*) FROM ${table}`).pluck().get();
const HEADER =
  "supplier,store_id,product_id,variant_id,sku,title,color,size,cost,currency,retail_price,availability,design_ref,image_url,shipping_profile";
const row = (change: Record<string, string> = {}) => {
  const base: Record<string, string> = {
    supplier: "Acme",
    store_id: "s1",
    product_id: "p1",
    variant_id: "007",
    sku: "A-1",
    title: "Mug",
    color: "White",
    size: "One",
    cost: "5.00",
    currency: "USD",
    retail_price: "",
    availability: "available",
    design_ref: "",
    image_url: "",
    shipping_profile: "",
    ...change,
  };
  return HEADER.split(",")
    .map((key) => base[key])
    .join(",");
};
const file = (...rows: string[]) => [HEADER, ...rows].join("\n");

beforeEach(openShop);
afterAll(closeShop);

describe("database", () => {
  it("starts empty, starts again unchanged and refuses the other mode", () => {
    const db = new Database(":memory:");
    expect(prepareMerchDb(db, "test")).toBe(1);
    expect(prepareMerchDb(db, "test")).toBe(0);
    expect(() => prepareMerchDb(db, "live")).toThrow(/test database/);
    db.exec("UPDATE merch_migrations SET version = 99");
    expect(() => prepareMerchDb(db, "test")).toThrow(/version 99/);
    db.close();
  });

  it("takes everything back when a step fails", () => {
    const db = new Database(":memory:");
    db.exec("CREATE TABLE audit_log (x)");
    expect(() => prepareMerchDb(db, "test")).toThrow();
    expect(
      db.prepare("SELECT COUNT(*) FROM sqlite_master WHERE type = 'table'").pluck().get()
    ).toBe(1);
    db.close();
  });

  it("copies into a backup that opens as the same shop", async () => {
    importText(DEMO_FILE);
    const target = `${process.env.MERCH_DB_PATH}.backup`;
    await merchDb().backup(target);
    closeMerchDb();
    const copy = new Database(target);
    expect(copy.pragma("integrity_check", { simple: true })).toBe("ok");
    expect(prepareMerchDb(copy, "test")).toBe(0);
    expect(copy.prepare("SELECT COUNT(*) FROM source_variants").pluck().get()).toBe(7);
    copy.close();
  });
});

describe("CSV", () => {
  it("imports the plan's file twice without doubling anything", () => {
    const first = importText(DEMO_FILE);
    expect(first.errors).toEqual([]);
    expect(first.suppliers.map((s) => [s.name, s.created])).toEqual([
      ["Demo North", 6],
      ["Demo South", 1],
    ]);
    draft("Pawtropolis Hoodie");
    draft("Pawtropolis Tee");
    const second = importText(DEMO_FILE);
    expect(second.seenBefore).toBe(true);
    expect(second.suppliers.map((s) => [s.created, s.changed, s.unchanged])).toEqual([
      [0, 0, 6],
      [0, 0, 1],
    ]);
    expect([count("products"), count("variants"), count("source_variants")]).toEqual([2, 7, 7]);
  });

  it("keeps IDs as text and shows a preview without writing", () => {
    const preview = importText(file(row()), { dryRun: true });
    expect(preview.suppliers[0]).toMatchObject({ created: 1 });
    expect(count("suppliers")).toBe(0);
    importText(file(row()));
    expect(merchDb().prepare("SELECT external_id FROM source_variants").pluck().get()).toBe("007");
  });

  it("names every wrong cell with its line and imports the rest", () => {
    const result = importText(
      file(
        row(),
        row({ variant_id: "2", cost: "" }),
        row({ variant_id: "3", cost: "5.005" }),
        row({ variant_id: "4", currency: "XXX" }),
        row({ variant_id: "5", availability: "maybe" }),
        row(),
        row({ variant_id: "6", image_url: "http://x.test/a.png" })
      )
    );
    expect(result.errors.map((error) => [error.line, error.column])).toEqual([
      [3, "cost"],
      [4, "cost"],
      [5, "currency"],
      [6, "availability"],
      [7, "variant_id"],
      [8, "image_url"],
    ]);
    expect(count("source_variants")).toBe(1);
  });

  it("reads quotes, line breaks, a byte order mark and other column names", () => {
    const table = parseCsv(
      '\uFEFFVendor,Store,Product ID,Variant ID,SKU,Name,Colour,Size,Cost,Currency,Stock\r\n"Acme, Inc",s,p,v,k,"The ""Big""\nMug",Red,L,5,USD,in stock\r\n'
    );
    const content = readRows(table, guessMapping(table.header));
    expect(content.errors).toEqual([]);
    expect(content.suppliers[0]!.name).toBe("Acme, Inc");
    expect(content.suppliers[0]!.products[0]!.title).toBe('The "Big"\nMug');
    expect(() => parseCsv('a,b\n"open,1')).toThrow(/never closed/);
    expect(() => parseCsv("")).toThrow(/empty/);
  });

  it("stops formulas in an export but keeps negative numbers", () => {
    expect(toCsv(["a"], [["=1+1"], ["+x"], ["@y"], ["-12.50"], ['say "hi"'], [null]])).toBe(
      'a\r\n\'=1+1\r\n\'+x\r\n\'@y\r\n-12.50\r\n"say ""hi"""\r\n\r\n'
    );
    expect(TEMPLATE_HEADER.slice(0, 15).join(",")).toBe(HEADER);
  });

  it("takes markup out of supplier texts", () => {
    expect(plainText('<p>Soft</p><script>alert(1)</script><b onclick="x">warm</b>')).toBe(
      "Soft\n warm"
    );
  });

  it("counts a missing row as removed only for a full and faultless list", () => {
    importText(file(row(), row({ variant_id: "2", sku: "A-2" })));
    expect(importText(file(row())).suppliers[0]!.removed).toBe(0);
    expect(
      importText(file(row(), row({ variant_id: "9", cost: "" })), { fullList: true }).suppliers[0]!
        .removed
    ).toBe(0);
    expect(importText(file(row()), { fullList: true }).suppliers[0]!.removed).toBe(1);
    expect(
      importText(file(row(), row({ variant_id: "2", sku: "A-2" }))).suppliers[0]!.lines
    ).toMatchObject([{ field: "returned" }]);
  });

  it("keeps two stores of one supplier apart", () => {
    importText(file(row(), row({ store_id: "s2", cost: "9.00" })));
    expect(listSuppliers()).toHaveLength(2);
    expect(count("source_variants")).toBe(2);
  });

  it("refuses sample data in a live shop", () => {
    closeMerchDb();
    process.env.MERCH_DB_PATH += "-live";
    process.env.MERCH_MODE = "live";
    expect(connectors().map((connector) => connector.key)).toEqual(["file"]);
    expect(() => importText(DEMO_FILE)).toThrow(/sample data/);
    expect(count("suppliers")).toBe(0);
  });
});

describe("supplier sync", () => {
  it("connects once, also after the file was imported", async () => {
    importText(DEMO_FILE);
    const supplier = connectSample("demo-north", ACTOR);
    expect(await syncSupplier(supplier.id, ACTOR)).toMatchObject({
      created: 0,
      removed: 0,
      complete: true,
    });
    expect(listSuppliers()).toHaveLength(2);
    expect((await testSupplier(supplier.id)).ok).toBe(true);
  });

  it("shows a cost change and keeps price and texts", async () => {
    const supplier = connectSample("demo-north", ACTOR);
    await syncSupplier(supplier.id, ACTOR);
    const product = draft("Pawtropolis Hoodie");
    updateTexts(
      product,
      {
        title: "City Hoodie",
        description: "Ours",
        collection: "",
        materials: "",
        care: "",
        size_guide: "",
        returns_note: "",
      },
      ACTOR
    );
    setPrices([{ variantId: sku("N-PINE-XL"), price: 4800 }], "Start", ACTOR);
    setSampleScenario("cost_rise");
    expect(await syncSupplier(supplier.id, ACTOR)).toMatchObject({ changed: 2 });
    const change = openChanges().find((entry) => entry.sku === "N-PINE-XL")!;
    expect(change).toMatchObject({ field: "cost", old_value: "2100", new_value: "2500" });
    const variant = () => allVariants().find((entry) => entry.sku === "N-PINE-XL")!;
    expect(variant()).toMatchObject({ price: 4800, cost: 2500, approved_cost: 2100 });
    expect(getProduct(product)!.title).toBe("City Hoodie");
    decideChanges([change.id], "accepted", ACTOR);
    expect(variant().approved_cost).toBe(2500);
  });

  it("does not take half a list or an outage for a deletion", async () => {
    const supplier = connectSample("demo-north", ACTOR);
    await syncSupplier(supplier.id, ACTOR);
    setSampleScenario("half_page");
    expect(await syncSupplier(supplier.id, ACTOR)).toMatchObject({ removed: 0, complete: false });
    setSampleScenario("outage");
    await expect(syncSupplier(supplier.id, ACTOR)).rejects.toThrow(/does not answer/);
    expect(listSuppliers()[0]).toMatchObject({
      variants: 6,
      last_error: expect.stringContaining("does not answer"),
    });
    setSampleScenario("variant_gone");
    expect(await syncSupplier(supplier.id, ACTOR)).toMatchObject({ removed: 1 });
    expect(listSuppliers()[0]).toMatchObject({ variants: 5, last_error: null });
  });

  it("pages, searches and stops at a disconnected supplier", async () => {
    const supplier = connectSample("demo-north", ACTOR);
    await syncSupplier(supplier.id, ACTOR);
    expect(browse(supplier.id, { q: "hood", country: "CA" }).total).toBe(1);
    expect(browse(supplier.id, { q: "%" }).total).toBe(0);
    expect(browse(supplier.id, { country: "FR" }).total).toBe(0);
    disconnectSupplier(supplier.id, ACTOR);
    await expect(syncSupplier(supplier.id, ACTOR)).rejects.toThrow(/disconnected/);
  });
});

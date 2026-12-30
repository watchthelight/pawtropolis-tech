/**
 * Pawtropolis Tech -- web/src/lib/server/merch/suppliers/index.ts
 * WHAT: The connectors the shop knows, and which of them this database may use.
 * WHY: A supplier in the database names its connector by key. Fictional ones do
 *      not exist in live mode.
 */
// SPDX-License-Identifier: LicenseRef-ANW-1.0

import { merchMode } from "../config";
import { demoNorth, demoSouth } from "./sample";
import type { SupplierConnector } from "./types";

/** A supplier that sends files. Orders and tracking are done by hand. */
const file: SupplierConnector = {
  key: "file",
  label: "Files",
  sample: false,
  capabilities: new Set(),
};

const ALL: SupplierConnector[] = [file, demoNorth, demoSouth];

export function connectors(): SupplierConnector[] {
  return ALL.filter((connector) => !connector.sample || merchMode() === "test");
}

export function connectorFor(key: string): SupplierConnector {
  const connector = connectors().find((candidate) => candidate.key === key);
  if (!connector) throw new Error(`There is no supplier connector "${key}" in this mode`);
  return connector;
}

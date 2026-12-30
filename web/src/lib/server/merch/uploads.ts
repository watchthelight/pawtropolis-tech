/**
 * Pawtropolis Tech -- web/src/lib/server/merch/uploads.ts
 * WHAT: Keeps an uploaded supplier file between its preview and the import.
 * WHY: What gets imported has to be the file that was checked, not one the
 *      browser sends a second time. It lives in memory for half an hour.
 */
// SPDX-License-Identifier: LicenseRef-ANW-1.0

import { randomUUID } from "node:crypto";
import { guessMapping, parseCsv, type ColumnMap, type CsvTable } from "./csv";

const MAX_BYTES = 2 * 1024 * 1024;
const KEEP_MS = 30 * 60_000;

interface Upload {
  fileName: string;
  bytes: Uint8Array;
  table: CsvTable;
  map: ColumnMap;
  until: number;
}
const uploads = new Map<string, Upload>();

export async function keepUpload(file: unknown): Promise<{ id: string; upload: Upload }> {
  if (!(file instanceof File) || file.size === 0) throw new Error("Choose a file first");
  if (file.size > MAX_BYTES) throw new Error("The file is larger than 2 MB");
  const bytes = new Uint8Array(await file.arrayBuffer());
  const table = parseCsv(new TextDecoder().decode(bytes));
  const upload = {
    fileName: file.name.slice(0, 200),
    bytes,
    table,
    map: guessMapping(table.header),
    until: Date.now() + KEEP_MS,
  };
  for (const [key, old] of uploads) if (old.until < Date.now()) uploads.delete(key);
  const id = randomUUID();
  uploads.set(id, upload);
  return { id, upload };
}

export function getUpload(id: string): Upload {
  const upload = uploads.get(id);
  if (!upload || upload.until < Date.now())
    throw new Error("The file is gone from memory. Choose it again.");
  return upload;
}

export function dropUpload(id: string): void {
  uploads.delete(id);
}

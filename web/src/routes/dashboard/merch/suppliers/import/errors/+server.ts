// SPDX-License-Identifier: LicenseRef-ANW-1.0
import { error } from "@sveltejs/kit";
import { requireMerch } from "$lib/server/merch/access";
import { readRows, toCsv } from "$lib/server/merch/csv";
import { getUpload } from "$lib/server/merch/uploads";
import type { RequestHandler } from "./$types";

export const GET: RequestHandler = ({ locals, url }) => {
  requireMerch(locals);
  let upload;
  try {
    upload = getUpload(url.searchParams.get("file") ?? "");
  } catch (err) {
    error(404, (err as Error).message);
  }
  const { errors } = readRows(upload.table, upload.map);
  return new Response(
    toCsv(
      ["line", "column", "problem"],
      errors.map((row) => [row.line, row.column, row.message])
    ),
    {
      headers: {
        "content-type": "text/csv; charset=utf-8",
        "content-disposition": 'attachment; filename="import-errors.csv"',
      },
    }
  );
};

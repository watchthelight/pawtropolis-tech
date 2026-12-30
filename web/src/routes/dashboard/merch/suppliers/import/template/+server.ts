// SPDX-License-Identifier: LicenseRef-ANW-1.0
import { requireMerch } from "$lib/server/merch/access";
import { TEMPLATE_HEADER, toCsv } from "$lib/server/merch/csv";
import type { RequestHandler } from "./$types";

export const GET: RequestHandler = ({ locals }) => {
  requireMerch(locals);
  return new Response(toCsv(TEMPLATE_HEADER, []), {
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": 'attachment; filename="supplier-template.csv"',
    },
  });
};

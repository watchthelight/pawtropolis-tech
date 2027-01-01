// SPDX-License-Identifier: LicenseRef-ANW-1.0
import { requireMerch } from "$lib/server/merch/access";
import { toCsv } from "$lib/server/merch/csv";
import { report } from "$lib/server/merch/earnings";
import { readEarningsQuery } from "$lib/server/merch/earningsQuery";
import { getSettings } from "$lib/server/merch/settings";
import { dayText } from "$lib/shared/merch/days";
import { amountText, percentText } from "$lib/shared/merch/money";
import type { RequestHandler } from "./$types";

/** Orders without names, addresses or e-mails: a file like this gets passed on. */
export const GET: RequestHandler = ({ locals, url }) => {
  requireMerch(locals);
  const { timeZone } = getSettings();
  const { filter, from, to } = readEarningsQuery(url.searchParams, timeZone);
  const rows = report(filter, timeZone).orders.map((order) => [
    order.label,
    dayText(order.paidAt, timeZone),
    order.country,
    order.units,
    amountText(order.netSales),
    amountText(order.taxHeld),
    amountText(order.shippingCollected),
    amountText(order.shippingPaid),
    amountText(order.fees),
    amountText(order.variableCosts),
    amountText(order.refunds),
    amountText(order.contribution),
    order.margin === null ? "" : percentText(order.margin),
    order.status,
  ]);
  const header = [
    "order",
    "paid_on",
    "country",
    "units",
    "net_sales_usd",
    "tax_held_usd",
    "shipping_collected_usd",
    "shipping_paid_usd",
    "processor_fees_usd",
    "variable_costs_usd",
    "refunds_usd",
    "contribution_usd",
    "margin_percent",
    "status",
  ];
  return new Response(toCsv(header, rows), {
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": `attachment; filename="earnings-${from}-${to}.csv"`,
    },
  });
};

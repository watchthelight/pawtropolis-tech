/**
 * Pawtropolis Tech -- web/src/lib/server/merch/mail.ts
 * WHAT: Writes the shop's mails into the database.
 * WHY: No mail service is approved yet. In a test shop the mails can be read in
 *      Settings. In a live one they are held. Each has a key, so none exists twice.
 */
// SPDX-License-Identifier: LicenseRef-ANW-1.0

import { formatMoney } from "$lib/shared/merch/money";
import { merchMode } from "./config";
import { merchDb } from "./db";
import { orderLink, type OrderRow } from "./orders";

type MailKind = "confirmation" | "shipped" | "delayed" | "delivered" | "refund";

interface MailExtra {
  key?: string;
  position?: number;
  amount?: number;
}

function text(
  kind: MailKind,
  order: OrderRow,
  extra: MailExtra
): { subject: string; body: string } {
  const parcel = `Package ${extra.position ?? 1} of order ${order.number}`;
  switch (kind) {
    case "confirmation":
      return {
        subject: `Your order ${order.number}`,
        body: `Thank you! We received ${formatMoney(order.total, order.currency)} for order ${order.number}. Items are made for you, so production takes a few days.`,
      };
    case "shipped":
      return {
        subject: `Order ${order.number} is on its way`,
        body: `${parcel} has shipped. The tracking link is on your order page.`,
      };
    case "delayed":
      return {
        subject: `Order ${order.number} is delayed`,
        body: `${parcel} is running late. We are watching it. You do not have to do anything.`,
      };
    case "delivered":
      return {
        subject: `Order ${order.number} was delivered`,
        body: `${parcel} was delivered. If something is wrong with it, answer this mail with a photo.`,
      };
    case "refund":
      return {
        subject: `Refund for order ${order.number}`,
        body: `We sent ${formatMoney(extra.amount ?? 0, order.currency)} back to the card you paid with. It can take up to ten days to show up.`,
      };
  }
}

export function sendMail(kind: MailKind, order: OrderRow, extra: MailExtra = {}): void {
  const { subject, body } = text(kind, order, extra);
  merchDb()
    .prepare(
      "INSERT INTO mails (key, order_id, recipient, subject, body, state, created_at) VALUES (?, ?, ?, ?, ?, ?, ?) ON CONFLICT DO NOTHING"
    )
    .run(
      `${kind}:${order.id}:${extra.key ?? ""}`,
      order.id,
      order.email,
      subject,
      `${body}\n\nYour order: ${orderLink(order.number)}`,
      merchMode() === "test" ? "sink" : "held",
      Date.now()
    );
}

export function listMails() {
  return merchDb()
    .prepare(
      "SELECT m.id, m.subject, m.body, m.state, m.created_at, m.order_id, o.number FROM mails m JOIN orders o ON o.id = m.order_id ORDER BY m.id DESC LIMIT 50"
    )
    .all() as Array<{
    id: number;
    subject: string;
    body: string;
    state: string;
    created_at: number;
    order_id: number;
    number: string;
  }>;
}

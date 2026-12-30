/**
 * Pawtropolis Tech -- web/src/lib/server/merch/worker.ts
 * WHAT: Runs the shop's jobs: send a package to its supplier, fetch a fee, tidy up.
 * WHY: An order is sent to a supplier once. When an answer is lost, the supplier
 *      is asked whether it has the order. It is never simply sent again.
 */
// SPDX-License-Identifier: LicenseRef-ANW-1.0

import { audit } from "./audit";
import { merchEnabled, merchMode } from "./config";
import { inTransaction, merchDb } from "./db";
import { stripeFee } from "./payments/stripe";
import {
  addressOf,
  addShipment,
  applyPaymentEvent,
  closeEndedSessions,
  getLines,
  getOrder,
  getPackage,
  getShipments,
  markSubmitted,
  setPackageState,
  submissionProblem,
  type PackageRow,
} from "./orders";
import { publishDue } from "./products";
import { enqueue, finishJob, parkJob, retryJob, takeJob, type Job } from "./queue";
import { purgeQuotes, type LineSnapshot } from "./quotes";
import { getSettings } from "./settings";
import { connectorFor } from "./suppliers";
import {
  SupplierError,
  type SupplierConnector,
  type SupplierContext,
  type SupplierOrder,
} from "./suppliers/types";
import { getSupplier } from "./catalog";

const MAX_TRIES = 5;

function connection(pack: PackageRow): { connector: SupplierConnector; context: SupplierContext } {
  const supplier = getSupplier(pack.supplier_id)!;
  return {
    connector: connectorFor(supplier.connector),
    context: { account: supplier.account, storeId: supplier.store_id },
  };
}

/** True when the shop may send orders to this supplier by itself, or on a press of the button. */
export function canSubmit(pack: PackageRow): boolean {
  const { connector } = connection(pack);
  // A test shop never sends anything to a real supplier, not even a draft.
  return connector.submitOrder !== undefined && (connector.sample || merchMode() === "live");
}

/** The operator approved this package. The job runs right away, in the background. */
export function approveSubmission(packageId: number, actor: string): void {
  const pack = getPackage(packageId);
  if (pack.state !== "ready") throw new Error("This package is not ready to be ordered");
  if (!canSubmit(pack))
    throw new Error(
      "This supplier takes no orders from the shop. Place the order there and enter its number"
    );
  const problem = submissionProblem(packageId);
  if (problem) throw new Error(problem);
  enqueue("submit_package", `submit:${packageId}`, { packageId });
  audit(actor, "package.approve", "package", packageId);
}

function takeOver(pack: PackageRow, order: SupplierOrder): void {
  inTransaction(() => {
    markSubmitted(pack.id, order.supplierOrderId);
    audit("system", "package.submitted", "package", pack.id, { by: "job" });
  });
}

async function submit(job: Job): Promise<void> {
  const payload = JSON.parse(job.payload) as { packageId: number; automatic?: boolean };
  const pack = getPackage(payload.packageId);
  if (pack.state !== "ready" && pack.state !== "submitting") return finishJob(job.id);
  const { connector, context } = connection(pack);
  const attention = (reason: string) =>
    inTransaction(() => {
      setPackageState(pack.id, "attention", "system", reason);
      parkJob(job.id, reason);
    });
  if (!canSubmit(pack) || !connector.submitOrder)
    return attention("This supplier takes no orders from the shop");

  // An earlier try may have reached the supplier. Ask before anything else, also when a person
  // set the package back to "ready" in the meantime.
  if (pack.state === "submitting" || (pack.submitted_at !== null && connector.getOrder)) {
    if (!connector.getOrder)
      return attention(
        "It is not clear whether the supplier got this order. Look there before you order again"
      );
    try {
      const known = await connector.getOrder(context, pack.external_ref);
      if (known) {
        takeOver(pack, known);
        return finishJob(job.id);
      }
    } catch (err) {
      return again(job, err, attention);
    }
  }
  // The switch was turned off while this one waited. It stays ready for a press of the button.
  if (payload.automatic && !getSettings().automaticOrders) {
    merchDb().prepare("UPDATE packages SET state = 'ready' WHERE id = ?").run(pack.id);
    return finishJob(job.id);
  }
  const problem = submissionProblem(pack.id);
  if (problem) return attention(problem);

  const order = getOrder(pack.order_id)!;
  const request = {
    externalRef: pack.external_ref,
    method: pack.method,
    address: addressOf(order),
    lines: getLines(order.id)
      .filter((line) => line.package_id === pack.id)
      .map((line) => {
        const item = JSON.parse(line.snapshot) as LineSnapshot;
        return {
          productId: item.sourceProductId,
          variantId: item.sourceVariantId,
          sku: item.sku,
          designRef: item.designRef,
          designRevision: item.designRevision,
          quantity: line.quantity,
        };
      }),
  };
  merchDb()
    .prepare(
      "UPDATE packages SET state = 'submitting', submitted_at = COALESCE(submitted_at, ?) WHERE id = ?"
    )
    .run(Date.now(), pack.id);
  try {
    takeOver(pack, await connector.submitOrder(context, request));
    finishJob(job.id);
  } catch (err) {
    // Refused for sure: the supplier has no order, so the package can wait in "ready" again.
    if (err instanceof SupplierError && (err.kind === "rate_limit" || err.kind === "auth")) {
      merchDb()
        .prepare("UPDATE packages SET state = 'ready', submitted_at = ? WHERE id = ?")
        .run(pack.submitted_at, pack.id);
    }
    await again(job, err, attention);
  }
}

async function again(job: Job, err: unknown, attention: (reason: string) => void): Promise<void> {
  const known =
    err instanceof SupplierError
      ? err
      : new SupplierError("unknown_result", "The supplier's answer could not be read");
  const repeat =
    known.kind === "temporary" || known.kind === "rate_limit" || known.kind === "unknown_result";
  if (!repeat || job.attempts >= MAX_TRIES) return attention(known.message);
  retryJob(
    job.id,
    known.message,
    Date.now() + (known.retryAfterMs ?? 30_000 * 2 ** (job.attempts - 1))
  );
}

async function fetchFee(job: Job): Promise<void> {
  const { orderId, paymentRef, currency } = JSON.parse(job.payload) as {
    orderId: number;
    paymentRef: string;
    currency: string;
  };
  try {
    const fee = await stripeFee(paymentRef, currency);
    if (fee !== null) {
      applyPaymentEvent({
        type: "fee",
        provider: "stripe",
        eventId: `fee_${paymentRef}`,
        at: Date.now(),
        paymentRef,
        fee,
      });
      return finishJob(job.id);
    }
  } catch {
    // Asked again below.
  }
  if (job.attempts >= 8)
    return parkJob(job.id, `The payment fee of order ${orderId} is still an estimate`);
  retryJob(job.id, "The fee is not known yet", Date.now() + 5 * 60_000 * job.attempts);
}

/** Reads the supplier's view of a package: production, tracking, cancellation. */
export async function refreshPackage(packageId: number, actor: string): Promise<string> {
  const pack = getPackage(packageId);
  const { connector, context } = connection(pack);
  if (!connector.getOrder)
    throw new Error("This supplier cannot be asked. Look the order up there");
  const found = await connector.getOrder(context, pack.external_ref);
  if (!found) return "The supplier does not know this order";
  if (!pack.supplier_order_id) takeOver(pack, found);
  const state = getPackage(packageId).state;
  if (found.state === "in_production" && state === "submitted")
    setPackageState(packageId, "in_production", actor);
  if (found.state === "cancelled" && state !== "cancelled")
    setPackageState(packageId, "attention", actor, "The supplier cancelled this order");
  const known = getShipments(pack.order_id).map((row) => row.tracking_number);
  for (const parcel of found.shipments) {
    if (!known.includes(parcel.number))
      addShipment(packageId, { ...parcel, coversAll: found.state === "shipped" }, actor);
  }
  return `The supplier says: ${found.state.replace("_", " ")}`;
}

/** Stops production. It gives the customer no money: that is a refund, a separate step. */
export async function cancelPackage(packageId: number, actor: string): Promise<string> {
  let pack = getPackage(packageId);
  const { connector, context } = connection(pack);
  // Sent, but the answer was lost: the supplier may be making it.
  if (!pack.supplier_order_id && pack.submitted_at !== null && connector.getOrder) {
    const found = await connector.getOrder(context, pack.external_ref);
    if (found) takeOver(pack, found);
    pack = getPackage(packageId);
  }
  if (pack.supplier_order_id && connector.cancelOrder) {
    const answer = await connector.cancelOrder(context, pack.external_ref);
    if (!answer.cancelled) throw new Error(`The supplier did not cancel: ${answer.note}`);
  }
  setPackageState(packageId, "cancelled", actor);
  return pack.supplier_order_id && !connector.cancelOrder
    ? "Marked as cancelled. Make sure the supplier has cancelled it too"
    : "Cancelled";
}

export async function runJobs(limit = 20): Promise<number> {
  let done = 0;
  for (; done < limit; done++) {
    const job = takeJob();
    if (!job) break;
    if (job.kind === "submit_package") await submit(job);
    else await fetchFee(job);
  }
  return done;
}

export async function tick(): Promise<void> {
  publishDue();
  await closeEndedSessions();
  purgeQuotes();
  await runJobs();
}

let timer: NodeJS.Timeout | undefined;
let busy = false;

/** Called once at start. Two processes may both run it: the queue keeps them apart. */
export function startWorker(everyMs = 20_000): void {
  if (timer || !merchEnabled()) return;
  timer = setInterval(async () => {
    if (busy) return;
    busy = true;
    try {
      await tick();
    } catch (err) {
      console.error("[merch] worker:", err instanceof Error ? err.message : "unknown error");
    } finally {
      busy = false;
    }
  }, everyMs);
  timer.unref();
}

/**
 * Pawtropolis Tech -- web/src/lib/server/merch/form.ts
 * WHAT: Reads form fields and turns a refused change into a message on the page.
 * WHY: Every action of the workspace needs the same few checks.
 */
// SPDX-License-Identifier: LicenseRef-ANW-1.0

import { fail, isActionFailure, isHttpError, isRedirect, type ActionFailure } from "@sveltejs/kit";
import { parseAmount, parsePercent } from "$lib/shared/merch/money";

export interface Outcome {
  message: string;
  ok: boolean;
}

/** Our own errors are written for the operator. Anything else is a fault and goes to the log. */
export async function attempt<T extends object = object>(
  work: () => (T & { message?: string }) | string | Promise<(T & { message?: string }) | string>
): Promise<(T & Outcome) | ActionFailure<Outcome>> {
  try {
    const result = await work();
    if (typeof result === "string") return { message: result, ok: true } as T & Outcome;
    return { message: "Saved", ...result, ok: true } as T & Outcome;
  } catch (err) {
    if (isRedirect(err) || isHttpError(err) || isActionFailure(err)) throw err;
    if (err instanceof Error && !["SqliteError", "TypeError", "RangeError"].includes(err.name)) {
      return fail(400, { message: err.message, ok: false });
    }
    throw err;
  }
}

export function text(form: FormData, name: string, max = 5000): string {
  const value = form.get(name);
  return typeof value === "string" ? value.trim().slice(0, max) : "";
}

export function id(form: FormData | URLSearchParams, name: string): number {
  const value = Number(form.get(name));
  if (!Number.isSafeInteger(value) || value <= 0)
    throw new Error("The form is incomplete. Reload the page.");
  return value;
}

export function ids(form: FormData, name: string): number[] {
  return form
    .getAll(name)
    .map(Number)
    .filter((value) => Number.isSafeInteger(value) && value > 0);
}

export function flag(form: FormData, name: string): boolean {
  return form.has(name);
}

export function amount(form: FormData, name: string, label: string, currency = "USD"): number {
  const value = parseAmount(text(form, name), currency);
  if (value === null || value < 0) throw new Error(`${label}: write an amount like 12.50`);
  return value;
}

export function optionalAmount(
  form: FormData,
  name: string,
  label: string,
  currency = "USD"
): number | null {
  return text(form, name) === "" ? null : amount(form, name, label, currency);
}

export function percent(form: FormData, name: string, label: string): number {
  const value = parsePercent(text(form, name));
  if (value === null || value < 0 || value > 1_000_000)
    throw new Error(`${label}: write a percentage like 2.9`);
  return value;
}

export function whole(form: FormData, name: string, label: string, max = 1_000_000): number {
  const value = text(form, name);
  if (!/^\d+$/.test(value) || Number(value) > max)
    throw new Error(`${label}: write a whole number`);
  return Number(value);
}

export function countryCode(form: FormData, name = "country"): string {
  const value = text(form, name).toUpperCase();
  if (!/^[A-Z]{2}$/.test(value)) throw new Error("Use the two-letter country code, like CA");
  return value;
}

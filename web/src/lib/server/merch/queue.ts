/**
 * Pawtropolis Tech -- web/src/lib/server/merch/queue.ts
 * WHAT: The list of jobs in the database: add one, take one, finish one.
 * WHY: A job is taken in one statement, so two processes never run the same one.
 *      Its key keeps a second copy out.
 */
// SPDX-License-Identifier: LicenseRef-ANW-1.0

import { merchDb } from "./db";

export type JobKind = "submit_package" | "fetch_fee";

export interface Job {
  id: number;
  kind: JobKind;
  key: string;
  payload: string;
  state: "queued" | "running" | "done" | "review";
  attempts: number;
  run_at: number;
  last_error: string | null;
  created_at: number;
}

const LEASE_MS = 2 * 60_000;

export function enqueue(kind: JobKind, key: string, payload: object, delayMs = 0): void {
  const now = Date.now();
  merchDb()
    .prepare(
      `INSERT INTO jobs (kind, key, payload, state, run_at, created_at) VALUES (?, ?, ?, 'queued', ?, ?)
       ON CONFLICT (key) DO UPDATE SET state = 'queued', run_at = excluded.run_at, attempts = 0, last_error = NULL,
         payload = excluded.payload WHERE jobs.state IN ('done','review','queued')`
    )
    .run(kind, key, JSON.stringify(payload), now + delayMs, now);
}

/** A job whose worker died is taken again after its lease. `attempts` tells that it ran before. */
export function takeJob(now = Date.now()): Job | null {
  return (
    (merchDb()
      .prepare(
        `UPDATE jobs SET state = 'running', attempts = attempts + 1, locked_until = @until
         WHERE id = (SELECT id FROM jobs WHERE (state = 'queued' AND run_at <= @now) OR (state = 'running' AND locked_until < @now)
           ORDER BY run_at LIMIT 1) RETURNING *`
      )
      .get({ now, until: now + LEASE_MS }) as Job | undefined) ?? null
  );
}

export function finishJob(id: number): void {
  merchDb()
    .prepare(
      "UPDATE jobs SET state = 'done', locked_until = NULL, last_error = NULL, finished_at = ? WHERE id = ?"
    )
    .run(Date.now(), id);
}

export function retryJob(id: number, error: string, at: number): void {
  merchDb()
    .prepare(
      "UPDATE jobs SET state = 'queued', locked_until = NULL, last_error = ?, run_at = ? WHERE id = ?"
    )
    .run(error, at, id);
}

/** Stops the job until a person decides. */
export function parkJob(id: number, error: string): void {
  merchDb()
    .prepare("UPDATE jobs SET state = 'review', locked_until = NULL, last_error = ? WHERE id = ?")
    .run(error, id);
}

export function openJobs(): Job[] {
  return merchDb()
    .prepare("SELECT * FROM jobs WHERE state <> 'done' ORDER BY id DESC LIMIT 100")
    .all() as Job[];
}

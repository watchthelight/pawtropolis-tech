// SPDX-License-Identifier: LicenseRef-ANW-1.0
/**
 * Pawtropolis Tech -- tests/features/opsHealthAutoResolve.test.ts
 * WHAT: resolveRecoveredAlert against the per-worker test database.
 * WHY: An alert whose check passes again must leave the active list without a human.
 */

import { beforeEach, describe, expect, it } from "vitest";
import { db } from "../../src/db/db.js";
import { resolveRecoveredAlert } from "../../src/features/opsHealth.js";

function insertAlert(alertType: string, resolvedAt: number | null = null): number {
  return Number(
    db
      .prepare(
        `INSERT INTO health_alerts (alert_type, severity, triggered_at, last_seen_at, resolved_at)
         VALUES (?, 'critical', 1, 1, ?)`
      )
      .run(alertType, resolvedAt).lastInsertRowid
  );
}

function row(id: number) {
  return db.prepare("SELECT resolved_by, resolved_at FROM health_alerts WHERE id = ?").get(id) as {
    resolved_by: string | null;
    resolved_at: number | null;
  };
}

describe("resolveRecoveredAlert", () => {
  beforeEach(() => {
    db.prepare("DELETE FROM health_alerts").run();
  });

  it("resolves the open alert of that type as system", () => {
    const id = insertAlert("db_integrity_fail");
    expect(resolveRecoveredAlert("db_integrity_fail")).toBe(1);
    expect(row(id).resolved_by).toBe("system");
    expect(row(id).resolved_at).toBeGreaterThan(0);
  });

  it("leaves other types and already resolved alerts alone", () => {
    const other = insertAlert("ws_ping_high");
    const done = insertAlert("db_integrity_fail", 5);
    expect(resolveRecoveredAlert("db_integrity_fail")).toBe(0);
    expect(row(other).resolved_at).toBeNull();
    expect(row(done).resolved_at).toBe(5);
  });
});

/**
 * Pawtropolis Tech -- web/src/lib/server/merch/audit.ts
 * WHAT: Writes and reads the log of changes in the merch workspace.
 * WHY: Who changed a price or sent money back has to be answerable later. The
 *      detail names fields and numbers, never a customer.
 */
// SPDX-License-Identifier: LicenseRef-ANW-1.0

import { merchDb } from "./db";

export interface AuditRow {
  id: number;
  at: number;
  actor: string;
  action: string;
  entity: string;
  entity_id: string;
  detail: string;
}

export function audit(
  actor: string,
  action: string,
  entity: string,
  entityId: string | number,
  detail: Record<string, unknown> = {}
): void {
  merchDb()
    .prepare(
      "INSERT INTO audit_log (at, actor, action, entity, entity_id, detail) VALUES (?, ?, ?, ?, ?, ?)"
    )
    .run(Date.now(), actor, action, entity, String(entityId), JSON.stringify(detail));
}

export function recentAudit(limit = 100): AuditRow[] {
  return merchDb()
    .prepare("SELECT * FROM audit_log ORDER BY id DESC LIMIT ?")
    .all(limit) as AuditRow[];
}

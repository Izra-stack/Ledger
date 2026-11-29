import type { Pool, PoolClient } from "pg";

export async function logAudit(
  db: Pool | PoolClient,
  entry: {
    actorId: string | null;
    actorName: string;
    action: string;
    entityType: string;
    entityId?: string | null;
    entityLabel: string;
    metadata?: Record<string, unknown>;
  },
) {
  await db.query(
    `INSERT INTO audit_logs (actor_id, actor_name, action, entity_type, entity_id, entity_label, metadata)
     VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb)`,
    [
      entry.actorId,
      entry.actorName,
      entry.action,
      entry.entityType,
      entry.entityId ?? null,
      entry.entityLabel,
      JSON.stringify(entry.metadata ?? {}),
    ],
  );
}

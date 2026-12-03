-- A rejected request should release its record for a new deletion request.
-- Keep the guard for requests that are pending or already approved.
DROP INDEX IF EXISTS idx_deletion_requests_unique_entity;

CREATE UNIQUE INDEX idx_deletion_requests_unique_entity
  ON deletion_requests (entity_type, entity_id)
  WHERE status IN ('pending', 'approved');

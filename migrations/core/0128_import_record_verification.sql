ALTER TABLE ik_door_plans ADD COLUMN record_revision INTEGER NOT NULL DEFAULT 0;

ALTER TABLE ik_door_plans ADD COLUMN record_verified INTEGER;

ALTER TABLE ik_door_plans ADD COLUMN record_verified_for TEXT;

ALTER TABLE ik_door_plans ADD COLUMN record_kit_namespace TEXT;

ALTER TABLE ik_door_plans ADD COLUMN record_total INTEGER;

ALTER TABLE ik_door_plans ADD COLUMN record_mixed INTEGER;

ALTER TABLE ik_door_plans ADD COLUMN chain_verified INTEGER;

ALTER TABLE ik_door_namespaces ADD COLUMN chain_revision INTEGER NOT NULL DEFAULT 0;

ALTER TABLE ik_door_namespaces ADD COLUMN live_revision INTEGER NOT NULL DEFAULT 0;

ALTER TABLE ik_door_namespaces ADD COLUMN live_verified INTEGER;

CREATE INDEX ik_seal_target_records ON ik_door_records(plan_id,record_key)
   WHERE CASE WHEN json_valid(body) THEN json_array_length(body,'$.targets')>0 END;

CREATE TRIGGER ik_seal_ik_door_plan_chunks_insert AFTER INSERT ON ik_door_plan_chunks
      BEGIN UPDATE ik_door_plans SET record_revision=record_revision+1 WHERE id IN (NEW.plan_id); END;

CREATE TRIGGER ik_seal_ik_door_plan_chunks_delete AFTER DELETE ON ik_door_plan_chunks
      BEGIN UPDATE ik_door_plans SET record_revision=record_revision+1 WHERE id IN (OLD.plan_id); END;

CREATE TRIGGER ik_seal_ik_door_plan_chunks_update AFTER UPDATE ON ik_door_plan_chunks
      BEGIN UPDATE ik_door_plans SET record_revision=record_revision+1 WHERE id IN (NEW.plan_id,OLD.plan_id); END;

CREATE TRIGGER ik_seal_ik_door_records_insert AFTER INSERT ON ik_door_records
      BEGIN UPDATE ik_door_plans SET record_revision=record_revision+1 WHERE id IN (NEW.plan_id); END;

CREATE TRIGGER ik_seal_ik_door_records_delete AFTER DELETE ON ik_door_records
      BEGIN UPDATE ik_door_plans SET record_revision=record_revision+1 WHERE id IN (OLD.plan_id); END;

CREATE TRIGGER ik_seal_ik_door_records_update AFTER UPDATE ON ik_door_records
      BEGIN UPDATE ik_door_plans SET record_revision=record_revision+1 WHERE id IN (NEW.plan_id,OLD.plan_id); END;

CREATE TRIGGER ik_seal_plan_update AFTER UPDATE OF id,installation_id,namespace,bundle_sha256,fingerprint,previous_id,
    snapshot_hash,complete,record_delta,record_count,record_source_count,record_mapping,record_order,
    record_total,record_mixed,record_kit_namespace ON ik_door_plans
    BEGIN UPDATE ik_door_plans SET record_revision=record_revision+1 WHERE id=NEW.id; END;

CREATE TRIGGER ik_seal_chain_revision AFTER UPDATE OF record_revision,record_verified_for ON ik_door_plans
    WHEN OLD.record_revision IS NOT NEW.record_revision OR OLD.record_verified_for IS NOT NEW.record_verified_for
    BEGIN UPDATE ik_door_namespaces SET chain_revision=chain_revision+1
    WHERE installation_id=NEW.installation_id AND namespace=NEW.namespace; END;

CREATE TRIGGER ik_seal_chain_delete AFTER DELETE ON ik_door_plans
    BEGIN UPDATE ik_door_namespaces SET chain_revision=chain_revision+1
    WHERE installation_id=OLD.installation_id AND namespace=OLD.namespace; END;

CREATE TRIGGER ik_seal_chain_scope AFTER UPDATE OF installation_id,namespace ON ik_door_plans
    BEGIN UPDATE ik_door_namespaces SET chain_revision=chain_revision+1
    WHERE installation_id=OLD.installation_id AND namespace=OLD.namespace; END;

CREATE TRIGGER ik_seal_live_insert AFTER INSERT ON ik_door_live_records
    BEGIN UPDATE ik_door_namespaces SET live_revision=live_revision+1 WHERE (installation_id,namespace) IN
      ((NEW.installation_id,NEW.namespace)); END;

CREATE TRIGGER ik_seal_live_delete AFTER DELETE ON ik_door_live_records
    BEGIN UPDATE ik_door_namespaces SET live_revision=live_revision+1 WHERE (installation_id,namespace) IN
      ((OLD.installation_id,OLD.namespace)); END;

CREATE TRIGGER ik_seal_live_update AFTER UPDATE ON ik_door_live_records
    BEGIN UPDATE ik_door_namespaces SET live_revision=live_revision+1 WHERE (installation_id,namespace) IN
      ((NEW.installation_id,NEW.namespace),(OLD.installation_id,OLD.namespace)); END;

CREATE TRIGGER ik_seal_heads AFTER UPDATE OF head_id,record_head ON ik_door_namespaces
    WHEN OLD.head_id IS NOT NEW.head_id OR OLD.record_head IS NOT NEW.record_head
    BEGIN UPDATE ik_door_namespaces SET live_revision=live_revision+1 WHERE installation_id=NEW.installation_id AND namespace=NEW.namespace; END;

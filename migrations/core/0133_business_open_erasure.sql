-- As in 0028, freeze new and in-flight admissions while ownership changes.
-- Deleting the old owner's grants remains part of the guarded role swap.
CREATE TRIGGER spool_owner_erasure_business_opens_insert BEFORE INSERT ON oa_business_opens
WHEN EXISTS(SELECT 1 FROM rer_erasure_operations WHERE entity='installation-owner' AND phase<>'complete') AND NOT EXISTS(SELECT 1 FROM rer_erasure_guard)
BEGIN SELECT RAISE(ABORT,'owner_erasure_in_progress'); END;
CREATE TRIGGER spool_owner_erasure_business_opens_update BEFORE UPDATE ON oa_business_opens
WHEN EXISTS(SELECT 1 FROM rer_erasure_operations WHERE entity='installation-owner' AND phase<>'complete') AND NOT EXISTS(SELECT 1 FROM rer_erasure_guard)
BEGIN SELECT RAISE(ABORT,'owner_erasure_in_progress'); END;

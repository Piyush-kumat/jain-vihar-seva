-- Separate Sadhvi Ji details from Sadhu Ji details on vihars.
ALTER TABLE vihars ADD COLUMN sadhvi_name TEXT NOT NULL DEFAULT '';
ALTER TABLE vihars ADD COLUMN sadhvi_count INTEGER CHECK (sadhvi_count IS NULL OR (sadhvi_count >= 1 AND sadhvi_count <= 500));
UPDATE app_revision SET version=version+1 WHERE id=1;

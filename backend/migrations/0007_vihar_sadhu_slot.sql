-- Add Sadhu/Sadhvi name, Sadhu/Sadhvi count, and start session slot (morning/afternoon/evening) to vihars.
ALTER TABLE vihars ADD COLUMN sadhu_name TEXT NOT NULL DEFAULT '';
ALTER TABLE vihars ADD COLUMN sadhu_count INTEGER CHECK (sadhu_count IS NULL OR (sadhu_count >= 1 AND sadhu_count <= 500));
ALTER TABLE vihars ADD COLUMN start_slot TEXT NOT NULL DEFAULT '' CHECK (start_slot IN ('', 'morning', 'afternoon', 'evening'));
UPDATE app_revision SET version=version+1 WHERE id=1;

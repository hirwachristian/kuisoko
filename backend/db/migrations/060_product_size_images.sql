-- Same idea as the existing color_images column, but keyed by size instead of color - lets the
-- admin assign a representative photo per size too, not just per color.
ALTER TABLE products ADD COLUMN size_images JSONB NOT NULL DEFAULT '{}'::jsonb;

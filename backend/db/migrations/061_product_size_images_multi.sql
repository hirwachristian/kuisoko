-- size_images now maps a size to a LIST of photos (a size can be checked on more than one photo,
-- not just a photo having more than one size) instead of a single photo string. Upgrades any
-- already-saved data from {"40": "url"} to {"40": ["url"]} - a no-op for a value that's already an
-- array, so this is safe to run whether or not anything has actually used the feature yet.
UPDATE products
SET size_images = (
  SELECT jsonb_object_agg(
    key,
    CASE WHEN jsonb_typeof(value) = 'array' THEN value ELSE jsonb_build_array(value) END
  )
  FROM jsonb_each(size_images)
)
WHERE size_images != '{}'::jsonb;

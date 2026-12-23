ALTER TABLE "user" ADD COLUMN IF NOT EXISTS "slug" text;
--> statement-breakpoint
ALTER TABLE "boards" ADD COLUMN IF NOT EXISTS "slug" text;
--> statement-breakpoint
WITH ranked AS (
  SELECT
    id,
    trim(both '-' from regexp_replace(lower(name), '[^a-z0-9]+', '-', 'g')) AS base,
    row_number() OVER (
      PARTITION BY trim(both '-' from regexp_replace(lower(name), '[^a-z0-9]+', '-', 'g'))
      ORDER BY created_at, id
    ) AS rn
  FROM "user"
  WHERE slug IS NULL
)
UPDATE "user" u
SET slug = CASE
  WHEN r.rn = 1 THEN left(COALESCE(NULLIF(r.base, ''), 'user'), 64)
  ELSE left(COALESCE(NULLIF(r.base, ''), 'user'), 64 - length(r.rn::text) - 1) || '-' || r.rn
END
FROM ranked r
WHERE u.id = r.id;
--> statement-breakpoint
WITH ranked AS (
  SELECT
    id,
    trim(both '-' from regexp_replace(lower(title), '[^a-z0-9]+', '-', 'g')) AS base,
    row_number() OVER (
      PARTITION BY created_by, trim(both '-' from regexp_replace(lower(title), '[^a-z0-9]+', '-', 'g'))
      ORDER BY created_at, id
    ) AS rn
  FROM boards
  WHERE slug IS NULL
)
UPDATE boards b
SET slug = CASE
  WHEN r.rn = 1 THEN left(COALESCE(NULLIF(r.base, ''), 'board'), 64)
  ELSE left(COALESCE(NULLIF(r.base, ''), 'board'), 64 - length(r.rn::text) - 1) || '-' || r.rn
END
FROM ranked r
WHERE b.id = r.id;
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "user_slug_unique" ON "user" ("slug") WHERE "slug" IS NOT NULL;
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "boards_owner_slug_unique" ON "boards" ("created_by", "slug") WHERE "slug" IS NOT NULL;

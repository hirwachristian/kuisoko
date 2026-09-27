-- Sign in with Google: a Google-only account has no password to hash, and password_hash has been
-- NOT NULL since the very first migration - relax it so those accounts can exist without a dummy
-- hash. google_id is the stable Google account identifier ("sub" claim) a returning sign-in is
-- matched against; unique so two accounts can never claim the same Google identity.
ALTER TABLE users ALTER COLUMN password_hash DROP NOT NULL;
ALTER TABLE users ADD COLUMN google_id TEXT UNIQUE;

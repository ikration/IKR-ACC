-- names used for a partner in the old workbooks ("By Whom" column), matched case-insensitively
ALTER TABLE partners ADD COLUMN IF NOT EXISTS aliases TEXT[] NOT NULL DEFAULT '{}';
ALTER TABLE accounts ADD COLUMN IF NOT EXISTS aliases TEXT[] NOT NULL DEFAULT '{}';

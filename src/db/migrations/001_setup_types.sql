CREATE EXTENSION IF NOT EXISTS "pgcrypto";

DO $$ BEGIN
    CREATE TYPE channel AS ENUM ('email', 'webhook');
EXCEPTION
    WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
    CREATE TYPE status AS ENUM ('pending', 'processing', 'completed', 'failed', 'dead');
EXCEPTION
    WHEN duplicate_object THEN null;
END $$;
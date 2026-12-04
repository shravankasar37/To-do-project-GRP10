BEGIN;
ALTER TABLE notifications ADD COLUMN IF NOT EXISTS title varchar(120) NOT NULL DEFAULT '';
ALTER TABLE notifications ADD COLUMN IF NOT EXISTS audience_label text;

ALTER TABLE tasks ADD COLUMN IF NOT EXISTS estimated_minutes INTEGER;
DO $$ BEGIN
    ALTER TABLE tasks ADD CONSTRAINT tasks_estimated_minutes_check
        CHECK (estimated_minutes BETWEEN 1 AND 10080);
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

CREATE TABLE IF NOT EXISTS ai_runs (
    id         INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    user_id    INTEGER     REFERENCES users (id) ON DELETE SET NULL,
    feature    VARCHAR(40) NOT NULL,
    provider   VARCHAR(10) NOT NULL CHECK (provider IN ('gemini', 'groq')),
    model      VARCHAR(80),
    elapsed_ms INTEGER     NOT NULL,
    ok         BOOLEAN     NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS ai_runs_feature_provider_idx ON ai_runs (feature, provider);
COMMIT;

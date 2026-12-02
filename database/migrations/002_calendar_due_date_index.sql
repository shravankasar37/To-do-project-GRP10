-- Calendar view: speeds up "my tasks between two dates". Safe to run more than once; keeps all data.
CREATE INDEX IF NOT EXISTS tasks_user_id_due_date_idx ON tasks (user_id, due_date);

-- =====================================================================
-- To-Do App (GRP 10) — sample data for LOCAL TESTING ONLY
-- Run after schema.sql:
--   psql -U postgres -d todo_app -f database/seed.sql
--
-- Test logins (local only, never use these on a real server):
--   admin@todo.test  / Admin@123   (role: admin)
--   riya@todo.test   / User@123    (role: user)
--   aman@todo.test   / User@123    (role: user)
--
-- Passwords are hashed with bcrypt by PostgreSQL's pgcrypto extension,
-- so the backend can check them with bcrypt / bcryptjs compare().
-- =====================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

TRUNCATE tasks, users RESTART IDENTITY CASCADE;

INSERT INTO users (name, email, password_hash, role) VALUES
    ('Admin',       'admin@todo.test', crypt('Admin@123', gen_salt('bf', 10)), 'admin'),
    ('Riya Sharma', 'riya@todo.test',  crypt('User@123',  gen_salt('bf', 10)), 'user'),
    ('Aman Patil',  'aman@todo.test',  crypt('User@123',  gen_salt('bf', 10)), 'user');

INSERT INTO tasks (user_id, title, description, status, priority, due_date, completed_at)
SELECT u.id, v.title, v.description, v.status, v.priority, v.due_date,
       CASE WHEN v.status = 'completed' THEN NOW() END
FROM (VALUES
    ('riya@todo.test', 'Finish Angular basics video', 'Phase 1 of the roadmap',        'completed', 'high',   CURRENT_DATE - 1),
    ('riya@todo.test', 'Buy groceries',               'Milk, bread, vegetables',       'pending',   'medium', CURRENT_DATE + 1),
    ('riya@todo.test', 'Prepare test cases',          'Login and Add Task screens',    'pending',   'high',   CURRENT_DATE + 2),
    ('aman@todo.test', 'Revise SQL JOINs',            NULL,                            'pending',   'low',    CURRENT_DATE + 3),
    ('aman@todo.test', 'Submit internship log',       'Update T-002 in the task sheet', 'completed', 'medium', CURRENT_DATE)
) AS v(email, title, description, status, priority, due_date)
JOIN users u ON u.email = v.email;

-- ---------------------------------------------------------------------
-- Calendar view test tasks (all for riya@todo.test unless noted).
-- Dates are worked out from the current month, so the tests still make
-- sense whenever this file is run:
--   m  = 1st day of this month
--   m + 4 = the 5th, m + 9 = the 10th, and so on
-- ---------------------------------------------------------------------
INSERT INTO tasks (user_id, title, description, status, priority, due_date, completed_at)
SELECT u.id, v.title, v.description, v.status, v.priority, v.due_date,
       CASE WHEN v.status = 'completed' THEN NOW() END
FROM (SELECT DATE_TRUNC('month', CURRENT_DATE)::date AS m) AS d
CROSS JOIN LATERAL (VALUES
    -- Example from the guide: tasks on the 5th, 10th and 18th
    ('riya@todo.test', 'Team meeting',                'Calendar test: 5th of the month',     'pending',   'medium', d.m + 4),
    ('riya@todo.test', 'Drag me to the 12th',         'Calendar test: reschedule by drag',   'pending',   'high',   d.m + 9),
    ('riya@todo.test', 'Library book return',         'Calendar test: 18th of the month',    'pending',   'low',    d.m + 17),
    -- Busy day: 5 tasks on the 15th, to test "+ more"
    ('riya@todo.test', 'Busy day task 1',             'Calendar test: + more',               'pending',   'high',   d.m + 14),
    ('riya@todo.test', 'Busy day task 2',             'Calendar test: + more',               'pending',   'medium', d.m + 14),
    ('riya@todo.test', 'Busy day task 3',             'Calendar test: + more',               'pending',   'low',    d.m + 14),
    ('riya@todo.test', 'Busy day task 4',             'Calendar test: + more',               'completed', 'medium', d.m + 14),
    ('riya@todo.test', 'Busy day task 5',             'Calendar test: + more',               'pending',   'low',    d.m + 14),
    -- Month edges: time zone shift and Previous / Next month
    ('riya@todo.test', 'Last day of previous month',  'Calendar test: month edge',           'completed', 'low',    d.m - 1),
    ('riya@todo.test', 'Last day of this month',      'Calendar test: must not move a day',  'pending',   'high',   (d.m + INTERVAL '1 month - 1 day')::date),
    ('riya@todo.test', 'First day of next month',     'Calendar test: Next month button',    'pending',   'medium', (d.m + INTERVAL '1 month')::date),
    -- No due date: must NOT appear on the calendar
    ('riya@todo.test', 'Someday idea (no due date)',  'Calendar test: not on the calendar',  'pending',   'low',    NULL::date),
    -- Another user's task on the same day: must NOT appear in Riya's calendar
    ('aman@todo.test', 'Aman''s task on the 5th',     'Calendar test: other user',           'pending',   'high',   d.m + 4)
) AS v(email, title, description, status, priority, due_date)
JOIN users u ON u.email = v.email;

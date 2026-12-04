import { pool } from '../db.js';

const COLUMNS = 'id, user_id, title, description, status, priority, due_date, recurrence, estimated_minutes, completed_at, created_at, updated_at';

const taskFields = {
  title: { type: 'string', minLength: 1, maxLength: 200 },
  description: { type: ['string', 'null'] },
  status: { type: 'string', enum: ['pending', 'completed'] },
  priority: { type: 'string', enum: ['low', 'medium', 'high'] },
  estimated_minutes: { type: ['integer', 'null'], minimum: 1, maximum: 10080 },
  recurrence: { enum: [null, 'daily', 'weekly', 'monthly'] },
  due_date: { anyOf: [{ type: 'string', format: 'date' }, { type: 'null' }] }
};

const idParam = { type: 'object', properties: { id: { type: 'integer' } } };

// Finds a task the logged-in user is allowed to change (their own, or any task for an admin).
async function findAllowedTask(request, client) {
  const { rows } = await (client ?? pool).query(`SELECT ${COLUMNS} FROM tasks WHERE id = $1 ${client ? 'FOR UPDATE' : ''}`, [request.params.id]);
  const task = rows[0];
  if (!task) return null;
  if (task.user_id !== request.user.id && request.user.role !== 'admin') return null;
  return task;
}
// True only for a real calendar date written as YYYY-MM-DD (rejects 2026-02-30).
function isRealDate(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(value + 'T00:00:00Z');
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

const MAX_RANGE_DAYS = 366;
export default async function taskRoutes(app) {
  app.addHook('onRequest', app.authenticate); // every task route needs a valid token

  // GET /api/tasks -> all of the user's tasks (unchanged, the dashboard uses this)
  // GET /api/tasks?from=2026-12-01&to=2026-12-31 -> only tasks due in that range (calendar)
  app.get('/', async (request, reply) => {
    const { from, to } = request.query;

    if (from === undefined && to === undefined) {
      const { rows } = await pool.query(
        `SELECT ${COLUMNS} FROM tasks WHERE user_id = $1 ORDER BY created_at DESC`,
        [request.user.id]
      );
      return rows;
    }

    if (!from || !to) return reply.code(400).send({ message: 'Send both from and to dates.' });
    if (!isRealDate(from) || !isRealDate(to)) {
      return reply.code(400).send({ message: 'Dates must be real dates in YYYY-MM-DD format.' });
    }
    if (from > to) return reply.code(400).send({ message: 'The from date cannot be later than the to date.' });
    if ((Date.parse(to) - Date.parse(from)) / 86400000 > MAX_RANGE_DAYS) {
      return reply.code(400).send({ message: 'The date range cannot be longer than ' + MAX_RANGE_DAYS + ' days.' });
    }

    const { rows } = await pool.query(
      `SELECT ${COLUMNS} FROM tasks
       WHERE user_id = $1 AND due_date >= $2 AND due_date <= $3
       ORDER BY due_date ASC, created_at ASC`,
      [request.user.id, from, to]
    );
    return rows;
  });

  // POST /api/tasks { title, description, priority, status, due_date }
  app.post('/', {
    schema: { body: { type: 'object', required: ['title'], properties: taskFields } }
  }, async (request, reply) => {
    const { title, description = null, status = 'pending', priority = 'medium', due_date = null } = request.body;
    if (!title.trim()) return reply.code(400).send({ message: 'Title is required.' });
    const repeat = request.body.recurrence ?? null;
    if (repeat && !due_date) return reply.code(400).send({message: 'Choose a due date for a recurring task.'});
    const { rows } = await pool.query(
      `INSERT INTO tasks (user_id, title, description, status, priority, due_date, completed_at, recurrence, estimated_minutes)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) RETURNING ${COLUMNS}`,
      [request.user.id, title.trim(), description, status, priority, due_date,
        status === 'completed' ? new Date() : null, repeat, request.body.estimated_minutes ?? null]
    );
    return reply.code(201).send(rows[0]);
  });

  // PUT (all fields) and PATCH (only changed fields, e.g. { "status": "completed" })
  const update = async (request, reply) => {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const task = await findAllowedTask(request, client);
      if (!task) {
        await client.query('ROLLBACK');
        return reply.code(404).send({ message: 'Task not found.' });
      }
      const next = { ...task, ...request.body };
      if (!next.title || !next.title.trim()) {
        await client.query('ROLLBACK');
        return reply.code(400).send({ message: 'Title is required.' });
      }
      if (next.recurrence && !next.due_date) {
        await client.query('ROLLBACK');
        return reply.code(400).send({message: 'Choose a due date for a recurring task.'});
      }
      const completedAt = next.status === 'completed' ? (task.completed_at || new Date()) : null;
      const { rows } = await client.query(
        `UPDATE tasks SET title = $1, description = $2, status = $3, priority = $4, due_date = $5, completed_at = $6, recurrence = $8, estimated_minutes = $9
         WHERE id = $7 RETURNING ${COLUMNS}`,
        [next.title.trim(), next.description, next.status, next.priority, next.due_date, completedAt, task.id, next.recurrence, next.estimated_minutes]
      );
      await client.query('COMMIT');
      return rows[0];
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally { client.release(); }
  };

  app.put('/:id', { schema: { params: idParam, body: { type: 'object', required: ['title'], properties: taskFields } } }, update);
  app.patch('/:id', { schema: { params: idParam, body: { type: 'object', minProperties: 1, properties: taskFields } } }, update);

  app.get('/:id/history', {schema: {params: idParam}}, async (request, reply) => {
    const task = await findAllowedTask(request);
    if (!task) return reply.code(404).send({message:'Task not found.'});
    const {rows} = await pool.query('SELECT event, due_date, previous_due, occurred_at FROM task_activity WHERE task_id=$1 ORDER BY occurred_at DESC,id DESC',[task.id]);
    return rows;
  });

  // DELETE /api/tasks/:id
  app.delete('/:id', { schema: { params: idParam } }, async (request, reply) => {
    const task = await findAllowedTask(request);
    if (!task) return reply.code(404).send({ message: 'Task not found.' });
    await pool.query('DELETE FROM tasks WHERE id = $1', [task.id]);
    return reply.code(204).send();
  });
}

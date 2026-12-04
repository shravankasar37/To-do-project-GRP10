import { pool } from '../db.js';

export default async function notificationRoutes(app) {
  app.addHook('onRequest', app.authenticate);

  app.get('/', async request => {
    const { rows } = await pool.query(
      `SELECT n.id, n.title, n.audience_label, n.created_at, n.message, r.read_at
       FROM notification_recipients r JOIN notifications n ON n.id = r.notification_id
       WHERE r.user_id = $1 ORDER BY n.id DESC`, [request.user.id]
    );
    return rows;
  });

  app.patch('/read', {
    schema: {
      body: {
        type: 'object', required: ['ids'],
        properties: { ids: { type: 'array', minItems: 1, items: { type: 'integer', minimum: 1 } } }
      }
    }
  }, async (request, reply) => {
    await pool.query(
      'UPDATE notification_recipients SET read_at = now() WHERE user_id = $1 AND read_at IS NULL AND notification_id = ANY($2::int[])',
      [request.user.id, request.body.ids]
    );
    return reply.code(204).send();
  });

  app.get('/sent', { preHandler: app.requireAdmin }, async () => {
    const {rows} = await pool.query(`SELECT n.id, n.title, n.audience_label, n.created_at, n.message, count(r.user_id)::int AS recipients,
      count(r.read_at)::int AS reads FROM notifications n LEFT JOIN notification_recipients r
      ON n.id = r.notification_id GROUP BY n.id ORDER BY n.id DESC`);
    return rows;
  });
  app.delete('/:id', { preHandler: app.requireAdmin, schema: {params: {type:'object', properties:{id:{type:'integer',minimum:1}}}} }, async (request, reply) => {
    await pool.query('DELETE FROM notifications WHERE id=$1',[request.params.id]);
    return reply.code(204).send();
  });
  app.get('/groups', { preHandler: app.requireAdmin }, async () => {
    const { rows } = await pool.query(
      "SELECT DISTINCT group_name FROM users WHERE is_active AND role = 'user' ORDER BY group_name"
    );
    return rows.map(row => row.group_name);
  });

  app.post('/', {
    preHandler: app.requireAdmin,
    schema: {
      body: {
        type: 'object', required: ['message'],
        properties: {
          message: { type: 'string', minLength: 1, maxLength: 500 },
          title: { type:'string', maxLength:120 },
          userId: { type: ['integer','null'], minimum: 1 },
          group: { type: 'string', pattern: '^(Personal|GRP [1-9][0-9]{0,3})$', nullable: true }
        }
      }
    }
  }, async (request, reply) => {
    const message = request.body.message.trim();
    if (!message) return reply.code(400).send({ message: 'Enter a notification message.' });
    const { rows: [result] } = await pool.query(
      `WITH recipients AS (
         SELECT id, name FROM users WHERE is_active AND role = 'user'
           AND ($2::text IS NULL OR group_name = $2) AND ($3::int IS NULL OR id = $3)
       ), notification AS (
         INSERT INTO notifications (message,title,audience_label)
         SELECT $1,$4,CASE WHEN $3::int IS NOT NULL THEN (SELECT name FROM recipients LIMIT 1)
                           ELSE COALESCE($2,'All users') END WHERE EXISTS (SELECT 1 FROM recipients)
         RETURNING id
       ), delivered AS (
         INSERT INTO notification_recipients (notification_id, user_id)
         SELECT notification.id, recipients.id FROM notification CROSS JOIN recipients
         RETURNING user_id
       )
       SELECT count(*)::int AS recipients FROM delivered`, [message, request.body.group ?? null, request.body.userId ?? null, request.body.title?.trim() ?? '']
    );
    if (!result.recipients) return reply.code(400).send({ message: 'No active users match this audience.' });
    return reply.code(201).send(result);
  });
}

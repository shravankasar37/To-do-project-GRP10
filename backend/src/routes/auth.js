import bcrypt from 'bcryptjs';
import { pool } from '../db.js';

const PROFILE = 'id, name, email, role, group_name';
const groupField = { type: 'string', pattern: '^(Personal|[Gg][Rr][Pp] +[1-9][0-9]{0,3})$', maxLength: 32 };
function normalizeGroup(group) {
  return group === 'Personal' ? group : 'GRP ' + group.split(/ +/).at(-1);
}

export default async function authRoutes(app) {
  // POST /api/auth/register { name, email, password }
  app.post('/register', {
    schema: {
      body: {
        type: 'object',
        required: ['name', 'email', 'password'],
        properties: {
          name: { type: 'string', minLength: 1, maxLength: 100 },
          email: { type: 'string', format: 'email', maxLength: 255 },
          password: { type: 'string', minLength: 6, maxLength: 72 },
          group: { ...groupField, default: 'Personal' }
        }
      }
    }
  }, async (request, reply) => {
    const name = request.body.name.trim();
    const email = request.body.email.trim().toLowerCase();
    if (!name) return reply.code(400).send({ message: 'Name is required.' });
    const group = normalizeGroup(request.body.group);
    const passwordHash = await bcrypt.hash(request.body.password, 10);
    const { rows } = await pool.query(
      `INSERT INTO users (name, email, password_hash, group_name) VALUES ($1, $2, $3, $4)
       RETURNING id, name, email, role, group_name`,
      [name, email, passwordHash, group]
    ); // new accounts are always role 'user' (database default)
    return reply.code(201).send(rows[0]);
  });

  // POST /api/auth/login { email, password } -> { token, user: { id, name, email, role } }
  app.post('/login', {
    schema: {
      body: {
        type: 'object',
        required: ['email', 'password'],
        properties: {
          email: { type: 'string' }, password: { type: 'string' },
          portal: { type: 'string', enum: ['user', 'admin'], default: 'user' }
        }
      }
    }
  }, async (request, reply) => {
    const { rows } = await pool.query(
      'SELECT id, name, email, role, permissions, group_name, is_active, password_hash FROM users WHERE LOWER(email) = LOWER($1)',
      [request.body.email.trim()]
    );
    const user = rows[0];
    if (!user || !(await bcrypt.compare(request.body.password, user.password_hash))) {
      return reply.code(401).send({ message: 'Invalid email or password.' });
    }
    if (!user.is_active) {
      return reply.code(403).send({ message: 'Your account is inactive. Contact the admin.' });
    }
    const delegatedLogin = request.body.portal === 'admin' && user.permissions.length > 0;
    if (request.body.portal !== user.role && !delegatedLogin) {
      return reply.code(403).send({ message: user.role === 'admin'
        ? 'Use Admin sign in for this account.' : 'This account does not have admin access. Use User sign in.' });
    }
    const {id, name, email, role, permissions} = user;
    const portal = request.body.portal;
    const token = app.jwt.sign({id, role, permissions, portal});
    return {token, user: {id, name, email, role, permissions, portal, group_name: user.group_name}};
  });
  app.patch('/me', {
    onRequest: [app.authenticate],
    schema: {
      body: {
        type: 'object', minProperties: 1,
        properties: { name: { type: 'string', minLength: 1, maxLength: 100 }, group_name: groupField }
      }
    }
  }, async (request, reply) => {
    const { name } = request.body;
    if (name !== undefined && !name.trim()) return reply.code(400).send({ message: 'Name is required.' });
    const changeGroup = Object.hasOwn(request.body, 'group_name');
    const { rows } = await pool.query(
      `UPDATE users SET name = COALESCE($2, name),
              group_name = CASE WHEN $3 THEN $4 ELSE group_name END
       WHERE id = $1 RETURNING ${PROFILE}`,
      [request.user.id, name?.trim() ?? null, changeGroup, changeGroup ? normalizeGroup(request.body.group_name) : null]
    );
    return rows[0];
  });

  // PATCH /api/auth/password { current_password, new_password }
  app.patch('/password', {
    onRequest: [app.authenticate],
    schema: {
      body: {
        type: 'object', required: ['current_password', 'new_password'],
        properties: {
          current_password: { type: 'string' },
          new_password: { type: 'string', minLength: 6, maxLength: 72 }
        }
      }
    }
  }, async (request, reply) => {
    const { rows } = await pool.query('SELECT password_hash FROM users WHERE id = $1', [request.user.id]);
    if (!rows[0] || !(await bcrypt.compare(request.body.current_password, rows[0].password_hash))) {
      return reply.code(400).send({ message: 'Your current password is not correct.' });
    }
    if (request.body.current_password === request.body.new_password) {
      return reply.code(400).send({ message: 'Choose a new password that is different from the current one.' });
    }
    const hash = await bcrypt.hash(request.body.new_password, 10);
    await pool.query('UPDATE users SET password_hash = $2 WHERE id = $1', [request.user.id, hash]);
    return { message: 'Password changed.' };
  });
}

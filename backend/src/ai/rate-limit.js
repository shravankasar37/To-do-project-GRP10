// Simple in-memory limit: each user may make AI_CALLS_PER_MINUTE AI calls per minute (default 20).
const recentCalls = new Map();
export async function limitAiCalls(request, reply) {
  const limit = Number(process.env.AI_CALLS_PER_MINUTE) || 20;
  const now = Date.now();
  const calls = (recentCalls.get(request.user.id) || []).filter(t => now - t < 60000);
  if (calls.length >= limit) {
    return reply.code(429).send({ message: 'Too many AI requests. Please wait a minute and try again.' });
  }
  calls.push(now);
  recentCalls.set(request.user.id, calls);
}

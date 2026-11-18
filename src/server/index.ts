import { Hono } from 'hono';
import { serve } from '@hono/node-server';
import { createServer, getServerPort } from '@devvit/web/server';
import { api } from './routes/api.ts';
import { menu } from './routes/menu.ts';
import { triggers } from './routes/triggers.ts';
import { ensureDailyPost } from './core/post.ts';
import { prepareUpcomingObject } from './object-library.ts';

const app = new Hono();
const internal = new Hono();

internal.route('/menu', menu);
internal.route('/triggers', triggers);
internal.post('/scheduler/daily', async (c) => {
  await ensureDailyPost();
  return c.json({ status: 'ok' });
});
internal.post('/scheduler/objects', async (c) => {
  await prepareUpcomingObject();
  return c.json({ status: 'ok' });
});

app.route('/api', api);
app.route('/internal', internal);

serve({
  fetch: app.fetch,
  createServer,
  port: getServerPort(),
});

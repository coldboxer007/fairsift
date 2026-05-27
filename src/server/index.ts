import { Hono } from 'hono';
import { serve } from '@hono/node-server';
import { createServer, getServerPort } from '@devvit/web/server';

import { api } from './routes/api';
import { menu } from './routes/menu';
import { forms } from './routes/forms';
import { triggers } from './routes/triggers';
import { settingsRoutes } from './routes/settings';

const app = new Hono();
const internal = new Hono();

internal.route('/menu', menu);
internal.route('/form', forms);
internal.route('/triggers', triggers);
internal.route('/settings', settingsRoutes);

app.route('/api', api);
app.route('/internal', internal);

// Global error guard — Devvit serverless will swallow unhandled rejections silently,
// so make sure we always log them.
app.onError((err, c) => {
  console.error('[server] unhandled error:', err);
  return c.json({ status: 'error', message: 'internal server error' }, 500);
});

serve({
  fetch: app.fetch,
  createServer,
  port: getServerPort(),
});

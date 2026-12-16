import fs from 'node:fs';
import path from 'node:path';
import { serve } from '@hono/node-server';
import { serveStatic } from '@hono/node-server/serve-static';
import { Hono } from 'hono';
import { config } from './config.js';
import { getDb } from './db/index.js';
import { adminRoutes } from './routes/admin.js';
import { authRoutes } from './routes/auth.js';
import { gameRoutes } from './routes/games.js';
import { playRoutes } from './routes/play.js';
import { resolveSafeStaticPath } from './services/static-path.js';

// Initialize SQLite database & seed admin/settings on startup
getDb();

const app = new Hono();

app.get('/api/health', (c) => c.json({ ok: true, time: new Date().toISOString() }));

app.route('/api/auth', authRoutes);
app.route('/api/games', gameRoutes);
app.route('/api/admin', adminRoutes);
app.route('/', playRoutes);

// Serve built frontend static assets in production
const webDistDir = path.join(config.rootDir, 'web', 'dist');
if (fs.existsSync(webDistDir)) {
  const relativeDist = path.relative(process.cwd(), webDistDir).replace(/\\/g, '/');
  app.use('/assets/*', serveStatic({ root: relativeDist }));
  app.get('*', (c) => {
    const reqPath = c.req.path;
    if (reqPath.startsWith('/api/') || reqPath.startsWith('/play/')) {
      return c.json({ error: 'Not Found' }, 404);
    }
    const staticCandidate = resolveSafeStaticPath(webDistDir, reqPath);
    if (
      staticCandidate &&
      fs.existsSync(staticCandidate) &&
      fs.statSync(staticCandidate).isFile()
    ) {
      const ext = path.extname(staticCandidate);
      const mime: Record<string, string> = {
        '.svg': 'image/svg+xml',
        '.png': 'image/png',
        '.ico': 'image/x-icon',
        '.json': 'application/json',
        '.js': 'application/javascript',
        '.css': 'text/css',
      };
      return new Response(fs.readFileSync(staticCandidate), {
        headers: { 'Content-Type': mime[ext] || 'application/octet-stream' },
      });
    }
    const indexHtml = fs.readFileSync(path.join(webDistDir, 'index.html'), 'utf-8');
    return c.html(indexHtml);
  });
}

serve(
  {
    fetch: app.fetch,
    port: config.port,
    hostname: '0.0.0.0',
  },
  (info) => {
    console.log(
      `[teacher-game-workbench] Server listening on http://${info.address}:${info.port} (data: ${config.dataDir})`,
    );
  },
);

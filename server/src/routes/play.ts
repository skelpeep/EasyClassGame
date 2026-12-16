import { Hono } from 'hono';
import { injectWhiteboardSDK } from '@teacher-gen/shared';
import { getDb } from '../db/index.js';

export const playRoutes = new Hono();

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

playRoutes.get('/api/play/:shortCode/meta', (c) => {
  const shortCode = c.req.param('shortCode').trim();
  const db = getDb();
  const row = db
    .prepare(
      `SELECT id, title, short_code, play_count
       FROM games
       WHERE short_code = ? AND current_version_id IS NOT NULL`,
    )
    .get(shortCode) as Record<string, unknown> | undefined;

  if (!row) {
    return c.json({ error: '未找到该课堂码对应的成品游戏，请核对 6 位数字码' }, 404);
  }
  return c.json({
    id: String(row.id),
    title: String(row.title),
    shortCode: String(row.short_code),
    playCount: Number(row.play_count),
    playUrl: `/play/${String(row.short_code)}`,
  });
});

/**
 * Public, zero-login classroom whiteboard playback route.
 */
playRoutes.get('/play/:shortCode', (c) => {
  const shortCode = c.req.param('shortCode').trim();
  const db = getDb();
  const row = db
    .prepare(
      `SELECT g.id, g.title, v.html_code
       FROM games g
       JOIN game_versions v ON v.id = g.current_version_id
       WHERE g.short_code = ?`,
    )
    .get(shortCode) as { id: string; title: string; html_code: string } | undefined;

  if (!row) {
    return c.html(
      `<!DOCTYPE html><html lang="zh-CN"><head><meta charset="UTF-8"><title>未找到游戏</title>
       <style>body{margin:0;height:100vh;display:flex;align-items:center;justify-content:center;font-family:system-ui,sans-serif;background:#f8fafc;color:#1e293b;text-align:center;}
       .box{background:#fff;padding:40px 48px;border-radius:20px;box-shadow:0 12px 32px rgba(0,0,0,0.08);}
       a{display:inline-block;margin-top:18px;padding:12px 24px;background:#2563eb;color:#fff;text-decoration:none;border-radius:12px;font-weight:700;}</style></head>
       <body><div class="box"><h1>未找到课堂码 ${escapeHtml(shortCode)}</h1><p>请确认 6 位数字课堂码是否正确，或联系任课老师。</p><a href="/code">重新输入课堂码</a></div></body></html>`,
      404,
    );
  }

  db.prepare(`UPDATE games SET play_count = play_count + 1 WHERE id = ?`).run(row.id);

  const html = injectWhiteboardSDK(row.html_code, {
    mode: 'play',
    title: row.title,
  });

  return new Response(html, {
    status: 200,
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
      // Isolate AI-generated HTML5 in an opaque-origin sandbox so it can never call same-origin /api/* or exfiltrate data
      'Content-Security-Policy':
        "sandbox allow-scripts allow-modals allow-popups; default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; font-src data:; media-src data: blob:; connect-src 'none';",
    },
  });
});

import { spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';

const CHROMIUM_CANDIDATES = [
  process.env.EVAL_BROWSER_PATH,
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
  '/usr/bin/google-chrome',
  '/usr/bin/chromium',
  '/usr/bin/chromium-browser',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
].filter(Boolean);

export function findBrowserExecutable() {
  for (const p of CHROMIUM_CANDIDATES) {
    if (p && fs.existsSync(p)) return p;
  }
  return null;
}

class CDPClient {
  constructor(wsUrl) {
    this.wsUrl = wsUrl;
    this.ws = null;
    this.nextId = 1;
    this.pending = new Map();
    this.listeners = new Map();
  }

  async connect() {
    await new Promise((resolve, reject) => {
      const ws = new WebSocket(this.wsUrl);
      this.ws = ws;
      ws.addEventListener('open', () => resolve());
      ws.addEventListener('error', (err) => reject(new Error(`CDP WebSocket error: ${err.message || err}`)));
      ws.addEventListener('message', (ev) => {
        try {
          const msg = JSON.parse(String(ev.data));
          if (msg.id && this.pending.has(msg.id)) {
            const { resolve: res, reject: rej } = this.pending.get(msg.id);
            this.pending.delete(msg.id);
            if (msg.error) rej(new Error(msg.error.message || JSON.stringify(msg.error)));
            else res(msg.result);
          } else if (msg.method) {
            const set = this.listeners.get(msg.method);
            if (set) {
              for (const fn of set) fn(msg.params);
            }
          }
        } catch {
          // ignore parse error
        }
      });
    });
  }

  on(method, fn) {
    if (!this.listeners.has(method)) this.listeners.set(method, new Set());
    this.listeners.get(method).add(fn);
  }

  send(method, params = {}) {
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params }));
      setTimeout(() => {
        if (this.pending.has(id)) {
          this.pending.delete(id);
          reject(new Error(`CDP timeout: ${method}`));
        }
      }, 15000);
    });
  }

  close() {
    try {
      this.ws?.close();
    } catch {
      // ignore
    }
  }
}

async function waitForDevToolsPort(proc, stderrChunks, timeoutMs = 10000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    const combined = stderrChunks.join('');
    const m = combined.match(/DevTools listening on (ws:\/\/127\.0\.0\.1:(\d+)\/[^\s]+)/);
    if (m) return { wsUrl: m[1], port: Number(m[2]) };
    if (proc.exitCode !== null) {
      throw new Error(`Browser exited prematurely (${proc.exitCode}): ${combined.slice(0, 300)}`);
    }
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error('Timed out waiting for headless Chromium DevTools port');
}

/**
 * Reusable zero-dependency headless Chromium probe via native Node 24 WebSocket + CDP.
 * Renders each HTML5 game at whiteboard resolution (1280x720) and checks runtime errors,
 * blank screen, viewport overflow, external network leaks, touch target size, and click interactivity.
 */
export class BrowserProbe {
  constructor() {
    this.proc = null;
    this.port = null;
    this.userDataDir = null;
    this.server = null;
    this.serverPort = null;
    this.currentHtml = '';
  }

  async start() {
    const exe = findBrowserExecutable();
    if (!exe) {
      throw new Error('未找到本地 Chrome / Edge 浏览器，请安装或设置 EVAL_BROWSER_PATH');
    }

    // Localhost HTTP server serving the game HTML under test
    this.server = http.createServer((req, res) => {
      if (req.url === '/game.html') {
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
        res.end(this.currentHtml);
        return;
      }
      res.writeHead(404);
      res.end('Not Found');
    });
    await new Promise((resolve) => this.server.listen(0, '127.0.0.1', resolve));
    this.serverPort = this.server.address().port;

    this.userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'tg-eval-chrome-'));
    const stderrChunks = [];
    this.proc = spawn(
      exe,
      [
        '--headless=new',
        '--disable-gpu',
        '--no-sandbox',
        '--disable-extensions',
        '--disable-background-networking',
        '--mute-audio',
        '--window-size=1280,720',
        '--remote-debugging-port=0',
        `--user-data-dir=${this.userDataDir}`,
        'about:blank',
      ],
      { stdio: ['ignore', 'ignore', 'pipe'] },
    );
    this.proc.stderr.on('data', (d) => stderrChunks.push(d.toString('utf-8')));

    const info = await waitForDevToolsPort(this.proc, stderrChunks);
    this.port = info.port;
    return exe;
  }

  async inspectHtml(fullHtml) {
    this.currentHtml = fullHtml;
    const targetRes = await fetch(`http://127.0.0.1:${this.port}/json/new?about:blank`, {
      method: 'PUT',
    });
    const target = await targetRes.json();
    const cdp = new CDPClient(target.webSocketDebuggerUrl);
    await cdp.connect();

    const runtimeErrors = [];
    const externalRequests = [];

    try {
      await cdp.send('Page.enable');
      await cdp.send('Runtime.enable');
      await cdp.send('Network.enable');
      await cdp.send('Emulation.setDeviceMetricsOverride', {
        width: 1280,
        height: 720,
        deviceScaleFactor: 1,
        mobile: false,
      });

      cdp.on('Runtime.exceptionThrown', (params) => {
        const desc =
          params?.exceptionDetails?.exception?.description ||
          params?.exceptionDetails?.text ||
          'Uncaught exception';
        runtimeErrors.push(String(desc).slice(0, 240));
      });

      cdp.on('Network.requestWillBeSent', (params) => {
        const url = String(params?.request?.url || '');
        if (
          url &&
          !url.startsWith(`http://127.0.0.1:${this.serverPort}`) &&
          !url.startsWith('data:') &&
          !url.startsWith('blob:') &&
          !url.startsWith('about:')
        ) {
          externalRequests.push(url);
        }
      });

      const loadPromise = new Promise((resolve) => {
        const timer = setTimeout(resolve, 6000);
        cdp.on('Page.loadEventFired', () => {
          clearTimeout(timer);
          resolve();
        });
      });

      await cdp.send('Page.navigate', {
        url: `http://127.0.0.1:${this.serverPort}/game.html`,
      });
      await loadPromise;
      // Allow initial animations / timers / WhiteboardSDK boot
      await new Promise((r) => setTimeout(r, 900));

      const evalExpr = async (expression) => {
        const r = await cdp.send('Runtime.evaluate', {
          expression,
          returnByValue: true,
          awaitPromise: true,
        });
        return r?.result?.value;
      };

      const initialAudit = await evalExpr(`(() => {
        const body = document.body;
        const text = (body?.innerText || '').trim();
        const svgCount = document.querySelectorAll('svg').length;
        const canvasCount = document.querySelectorAll('canvas').length;
        const scrollW = document.documentElement.scrollWidth;
        const scrollH = document.documentElement.scrollHeight;
        const winW = window.innerWidth;
        const winH = window.innerHeight;
        const hasGameData = Boolean(window.GAME_DATA && typeof window.GAME_DATA === 'object');
        const hasWB = Boolean(window.WB && typeof window.WB === 'object');

        const btns = Array.from(document.querySelectorAll('button, [role="button"], .btn, .option, .card'))
          .filter((el) => {
            if (el.closest('#wb-sdk-bar, #wb-sdk-modal')) return false;
            const rect = el.getBoundingClientRect();
            const cs = getComputedStyle(el);
            return rect.width > 12 && rect.height > 12 && cs.visibility !== 'hidden' && cs.display !== 'none' && Number(cs.opacity) > 0;
          });
        const heights = btns.map((el) => Math.round(el.getBoundingClientRect().height));
        const maxBtnHeight = heights.length ? Math.max(...heights) : 0;
        const touchFriendlyCount = heights.filter((h) => h >= 44).length;

        return {
          textLen: text.length,
          svgCount,
          canvasCount,
          nonBlank: text.length >= 6 || svgCount > 0 || canvasCount > 0,
          scrollW,
          scrollH,
          winW,
          winH,
          noOverflow: scrollW <= winW + 4 && scrollH <= winH + 4,
          hasGameData,
          hasWB,
          visibleButtons: btns.length,
          maxBtnHeight,
          touchFriendlyRatio: btns.length ? Number((touchFriendlyCount / btns.length).toFixed(2)) : 1,
          snapshot: text.slice(0, 200) + '|' + (body?.innerHTML?.length || 0),
        };
      })()`);

      // Simulate clicking primary "Start" or interactive button to verify liveness
      const clickResult = await evalExpr(`(async () => {
        const beforeText = (document.body?.innerText || '').trim();
        const beforeHtmlLen = document.body?.innerHTML?.length || 0;
        const candidates = Array.from(document.querySelectorAll('button, [role="button"], .btn, .card, .option'))
          .filter((el) => {
            if (el.closest('#wb-sdk-bar, #wb-sdk-modal')) return false;
            const rect = el.getBoundingClientRect();
            const cs = getComputedStyle(el);
            return rect.width > 20 && rect.height > 20 && cs.visibility !== 'hidden' && cs.display !== 'none';
          });
        const startBtn =
          candidates.find((el) => /开始|进入|挑战|闯关|start|play|go/i.test(el.innerText || '')) ||
          candidates[0];
        if (!startBtn) {
          return { clicked: false, changed: false, buttonLabel: '' };
        }
        const label = (startBtn.innerText || '').trim().slice(0, 30);
        const rect = startBtn.getBoundingClientRect();
        const cx = rect.left + rect.width / 2;
        const cy = rect.top + rect.height / 2;
        startBtn.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, clientX: cx, clientY: cy, pointerId: 1 }));
        startBtn.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, clientX: cx, clientY: cy, pointerId: 1 }));
        startBtn.click();
        await new Promise((r) => setTimeout(r, 550));

        const afterText = (document.body?.innerText || '').trim();
        const afterHtmlLen = document.body?.innerHTML?.length || 0;
        const scrollW = document.documentElement.scrollWidth;
        const scrollH = document.documentElement.scrollHeight;
        return {
          clicked: true,
          buttonLabel: label,
          changed: afterText !== beforeText || Math.abs(afterHtmlLen - beforeHtmlLen) > 15,
          noOverflowAfterClick: scrollW <= window.innerWidth + 4 && scrollH <= window.innerHeight + 4,
        };
      })()`);

      return {
        ok:
          runtimeErrors.length === 0 &&
          externalRequests.length === 0 &&
          Boolean(initialAudit?.nonBlank) &&
          Boolean(initialAudit?.noOverflow) &&
          Boolean(clickResult?.changed),
        runtimeErrors,
        externalRequests,
        initial: initialAudit,
        interaction: clickResult,
      };
    } finally {
      cdp.close();
      await fetch(`http://127.0.0.1:${this.port}/json/close/${target.id}`).catch(() => {});
    }
  }

  async close() {
    try {
      this.proc?.kill();
    } catch {
      // ignore
    }
    try {
      this.server?.close();
    } catch {
      // ignore
    }
    if (this.userDataDir) {
      try {
        fs.rmSync(this.userDataDir, { recursive: true, force: true });
      } catch {
        // ignore
      }
    }
  }
}

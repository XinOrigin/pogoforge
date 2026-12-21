#!/usr/bin/env node
/**
 * Drive real Chrome via native Node 24 WebSocket CDP (zero Puppeteer/Playwright deps)
 * against the live pure-browser PogoForge workbench (`docs/index.html`) to capture:
 *   1. docs/images/3d-sandwich-tc1-ra6e2.png        (hero 3D exploded 5-layer sandwich)
 *   2. docs/images/3d-sandwich-tc2-cybertrack.png   (hero 3D L-shaped 4L 108-pin sandwich)
 *   3. out/demo/clip-3d-ra6e2.mp4                   (real animated 3D orbit + press cycle)
 *   4. out/demo/clip-3d-cybertrack.mp4              (real animated 4L L-shape 3D + live microscope)
 */
import { execFileSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const DOCS_DIR = path.join(ROOT, 'docs');
const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const IMG_TC1 = path.join(ROOT, 'docs/images/3d-sandwich-tc1-ra6e2.png');
const IMG_TC2 = path.join(ROOT, 'docs/images/3d-sandwich-tc2-cybertrack.png');
const OUT_DEMO = path.join(ROOT, 'out/video-clips');
const CLIP_TC1 = path.join(OUT_DEMO, 'clip-3d-ra6e2.mp4');
const CLIP_TC2 = path.join(OUT_DEMO, 'clip-3d-cybertrack.mp4');

fs.mkdirSync(path.dirname(IMG_TC1), { recursive: true });
fs.mkdirSync(OUT_DEMO, { recursive: true });

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.zip': 'application/zip',
  '.json': 'application/json',
};

function startStaticServer(rootDir) {
  return new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      const cleanUrl = (req.url || '/').split('?')[0];
      let rel = cleanUrl === '/' ? 'index.html' : cleanUrl.replace(/^\/+/, '');
      const full = path.join(rootDir, rel);
      if (!full.startsWith(rootDir) || !fs.existsSync(full) || fs.statSync(full).isDirectory()) {
        res.writeHead(404);
        res.end('Not found');
        return;
      }
      const ext = path.extname(full).toLowerCase();
      res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream' });
      fs.createReadStream(full).pipe(res);
    });
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      resolve({ server, port: addr.port });
    });
  });
}

async function launchChromeCdp() {
  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pf-cdp-'));
  const chrome = spawn(
    CHROME,
    [
      '--headless=new',
      '--disable-gpu',
      '--no-first-run',
      '--no-default-browser-check',
      '--disable-background-networking',
      '--window-size=1920,1080',
      '--hide-scrollbars',
      '--remote-debugging-port=0',
      `--user-data-dir=${userDataDir}`,
      'about:blank',
    ],
    { stdio: ['ignore', 'ignore', 'pipe'] },
  );

  const wsBrowserUrl = await new Promise((resolve, reject) => {
    let stderr = '';
    const timer = setTimeout(() => reject(new Error(`Chrome CDP timeout. stderr=${stderr}`)), 15000);
    chrome.stderr.on('data', (chunk) => {
      stderr += chunk.toString();
      const m = stderr.match(/DevTools listening on (ws:\/\/[^\s]+)/);
      if (m) {
        clearTimeout(timer);
        resolve(m[1]);
      }
    });
    chrome.on('exit', (code) => {
      clearTimeout(timer);
      reject(new Error(`Chrome exited early (${code}): ${stderr}`));
    });
  });

  const portMatch = wsBrowserUrl.match(/:(\d+)\//);
  const debugPort = portMatch[1];
  const targets = await (await fetch(`http://127.0.0.1:${debugPort}/json/list`)).json();
  const pageTarget = targets.find((t) => t.type === 'page');
  if (!pageTarget?.webSocketDebuggerUrl) {
    throw new Error('No page target found in Chrome CDP');
  }

  const ws = new WebSocket(pageTarget.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => {
    ws.addEventListener('open', resolve, { once: true });
    ws.addEventListener('error', reject, { once: true });
  });

  let nextId = 1;
  const pending = new Map();
  ws.addEventListener('message', (ev) => {
    const msg = JSON.parse(String(ev.data));
    if (msg.id && pending.has(msg.id)) {
      const { resolve, reject } = pending.get(msg.id);
      pending.delete(msg.id);
      if (msg.error) reject(new Error(`CDP ${msg.error.code}: ${msg.error.message}`));
      else resolve(msg.result);
    }
  });

  function send(method, params = {}) {
    return new Promise((resolve, reject) => {
      const id = nextId++;
      pending.set(id, { resolve, reject });
      ws.send(JSON.stringify({ id, method, params }));
    });
  }

  async function evalJs(expression) {
    const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    if (r.exceptionDetails) {
      throw new Error(`JS exception: ${r.exceptionDetails.text || JSON.stringify(r.exceptionDetails)}`);
    }
    return r.result?.value;
  }

  async function close() {
    try { ws.close(); } catch {}
    try { chrome.kill('SIGKILL'); } catch {}
    try { fs.rmSync(userDataDir, { recursive: true, force: true }); } catch {}
  }

  return { send, evalJs, close };
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function waitForBoardReady(evalJs, expectedSubstring, minProbes = 1, timeoutMs = 20000) {
  const t0 = Date.now();
  while (Date.now() - t0 < timeoutMs) {
    const st = await evalJs(`(() => {
      const txt = document.getElementById('statusText')?.textContent || '';
      const total = window.__pogoforge3d ? window.__pogoforge3d.getState().readout.totalProbes : 0;
      const done = txt.includes('✅') || txt.includes('编译完成') || txt.includes('完成');
      return { txt, done, total };
    })()`);
    if (st && st.done && st.total >= minProbes && st.txt.includes(expectedSubstring)) return st;
    await sleep(150);
  }
  throw new Error(`Timed out waiting for board "${expectedSubstring}" (minProbes=${minProbes})`);
}

function encodeFramesToMp4(frameDir, fps, outPath) {
  execFileSync(
    'ffmpeg',
    [
      '-y',
      '-framerate',
      String(fps),
      '-i',
      path.join(frameDir, 'f_%04d.jpg'),
      '-vf',
      'scale=1920:1080,fps=30,format=yuv420p',
      '-c:v',
      'libx264',
      '-preset',
      'medium',
      '-crf',
      '19',
      '-r',
      '30',
      '-movflags',
      '+faststart',
      outPath,
    ],
    { stdio: 'ignore' },
  );
}

async function captureWorkbenchHeroClip(cdp) {
  return cdp.evalJs(`(() => {
    const wb = document.getElementById('workbench')?.getBoundingClientRect();
    const rs = document.getElementById('resultSection')?.getBoundingClientRect();
    const nextSec = document.querySelector('h2.sec')?.getBoundingClientRect();
    if (!wb || !rs) return null;
    const x = Math.max(0, Math.floor(wb.left - 12));
    const y = Math.max(0, Math.floor(rs.top - 16));
    const right = Math.min(window.innerWidth, Math.ceil(wb.right + 12));
    const safeBottom = nextSec ? Math.min(wb.bottom + 8, nextSec.top - 10) : wb.bottom + 8;
    const bottom = Math.min(window.innerHeight, Math.ceil(safeBottom));
    return {
      x: x + Math.round(window.scrollX),
      y: y + Math.round(window.scrollY),
      width: Math.max(1, right - x),
      height: Math.max(1, bottom - y),
      scale: 1,
    };
  })()`);
}

async function main() {
  const { server, port } = await startStaticServer(DOCS_DIR);
  const cdp = await launchChromeCdp();
  const tmpFrames = fs.mkdtempSync(path.join(os.tmpdir(), 'pf-frames-'));

  try {
    await cdp.send('Page.enable');
    await cdp.send('Runtime.enable');
    await cdp.send('Emulation.setDeviceMetricsOverride', {
      width: 1920,
      height: 1080,
      deviceScaleFactor: 1,
      mobile: false,
    });

    // 1. Load bare workbench URL (proves 0-click auto-preload of RA6E2!)
    console.log(`[3D Capture] Loading http://127.0.0.1:${port}/ ...`);
    await cdp.send('Page.navigate', { url: `http://127.0.0.1:${port}/` });
    const raSt = await waitForBoardReady(cdp.evalJs, 'RA6E2', 9);
    console.log(`[3D Capture] RA6E2 auto-loaded cleanly (${raSt.total} probes).`);

    // Scroll cleanly so top 66px stays open for video HUD bar and bottom stays above lower page section
    await cdp.evalJs(`(() => {
      const el = document.getElementById('resultSection');
      if (el) el.scrollIntoView({ behavior: 'instant', block: 'start' });
      window.scrollBy(0, -66);
      window.__pogoforge3d.setAnimate(false);
      window.__pogoforge3d.setView({ yaw: 0.62, pitch: 0.50, zoom: 1.08 });
      window.__pogoforge3d.setExplode(58);
      window.__pogoforge3d.renderNow();
    })()`);
    await sleep(120);

    // Save Hero PNG for TC1 RA6E2, tightly cropped to workbench bounds (no lower section bleed)
    const tc1Clip = await captureWorkbenchHeroClip(cdp);
    const tc1Shot = await cdp.send('Page.captureScreenshot', tc1Clip ? { format: 'png', clip: tc1Clip } : { format: 'png' });
    fs.writeFileSync(IMG_TC1, Buffer.from(tc1Shot.data, 'base64'));
    console.log(`[3D Capture] Saved ${IMG_TC1}${tc1Clip ? ` (${tc1Clip.width}x${tc1Clip.height})` : ''}`);

    // Record smooth 15fps animated RA6E2 3D clamp & orbit clip (~10s = 150 frames -> 30fps smooth output)
    const dir1 = path.join(tmpFrames, 'ra6e2');
    fs.mkdirSync(dir1, { recursive: true });
    const N1 = 150;
    for (let i = 0; i < N1; i++) {
      const t = i / (N1 - 1);
      // Smooth orbit + explode 72% -> clamp 0% -> hold clamped -> re-explode 58%
      let ex;
      if (t < 0.42) ex = 72 * (1 - t / 0.42);
      else if (t < 0.62) ex = 0;
      else ex = 58 * ((t - 0.62) / 0.38);
      const yaw = 0.55 + t * 1.45;
      const pitch = 0.48 + Math.sin(t * Math.PI * 2) * 0.08;
      await cdp.evalJs(`(() => {
        window.__pogoforge3d.setView({ yaw: ${yaw.toFixed(4)}, pitch: ${pitch.toFixed(4)}, zoom: 1.08 });
        window.__pogoforge3d.setExplode(${ex.toFixed(2)});
        const sl = document.getElementById('v3dExplode');
        if (sl) sl.value = String(Math.round(${ex.toFixed(2)}));
      })()`);
      const frame = await cdp.send('Page.captureScreenshot', { format: 'jpeg', quality: 92 });
      fs.writeFileSync(path.join(dir1, `f_${String(i).padStart(4, '0')}.jpg`), Buffer.from(frame.data, 'base64'));
    }
    encodeFramesToMp4(dir1, 15, CLIP_TC1);
    console.log(`[3D Capture] Encoded ${CLIP_TC1}`);

    // 2. Click live button to switch to CyberTrack-A4 4L L-shaped 108-pin board!
    await cdp.evalJs(`document.getElementById('btnSampleCyber').click()`);
    const ctSt = await waitForBoardReady(cdp.evalJs, 'CyberTrack', 100);
    console.log(`[3D Capture] CyberTrack-A4 loaded cleanly (${ctSt.total} probes).`);

    await cdp.evalJs(`(() => {
      const el = document.getElementById('resultSection');
      if (el) el.scrollIntoView({ behavior: 'instant', block: 'start' });
      window.scrollBy(0, -66);
      window.__pogoforge3d.setAnimate(false);
      window.__pogoforge3d.setView({ yaw: 0.66, pitch: 0.48, zoom: 1.06 });
      window.__pogoforge3d.setExplode(62);
      window.__pogoforge3d.renderNow();
    })()`);
    await sleep(120);

    // Save Hero PNG for TC2 CyberTrack-A4, tightly cropped to workbench bounds (no lower section bleed)
    const tc2Clip = await captureWorkbenchHeroClip(cdp);
    const tc2Shot = await cdp.send('Page.captureScreenshot', tc2Clip ? { format: 'png', clip: tc2Clip } : { format: 'png' });
    fs.writeFileSync(IMG_TC2, Buffer.from(tc2Shot.data, 'base64'));
    console.log(`[3D Capture] Saved ${IMG_TC2}${tc2Clip ? ` (${tc2Clip.width}x${tc2Clip.height})` : ''}`);

    // Record smooth 15fps animated CyberTrack-A4 4L L-shaped 3D orbit + clamp + live microscope switch (~15s = 225 frames)
    const dir2 = path.join(tmpFrames, 'cybertrack');
    fs.mkdirSync(dir2, { recursive: true });
    const N2_3D = 180;
    for (let i = 0; i < N2_3D; i++) {
      const t = i / (N2_3D - 1);
      let ex;
      if (t < 0.35) ex = 80 * (1 - t / 0.35);
      else if (t < 0.52) ex = 0;
      else ex = 66 * ((t - 0.52) / 0.48);
      const yaw = 0.50 + t * 2.4;
      const pitch = 0.46 + Math.sin(t * Math.PI * 2) * 0.10;
      await cdp.evalJs(`(() => {
        window.__pogoforge3d.setView({ yaw: ${yaw.toFixed(4)}, pitch: ${pitch.toFixed(4)}, zoom: 1.05 });
        window.__pogoforge3d.setExplode(${ex.toFixed(2)});
        const sl = document.getElementById('v3dExplode');
        if (sl) sl.value = String(Math.round(${ex.toFixed(2)}));
      })()`);
      const frame = await cdp.send('Page.captureScreenshot', { format: 'jpeg', quality: 92 });
      fs.writeFileSync(path.join(dir2, `f_${String(i).padStart(4, '0')}.jpg`), Buffer.from(frame.data, 'base64'));
    }

    // Last 45 frames (3s): switch live to Interactive Microscope tab & hold crisp view
    await cdp.evalJs(`document.querySelector('[data-tab="microscope"]').click()`);
    await sleep(250);
    for (let j = 0; j < 45; j++) {
      const frame = await cdp.send('Page.captureScreenshot', { format: 'jpeg', quality: 92 });
      fs.writeFileSync(path.join(dir2, `f_${String(N2_3D + j).padStart(4, '0')}.jpg`), Buffer.from(frame.data, 'base64'));
    }
    encodeFramesToMp4(dir2, 15, CLIP_TC2);
    console.log(`[3D Capture] Encoded ${CLIP_TC2}`);
  } finally {
    await cdp.close();
    server.close();
    fs.rmSync(tmpFrames, { recursive: true, force: true });
  }
}

main().catch((err) => {
  console.error('[3D Capture] FAILED:', err);
  process.exit(1);
});

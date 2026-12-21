#!/usr/bin/env node
/**
 * Render a punchy, animated ~110s 1920x1080 30fps H.264 competition demo video
 * (`docs/demo/pogoforge-demo-1080p.mp4`) combining:
 *   - REAL Chrome-recorded 30fps live 3D 5-layer sandwich orbit & spring-clamping animations
 *     (`out/demo/clip-3d-ra6e2.mp4` & `out/demo/clip-3d-cybertrack.mp4`, auto-captured via capture-3d-assets.mjs)
 *   - REAL official EasyEDA / JLCEDA Pro v4.1.126 headless Linux renders (0 native DRC, 4L .G1/.G2/.GKO)
 *   - Live dynamically-timed CLI, 23/23 test suite (TC1–TC9), .eext native extension & 3-layer MCP
 *   - Broadcast-mastered Microsoft Neural voiceover (`zh-CN-YunxiNeural` via `uvx edge-tts`, -16 LUFS, 192k AAC).
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { performance } from 'node:perf_hooks';

const ROOT = path.resolve(import.meta.dirname, '..');
const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const OUT_MP4 = path.join(ROOT, 'docs/demo/pogoforge-demo-1080p.mp4');
const CLIP_TC1 = path.join(ROOT, 'out/video-clips/clip-3d-ra6e2.mp4');
const CLIP_TC2 = path.join(ROOT, 'out/video-clips/clip-3d-cybertrack.mp4');
const EEXT_PATH = path.join(ROOT, 'dist/pogoforge-lceda-extension.eext');
const eextSizeKb = (fs.statSync(EEXT_PATH).size / 1024).toFixed(1);
const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pogoforge-video-'));

if (!fs.existsSync(CLIP_TC1) || !fs.existsSync(CLIP_TC2)) {
  console.log('[Video] Live 3D clips missing, running scripts/capture-3d-assets.mjs first...');
  execFileSync(process.execPath, [path.join(ROOT, 'scripts/capture-3d-assets.mjs')], {
    cwd: ROOT,
    stdio: 'inherit',
  });
}

const sanitizePaths = (s) =>
  s
    .replaceAll(tmpDir, 'out/demo')
    .replaceAll(ROOT, '.')
    .replace(/\/Users\/[^/\s]+/g, '~');

// 1. Capture REAL live dynamically-timed CLI & 17-test outputs
const tTc1Start = performance.now();
const tc1CliOut = sanitizePaths(
  execFileSync(
    process.execPath,
    [
      path.join(ROOT, 'dist/cli/index.js'),
      'forge',
      path.join(ROOT, 'fixtures/ra6e2'),
      '--profile=bringup',
      '--pogo=P75',
      '--out',
      path.join(tmpDir, 'tc1'),
    ],
    { cwd: ROOT, encoding: 'utf8' },
  ).trim(),
);
const tc1Ms = Math.round(performance.now() - tTc1Start);

const demoOut = sanitizePaths(
  execFileSync(process.execPath, [path.join(ROOT, 'scripts/demo.mjs')], {
    cwd: ROOT,
    encoding: 'utf8',
  }),
);
const testOutRaw = sanitizePaths(execFileSync('npm', ['test'], { cwd: ROOT, encoding: 'utf8' }));
const summarizeTestLine = (line) => {
  const trimmed = line.trim();
  if (trimmed.startsWith('ℹ ')) {
    return trimmed.replace(/duration_ms (\d+)\.\d+/, 'duration_ms $1ms');
  }
  const m = trimmed.match(/^✔\s+(.*?)\s+\((\d+(?:\.\d+)?)ms\)$/);
  if (!m) return trimmed;
  const label = m[1]
    .replace(' — Normal 2L Bring-Up Jig (RA6E2-eprj3): safe SWD pinout, CNC dogbone >=2.2mm, BOM, HIL CSV pass/fail', ': 2L RA6E2 SWD, dogbone>=2.2mm, BOM, HIL')
    .replace(' — 4L Multi-Layer Stress & L-Shaped Cavity (CyberTrack-A4): 108/108 100% routed, TRUE_POLYGON poka-yoke, POURED lock', ': 4L CyberTrack 108/108, TRUE_POLYGON, POURED')
    .replace(' — Injected Fault Detection (Track-Pad, Track-Via, Pad-Pad, Illegal Layer) -> Closed-Loop Fix -> Clean Re-Verify', ': fault injection -> closed-loop fix -> re-verify')
    .replace(' — Malformed Inputs, Zod CLI Flag Validation & 0-Probe Edge Case: exit 3, zero crash', ': malformed input & Zod flags (exit 3)')
    .replace(' — Live stdio MCP Server exposes annotated tools, auto-pitch verify, ICT plan, and error handling', ': live stdio MCP tools, auto-pitch, ICT plan')
    .replace(' — Electromechanical Top Press-Plate CAD (.dxf / .stl / .scad): watertight manifold & R12 DXF', ': 3D press-plate STL/DXF/SCAD watertight')
    .replace(' — Direct .zip Archive Input (CLI + SDK) & Zero-Install Browser Bundle Parity', ': .zip input & browser bundle parity')
    .replace(' — Hardware Stackup, Multi-Edge Header Sizing, Dual-Side Guard & Support-Post Courtyard Regressions', ': stackup, headers, dual-side & post regressions')
    .replace(' — 3D Sandwich Scene Payload, Native JLCEDA Pro .eext Extension & --eda-drc Graceful Fallback', ': 3D scene, .eext plugin & --eda-drc fallback')
    .replace('RA6E2-eprj3 (Apache-2.0, 2L) parses accurately and R(+theta)*M_y hits routed bottom tracks', 'RA6E2 (Apache-2.0, 2L) R(+theta)*M_y hits tracks')
    .replace('CyberTrack-A4 (Apache-2.0, 4L) parses 218 comps, 920 vias, 4 NPTH holes, and flags missing inner LAYER_PHYS', 'CyberTrack-A4 (4L) 218 comps, 920 vias, 4 NPTH')
    .replace('Strict semantic validator catches illegal PAD.layerId=15 blindspot missed by validate-source.js', 'Semantic validator catches illegal PAD.layerId=15')
    .replace('Layer 11 4-LINE board outline with 1-mil jitter stitches into exact closed rectangle (not pad bbox)', 'Layer 11 4-LINE outline stitches closed rect')
    .replace('POLY ARC/CARC tessellation, Layer 11 LINE+ARC stadium outline, largest-loop selection, and bbox fallback warning', 'POLY ARC/CARC & LINE+ARC outline tessellation')
    .replace('Legacy .zip archives (.epcb v1 or Standard Edition JSON) throw bilingual Chinese + English conversion guidance', 'Legacy .zip throws bilingual conversion hint')
    .replace('Interactive SVG microscope HTML includes zoom/pan controls, click inspector badge, layer toggles, and zero CDN', 'SVG microscope: zoom/pan, inspector, zero CDN')
    .replace('CRDT parser handles DOCHEAD segmentation, ticket resolution, and tombstones', 'CRDT parser: DOCHEAD, tickets & tombstones');
  const shortLabel = label.length > 68 ? `${label.slice(0, 67)}…` : label;
  return `✔ ${shortLabel} (${Math.round(Number(m[2]))}ms)`;
};
const testOutLines = testOutRaw
  .trim()
  .split('\n')
  .filter((l) => /^(\s*✔|ℹ (tests|pass|fail|duration_ms))/.test(l))
  .map(summarizeTestLine);
const testOut = testOutLines.join('\n');

const flashOut = sanitizePaths(
  execFileSync(
    'python3',
    [path.join(ROOT, 'out/demo/tc1-ra6e2-bringup/fixture_test.py'), '--flash-cmd'],
    { cwd: ROOT, encoding: 'utf8' },
  ).trim(),
);
const flashDisplayLines = flashOut
  .split('\n')
  .filter((l) => !l.trim().startsWith('#'))
  .join('\n');

const parseCsvRow = (line) => {
  const cols = [];
  let cur = '';
  let inQ = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQ && line[i + 1] === '"') { cur += '"'; i++; }
      else inQ = !inQ;
    } else if (ch === ',' && !inQ) {
      cols.push(cur); cur = '';
    } else {
      cur += ch;
    }
  }
  cols.push(cur);
  return cols;
};
const bomTc1Lines = fs
  .readFileSync(path.join(ROOT, 'out/demo/tc1-ra6e2-bringup/fixture_bom.csv'), 'utf8')
  .trim()
  .split('\n')
  .slice(0, 11)
  .map((line, idx) => {
    if (idx === 0) return 'Item | Channel | Part | Spec | Qty | Des';
    const c = parseCsvRow(line);
    const part = (c[3] || '').length > 34 ? `${c[3].slice(0, 33)}…` : (c[3] || '');
    const spec = (c[4] || '').length > 26 ? `${c[4].slice(0, 25)}…` : (c[4] || '');
    const des = (c[6] || '').length > 16 ? `${c[6].slice(0, 15)}…` : (c[6] || '');
    return `${c[0]} | ${c[1]} | ${part} | ${spec} | x${c[5]} | ${des}`;
  })
  .join('\n');

let badFlagErr = '';
try {
  execFileSync(
    process.execPath,
    [path.join(ROOT, 'dist/cli/index.js'), 'plan', path.join(ROOT, 'fixtures/ra6e2'), '--pogo=P999', '--json'],
    { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] },
  );
} catch (e) {
  badFlagErr = sanitizePaths(String(e.stderr ?? '').trim());
}

const demoLines = demoOut.trim().split('\n');
const sliceBetween = (startPrefix, endPrefix) => {
  const s = demoLines.findIndex((l) => l.startsWith(startPrefix));
  if (s < 0) return '';
  let e = endPrefix ? demoLines.findIndex((l, idx) => idx > s && l.startsWith(endPrefix)) : demoLines.length;
  if (e < 0) e = demoLines.length;
  return demoLines.slice(s, e).join('\n').trim();
};

const tc3Log = sliceBetween('[TC3]', '[TC4]');
const tc4Log = sliceBetween('[TC4]', '[HIL]');

const imgB64 = (relPath) => fs.readFileSync(path.join(ROOT, relPath)).toString('base64');
const offTc1Carrier = imgB64('docs/images/official-tc1-carrier.png');
const offTc1Guide = imgB64('docs/images/official-tc1-guide_plate.png');
const offTc2Carrier = imgB64('docs/images/official-tc2-carrier.png');
const offTc2Guide = imgB64('docs/images/official-tc2-guide_plate.png');

function esc(s) {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function wrapScene({ stepIdx, totalSteps, badge, title, subtitle, caption, bodyHtml }) {
  const pct = Math.round((stepIdx / totalSteps) * 100);
  return `<!doctype html>
<html lang="zh-CN"><head><meta charset="utf-8"/>
<style>
  * { box-sizing: border-box; }
  body {
    margin: 0; width: 1920px; height: 1080px;
    background: radial-gradient(circle at 12% 8%, #132340, #060a12 66%);
    color: #f8fafc;
    font-family: "PingFang SC", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
    padding: 28px 50px 22px;
    display: flex; flex-direction: column; justify-content: space-between; overflow: hidden;
  }
  .top { display: flex; justify-content: space-between; align-items: center; }
  .badge { background: rgba(32, 201, 151, 0.16); color: #63e6be; border: 1.5px solid #20c997; padding: 6px 16px; border-radius: 999px; font-size: 20px; font-weight: 700; }
  .tag { color: #ffd43b; font-size: 20px; font-weight: 700; letter-spacing: 0.3px; }
  h1 { margin: 10px 0 4px; font-size: 42px; line-height: 1.15; color: #ffffff; }
  .sub { font-size: 21px; color: #94a3b8; margin: 0 0 10px; }
  .content { flex: 1; display: flex; flex-direction: column; justify-content: center; gap: 14px; min-height: 0; overflow: hidden; }
  .grid2 { display: grid; grid-template-columns: 1fr 1fr; gap: 22px; align-items: stretch; min-height: 0; }
  .grid-split { display: grid; grid-template-columns: 1.08fr 0.92fr; gap: 20px; align-items: stretch; min-height: 0; }
  .grid-s6 { display: grid; grid-template-columns: 1.16fr 0.84fr; gap: 20px; align-items: stretch; min-height: 0; }
  .grid2 > *, .grid-split > *, .grid-s6 > * { min-height: 0; min-width: 0; }
  .card { background: rgba(14, 22, 38, 0.94); border: 1.5px solid #263857; border-radius: 14px; padding: 18px 22px; display: flex; flex-direction: column; justify-content: center; }
  .card h2 { margin: 0 0 10px; font-size: 23px; color: #74c0fc; }
  .card ul { margin: 0; padding-left: 22px; font-size: 19.5px; line-height: 1.52; color: #e2e8f0; }
  .term { background: #040810; border: 1.5px solid #2a3b5c; border-radius: 12px; overflow: hidden; box-shadow: 0 14px 36px rgba(0,0,0,0.48); display: flex; flex-direction: column; }
  .term-bar { background: #101a2d; padding: 8px 16px; display: flex; align-items: center; gap: 8px; border-bottom: 1px solid #1f2e4a; font-family: "SF Mono", Menlo, monospace; font-size: 14.5px; color: #94a3b8; }
  .dot { width: 11px; height: 11px; border-radius: 50%; display: inline-block; }
  pre { margin: 0; padding: 14px 18px; font-family: "SF Mono", Menlo, monospace; font-size: 15.5px; line-height: 1.40; color: #a5f3fc; white-space: pre-wrap; word-break: break-word; }
  .render-card { background: #050911; border: 1.5px solid #2d446b; border-radius: 14px; padding: 10px 14px 10px; display: flex; flex-direction: column; align-items: center; gap: 6px; box-shadow: 0 16px 40px rgba(0,0,0,0.55); }
  .render-hdr { width: 100%; display: flex; justify-content: space-between; align-items: center; gap: 10px; font-size: 15.5px; font-weight: 700; color: #e2e8f0; }
  .render-hdr span:first-child { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .pill-ok { background: rgba(32, 201, 151, 0.2); color: #63e6be; border: 1px solid #20c997; padding: 2px 10px; border-radius: 999px; font-size: 13px; font-weight: 700; white-space: nowrap; flex-shrink: 0; }
  .render-img { width: 737px; height: 520px; object-fit: contain; background: #000; border-radius: 8px; border: 1px solid #1e2d47; }
  .render-img-sm { width: 100%; height: 240px; object-fit: contain; background: #000; border-radius: 8px; border: 1px solid #1e2d47; }
  .kpi-row { display: grid; grid-template-columns: repeat(4, 1fr); gap: 14px; }
  .kpi { background: #0e192d; border: 1.5px solid #284066; border-radius: 12px; padding: 12px 16px; }
  .kpi .k { font-size: 15.5px; color: #94a3b8; }
  .kpi .v { font-size: 26px; font-weight: 800; color: #63e6be; margin-top: 2px; }
  .bottom { display: flex; flex-direction: column; gap: 8px; }
  .caption-bar { background: rgba(10, 15, 28, 0.96); border: 1.5px solid #334155; border-left: 6px solid #20c997; border-radius: 10px; padding: 12px 20px; font-size: 22px; line-height: 1.32; color: #f8fafc; font-weight: 600; text-align: center; }
  .prog-track { width: 100%; height: 5px; background: #172338; border-radius: 999px; overflow: hidden; }
  .prog-fill { width: ${pct}%; height: 100%; background: linear-gradient(90deg, #20c997, #74c0fc); }
</style></head>
<body>
  <div>
    <div class="top">
      <div class="badge">${esc(badge)}</div>
      <div class="tag">#嘉立创EDA AI生态热身赛 · 工具生态赛道 · ${stepIdx}/${totalSteps}</div>
    </div>
    <h1>${esc(title)}</h1>
    <p class="sub">${esc(subtitle)}</p>
  </div>
  <div class="content">${bodyHtml}</div>
  <div class="bottom">
    <div class="caption-bar">${esc(caption)}</div>
    <div class="prog-track"><div class="prog-fill"></div></div>
  </div>
</body></html>`;
}

/**
 * Transparent 1920x1080 HUD overlay composited on top of REAL Chrome-recorded 30fps 3D video clips!
 */
function wrapLiveOverlay({ stepIdx, totalSteps, badge, caption }) {
  const pct = Math.round((stepIdx / totalSteps) * 100);
  return `<!doctype html>
<html lang="zh-CN"><head><meta charset="utf-8"/>
<style>
  * { box-sizing: border-box; }
  html, body {
    margin: 0; width: 1920px; height: 1080px; background: transparent;
    font-family: "PingFang SC", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
    display: flex; flex-direction: column; justify-content: space-between; padding: 0;
    overflow: hidden;
  }
  .hud-top {
    width: 100%; display: flex; justify-content: space-between; align-items: center;
    padding: 8px 36px; height: 56px;
    background: linear-gradient(180deg, #0a0f1c 0%, #0d1424 100%);
    border-bottom: 1.5px solid #263857;
    box-shadow: 0 6px 20px rgba(0,0,0,0.45);
  }
  .live-pill {
    background: rgba(10, 15, 28, 0.96); color: #63e6be; border: 1.5px solid #20c997;
    padding: 4px 16px; border-radius: 999px; font-size: 18px; font-weight: 800;
  }
  .hud-tag {
    background: rgba(10, 15, 28, 0.96); color: #ffd43b; border: 1.5px solid #524214;
    padding: 4px 16px; border-radius: 999px; font-size: 18px; font-weight: 700;
  }
  .hud-bottom {
    width: 100%; display: flex; flex-direction: column; gap: 6px;
    padding: 10px 36px 10px;
    background: linear-gradient(180deg, #0a0f1c 0%, #070c16 100%);
    border-top: 1.5px solid #263857;
    box-shadow: 0 -8px 24px rgba(0,0,0,0.55);
  }
  .caption-bar {
    background: rgba(10, 15, 28, 0.96); border: 1.5px solid #334155; border-left: 6px solid #20c997;
    border-radius: 10px; padding: 9px 20px; font-size: 21px; line-height: 1.3; color: #f8fafc; font-weight: 700; text-align: center;
  }
  .prog-track { width: 100%; height: 5px; background: rgba(23, 35, 56, 0.96); border-radius: 999px; overflow: hidden; }
  .prog-fill { width: ${pct}%; height: 100%; background: linear-gradient(90deg, #20c997, #74c0fc); }
</style></head>
<body>
  <div class="hud-top">
    <div class="live-pill">🔴 实机录屏 · ${esc(badge)}</div>
    <div class="hud-tag">#嘉立创EDA AI生态热身赛 · ${stepIdx}/${totalSteps}</div>
  </div>
  <div class="hud-bottom">
    <div class="caption-bar">${esc(caption)}</div>
    <div class="prog-track"><div class="prog-fill"></div></div>
  </div>
</body></html>`;
}

const TOTAL = 7;

const scenes = [
  {
    name: '01-live-3d-hook',
    videoClip: CLIP_TC1,
    narration: '大家好，这是探针工坊 PogoForge。你现在看到的，就是纯浏览器零安装工作台里的实时 3D 五层机电压合仿真：拖入嘉立创专业版电路板，半秒生成 1 比 1 探针载板、1.2 毫米 FR4 狗骨定位框与水密三维压板，零后端、零大模型、离线直出全部 11 份生产文件。',
    overlayHtml: wrapLiveOverlay({
      stepIdx: 1,
      totalSteps: TOTAL,
      badge: '01 · 零安装纯前端 3D 五层三明治实机压合仿真（RA6E2 2L）',
      caption: '打开 xinorigin.github.io/pogoforge/ 0 点击直出 3D 五层三明治爆炸与弹簧压合仿真（纯本地离线）',
    }),
  },
  {
    name: '02-real-official-renders',
    narration: '不只看 3D 预览，每次代码推送都在云端直接拉起真实官方 4.1 无头引擎核验：双板工程原生识别，两层与四层全部四块板通过 5 mil 安全规则原生 DRC 零违规，并真实导出 G1、G2 四层内层 Gerber、狗骨 GKO、BOM 与 SMT 坐标。',
    html: wrapScene({
      stepIdx: 2,
      totalSteps: TOTAL,
      badge: '02 · 官方 EasyEDA / JLCEDA Pro v4.1.126 真实无头引擎直出',
      title: '官方内核实测：4 块板原生 DRC 0 违规 · 4L Gerber 与狗骨 GKO 直出',
      subtitle: 'GitHub Actions 云端真实运行 easyeda-pro-linux-x64-4.1.126（零 PS、零手工修图，全公开日志可复验）',
      caption: '官方 v4.1.126 真引擎实测：TC1 34/34 线 + TC2 215/215 四层线全加载 · 导出 .G1/.G2/.GKO/BOM/CPL · 原生 DRC 0 违规',
      bodyHtml: `
        <div class="grid2">
          <div class="render-card">
            <div class="render-hdr"><span>TC1 · RA6E2 2L 烧录架（官方 v4.1.126 渲染）</span><span class="pill-ok">9/9 布通 · DRC 0</span></div>
            <img class="render-img" src="data:image/png;base64,${offTc1Carrier}"/>
          </div>
          <div class="render-card">
            <div class="render-hdr"><span>TC2 · CyberTrack-A4 4L 108 针（红 L1:88 · 蓝 L2:24 · 黄 L15:37 · 绿 L16:66）</span><span class="pill-ok">215/215 · DRC 0</span></div>
            <img class="render-img" src="data:image/png;base64,${offTc2Carrier}"/>
          </div>
        </div>
        <div class="kpi-row">
          <div class="kpi"><div class="k">官方 v4.1.126 原生 DRC</div><div class="v">0 违规（4/4 板）</div></div>
          <div class="kpi"><div class="k">4L 内层铜线全加载</div><div class="v">215/215 线 · 0 丢过孔</div></div>
          <div class="kpi"><div class="k">CAD 落盘镜像残差</div><div class="v">0.000 mm</div></div>
          <div class="kpi"><div class="k">DUT POURED 铺铜锁</div><div class="v">100% LOCKED</div></div>
        </div>
      `,
    }),
  },
  {
    name: '03-live-3d-cybertrack',
    videoClip: CLIP_TC2,
    narration: '接着看五点五兆四层 L 形异形板 CyberTrack A4 实机演示：108 根 P50 探针 100% 四层布通，8.1 公斤弹力自动落位 4 根防弯支撑柱，L 形定位框自带 5 处 CNC 圆弧狗骨，顶层压板直接渲染实算出的 464 面水密 STL，还可一键切到可缩放显微镜精查每根走线。',
    overlayHtml: wrapLiveOverlay({
      stepIdx: 3,
      totalSteps: TOTAL,
      badge: '03 · CyberTrack-A4 四层 L 形 108 针 3D 爆炸图 + 可缩放显微镜',
      caption: '108/108 四层全通 · 8.10 kgf 弹簧压合 · 4 根防弯柱 SP1–SP4 · 464 面水密 STL 压板 · 交互缩放显微镜',
    }),
  },
  {
    name: '04-tc1-cli-bom-hil',
    narration: `再看硬件可采购与上台架细节：命令行 ${tc1Ms} 毫秒直出工程，定位框精准设定为 1.2 毫米 FR4，比 1.6 毫米目标板矮 0.4 毫米，彻底杜绝压死定位框；BOM 按打样、手焊、压板和标准整数铜柱加 0.5 毫米垫片清晰拆分；HIL 脚本自带完整 OpenOCD 目标配置与安全刷机开关。`,
    html: wrapScene({
      stepIdx: 4,
      totalSteps: TOTAL,
      badge: '04 · 1.2mm FR4 防压空栈叠 · 可采购分渠道 BOM · 实战 Python HIL',
      title: `从算法到真能买料装起来：${tc1Ms} ms 产线级交付包`,
      subtitle: '1.2mm 定位框留出 0.4mm DUT 压合余量 · 标准整数铜柱 + DIN988 0.5mm 垫片 · 自动匹配 MCU OpenOCD target',
      caption: `实机验证：1.2mm FR4 定位框防压空 · 标准整数铜柱+0.5mm垫片可直购 · fixture_test.py 支持 --run-flash 与多 GND 独立探针校验`,
      bodyHtml: `
        <div class="grid-split">
          <div style="display:flex; flex-direction:column; gap:12px; justify-content:center;">
            <div class="term">
              <div class="term-bar"><span>TC1 fixture_bom.csv（分渠道可采购：PCB / THT 探针 / 3D 压板 / 标准铜柱+垫片）</span></div>
              <pre style="font-size:12px; line-height:1.42; padding:10px 14px;">${esc(bomTc1Lines)}</pre>
            </div>
            <div class="term">
              <div class="term-bar"><span>$ python3 fixture_test.py --flash-cmd（自动识别 Renesas RA Target + 支持 --run-flash）</span></div>
              <pre style="font-size:13.2px; line-height:1.38; color:#8ce99a; padding:10px 14px;">${esc(flashDisplayLines)}</pre>
            </div>
          </div>
          <div style="display:flex; flex-direction:column; gap:12px; justify-content:center;">
            <div class="render-card">
              <div class="render-hdr"><span>官方渲染：TC1 1.2mm FR4 狗骨框（GKO 40×D01）</span><span class="pill-ok">喉宽 2.546mm</span></div>
              <img class="render-img-sm" src="data:image/png;base64,${offTc1Guide}"/>
            </div>
            <div class="render-card">
              <div class="render-hdr"><span>官方渲染：TC2 L 形 5 狗骨定位框（GKO 50×D01）</span><span class="pill-ok">TRUE_POLYGON</span></div>
              <img class="render-img-sm" src="data:image/png;base64,${offTc2Guide}"/>
            </div>
          </div>
        </div>
      `,
    }),
  },
  {
    name: '05-faults-linearc-bounds',
    narration: '针对评委和开发者自带板卡，解析器新增层 11 散线段与圆弧闭合拼环，并能识别旧版工程给出中英转换提示；故障注入全部精准拦截并闭环归零，畸形文件稳定退出码 3，可选过孔开窗满足零新增错误且原板铺铜哈希完全锁定。',
    html: wrapScene({
      stepIdx: 5,
      totalSteps: TOTAL,
      badge: '05 · 奇葩板卡防翻车（LINE/ARC 拼环）· 故障注入闭环 · Delta-0 铺铜锁',
      title: '双门禁容错 + 真实外部板卡鲁棒加固',
      subtitle: '支持 Layer 11 LINE/ARC 自动拼环与真圆弧细分 · 旧版 .epro/标准版友好指引 · MIT validate-source.js + 6 项几何 DRC',
      caption: 'TC3 故障全拦截→重铸归零 · TC4 退出码 3 零崩溃 · Layer 11 LINE/ARC 自动拼环防切边 · --patch-dut Delta-0 锁铜',
      bodyHtml: `
        <div class="grid2">
          <div class="term">
            <div class="term-bar"><span>TC3 · 注入焊盘/过孔短路与非法 layerId=15 → 拦截 → 重铸归零</span></div>
            <pre style="font-size:16.2px;">${esc(tc3Log)}</pre>
          </div>
          <div class="term">
            <div class="term-bar"><span>TC4 · 畸形文件 &amp; --pogo=P999 参数边界拦截（Exit 3）</span></div>
            <pre style="font-size:15.5px; color:#ffc078;">${esc(tc4Log)}\n\n$ pogoforge plan fixtures/ra6e2 --pogo=P999 --json\n${esc(badFlagErr)}</pre>
          </div>
        </div>
      `,
    }),
  },
  {
    name: '06-eext-mcp-17tests-ci',
    narration: `生态集成方面，不仅内置 3 工具 stdio MCP 与 npx 入口，还用同一套纯前端内核打包出 ${eextSizeKb} KB 嘉立创专业版原生 .eext 插件，菜单一键编译；CLI 新增本地真引擎 --eda-drc 桥接；本地 23 项单测与 19 块开源实板盲测全部零失败通过。`,
    html: wrapScene({
      stepIdx: 6,
      totalSteps: TOTAL,
      badge: '06 · 23/23 单测全绿 · 原生 .eext 插件 · 3 层 MCP · 云端真引擎 CI',
      title: '完整工具生态闭环：网页工作台 · 原生 .eext 插件 · CLI · MCP · CI',
      subtitle: '23 项单测覆盖 TC1–TC9（含 LINE/ARC、3D 压板、.eext 扩展、硬件栈叠与实时 MCP）+ 7 仓 19 块实板盲测全绿',
      caption: `npm test 23/23 PASS（TC1–TC9）· ${eextSizeKb} KB 原生 .eext 插件 · 3 层 MCP 完整透出 · 19 块实板 0 崩溃 · 云端真引擎 CI 全绿`,
      bodyHtml: `
        <div class="grid-s6">
          <div class="term">
            <div class="term-bar"><span>$ npm test（23/23 全部通过 · 覆盖 TC1–TC9 + 解析器 + 3D + .eext + MCP）</span></div>
            <pre style="font-size:13.5px; line-height:1.44; padding:12px 16px; white-space:pre;">${esc(testOut)}</pre>
          </div>
          <div class="card">
            <h2>嘉立创 EDA 深度集成与云端核验</h2>
            <ul style="font-size:18.5px;">
              <li><b>原生 <code>.eext</code> 编辑器扩展（${eextSizeKb} KB）</b>：复用纯前端内核，在嘉立创专业版顶部菜单一键编译 3 层治具 ZIP 或打开 3D 工作台。</li>
              <li><b>本地桌面桥接 + 3 层 MCP</b>：<code>verify --eda-drc</code> 直连 <code>lceda-pro</code> 原生 DRC；<code>dft_forge</code> 完整返回 DXF/STL/SCAD 与流形统计。</li>
              <li><b>云端官方 v4.1.126 CI</b>：4 板 <code>0 error / 0 warning</code>，实载 TC2 <code>215/215</code> 线，原生 DRC <b>4 板 0 违规</b>，实导 <code>.G1/.G2/.GKO/BOM/CPL</code>。</li>
              <li><b>真实开源盲测</b>：7 个 Apache-2.0/MIT 仓 <b>19/19 PASS</b>。</li>
            </ul>
          </div>
        </div>
      `,
    }),
  },
  {
    name: '07-closing',
    narration: '总结一下：G1 到 G5 全部机验达标，支持浏览器零点击直看 3D 五层压合，提供原生 .eext 插件与完整官方验厂 Release 包。只需要 Node 20，三行命令三分钟内就能完整复现，感谢评审！',
    html: wrapScene({
      stepIdx: 7,
      totalSteps: TOTAL,
      badge: '07 · 验收汇总、诚实边界与 5 秒体验 / 3 分钟复现',
      title: 'G1–G5 全绿 · MIT 开源 · 浏览器 3D 零安装直用',
      subtitle: '源码：https://github.com/XinOrigin/pogoforge · 3D 工作台：https://xinorigin.github.io/pogoforge/',
      caption: 'G1–G5 100% 机验达成 · 0 点击 3D 浏览器工作台 · 原生 .eext 插件 · Release 附官方 Gerber/BOM/CPL · #嘉立创EDA AI生态热身赛',
      bodyHtml: `
        <div class="grid2">
          <div class="card">
            <h2>ACCEPTANCE.md 目标验收（100% · 23/23 单测）</h2>
            <ul style="font-size:19px;">
              <li><b>G1 (20%)</b> 原生 CRDT + LINE/ARC 拼环 + R(+θ)·M_y + .zip 解析 → <b>PASS</b></li>
              <li><b>G2 (25%)</b> 双模式 DFT（真线段 stub 投影 + 禁扎槽孔 + 4 根防弯柱）→ <b>PASS</b></li>
              <li><b>G3 (30%)</b> 真引擎 0 DRC + 4L 108/108 + 1.2mm 狗骨框 + 3D 压板 → <b>PASS</b></li>
              <li><b>G4 (15%)</b> 3D 网页工作台 / 原生 .eext / CLI / 3 层 MCP / 实战 HIL → <b>PASS</b></li>
              <li><b>G5 (10%)</b> 仓库 MIT 开源 + 随附样例 Apache-2.0 + 19 板盲测 + 真引擎云端 CI → <b>PASS</b></li>
            </ul>
          </div>
          <div class="card">
            <h2>现有限制（诚实说明）与冷启动命令</h2>
            <ul style="font-size:18.5px;">
              <li>器件 3D 高度依赖内置封装表 + <code>--heights</code> JSON 覆盖。</li>
              <li>支持专业版 <code>.eprj3</code>、<code>.epcb2</code> 及 <code>.zip/.epro2</code>（旧版提供转换提示）。</li>
              <li>已完成官方 Linux v4.1.126 无头引擎 DRC/Gerber/BOM/CPL/渲染与 3D 压合仿真，暂未附带实体焊接照片。</li>
            </ul>
            <div class="term" style="margin-top:14px;"><pre style="font-size:19px; padding:12px 16px;">npm ci &amp;&amp; npm test &amp;&amp; npm run demo</pre></div>
          </div>
        </div>
      `,
    }),
  },
];

const TTS_VOICE = process.env.POGOFORGE_TTS_VOICE || 'zh-CN-YunxiNeural';
const TTS_RATE = process.env.POGOFORGE_TTS_RATE || '+15%';
console.log(`[Video] Rendering ${scenes.length} animated+evidence 1920x1080 scenes (${TTS_VOICE}, ${TTS_RATE})...`);
const segmentPaths = [];
let totalDur = 0;

for (let i = 0; i < scenes.length; i++) {
  const s = scenes[i];
  const rawAudioPath = path.join(tmpDir, `${s.name}.mp3`);
  const aiffPath = path.join(tmpDir, `${s.name}.aiff`);
  const wavPath = path.join(tmpDir, `${s.name}.wav`);
  const segMp4 = path.join(tmpDir, `${s.name}.mp4`);

  // Neural Mandarin TTS via uvx edge-tts (default: zh-CN-YunxiNeural), with offline macOS fallback
  let audioInput = rawAudioPath;
  try {
    execFileSync(
      'uvx',
      ['edge-tts', '--voice', TTS_VOICE, `--rate=${TTS_RATE}`, '--text', s.narration, '--write-media', rawAudioPath],
      { stdio: 'ignore', timeout: 30000 },
    );
  } catch {
    console.warn(`[Video] uvx edge-tts unavailable for ${s.name}, falling back to macOS Tingting`);
    execFileSync('say', ['-v', 'Tingting', '-r', '224', '-o', aiffPath, s.narration], { stdio: 'ignore' });
    audioInput = aiffPath;
  }

  execFileSync(
    'ffmpeg',
    [
      '-y',
      '-i',
      audioInput,
      '-af',
      'highpass=f=80,acompressor=threshold=-18dB:ratio=2.4:attack=15:release=120,loudnorm=I=-16:TP=-1.5:LRA=11,apad=pad_dur=0.40,aresample=48000',
      '-ac',
      '2',
      '-ar',
      '48000',
      wavPath,
    ],
    { stdio: 'ignore' },
  );

  const durStr = execFileSync(
    'ffprobe',
    ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', wavPath],
    { encoding: 'utf8' },
  ).trim();
  const durSec = Math.max(4.5, Number(durStr) || 8.0);
  totalDur += durSec;

  if (s.videoClip) {
    // Render transparent HUD PNG overlay and composite onto REAL animated 30fps Chrome clip!
    const ovHtml = path.join(tmpDir, `${s.name}-ov.html`);
    const ovPng = path.join(tmpDir, `${s.name}-ov.png`);
    fs.writeFileSync(ovHtml, s.overlayHtml, 'utf8');
    execFileSync(
      CHROME,
      [
        '--headless=new',
        '--disable-gpu',
        '--default-background-color=00000000',
        '--window-size=1920,1080',
        `--screenshot=${ovPng}`,
        `file://${ovHtml}`,
      ],
      { stdio: 'ignore' },
    );

    const clipDur = Number(
      execFileSync(
        'ffprobe',
        ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', s.videoClip],
        { encoding: 'utf8' },
      ).trim(),
    ) || 10.0;
    const speedFactor = (durSec / clipDur).toFixed(4);
    const fc = `[0:v]setpts=${speedFactor}*PTS,scale=1920:1080:out_range=limited:out_color_matrix=bt709,fps=30[bg];[bg][1:v]overlay=0:0:format=auto,fade=t=in:st=0:d=0.25,fade=t=out:st=${(durSec - 0.25).toFixed(2)}:d=0.25,scale=out_range=limited:out_color_matrix=bt709,setparams=range=tv:color_primaries=bt709:color_trc=bt709:colorspace=bt709,format=yuv420p[v]`;

    execFileSync(
      'ffmpeg',
      [
        '-y',
        '-i',
        s.videoClip,
        '-i',
        ovPng,
        '-i',
        wavPath,
        '-filter_complex',
        fc,
        '-map',
        '[v]',
        '-map',
        '2:a',
        '-t',
        durSec.toFixed(3),
        '-c:v',
        'libx264',
        '-preset',
        'medium',
        '-crf',
        '18',
        '-pix_fmt',
        'yuv420p',
        '-color_range',
        'tv',
        '-colorspace',
        'bt709',
        '-color_primaries',
        'bt709',
        '-color_trc',
        'bt709',
        '-r',
        '30',
        '-c:a',
        'aac',
        '-b:a',
        '192k',
        '-movflags',
        '+faststart',
        '-shortest',
        segMp4,
      ],
      { stdio: 'ignore' },
    );
  } else {
    const htmlPath = path.join(tmpDir, `${s.name}.html`);
    const pngPath = path.join(tmpDir, `${s.name}.png`);
    fs.writeFileSync(htmlPath, s.html, 'utf8');
    execFileSync(
      CHROME,
      [
        '--headless=new',
        '--disable-gpu',
        '--window-size=1920,1080',
        `--screenshot=${pngPath}`,
        `file://${htmlPath}`,
      ],
      { stdio: 'ignore' },
    );
    const vf = `scale=1920:1080:out_range=limited:out_color_matrix=bt709,fps=30,fade=t=in:st=0:d=0.25,fade=t=out:st=${(durSec - 0.25).toFixed(2)}:d=0.25,scale=out_range=limited:out_color_matrix=bt709,setparams=range=tv:color_primaries=bt709:color_trc=bt709:colorspace=bt709,format=yuv420p`;
    execFileSync(
      'ffmpeg',
      [
        '-y',
        '-loop',
        '1',
        '-t',
        durSec.toFixed(3),
        '-i',
        pngPath,
        '-i',
        wavPath,
        '-vf',
        vf,
        '-c:v',
        'libx264',
        '-preset',
        'medium',
        '-crf',
        '18',
        '-pix_fmt',
        'yuv420p',
        '-color_range',
        'tv',
        '-colorspace',
        'bt709',
        '-color_primaries',
        'bt709',
        '-color_trc',
        'bt709',
        '-r',
        '30',
        '-c:a',
        'aac',
        '-b:a',
        '192k',
        '-movflags',
        '+faststart',
        '-shortest',
        segMp4,
      ],
      { stdio: 'ignore' },
    );
  }

  console.log(`  [${i + 1}/${scenes.length}] ${s.name} (${s.videoClip ? 'LIVE-3D' : 'CARD'}): ${durSec.toFixed(2)}s`);
  segmentPaths.push(segMp4);
}

fs.mkdirSync(path.dirname(OUT_MP4), { recursive: true });
const concatList = path.join(tmpDir, 'concat.txt');
fs.writeFileSync(concatList, segmentPaths.map((p) => `file '${p}'`).join('\n') + '\n', 'utf8');

execFileSync(
  'ffmpeg',
  [
    '-y',
    '-f',
    'concat',
    '-safe',
    '0',
    '-i',
    concatList,
    '-vf',
    'scale=out_range=limited:out_color_matrix=bt709,setparams=range=tv:color_primaries=bt709:color_trc=bt709:colorspace=bt709,format=yuv420p',
    '-c:v',
    'libx264',
    '-preset',
    'medium',
    '-crf',
    '18',
    '-pix_fmt',
    'yuv420p',
    '-color_range',
    'tv',
    '-colorspace',
    'bt709',
    '-color_primaries',
    'bt709',
    '-color_trc',
    'bt709',
    '-r',
    '30',
    '-c:a',
    'aac',
    '-b:a',
    '192k',
    '-movflags',
    '+faststart',
    OUT_MP4,
  ],
  { stdio: 'ignore' },
);

const stat = fs.statSync(OUT_MP4);
const probe = execFileSync(
  'ffprobe',
  ['-v', 'error', '-show_entries', 'format=duration:stream=codec_type,codec_name,avg_frame_rate', '-of', 'compact', OUT_MP4],
  { encoding: 'utf8' },
).trim();
console.log(`[Video] Saved ${OUT_MP4} (${(stat.size / (1024 * 1024)).toFixed(2)} MB, total ~${totalDur.toFixed(1)}s)`);
console.log(`[Video] ffprobe: ${probe}`);
fs.rmSync(tmpDir, { recursive: true, force: true });

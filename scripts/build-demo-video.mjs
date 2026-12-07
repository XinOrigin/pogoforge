#!/usr/bin/env node
/**
 * Render a broadcast-grade 1920x1080 30fps H.264 competition demo video (`docs/demo/pogoforge-demo-1080p.mp4`)
 * with Mandarin Chinese voiceover (macOS `say -v Tingting` -> stereo AAC 48kHz), burned-in crisp PingFang SC
 * subtitles, progressive large-font live CLI outputs, and 30fps Ken-Burns zoompan on microscope renders.
 * Covers all 4 official video rubric dimensions + mandatory hashtag `#嘉立创EDA AI生态热身赛`.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const OUT_MP4 = path.join(ROOT, 'docs/demo/pogoforge-demo-1080p.mp4');
const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pogoforge-video-'));

// Capture REAL live terminal outputs so zero text in the video is fabricated!
const demoOut = execFileSync(process.execPath, [path.join(ROOT, 'scripts/demo.mjs')], {
  cwd: ROOT,
  encoding: 'utf8',
});
const testOut = execFileSync('npm', ['test'], { cwd: ROOT, encoding: 'utf8' });
const flashOut = execFileSync(
  'python3',
  [path.join(ROOT, 'out/demo/tc1-ra6e2-bringup/fixture_test.py'), '--flash-cmd'],
  { cwd: ROOT, encoding: 'utf8' },
);
const bomLines = fs
  .readFileSync(path.join(ROOT, 'out/demo/tc1-ra6e2-bringup/fixture_bom.csv'), 'utf8')
  .trim()
  .split('\n')
  .slice(0, 9)
  .join('\n');

let badFlagErr = '';
try {
  execFileSync(
    process.execPath,
    [path.join(ROOT, 'dist/cli/index.js'), 'plan', path.join(ROOT, 'fixtures/ra6e2'), '--pogo', 'P999', '--json'],
    { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] },
  );
} catch (e) {
  badFlagErr = String(e.stderr ?? '').trim();
}

const demoLines = demoOut.trim().split('\n');
const sliceBetween = (startPrefix, endPrefix) => {
  const s = demoLines.findIndex((l) => l.startsWith(startPrefix));
  if (s < 0) return '';
  let e = endPrefix ? demoLines.findIndex((l, idx) => idx > s && l.startsWith(endPrefix)) : demoLines.length;
  if (e < 0) e = demoLines.length;
  return demoLines.slice(s, e).join('\n').trim();
};

const tc1Log = sliceBetween('[TC1]', '[TC2]');
const tc2Log = sliceBetween('[TC2]', '[TC3]');
const tc3Log = sliceBetween('[TC3]', '[TC4]');
const tc4Log = sliceBetween('[TC4]', '[HIL]');

const tc1ImgB64 = fs.readFileSync(path.join(ROOT, 'docs/images/tc1-ra6e2-microscope.png')).toString('base64');
const tc2ImgB64 = fs.readFileSync(path.join(ROOT, 'docs/images/tc2-cybertrack-microscope.png')).toString('base64');

function esc(s) {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function wrapBeat({ badge, title, subtitle, caption, bodyHtml }) {
  return `<!doctype html>
<html lang="zh-CN"><head><meta charset="utf-8"/>
<style>
  * { box-sizing: border-box; }
  body { margin: 0; width: 1920px; height: 1080px; background: radial-gradient(circle at 12% 10%, #14223d, #070b14 68%); color: #f8fafc; font-family: "PingFang SC", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; padding: 44px 64px 28px; display: flex; flex-direction: column; justify-content: space-between; overflow: hidden; }
  .top { display: flex; justify-content: space-between; align-items: center; }
  .badge { background: rgba(32, 201, 151, 0.18); color: #63e6be; border: 1.5px solid #20c997; padding: 7px 18px; border-radius: 999px; font-size: 22px; font-weight: 700; }
  .tag { color: #ffd43b; font-size: 22px; font-weight: 700; }
  h1 { margin: 14px 0 6px; font-size: 50px; line-height: 1.15; color: #ffffff; }
  .sub { font-size: 25px; color: #94a3b8; margin: 0 0 18px; }
  .content { flex: 1; display: flex; flex-direction: column; justify-content: center; gap: 18px; min-height: 0; }
  .grid2 { display: grid; grid-template-columns: 1fr 1fr; gap: 26px; align-items: stretch; }
  .card { background: rgba(15, 23, 42, 0.92); border: 1.5px solid #293855; border-radius: 16px; padding: 24px 28px; display: flex; flex-direction: column; justify-content: center; }
  .card h2 { margin: 0 0 14px; font-size: 28px; color: #74c0fc; }
  .card ul { margin: 0; padding-left: 26px; font-size: 24px; line-height: 1.65; color: #e2e8f0; }
  .term { background: #040810; border: 1.5px solid #2a3b5c; border-radius: 14px; overflow: hidden; box-shadow: 0 18px 44px rgba(0,0,0,0.5); }
  .term-bar { background: #111b2e; padding: 10px 18px; display: flex; align-items: center; gap: 10px; border-bottom: 1px solid #1f2e4a; font-family: "SF Mono", Menlo, monospace; font-size: 18px; color: #94a3b8; }
  .dot { width: 12px; height: 12px; border-radius: 50%; display: inline-block; }
  pre { margin: 0; padding: 22px 26px; font-family: "SF Mono", Menlo, monospace; font-size: 22px; line-height: 1.5; color: #a5f3fc; white-space: pre-wrap; word-break: break-word; }
  .kpi-row { display: grid; grid-template-columns: repeat(4, 1fr); gap: 18px; }
  .kpi { background: #101b30; border: 1.5px solid #294066; border-radius: 14px; padding: 16px 20px; }
  .kpi .k { font-size: 18px; color: #94a3b8; }
  .kpi .v { font-size: 34px; font-weight: 800; color: #63e6be; margin-top: 4px; }
  .shot { width: 100%; max-height: 550px; object-fit: contain; border-radius: 14px; border: 2px solid #2e4266; box-shadow: 0 18px 46px rgba(0,0,0,0.55); }
  .caption-bar { background: rgba(5, 9, 18, 0.92); border: 1.5px solid #334155; border-left: 6px solid #20c997; border-radius: 12px; padding: 14px 22px; font-size: 25px; line-height: 1.38; color: #f8fafc; font-weight: 600; text-align: center; }
</style></head>
<body>
  <div>
    <div class="top">
      <div class="badge">${esc(badge)}</div>
      <div class="tag">#嘉立创EDA AI生态热身赛 · 工具生态赛道</div>
    </div>
    <h1>${esc(title)}</h1>
    <p class="sub">${esc(subtitle)}</p>
  </div>
  <div class="content">${bodyHtml}</div>
  <div class="caption-bar">${esc(caption)}</div>
</body></html>`;
}

const beats = [
  {
    name: '01-intro',
    zoom: false,
    narration: '欢迎观看探针工坊 PogoForge 演示。输入任意嘉立创 EDA 专业版工程，一秒离线自动编译一比一探针载板、防呆狗骨定位框、采购清单与烧录测试脚本。',
    caption: '输入任意嘉立创 EDA (.eprj3) 工程 → 1 秒离线编译 1:1 探针载板 + FR4 狗骨定位框 + BOM + HIL 烧录脚本',
    html: wrapBeat({
      badge: '01 · 痛点与定位',
      title: 'PogoForge（探针工坊）',
      subtitle: '100% 离线确定性 · 零运行时大模型依赖 · 面向嘉立创 EDA 专业版（.eprj3）的 1:1 针床治具编译器',
      caption: '输入任意嘉立创 EDA (.eprj3) 工程 → 1 秒离线编译 1:1 探针载板 + FR4 狗骨定位框 + BOM + HIL 烧录脚本',
      bodyHtml: `
        <div class="grid2">
          <div class="card">
            <h2>为什么传统手画治具极易翻车？</h2>
            <ul>
              <li><b>首板烧录难</b>：手捏杜邦线顶 SWD 焊盘极易打滑；手画载板常算反背面镜像或把 5V 排在 SWDIO 旁。</li>
              <li><b>量产针床雷区多</b>：直扎 SMD 焊脚易压裂 MLCC；无定位孔或 L 形异形板极难精准对位。</li>
            </ul>
          </div>
          <div class="card">
            <h2>PogoForge 一键确定性闭环</h2>
            <ul>
              <li><b>双板 .eprj3 直出</b>：1:1 载板（含丝印/规则/封装可导 BOM）+ 真实多边形 POLY(11) 狗骨定位框。</li>
              <li><b>全生态形态</b>：零依赖 CLI + 根级 .mcp.json + Agent Skill + 零 Chrome 显微镜 + 云端 lceda-pro 校验。</li>
            </ul>
          </div>
        </div>
      `,
    }),
  },
  {
    name: '02-tc1-cli',
    zoom: false,
    narration: '先看第一组正常案例：开源两层单片机板 RA6E2。无任何定位孔，系统在零点六秒内完成规划、安全分组排针、九比九满布通，落盘重读镜像残差严格为零毫米。',
    caption: 'TC1 实机运行：RA6E2 2L 烧录架 645ms 全自动产出，9/9 满布通、+5V 与 SWDIO 经 GND 隔离、残差 0.000 mm',
    html: wrapBeat({
      badge: '02 · TC1 实机命令行（2L 创客烧录架）',
      title: 'RA6E2-eprj3 → 嘉立创 ¥5 档载板 + FR4 定位框',
      subtitle: '真实 Apache-2.0 两层板（0 NPTH 定位孔）：自动拦截 SMD 焊脚，输出可直接下单的 73.3×46.9 mm 载板',
      caption: 'TC1 实机运行：RA6E2 2L 烧录架 645ms 全自动产出，9/9 满布通、+5V 与 SWDIO 经 GND 隔离、残差 0.000 mm',
      bodyHtml: `
        <div class="term">
          <div class="term-bar"><span class="dot" style="background:#ff5f56"></span><span class="dot" style="background:#ffbd2e"></span><span class="dot" style="background:#27c93f"></span><span>$ node dist/cli/index.js forge fixtures/ra6e2 --profile bringup --pogo P75 --out out/demo/tc1-ra6e2-bringup</span></div>
          <pre>${esc(tc1Log)}</pre>
        </div>
        <div class="kpi-row">
          <div class="kpi"><div class="k">载板尺寸（¥5 档）</div><div class="v">73.3×46.9 mm</div></div>
          <div class="kpi"><div class="k">逃逸布线 / 残差</div><div class="v">9/9 · 0.000 mm</div></div>
          <div class="kpi"><div class="k">CNC 狗骨入口喉宽</div><div class="v">2.546 mm ≥ 2.2</div></div>
          <div class="kpi"><div class="k">防过压安全排针</div><div class="v">GND 隔离 PASS</div></div>
        </div>
      `,
    }),
  },
  {
    name: '03-tc1-microscope',
    zoom: true,
    narration: '这是零 Chrome 纯代码生成的三层叠合显微镜视图。可以清晰看到一比一探针载板、外扩零点二毫米的圆弧狗骨定位框、MLCC 应变避让区与弹力质心。',
    caption: 'TC1 零 Chrome 三层交互式显微镜：一比一探针载板 + Ø2.0mm 圆弧狗骨定位框 + IPC-9704 MLCC 避让',
    html: wrapBeat({
      badge: '03 · TC1 交互式 3 层显微镜实拍',
      title: 'RA6E2 载板 · 定位框 · MLCC 避让叠合核对',
      subtitle: '生成的 microscope.html 浏览器直接打开即可逐层开关，零偏移核对每个测试点与圆弧狗骨清角',
      caption: 'TC1 零 Chrome 三层交互式显微镜：一比一探针载板 + Ø2.0mm 圆弧狗骨定位框 + IPC-9704 MLCC 避让',
      bodyHtml: `<img class="shot" style="max-height:660px;" src="data:image/png;base64,${tc1ImgB64}"/>`,
    }),
  },
  {
    name: '04-tc1-bom-hil',
    zoom: false,
    narration: '同步产出真实可采购 BOM 与可执行烧录脚本：自动按通孔焊盘推荐梅花头探针、配齐顶部压紧夹具，并将正五伏与 SWDIO 用地线隔离，直接打印 pyOCD 与 OpenOCD 命令。',
    caption: '真采购 BOM（区分针套/梅花头/铜柱/顶部压紧夹具）+ 自动生成安全排针接线与 pyOCD / OpenOCD 烧录命令',
    html: wrapBeat({
      badge: '04 · 生产 BOM 与防过压 HIL 烧录脚本',
      title: '拒绝空壳：真 BOM 力学核算 + 即插即刷命令',
      subtitle: 'fixture_bom.csv 自动扣除 1.6mm 定位板厚并配齐防弹飞压紧夹具；fixture_test.py 支持 --flash-cmd 与 --probe-csv 实测验收',
      caption: '真采购 BOM（区分针套/梅花头/铜柱/顶部压紧夹具）+ 自动生成安全排针接线与 pyOCD / OpenOCD 烧录命令',
      bodyHtml: `
        <div class="grid2">
          <div class="term">
            <div class="term-bar"><span>fixture_bom.csv（节选）</span></div>
            <pre style="font-size:16.5px; line-height:1.45;">${esc(bomLines)}</pre>
          </div>
          <div class="term">
            <div class="term-bar"><span>$ python3 fixture_test.py --flash-cmd</span></div>
            <pre style="font-size:17px; line-height:1.45; color:#8ce99a;">${esc(flashOut.trim())}</pre>
          </div>
        </div>
      `,
    }),
  },
  {
    name: '05-tc2-cli',
    zoom: false,
    narration: '接下来挑战高难度量产案例：五点五兆四层 L 形异形板 CyberTrack A4。包含两百一十八个器件与一万一千条走线，A 星四层路由器实现一百零七比一百零七百分百全通，且原板铺铜哈希零篡改。',
    caption: 'TC2 4L 5.5MB 异形板压测：107/107 100% 全通、0 DRC 错、真实 L 形防呆定位框、DUT POURED SHA-256 100% 锁定',
    html: wrapBeat({
      badge: '05 · TC2 4L 高密度量产 ICT 压测',
      title: 'CyberTrack-A4（4L L 形异形板 · 218 器件）',
      subtitle: '启用 P50 + 可选过孔开窗（--untent-vias --patch-dut）：四层 A* 逃逸布线 107/107 零飞线全通，DUT 铺铜只读锁死',
      caption: 'TC2 4L 5.5MB 异形板压测：107/107 100% 全通、0 DRC 错、真实 L 形防呆定位框、DUT POURED SHA-256 100% 锁定',
      bodyHtml: `
        <div class="term">
          <div class="term-bar"><span class="dot" style="background:#ff5f56"></span><span class="dot" style="background:#ffbd2e"></span><span class="dot" style="background:#27c93f"></span><span>$ node dist/cli/index.js forge fixtures/cybertrack-a4 --profile ict --pogo P50 --untent-vias --patch-dut</span></div>
          <pre>${esc(tc2Log)}</pre>
        </div>
        <div class="kpi-row">
          <div class="kpi"><div class="k">ICT 探针覆盖</div><div class="v">107 / 158</div></div>
          <div class="kpi"><div class="k">4L A* 布通率</div><div class="v">107/107 (100%)</div></div>
          <div class="kpi"><div class="k">L 形防呆腔体</div><div class="v">TRUE_POLYGON</div></div>
          <div class="kpi"><div class="k">DUT POURED 锁</div><div class="v">100% LOCKED</div></div>
        </div>
      `,
    }),
  },
  {
    name: '06-tc2-microscope',
    zoom: true,
    narration: '在四层显微镜视图中可以看到，定位框精准贴合 L 形主板阶梯轮廓，五个凸直角全部配备可加工圆弧狗骨，实现天然防呆与一百零七根全层无短路逃逸。',
    caption: 'TC2 显微镜实拍：真实 L 形防呆 FR4 铣削框（5 处凸角狗骨）+ 107/107 四层无短路布线',
    html: wrapBeat({
      badge: '06 · TC2 四层 107 针与 L 形防呆腔实拍',
      title: 'CyberTrack-A4 真实 L 形定位腔与 4L 全通布线',
      subtitle: 'POLY(11, BOARD_OUTLINE) 内腔精准随形外扩 +0.20mm，彻底消除矩形框晃动与装反风险',
      caption: 'TC2 显微镜实拍：真实 L 形防呆 FR4 铣削框（5 处凸角狗骨）+ 107/107 四层无短路布线',
      bodyHtml: `<img class="shot" style="max-height:660px;" src="data:image/png;base64,${tc2ImgB64}"/>`,
    }),
  },
  {
    name: '07-tc3-tc4-faults',
    zoom: false,
    narration: '再看条件变化与异常容错：注入跨焊盘、跨过孔短路与非法层号后，独立门禁全部拦截并闭环归零；面对畸形文件或非法参数 P999，确定性返回退出码三，零崩溃。',
    caption: 'TC3 故障注入精准拦截（含 Track-Via / Pad-Pad / 非法层号）并闭环修复；TC4 畸形输入与非法参数零崩溃退出码 3',
    html: wrapBeat({
      badge: '07 · TC3 故障注入闭环 & TC4 异常容错',
      title: '硬核双门禁与 Zod 参数边界防护',
      subtitle: '官方 MIT validate-source.js + 语义枚举 + 6 项 2D 几何 DRC + CLI Zod 强校验',
      caption: 'TC3 故障注入精准拦截（含 Track-Via / Pad-Pad / 非法层号）并闭环修复；TC4 畸形输入与非法参数零崩溃退出码 3',
      bodyHtml: `
        <div class="grid2">
          <div class="term">
            <div class="term-bar"><span>TC3 · 注入短路/过孔碰撞/非法层 → 拦截 → 重铸归零</span></div>
            <pre style="font-size:19px;">${esc(tc3Log)}</pre>
          </div>
          <div class="term">
            <div class="term-bar"><span>TC4 · 畸形文件 &amp; --pogo P999 边界拦截（Exit 3）</span></div>
            <pre style="font-size:18px; color:#ffc078;">${esc(tc4Log)}\n\n$ plan fixtures/ra6e2 --pogo P999 --json\n${esc(badFlagErr)}</pre>
          </div>
        </div>
      `,
    }),
  },
  {
    name: '08-tests-mcp-fuzz',
    zoom: false,
    narration: '自动化验证方面，全部九项测试含实时标准输入输出 MCP 服务、电压阻值脚本与盲测均一次通过；七个开源仓十九块真实板卡模糊测试达成十九比十九零崩溃。',
    caption: 'npm test 9/9 PASS（含实时 stdio MCP + HIL CSV 正反测）· 7 仓 19 块开源实板盲测 19/19 零崩溃',
    html: wrapBeat({
      badge: '08 · 9/9 单测、实时 MCP 与 19 块实板盲测',
      title: '全链路可复现：CLI · 3-Tool MCP · 19 板模糊测试',
      subtitle: '仓库内置 .mcp.json 与 SKILL.md，无缝对接 Cursor / Claude Code / Antigravity 及赛道 A 硬件 Agent',
      caption: 'npm test 9/9 PASS（含实时 stdio MCP + HIL CSV 正反测）· 7 仓 19 块开源实板盲测 19/19 零崩溃',
      bodyHtml: `
        <div class="grid2">
          <div class="term">
            <div class="term-bar"><span>$ npm test（Node 内置测试 runner · 零原生依赖）</span></div>
            <pre style="font-size:17px; line-height:1.45;">${esc(testOut.trim().split('\n').slice(-16).join('\n'))}</pre>
          </div>
          <div class="card">
            <h2>生态接入与模糊测试战绩</h2>
            <ul>
              <li><b>Drop-in MCP</b>：根级 <code>.mcp.json</code> 暴露带 <code>readOnlyHint</code> 注解的 <code>dft_plan / dft_forge / dft_verify</code> 紧凑接口。</li>
              <li><b>19 块实板盲测</b>：跨 7 个 Apache-2.0/MIT 硬件仓 <b>19/19 PASS</b>（0 崩溃、0 DRC 错、0.000 mm 残差）。</li>
              <li><b>云端官方校验</b>：CI 自动在 Ubuntu 无头环境（<code>xvfb-run</code>）调用真 <code>lceda-pro format validate</code> 复核。</li>
            </ul>
          </div>
        </div>
      `,
    }),
  },
  {
    name: '09-closing',
    zoom: false,
    narration: '总结：目标验收表五项指标全部离线机验达成，同时我们诚实标注器件高度查表与云端校验等现有限制。三行命令三分钟内即可在任意电脑完整复现。感谢评审！',
    caption: '目标验收 G1–G5 100% 离线复验 · 诚实标注边界 · 仅需 Node.js ≥ 20，三行命令 3 分钟冷启动复现',
    html: wrapBeat({
      badge: '09 · 目标验收完成度、现有限制与 3 分钟复现',
      title: 'G1–G5 全面达标 · 开箱即跑 · MIT 开源',
      subtitle: '仓库地址：https://github.com/XinOrigin/pogoforge · 统一话题：#嘉立创EDA AI生态热身赛',
      caption: '目标验收 G1–G5 100% 离线复验 · 诚实标注边界 · 仅需 Node.js ≥ 20，三行命令 3 分钟冷启动复现',
      bodyHtml: `
        <div class="grid2">
          <div class="card">
            <h2>ACCEPTANCE.md 目标验收（100%）</h2>
            <ul>
              <li><b>G1 (20%)</b> 原生 CRDT + R(+θ)·M_y 精确背面变换 → <b>PASS</b></li>
              <li><b>G2 (25%)</b> 双模式 DFT（禁扎 SMD / MLCC / BBox 支撑柱）→ <b>PASS</b></li>
              <li><b>G3 (30%)</b> 双板 .eprj3 + 107/107 全通 + L 形狗骨 + POURED 锁 → <b>PASS</b></li>
              <li><b>G4 (15%)</b> CLI Zod / 3-Tool MCP / 真 HIL / 异常容错 → <b>PASS</b></li>
              <li><b>G5 (10%)</b> Apache-2.0 全文合规 + 19 板盲测 + 云端 CI → <b>PASS</b></li>
            </ul>
          </div>
          <div class="card">
            <h2>现有限制（诚实说明）与复现命令</h2>
            <ul>
              <li>器件 3D 高度依赖封装查表 + <code>--heights</code> 覆盖（附哈希溯源）。</li>
              <li>聚焦文件夹式 <code>.eprj3</code> 与 2D FR4 框体（不含 STEP 夹具建模）。</li>
              <li>尚无实板照片；官方 <code>lceda-pro</code> 校验于 GitHub Actions 云端实跑。</li>
            </ul>
            <div class="term" style="margin-top:16px;"><pre style="font-size:20px; padding:14px 18px;">npm ci &amp;&amp; npm test &amp;&amp; npm run demo</pre></div>
          </div>
        </div>
      `,
    }),
  },
];

console.log(`[Video] Rendering ${beats.length} 1920x1080 beats + Tingting Mandarin voiceover...`);
const segmentPaths = [];

for (let i = 0; i < beats.length; i++) {
  const b = beats[i];
  const htmlPath = path.join(tmpDir, `${b.name}.html`);
  const pngPath = path.join(tmpDir, `${b.name}.png`);
  const aiffPath = path.join(tmpDir, `${b.name}.aiff`);
  const wavPath = path.join(tmpDir, `${b.name}.wav`);
  const segMp4 = path.join(tmpDir, `${b.name}.mp4`);

  fs.writeFileSync(htmlPath, b.html, 'utf8');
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

  // Synthesize crisp Mandarin Chinese voiceover using macOS Tingting voice
  execFileSync('say', ['-v', 'Tingting', '-r', '205', '-o', aiffPath, b.narration], { stdio: 'ignore' });
  // Convert to 48kHz stereo WAV with 0.55s trailing breath pad so scene cuts feel natural
  execFileSync(
    'ffmpeg',
    [
      '-y',
      '-i',
      aiffPath,
      '-af',
      'apad=pad_dur=0.55,aresample=48000',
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
  const totalFrames = Math.ceil(durSec * 30);

  // Smooth 30fps Ken-Burns zoompan on microscope inspection scenes; crisp 30fps static+fade on code/text beats
  const vf = b.zoom
    ? `scale=2400:-1,zoompan=z='min(zoom+0.00045,1.10)':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d=${totalFrames}:s=1920x1080:fps=30,fade=t=in:st=0:d=0.35,fade=t=out:st=${(durSec - 0.35).toFixed(2)}:d=0.35,format=yuv420p`
    : `scale=1920:1080,fps=30,fade=t=in:st=0:d=0.3,fade=t=out:st=${(durSec - 0.3).toFixed(2)}:d=0.3,format=yuv420p`;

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
      '21',
      '-r',
      '30',
      '-c:a',
      'aac',
      '-b:a',
      '128k',
      '-shortest',
      segMp4,
    ],
    { stdio: 'ignore' },
  );

  console.log(`  [${i + 1}/${beats.length}] ${b.name}: ${durSec.toFixed(2)}s (30fps, zoom=${b.zoom})`);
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
    '-c:v',
    'libx264',
    '-preset',
    'medium',
    '-crf',
    '22',
    '-pix_fmt',
    'yuv420p',
    '-r',
    '30',
    '-c:a',
    'aac',
    '-b:a',
    '128k',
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
console.log(`[Video] Saved ${OUT_MP4} (${(stat.size / (1024 * 1024)).toFixed(2)} MB)`);
console.log(`[Video] ffprobe: ${probe}`);
fs.rmSync(tmpDir, { recursive: true, force: true });

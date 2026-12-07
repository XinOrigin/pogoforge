# PogoForge 2.0（探针工坊）

> **面向嘉立创 EDA 专业版（`.eprj3`）的双模式高密度 DFT 求解与 1:1 零偏移针床载板 + FR4 狗骨定位框自动编译引擎**
>
> **参赛赛道**：工具生态赛道（CLI · SDK · 零配置 MCP · Agent Skill · CI 脚本）  
> **统一参赛话题**：`#嘉立创EDA AI生态热身赛`

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
[![Node >=20](https://img.shields.io/badge/Node.js-%3E%3D20-339933.svg)](https://nodejs.org)
[![Offline Deterministic](https://img.shields.io/badge/Runtime-100%25%20Offline%20Deterministic-20c997.svg)](#)

---

## 为什么做 PogoForge？（直击真痛点）

硬件工程师和创客每次打样或小批量 PCBA 投产时，都会面临两个极耗人工且极易翻车的工程痛点：
1. **创客/研发首板调试**：手捏杜邦线顶在 `SWDIO`/`SWCLK`/`UART`/`3V3` 焊盘上烧录极易打滑短路，手画一块 1:1 探针烧录架又耗时且容易把背面镜像算反；
2. **量产 NPI/ICT 针床治具**：手工挑选数十上百个测试点既要躲避高器件、大尺寸 MLCC 陶瓷电容微应变区（IPC-9704，防止顶针压裂电容），又要严禁直接扎在已回流焊的 SMD 焊脚上，还要平衡顶针总弹力与防弯支撑柱，最后镜像绘制载板 PCB 和 CNC 铣槽定位框，哪怕 **1 个坐标镜像错误** 就会报废整套治具。

**PogoForge 2.0（探针工坊）** 是 100% 离线、零运行时大模型依赖的确定性 EDA 编译引擎：输入任意真实的嘉立创 EDA 专业版 `.eprj3` / `.epcb2` 工程，**1 秒内** 输出：
- **单工程双板 FR4 三明治 `.eprj3`**（直接可被嘉立创 EDA 打开、可下单打样）：
  1. `pcb/carrier.epcb2`：1:1 零偏移（`0.000 mm` CAD 镜像残差）探针载板 PCB，内嵌真实 `FOOTPRINT` + `DEVICE` + `COMPONENT` + `PAD_NET`（含 LCSC 料号，导出 BOM/贴片坐标非空），自动完成 2L/4L 无短路逃逸布线（带硬几何 DRC 门禁，宁诚实报 `UNROUTED` 绝不短路）；
  2. `pcb/guide_plate.epcb2`：0 铜皮 1.6 mm FR4 定位框（采用官方规范 `FILL(layerId: 12, fillStyle: "SOLID")` 铣槽腔体，内置 **`+0.20 mm` CNC 滑动配合公差**、**`Ø2.0 mm` 铣刀狗骨清角** 与 4× M3 铜柱孔），彻底解决无 NPTH 定位孔板卡的机械对位难题；
- **完整生产与在环测试交付包**：`fixture_bom.csv`（自动按所选 P50/P75/P100 探针工作高度扣除 1.6 mm 定位板厚核算 M3 铜柱长度）、`probe_map.csv`、可直接执行的 Python 电源防短路/调试通断脚本 `fixture_test.py` + `hil_manifest.json`、以及 **零 Chrome 依赖的单文件交互式 3 层叠合显微镜 `microscope.html`**。

---

## 系统架构

```mermaid
flowchart LR
  A["DUT .eprj3 / .epcb2 / .esch2"] --> B["DOCHEAD CRDT 解析与变换<br/>(R(+θ)·M_y 背面映射 · RULE/LAYER_PHYS)"]
  B --> C["双模式 DFT 硬件求解器<br/>(--profile bringup | ict · --side auto)"]
  C --> D["工程物理护栏<br/>(禁扎SMD · IPC-9704 MLCC避让 · 支撑柱 · 桩线)"]
  D --> E["2L/4L 逃逸布线器<br/>(45°河道绕障 + 0.32mm粗网格四层Dijkstra)"]
  E --> F["单工程双板 .eprj3 合成器<br/>(carrier.epcb2 + FR4狗骨 guide_plate.epcb2)"]
  F --> G["落盘重读双门禁校验<br/>(MIT validate-source.js + 语义枚举 + 2D几何DRC)"]
  G --> H["交付面: CLI · 3-Tool stdio MCP · Agent Skill · SVG显微镜 · BOM/HIL"]
  G -. "可选桌面/云端校验" .-> I["lceda-pro CLI<br/>(doctor / format validate / 自动降级offline)"]
```

### 交互式 3 层叠合显微镜实拍（零 Chrome 纯代码 SVG 生成）

| TC1：`RA6E2` 2 层创客烧录架（`73.34×46.86 mm`，符合嘉立创 ≤100×100 ¥5 档，9/9 满布通） | TC2：`CyberTrack-A4` 4 层 107 针量产 ICT 载板（`POURED` SHA-256 零篡改锁） |
| :---: | :---: |
| ![RA6E2 Bringup Microscope](docs/images/tc1-ra6e2-microscope.png) | ![CyberTrack-A4 ICT Microscope](docs/images/tc2-cybertrack-microscope.png) |

---

## 3 分钟冷启动安装与运行

仅需 **Node.js ≥ 20**（可选 Python 3 运行生成的 `fixture_test.py`；零原生 C++ 编译、零 Chrome、零外部 API Key、零桌面客户端硬依赖）：

```bash
git clone <your-repo-url>
cd jlceda-ai-agent
npm ci
npm test      # 编译 TypeScript 并运行全部 9 项单元 / E2E / 实时 MCP 测试（~5.5s）
npm run demo  # 一键复现全部 4 组参赛验收案例并产出显微镜与双板 .eprj3（~5.5s）
```

### 常用 CLI 命令

```bash
# 1. 查看工程摘要（多板识别、层叠溯源、POURED SHA-256）
node dist/cli/index.js info fixtures/ra6e2

# 2. 创客默认模式：一键规划并生成 1:1 烧录测试架 + FR4 狗骨定位框
node dist/cli/index.js forge fixtures/ra6e2 --out out/ra6e2-jig --profile bringup --side auto --pogo P75

# 3. 量产 ICT 高密度模式 + 可选过孔开窗（POURED 零篡改保护）
node dist/cli/index.js forge fixtures/cybertrack-a4 --out out/ct-ict --profile ict --side auto --pogo P50 --untent-vias --patch-dut

# 4. 独立第三方双门禁验收（官方 validate-source.js + 语义枚举 + 2D 几何 DRC + 探针间距）
node dist/cli/index.js verify out/ra6e2-jig --dut fixtures/ra6e2 --min-pitch 1.91 --json
```

---

## 4+1 组可运行测试案例与实测预期结果

仓库内置 100% 开源合规（**Apache-2.0 / MIT**，详见 `fixtures/THIRD_PARTY_LICENSES.md`）的真实硬件工程，无任何假 Mock 数据：

| 案例 | 输入工程 / 场景 | 运行命令 | 实测预期结果 |
| :-: | :--- | :--- | :--- |
| **TC1（正常 2L）** | `fixtures/ra6e2`（Apache-2.0，2 层 MCU 双板工程，0 NPTH） | `node dist/cli/index.js forge fixtures/ra6e2 --out out/tc1 --profile bringup --side auto --pogo P75` | 退出码 `0`；载板 `73.34×46.86 mm`（2L，命中嘉立创 ≤100×100 ¥5 档）；覆盖 `9/10`（诚实拦截 SMD `MD`），**`9/9` 满布通**；FR4 定位框内腔 `53.74×23.26 mm`（+0.20mm/Ø2.0mm 狗骨）；落盘重读镜像残差 **`0.000 mm`**；双门禁 **`0 error / 0 warning`**；`fixture_test.py --dry-run` 列出 6 项电源/SWD 检查。 |
| **TC2（4L 压力+开窗）** | `fixtures/cybertrack-a4`（Apache-2.0，4 层 5.5 MB，218 器件 / 11,488 线 / 920 过孔） | `node dist/cli/index.js forge fixtures/cybertrack-a4 --out out/tc2 --profile ict --side auto --pogo P50 --untent-vias --patch-dut` | 退出码 `0`；显式标注缺失内层 `LAYER_PHYS` 溯源哈希；覆盖 **`107/158`**（4L 载板，88 布通 + 19 诚实标 `UNROUTED` 零短路）；落盘重读镜像残差 **`0.000 mm`**；写回开窗过孔副本后重读确认 **DUT `POURED` SHA-256 100% 锁定不变**；双门禁 **`0 error`**。 |
| **TC3（故障注入→闭环重验）** | 向 `RA6E2` 载板注入异网络跨焊盘短路 + 非法 `PAD.layerId=15` | `npm test`（`tests/e2e.test.mjs`）或 `npm run demo` | `verify` 准确拦截并返回错误码 `[ILLEGAL_PAD_LAYER, DRC_TRACK_TRACK_CLEARANCE, DRC_TRACK_PAD_CLEARANCE]`；重新 `forge` 闭环修复后再次 `verify` 返回 `ok: true, faultCodes: []`。 |
| **TC4（异常畸形输入）** | 截断/损坏的非 CRDT `.epcb2` 文件 | `node dist/cli/index.js plan out/demo/tc4-malformed.epcb2 --json` | 零未捕获堆栈崩溃，确定性退出码 **`3`**，stderr 输出结构化 JSON `{"ok":false,"code":"FATAL_INPUT_ERROR",...}`。 |
| **TC5（实时 MCP 闭环）** | 通过 `StdioClientTransport` 直连 `dist/mcp/server.js` | `node --test tests/mcp.test.mjs` | 列出 `dft_plan` / `dft_forge` / `dft_verify` 3 个工具，完整跑通 `RA6E2` 规划→合成→验收闭环并断言 `0.000 mm` 残差与 `0` 故障码。 |

### 19 块真实开源硬件板卡模糊测试战绩（Zero-Crash 实测）

运行 `node scripts/fuzz-corpus.mjs --fetch-remote` 对 GitHub 上 **7 个独立 Apache-2.0/MIT 真实开源硬件仓共 19 块 `.epcb2` 板卡**（含 `RA6E2`、`CyberTrack-A4`、`TSX-Link`、`stm32f405_board`、`usb_hub_board`、`optochess-v2`、`Ruri-Passport`、`maze-car` 等）做零配置盲测：
- **通过率：`19 / 19 (100%)`**（0 崩溃、0 Schema 错、0 几何 DRC 短路、全部 `0.000 mm` CAD 镜像残差、单板耗时 `168–631 ms`）。

---

## MCP Server、Agent Skill 与云端官方 CLI 校验

### 1. 零配置 `stdio` MCP 接入（适配 Cursor / Claude Code / Codex / Antigravity）

```json
{
  "mcpServers": {
    "pogoforge": {
      "command": "node",
      "args": ["/absolute/path/to/jlceda-ai-agent/dist/mcp/server.js"]
    }
  }
}
```

### 2. 开箱即用 Agent Skill
直接将 [`skills/pogoforge/SKILL.md`](skills/pogoforge/SKILL.md) 复制到 `~/.claude/skills/pogoforge/SKILL.md`（或对应 Agent Skill 目录）。

### 3. 云端 / GitHub Actions 官方 `lceda-pro` Linux 校验
本地不强制安装桌面端（自动运行在 `mode: "offline"`）；推送到 GitHub 后，[`.github/workflows/ci.yml`](.github/workflows/ci.yml) 中的 `cloud-lceda-pro-verify` 任务会在 Ubuntu 云端自动拉取官方 `lceda-pro-linux-x64-4.1.126.zip` 并调用真 `lceda-pro format validate --file` 逐一复核生成的 `carrier.epcb2` 与 `guide_plate.epcb2`（也可在任意 Linux 云主机运行 `bash scripts/cloud-verify-lceda.sh`）。

---

## 目标验收表与现有限制

- 完整逐项机验目标与权重见：**[`ACCEPTANCE.md`](ACCEPTANCE.md)**（对应 AI 评审 ≥ 80% 核验门禁，当前 5/5 项全部 100% 机验通过）。
- **现有限制（诚实说明）**：
  1. `.epcb2` 文件本身不含器件 3D 高度，限高避让依赖内置封装查表 + 用户 `--heights <json>` 覆盖（结果附带 `assumedHeightsHash` 溯源哈希）；
  2. 本版聚焦文件夹格式 `.eprj3` / `.epcb2`（不直接解析旧版 `.epro2` ZIP），且不包含 3D 亚克力压板/快速夹钳 STEP 建模；
  3. 超高密度 100+ 针量产载板（如 `CyberTrack-A4` 107 针）采用 0.32 mm 粗网格四层确定性逃逸布线，通孔针套密集区未布通网络会诚实标记 `UNROUTED` 而绝不强行短路，方便工程师在嘉立创 EDA 中手动微调或升级六层板。

---

**`#嘉立创EDA AI生态热身赛`** · MIT License · [English README](README_EN.md) · [参赛提交检查表](docs/SUBMISSION_GUIDE.md)

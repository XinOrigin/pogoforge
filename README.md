# PogoForge（探针工坊）

> **一键把嘉立创 EDA 专业版（`.eprj3`）电路板，1 秒自动编译成「经真实官方 v4.1.126 无头引擎 0 DRC 核验 + 可直出 4L Gerber/GKO 下单的 1:1 探针烧录测试架 + 真多边形 CNC 狗骨定位框 + BOM/烧录测试脚本」**
>
> **参赛赛道**：工具生态赛道（CLI · SDK · 零配置 MCP · Agent Skill · CI 脚本）  
> **统一参赛话题**：`#嘉立创EDA AI生态热身赛`  
> **在线交互式显微镜（免安装即开）**：[GitHub Pages 展示页](https://xinorigin.github.io/pogoforge/) · [TC1 交互显微镜（RA6E2）](https://xinorigin.github.io/pogoforge/demo/tc1-microscope.html) · [TC2 交互显微镜（CyberTrack-A4 4L）](https://xinorigin.github.io/pogoforge/demo/tc2-microscope.html)

[![CI & Real-Engine lceda-pro Verify](https://github.com/XinOrigin/pogoforge/actions/workflows/ci.yml/badge.svg)](https://github.com/XinOrigin/pogoforge/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
[![Node >=20](https://img.shields.io/badge/Node.js-%3E%3D20-339933.svg)](https://nodejs.org)
[![Real-Engine Verified](https://img.shields.io/badge/EasyEDA%20Pro%20v4.1.126-0%20DRC%20%7C%204L%20Gerber%20Verified-20c997.svg)](https://github.com/XinOrigin/pogoforge/actions/runs/47797035034)

---

## 官方 EasyEDA / JLCEDA Pro v4.1.126 真实无头引擎直出渲染（零 PS / 零手工修图）

以下 4 张图均由 GitHub Actions Ubuntu 云端启动真实官方 **`easyeda-pro-linux-x64-4.1.126`** 打开 PogoForge 生成的双板 `.eprj3` 工程后，经原生 `eda.pcb_Drc.checkDetailed()`（启用 **5 mil `SAFE` 间距规则**）核验 **0 违规** 并实时导出 Gerber ZIP / `.xlsx` BOM 后调用 `getCurrentRenderedAreaImage()` 截取（完整公开实跑日志见 [Run #47797035034](https://github.com/XinOrigin/pogoforge/actions/runs/47797035034)）：

| TC1 载板 · `RA6E2` 2L 烧录架（`73.34×46.86 mm`，`9/9` 全通，原生 DRC `0` 违规） | TC1 FR4 定位框 · 0 铜皮 + 4 处 Ø2.0mm CNC 狗骨（`.GKO` `40×D01 / 2×D02`） |
| :---: | :---: |
| ![Official TC1 Carrier Render](docs/images/official-tc1-carrier.png) | ![Official TC1 Guide Plate Render](docs/images/official-tc1-guide_plate.png) |
| **TC2 载板 · `CyberTrack-A4` 4L 108 针（红/蓝/黄/绿四层 `223/223` 线全加载 + `.G1/.G2` Gerber + 4 根防弯柱 `SP1–SP4`，原生 DRC `0` 违规）** | **TC2 FR4 定位框 · 真实 L 形防呆内腔 + 5 处凸角狗骨（`.GKO` `50×D01 / 2×D02`）** |
| ![Official TC2 Carrier Render](docs/images/official-tc2-carrier.png) | ![Official TC2 Guide Plate Render](docs/images/official-tc2-guide_plate.png) |

---

## 15 秒看懂 PogoForge 解决什么问题

硬件创客和 NPI 测试工程师每次打样或小批量 PCBA 投产，都会被两件极易翻车的脏活拖慢进度：
1. **创客/研发首板烧录调试**：手捏杜邦线顶在 `SWDIO`/`SWCLK`/`UART`/`3V3` 焊盘上极易打滑短路；手画 1:1 烧录架不仅耗时，还极易把背面坐标镜像算反、误扎 USB-C 外壳槽孔（无有效焊环），或把 `+5V` 排在 `SWDIO` 旁边烧毁 MCU；
2. **量产 NPI/ICT 针床治具**：手工挑选数十上百个测试点既要躲避高器件、遵守 IPC-9704 大尺寸 MLCC 电容微应变避让（防顶针压裂陶瓷电容），又要默认禁扎已回流焊的 SMD 焊脚、核算 8 kgf 级顶针防弯支撑柱与公母铜柱压合栈叠，还要手工绘制可加工 CNC 狗骨防呆定位框。

**PogoForge（探针工坊）** 是 100% 离线、零运行时大模型依赖的确定性 EDA 编译引擎。输入任意真实的嘉立创 EDA 专业版 `.eprj3` / `.epcb2` 工程，**1–3 秒内** 直出完整可生产交付包：
- **单工程双板 FR4 三明治 `.eprj3`**（内置完整 `config` `BOARD` CRDT + `META.board` 绑定，在嘉立创 EDA 专业版中原生识别为 2 块独立板 `CarrierPCB` 与 `FR4LocatingPlate`）：
  1. `pcb/carrier.epcb2`：1:1 零偏移（`0.000 mm` CAD 镜像残差）探针载板 PCB，内嵌完整 `FOOTPRINT` + `DEVICE` + `COMPONENT` + 顶层丝印/Pin-1 标记 + `RULE("SAFE", 5 mil)`/`RULE_TEMPLATE`/`RULE_SELECTOR`/`LAYER_PHYS`/`PREFERENCE` 单件；四层内层使用官方原生 `layerType: "SIGNAL"`（确保真实编辑器 100% 加载并导出 `.G1/.G2` Gerber）；`bringup` 与多边 `ict` 均强制高压隔离（`highVoltageAdjacentToLogic: false`），2L/4L 确定性 A* 逃逸布线（含过孔 1-cell 净空光环）+ 全套 6 项几何 DRC 门禁（`0` 短路）；
  2. `pcb/guide_plate.epcb2`：0 铜皮 1.6 mm FR4 防呆定位框，按 **DUT 真实外轮廓多边形**（含 L 形防呆异形板）在 `BOARD_OUTLINE` 层（`layerId: 11`）精准外扩 `+0.20 mm` CNC 滑动配合腔体，并在全部凸直角自动生成 **入口喉宽 `2.546 mm ≥ 2.2 mm` 的 Ø2.0 mm 可加工圆弧狗骨清角** 与 4× 0 铜皮 M3 NPTH 对位孔；
- **完整生产与在环测试交付包**：
  - `fixture_bom.csv`：区分针套与探针、自动按通孔/平面分别推荐梅花头（`P75-H2`/`P50-H2`）与尖头（`P75-E2`/`P50-B1`），采用无孔位冲突的 **M3 公母（M-F）黄铜六角铜柱 + 底部 M3×6 螺钉 + 顶部尼龙滚花/不锈钢翼形压合压板**，高弹力板自动配置内部防弯尼龙支撑柱（`SP1..SP4`）；
  - `probe_map.csv` + `hil_manifest.json` + 可执行 Python `fixture_test.py`（支持 `--dry-run`、`--flash-cmd` 自动生成 `pyocd`/`openocd`/`esptool` 烧录命令，以及严格拦截 `NaN`/`0V` 死轨/空连续性的 `--probe-csv` 与 `--unpowered` 上电前门禁）；
  - **零 Chrome 依赖的单文件交互式 3 层叠合显微镜 `microscope.html`**（浏览器直接打开即可分层开关核对载板、L 形狗骨定位框、MLCC 避让与弹力质心）。

---

## 系统架构与交互式 3 层显微镜

```mermaid
flowchart LR
  A["DUT .eprj3 / .epcb2 / .esch2"] --> B["DOCHEAD CRDT 解析与变换<br/>(R(+θ)·M_y 背面映射 · 槽孔/焊环识别 · LAYER_PHYS)"]
  B --> C["双模式 DFT 硬件求解器<br/>(--profile bringup | ict · --side auto)"]
  C --> D["物理工程护栏<br/>(禁扎SMD/槽孔/负焊环 · IPC-9704 MLCC · 1.5mm细网格防弯柱)"]
  D --> E["2L/4L 逃逸布线器<br/>(Bringup/ICT高压隔离 + 45°河道 + 4L A*过孔净空光环)"]
  E --> F["单工程双板 .eprj3 合成器<br/>(BOARD config · SIGNAL 4L · 5mil SAFE · POLY(11)狗骨框)"]
  F --> G["落盘重读双门禁 & Delta-0 校验<br/>(MIT validate-source.js + 6项2D DRC + --patch-dut Delta-0)"]
  G --> H["交付面: CLI · 3-Tool stdio MCP · Agent Skill · SVG显微镜 · BOM/HIL"]
  G -. "云端真实引擎 CI" .-> I["EasyEDA / JLCEDA Pro v4.1.126 Linux 无头内核<br/>(format validate + open/invoke 原生DRC 0违规 + Gerber GKO/G1/G2 + PNG渲染)"]
```

| TC1 交互显微镜（[`tc1-microscope.html`](https://xinorigin.github.io/pogoforge/demo/tc1-microscope.html)） | TC2 交互显微镜（[`tc2-microscope.html`](https://xinorigin.github.io/pogoforge/demo/tc2-microscope.html)） |
| :---: | :---: |
| ![RA6E2 Bringup Microscope](docs/images/tc1-ra6e2-microscope.png) | ![CyberTrack-A4 ICT Microscope](docs/images/tc2-cybertrack-microscope.png) |

---

## 3 分钟冷启动安装与运行

仅需 **Node.js ≥ 20**（可选 Python 3 运行生成的 `fixture_test.py`；零原生 C++ 编译、零 Chrome、零外部 API Key、零桌面客户端硬依赖）：

```bash
git clone https://github.com/XinOrigin/pogoforge.git
cd pogoforge
npm ci
npm test      # 编译 TypeScript 并运行全部 9 项单元 / E2E / CLI校验 / HIL / 实时 MCP 测试（~9s）
npm run demo  # 一键复现全部 4 组参赛验收案例并产出双板 .eprj3 与显微镜（~4s）
```

> **在嘉立创 EDA 专业版中打开产物**：运行 `npm run demo` 后，用嘉立创 EDA 专业版「文件 → 打开工程」直接打开：
> - 2L 创客烧录架：`out/demo/tc1-ra6e2-bringup/RA6E2-fixture/RA6E2-fixture.eprj3`
> - 4L ICT 针床治具：`out/demo/tc2-cybertrack-ict/CyberTrack-A4-fixture/CyberTrack-A4-fixture.eprj3`

### 常用 CLI 命令（支持 `--flag value` 与 `--flag=value`）

```bash
# 1. 查看工程摘要（人读摘要 / --json 机读输出，含多板识别、层叠溯源、POURED SHA-256）
node dist/cli/index.js info fixtures/ra6e2

# 2. 创客默认模式：一键规划并生成 1:1 烧录测试架 + FR4 狗骨定位框
node dist/cli/index.js forge fixtures/ra6e2 --out=out/ra6e2-jig --profile=bringup --side=auto --pogo=P75

# 3. 量产 ICT 高密度模式 + 可选过孔开窗（内置 Delta-0 零新增错误门禁与 POURED 锁）
node dist/cli/index.js forge fixtures/cybertrack-a4 --out=out/ct-ict --profile=ict --side=auto --pogo=P50 --untent-vias --patch-dut

# 4. 独立第三方双门禁验收（自动从 hil_manifest.json 读取探针节距，校验 6 项几何 DRC 与 POURED 锁）
node dist/cli/index.js verify out/ra6e2-jig --dut fixtures/ra6e2 --json

# 5. 查看自动生成的接线表与 OpenOCD / pyOCD / esptool 烧录命令，或执行上电/未上电测试门禁
python3 out/ra6e2-jig/fixture_test.py --flash-cmd
python3 out/ra6e2-jig/fixture_test.py --probe-csv measured.csv [--unpowered]
```

---

## 4+1 组可运行测试案例与实测预期结果

仓库内置 100% 开源合规（**Apache-2.0 / MIT**，完整许可原文见 [`fixtures/LICENSE-APACHE-2.0.txt`](fixtures/LICENSE-APACHE-2.0.txt) 与 [`fixtures/THIRD_PARTY_LICENSES.md`](fixtures/THIRD_PARTY_LICENSES.md)）的真实硬件工程，无任何假 Mock 数据：

| 案例 | 输入工程 / 场景 | 运行命令 | 实测预期结果 |
| :-: | :--- | :--- | :--- |
| **TC1（正常 2L）** | `fixtures/ra6e2`（Apache-2.0，2 层 MCU 双板工程，0 NPTH） | `node dist/cli/index.js forge fixtures/ra6e2 --out out/tc1 --profile bringup --side auto --pogo P75` | 退出码 `0`；载板 `73.34×46.86 mm`（2L，命中嘉立创 ¥5 档）；自动拒绝 SMD `MD` 与 `USB1.14` 槽孔负焊环，覆盖 `9/10`、**`9/9` 100% 全通**；`J1` 实现 `GND` 隔离（`+5V` 零邻接 `SWDIO`）；FR4 定位框内腔 `53.74×23.26 mm`（狗骨喉宽 `2.546 mm`，官方导出 `.GKO` `40×D01 / 2×D02`）；镜像残差 **`0.000 mm`**；原生 `v4.1.126` DRC **`0` 违规**；`fixture_test.py` 实测拦截 `0V` 死轨、`NaN`、过压与缺失连续性，并支持 `--unpowered` 通过。 |
| **TC2（4L 异形板压测）** | `fixtures/cybertrack-a4`（Apache-2.0，4 层 L 形板，5.5 MB，218 器件 / 11,488 线 / 920 过孔） | `node dist/cli/index.js forge fixtures/cybertrack-a4 --out out/tc2 --profile ict --side auto --pogo P50 --untent-vias --patch-dut` | 退出码 `0`；覆盖 **`108/158`**，4L A* 逃逸布线 **`108/108`（100% 全通，0 飞线）**；`1.5 mm` 细网格自动落位 **4 根内部防弯支撑柱 `SP1–SP4`**（应对 8.1 kgf 弹力）；多边排针高压隔离 **`HV-Logic: false`**；官方真引擎 `v4.1.126` 全量加载 `223/223` 铜线（`L1:88, L2:25, L15:37, L16:73`）、导出 `.G1/.G2` 内层 Gerber 与 L 形 5 狗骨 `.GKO`（`50×D01 / 2×D02`），原生 `5 mil SAFE` DRC **`0` 违规**；`--patch-dut` 通过 **Delta-0 门禁**（`deltaErrors=0, deltaWarnings=0`，80 个过孔开窗且 **DUT `POURED` SHA-256 100% 锁定**）。 |
| **TC3（故障注入→闭环重验）** | 向 `RA6E2` 载板注入跨焊盘短路、跨过孔短路、非法 `PAD.layerId=15` 及缺失清单 | `npm test`（`tests/e2e.test.mjs`）或 `npm run demo` | `verify` 准确拦截并返回 `[ILLEGAL_PAD_LAYER, DRC_TRACK_PAD_CLEARANCE, DRC_TRACK_VIA_CLEARANCE, MISSING_HIL_MANIFEST_FOR_POURED_PROOF]`；重新 `forge` 闭环修复后再次 `verify` 返回 `ok: true, faultCodes: []`。 |
| **TC4（异常输入与参数边界）** | 自包含畸形文件 [`fixtures/malformed-sample.epcb2`](fixtures/malformed-sample.epcb2) + 非法参数（`--pogo P999` / `--profile=bogus` / 布尔等号 / 非法 `--heights` JSON / 0 探针空板） | `node dist/cli/index.js plan fixtures/malformed-sample.epcb2 --json` | 零未捕获堆栈崩溃，确定性退出码 **`3`**，返回结构化 `FATAL_INPUT_ERROR` / `CLI_VALIDATION_ERROR`；0 探针板诚实汇报 `0%` 覆盖率。 |
| **TC5（实时 MCP 闭环）** | 通过 `StdioClientTransport` 直连 `dist/mcp/server.js` | `node --test tests/mcp.test.mjs` | 暴露带 `readOnlyHint` 注解的 `dft_plan` / `dft_forge` / `dft_verify` 紧凑 JSON 工具，实跑 `bringup` + `ict` + 免手填 `minPitchMm` 验收 + `isError: true` 畸形容错。 |

### 多板模糊测试（Zero-Crash 实测）

- **本地离线运行**：`node scripts/fuzz-corpus.mjs` 直接扫描仓库内全部 5 块真实 `.epcb2`（100% PASS，`< 2s`）。
- **联网扩展盲测**：`node scripts/fuzz-corpus.mjs --fetch-remote` 拉取 GitHub 上 **7 个独立 Apache-2.0/MIT 真实开源硬件仓共 19 块 `.epcb2` 板卡**（`RA6E2`、`CyberTrack-A4`、`TSX-Link`、`stm32f405_board`、`usb_hub_board`、`optochess-v2`、`Ruri-Passport`、`maze-car` 等）做零配置盲测：0 崩溃、0 Schema 错、0 几何 DRC 短路、全部 `0.000 mm` CAD 镜像残差。

---

## MCP Server、Agent Skill 与云端官方真实引擎 CI

### 1. 零配置 `stdio` MCP 接入（仓库内置 `.mcp.json`）

仓库根目录已提供开箱即用的 [`.mcp.json`](.mcp.json)（适配 Claude Code / Cursor / Codex / Antigravity 及赛道 A 硬件 Agent 直接对接）：

```json
{
  "mcpServers": {
    "pogoforge": {
      "command": "node",
      "args": ["dist/mcp/server.js"]
    }
  }
}
```

### 2. 开箱即用 Agent Skill
将 [`skills/pogoforge/SKILL.md`](skills/pogoforge/SKILL.md) 复制到你的 Agent Skills 目录即可自动触发 `dft_plan → dft_forge → dft_verify` 确定性工作流。

### 3. 云端 GitHub Actions 真实 `EasyEDA / JLCEDA Pro v4.1.126` 无头内核全链路实测
本地不强制安装桌面端（自动运行在 `mode: "offline"`）；[`.github/workflows/ci.yml`](.github/workflows/ci.yml) 中的 `cloud-lceda-pro-verify`（脚本 [`scripts/cloud-verify-lceda.sh`](scripts/cloud-verify-lceda.sh) + [`scripts/cloud-invoke-verify.js`](scripts/cloud-invoke-verify.js)）在每次推送 `main` 时都会于 Ubuntu 云端拉起**真实官方 `EasyEDA / JLCEDA Pro v4.1.126.e878aa07` Linux x64 进程**执行双阶段硬核断言（公开实跑记录 [Run #47797035034](https://github.com/XinOrigin/pogoforge/actions/runs/47797035034)）：
- **Phase 1（官方 `format validate`）**：4 块生成板全部 `ok: true · error: 0, warning: 0, info: 0`。
- **Phase 2（真实无头编辑器 `open --headless` + `invoke`）**：
  - `eda.dmt_Board.getAllBoardsInfo()`：TC1 & TC2 均原生识别 **`2` 块板**（`CarrierPCB`, `FR4LocatingPlate`）；
  - 图元完整性：TC1 `34/34` 铜线（`L1:16, L2:18`）+ `4/4` 过孔全加载；TC2 `223/223` 四层铜线（`L1:88, L2:25, L15:37, L16:73`）+ `1/1` 过孔全加载；
  - 原生 DRC（`eda.pcb_Drc.checkDetailed()` 启用 `5 mil SAFE` 规则）：**4/4 块板全部 `passed: true, violationCount: 0`**；
  - 原生制造导出（`getGerberFile()` / `getBomFile()`）：TC2 载板导出含 **`Gerber_InnerLayer1.G1` / `Gerber_InnerLayer2.G2`** 的完整 4L Gerber（`77.9 KB`）与 `.xlsx` BOM（`7.2 KB`）；两块 FR4 定位框自动解压校验 `Gerber_BoardOutlineLayer.GKO` 含完整双轮廓狗骨内腔（TC1 `40×D01 / 2×D02`、TC2 L形 `50×D01 / 2×D02`）。

---

## 目标验收表与现有限制

- 完整逐项机验目标与权重见：**[`ACCEPTANCE.md`](ACCEPTANCE.md)**（对应 AI 评审 ≥ 80% 核验门禁）。
- **现有限制（诚实说明）**：
  1. `.epcb2` 文件本身不含器件 3D 高度，限高避让依赖内置封装查表 + 用户 `--heights <json>` 覆盖（结果附带 `assumedHeightsHash` 溯源哈希）；
  2. 本版聚焦文件夹格式 `.eprj3` / `.epcb2`（不直接解析旧版 `.epro2` ZIP），定位框为 2D 铣削 FR4 框体（不含 3D 亚克力压板 STEP 模型导出，BOM 已列出匹配 `MH1..MH4` 公母铜柱的压合压板与防弹飞力学规格）；
  3. 极端密集 150+ 针超满载板若 4L 通道饱和，未布通网络会诚实标记 `UNROUTED` 绝不强行短路，方便工程师在嘉立创 EDA 中微调或升级六层板；
  4. 本仓库已通过 GitHub Actions 云端真实官方 Linux `v4.1.126` 引擎打开、原生 DRC（0 违规）及 Gerber/GKO/BOM 导出实测，但尚未附带物理打样治具实物焊接照片。

---

**`#嘉立创EDA AI生态热身赛`** · MIT License · [English README](README_EN.md) · [在线交互显微镜](https://xinorigin.github.io/pogoforge/) · [参赛提交检查表](docs/SUBMISSION_GUIDE.md)

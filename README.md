# PogoForge（探针工坊）

> **一键把嘉立创 EDA 专业版（`.eprj3` / `.epcb2` / `.zip`）电路板，1 秒自动编译成「完整 3 层机电一体测试治具（1:1 探针载板 + 真多边形 CNC 狗骨 FR4 定位框 + 水密流形 3D 顶层压板 `.dxf/.stl/.scad`）+ BOM/烧录测试脚本」—— 经真实官方 v4.1.126 无头引擎 0 DRC 核验 + 直出 4L `.G1/.G2/.GKO` Gerber，并内置 100% 离线浏览器工作台！**
>
> **参赛赛道**：工具生态赛道（零安装浏览器工作台 · CLI · SDK · 零配置 MCP · Agent Skill · CI）  
> **统一参赛话题**：`#嘉立创EDA AI生态热身赛`  
> **⚡ 零安装浏览器工作台（纯本地离线）**：[打开在线工作台](https://xinorigin.github.io/pogoforge/) · [一键试跑 TC1（RA6E2 2L）](https://xinorigin.github.io/pogoforge/?demo=ra6e2) · [一键试跑 TC2（CyberTrack-A4 4L）](https://xinorigin.github.io/pogoforge/?demo=cybertrack)  
> **🎬 演示视频（B 站 1080p · `02:18`）**：[观看完整功能演示（BV1iiUfzYE3z）](https://www.bilibili.com/video/BV1iiUfzYE3z/)（本地源文件：`docs/demo/pogoforge-demo-1080p.mp4`）

[![CI & Real-Engine lceda-pro Verify](https://github.com/XinOrigin/pogoforge/actions/workflows/ci.yml/badge.svg)](https://github.com/XinOrigin/pogoforge/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
[![Node >=20](https://img.shields.io/badge/Node.js-%3E%3D20-339933.svg)](https://nodejs.org)
[![Tests: 23/23 PASS](https://img.shields.io/badge/Tests-23%2F23%20PASS%20(TC1--TC9)-20c997.svg)](ACCEPTANCE.md)
[![Real-Engine Verified](https://img.shields.io/badge/EasyEDA%20Pro%20v4.1.126-0%20DRC%20%7C%204L%20Gerber%20Verified-20c997.svg)](https://github.com/XinOrigin/pogoforge/actions/workflows/ci.yml)
[![JLCEDA Pro .eext](https://img.shields.io/badge/JLCEDA%20Pro%20Extension-.eext%20Included-74c0fc.svg)](extension/README.md)

---

## 🧊 零点击纯浏览器 3D 五层三明治爆炸图模拟器（100% 客户端离线 · 零上传）

无需安装 Node.js 或任何插件，直接打开 **[`https://xinorigin.github.io/pogoforge/`](https://xinorigin.github.io/pogoforge/)**，**0 点击半秒直出 3D 五层机电三明治实机模型**（零 Three.js/CDN 依赖，断网同样可用）：
- **实时 3D 压合运动学仿真**：拖动 `0% 压合导通 ↔ 100% 五层爆炸` 滑块，实时观察 `1.2 mm` FR4 狗骨定位框包裹 DUT、金色 P50/P75/P100 探针弹性压缩行程、4 根防弯柱 `SP1–SP4` 与直接解析实算 `top_press_plate.stl`（`464` 三角面）的顶层压板压合全过程；
- **即拖即编 + 递归文件夹 + 奇葩板防翻车**：支持拖放任意 `.epcb2` / 整目录 `.eprj3` / `.zip`（含 `.epcb2` 的 `.epro2`），支持 Layer 11 `LINE/ARC` 拼接边框与旧版工程双语提示；遇到 0 探针密板提供中文一键开启 `--untent-vias`/`SMD`/`P50` 重跑；
- **可缩放 2D 交互显微镜 + 一键下载 11 文件包**：支持滚轮缩放/拖拽与探针点击联动高亮，一键打包下载完整 11 文件 3 层治具 `.zip`；
- **1 秒直达真实开源板卡在线 3D 实跑**：
  - 👉 **[`https://xinorigin.github.io/pogoforge/?demo=ra6e2`](https://xinorigin.github.io/pogoforge/?demo=ra6e2)**（`RA6E2` 2 层烧录架，`bringup` + `P75`，`9/9` 全通）
  - 👉 **[`https://xinorigin.github.io/pogoforge/?demo=cybertrack`](https://xinorigin.github.io/pogoforge/?demo=cybertrack)**（`CyberTrack-A4` 4 层 L 形 108 针 ICT 治具，`ict` + `P50` + `--untent-vias`，`108/108` 全通）

| TC1 · `RA6E2` 2L 烧录架 · 纯前端 3D 五层三明治爆炸仿真（9 针 P75） | TC2 · `CyberTrack-A4` 4L L 形板 · 纯前端 3D 五层爆炸仿真（108 针 + 4 防弯柱） |
| :---: | :---: |
| ![TC1 3D Exploded Sandwich](docs/images/3d-sandwich-tc1-ra6e2.png) | ![TC2 3D Exploded Sandwich](docs/images/3d-sandwich-tc2-cybertrack.png) |

---

## 官方 EasyEDA / JLCEDA Pro v4.1.126 真实无头引擎直出渲染（零 PS / 零手工修图）

以下 4 张图均由 GitHub Actions Ubuntu 云端启动真实官方 **`easyeda-pro-linux-x64-4.1.126`** 打开 PogoForge 生成的双板 `.eprj3` 工程后，经原生 `eda.pcb_Drc.checkDetailed()`（启用 **5 mil `SAFE` 间距规则**）核验 **0 违规** 并实时导出 Gerber ZIP / `.xlsx` BOM / SMT CPL 后调用 `getCurrentRenderedAreaImage()` 截取（完整公开实跑日志见 [GitHub Actions CI](https://github.com/XinOrigin/pogoforge/actions/workflows/ci.yml)）：

| TC1 载板 · `RA6E2` 2L 烧录架（`73.34×46.86 mm`，`9/9` 全通，原生 DRC `0` 违规） | TC1 FR4 定位框 · 0 铜皮 + 4 处 Ø2.0mm CNC 狗骨（`.GKO` `40×D01 / 2×D02`） |
| :---: | :---: |
| ![Official TC1 Carrier Render](docs/images/official-tc1-carrier.png) | ![Official TC1 Guide Plate Render](docs/images/official-tc1-guide_plate.png) |
| **TC2 载板 · `CyberTrack-A4` 4L 108 针（红/蓝/黄/绿四层 `215/215` 线全加载 + `.G1/.G2` Gerber + 4 根防弯柱 `SP1–SP4`，原生 DRC `0` 违规）** | **TC2 FR4 定位框 · 真实 L 形防呆内腔 + 5 处凸角狗骨（`.GKO` `50×D01 / 2×D02`）** |
| ![Official TC2 Carrier Render](docs/images/official-tc2-carrier.png) | ![Official TC2 Guide Plate Render](docs/images/official-tc2-guide_plate.png) |

---

## 15 秒看懂 PogoForge：完整 3 层机电一体三明治

硬件创客和 NPI 测试工程师每次打样或小批量 PCBA 投产，都会被两件极易翻车的脏活拖慢进度：
1. **创客/研发首板烧录调试**：手捏杜邦线顶在 `SWDIO`/`SWCLK`/`UART`/`3V3` 焊盘上极易打滑短路；手画 1:1 烧录架不仅耗时，还极易把背面坐标镜像算反、误扎 USB-C 外壳槽孔（无有效焊环），或把 `+5V` 排在 `SWDIO` 旁边烧毁 MCU；
2. **量产 NPI/ICT 针床治具**：手工挑选数十上百个测试点既要躲避高器件、遵守 IPC-9704 大尺寸 MLCC 电容微应变避让（防顶针压裂陶瓷电容），又要默认禁扎已回流焊的 SMD 焊脚、核算 8 kgf 级顶针防弯支撑柱与公母铜柱压合栈叠，还要手工绘制可加工 CNC 狗骨定位框与顶层压板。

**PogoForge（探针工坊）** 是 100% 离线、零运行时大模型依赖的确定性 EDA 编译引擎。输入任意真实的嘉立创 EDA 专业版 **`.eprj3` 文件夹 / `.epcb2` / `.zip`（含 `.epcb2` 的 `.epro2`）**，**1–3 秒内**直出完整 **11 文件 3 层机电一体交付包**：

- **完整 3 层机电三明治实体层**：
  1. **底层 · 探针载板 `pcb/carrier.epcb2`**（与中层合装为单工程双板 `.eprj3`，内置 `config` `BOARD` CRDT + `META.board` 绑定，原生识别为 `CarrierPCB` 与 `FR4LocatingPlate`）：2L/4L 1:1 零偏移（`0.000 mm` CAD 镜像残差）探针载板，内嵌 `FOOTPRINT` + `DEVICE` + `COMPONENT` + 顶层丝印/Pin-1 标记 + `RULE("SAFE", 5 mil)`/`RULE_TEMPLATE`/`RULE_SELECTOR`/`LAYER_PHYS`/`PREFERENCE`；四层内层使用原生 `layerType: "SIGNAL"`（确保真实编辑器 100% 加载并导出 `.G1/.G2` Gerber）；`bringup` 与多边 `ict` 均强制高压隔离（`highVoltageAdjacentToLogic: false`），2L/4L 确定性 A* 逃逸布线（含过孔 1-cell 净空光环）+ 全套 6 项几何 DRC 门禁（`0` 短路、官方真引擎 `0` 原生 DRC）；
  2. **中层 · CNC 狗骨 FR4 定位框 `pcb/guide_plate.epcb2`**：0 铜皮 **`1.2 mm` FR4** 防呆定位框（刻意低于标准 `1.6 mm` 目标板 `0.4 mm`，彻底杜绝 PCB 板厚公差导致平板压板压死在框上压不住 DUT），按 **DUT 真实外轮廓多边形**（含 L 形防呆异形板与 Layer 11 `LINE/ARC` 自动闭环拼环）在 `BOARD_OUTLINE` 层（`layerId: 11`）精准外扩 `+0.20 mm` CNC 滑动配合腔体，并在全部凸直角自动生成 **入口喉宽 `2.546 mm ≥ 2.2 mm` 的 Ø2.0 mm 可加工圆弧狗骨清角** 与 4× 0 铜皮 M3 NPTH 对位孔；
  3. **顶层 · 机电压合压板 `top_press_plate.dxf` + `top_press_plate.stl` + `top_press_plate.scad`**：与底层/中层 4× `MH1..MH4`（Ø3.4 mm M3 铜柱滑配孔）1:1 严格对齐，按总弹力自动选厚（`≤3.0 kgf` 为 `3.0 mm` 亚克力/FR4、`>3.0 kgf` 为 `4.0 mm` FR4/铝板）并切出内部高器件避空窗（`RELIEF_WINDOW`）：
     - `top_press_plate.dxf`：通用 R12（`AC1009`）ASCII DXF，可直接发激光切割或 CNC 铣削；
     - `top_press_plate.stl`：**水密流形（watertight manifold）** 3D 打印网格，内置拓扑自检保障 **`0` 开放边**、严格满足 **`V-E+F = 2-2g`** 欧拉公式、零 `NaN`/`Infinity`、正体积；
     - `top_press_plate.scad`：全参数化 OpenSCAD 源码，便于按压块高度二次微调。
- **完整生产与在环测试交付包（与上述 3 层合共 11 文件）**：
  - `fixture_bom.csv`：按 `JLCPCB_PCB_FAB` / `THT_HAND_SOLDER` / `MECH_CNC_3D_PRINT` / `MECH_FASTENER` 分渠道清晰拆表（附标准 2.54 mm 排针立创编码提示）；采用**市面直购标准整数 M3 公母（M-F）黄铜铜柱 + `DIN988-M3x0.5mm-SHIM` 垫片**精准匹配探针工作高度（杜绝非标小数铜柱）；区分针套与梅花/尖头探针，高弹力板自动配置内部防弯尼龙支撑柱（`SP1..SP4`）；
  - `probe_map.csv` + `hil_manifest.json` + 可执行 Python `fixture_test.py`（支持 `--dry-run`、`--flash-cmd` 自动匹配 MCU 的 `pyocd`/`openocd -f target/...`/`esptool` 烧录命令、`--run-flash` 安全刷机执行，以及按 `probe_ref` 独立索引多点 GND 并严格拦截 `NaN`/`0V` 死轨/空连续性的 `--probe-csv` 与 `--unpowered` 上电前门禁）；
  - **零 Chrome 依赖的单文件交互式 3 层叠合显微镜 `microscope.html`**（支持鼠标滚轮缩放、拖拽平移与点击探针/排针联动高亮）。

> **30 秒创客下单与组装指引（以 TC1 `RA6E2` 为例，总料费约 ¥35–¥60）**：
> 1. **PCB 打样**：用嘉立创 EDA 专业版打开生成的双板 `.eprj3` 导出 Gerber（或从 [GitHub Releases](https://github.com/XinOrigin/pogoforge/releases) 下载官方已导出的 Gerber ZIP；最新 `v1.0.1` 资产待随主分支发布），用免费打样券 / ¥5 档下单 `carrier`（2L `1.6 mm`）与 `guide_plate`（选 `1.2 mm` 板厚，备注“无铜定位框”）；
> 2. **顶层压板**：将 `top_press_plate.dxf` 激光切 `3.0 mm` 亚克力或将 `top_press_plate.stl` 3D 打印（约 ¥10）；
> 3. **五金与探针**：按 `fixture_bom.csv` 买 `R75-3W` 针套 + `P75-H2/E2` 探针（10 颗约 ¥8）+ 4 根标准 `M3×15mm` 公母铜柱 + `M3×0.5mm` 垫片与手拧螺母（约 ¥6），手焊针套并拧紧四角铜柱即可一压烧录。

---

## 系统架构与交互式 3 层显微镜

```mermaid
flowchart LR
  A["DUT .eprj3 / .epcb2 (+ 伴随 .esch2 提示) / .zip"] --> B["DOCHEAD CRDT 解析与变换<br/>(R(+θ)·M_y 背面映射 · 槽孔/焊环识别 · .zip/.epro2直读)"]
  B --> C["双模式 DFT 硬件求解器<br/>(--profile bringup | ict · --side auto)"]
  C --> D["物理工程护栏<br/>(禁扎SMD/槽孔/负焊环 · IPC-9704 MLCC · 1.5mm细网格防弯柱)"]
  D --> E["2L/4L 逃逸布线器<br/>(Bringup/ICT高压隔离 + 45°河道 + 4L A*过孔净空光环)"]
  E --> F["3层机电治具合成器<br/>(双板 .eprj3 载板+狗骨框 + 水密3D压板 .dxf/.stl/.scad)"]
  F --> G["落盘/内存重读双门禁 & Delta-0 校验<br/>(MIT validate-source.js + 6项2D DRC + V-E+F=2-2g 水密自检)"]
  G --> H["交付面: 180KB离线浏览器工作台 · 11文件ZIP · CLI · MCP · Skill"]
  G -. "云端真实引擎 CI" .-> I["EasyEDA / JLCEDA Pro v4.1.126 Linux 无头内核<br/>(format validate + open/invoke 原生DRC 0违规 + Gerber GKO/G1/G2 + PNG渲染)"]
```

| TC1 交互显微镜（[在线实时工作台](https://xinorigin.github.io/pogoforge/?demo=ra6e2) · [静态版](https://xinorigin.github.io/pogoforge/demo/tc1-microscope.html)） | TC2 交互显微镜（[在线实时工作台](https://xinorigin.github.io/pogoforge/?demo=cybertrack) · [静态版](https://xinorigin.github.io/pogoforge/demo/tc2-microscope.html)） |
| :---: | :---: |
| ![RA6E2 Bringup Microscope](docs/images/tc1-ra6e2-microscope.png) | ![CyberTrack-A4 ICT Microscope](docs/images/tc2-cybertrack-microscope.png) |

---

## 3 分钟冷启动安装与运行

仅需 **Node.js ≥ 20**（可选 Python 3 运行生成的 `fixture_test.py`；零原生 C++ 编译、零 Chrome、零外部 API Key、零桌面客户端硬依赖）：

```bash
git clone https://github.com/XinOrigin/pogoforge.git
cd pogoforge
npm ci
npm run build:web  # 构建纯前端离线同源内核 docs/app/pogoforge-web.js
npm run build:eext # 打包嘉立创 EDA 专业版原生插件 dist/pogoforge-lceda-extension.eext (71.3 KB)
npm test           # 编译 TypeScript 并运行全部 23 项单元 / E2E / 3D压板 / ZIP浏览器同源 / 硬件回归 / .eext / 实时 MCP 测试（TC1–TC9）
npm run demo      # 一键复现参赛验收案例并产出 3 层治具（双板 .eprj3 + 压板 CAD + 显微镜，~4s）
```

> **在嘉立创 EDA 专业版中打开产物**：运行 `npm run demo` 后，用嘉立创 EDA 专业版「文件 → 打开工程」直接打开：
> - 2L 创客烧录架：`out/demo/tc1-ra6e2-bringup/RA6E2-fixture/RA6E2-fixture.eprj3`（同目录含 `top_press_plate.{dxf,stl,scad}`）
> - 4L ICT 针床治具：`out/demo/tc2-cybertrack-ict/CyberTrack-A4-fixture/CyberTrack-A4-fixture.eprj3`（同目录含 `top_press_plate.{dxf,stl,scad}`）

### 常用 CLI 命令（支持目录、单文件 `.epcb2`、直读 `.zip`/`.epro2`，支持 `--flag value` 与 `--flag=value`）

```bash
# 1. 查看工程摘要（人读摘要 / --json 机读输出，含多板识别、层叠溯源、POURED SHA-256）
node dist/cli/index.js info fixtures/ra6e2

# 2. 创客默认模式：一键规划并生成完整 3 层治具（载板 + FR4 狗骨框 + 3.0mm 压板 DXF/STL/SCAD）
node dist/cli/index.js forge fixtures/ra6e2 --out=out/ra6e2-jig --profile=bringup --side=auto --pogo=P75

# 3. 直接输入 .zip / .epro2 压缩包（免手动解压，与浏览器工作台同源）
node dist/cli/index.js forge docs/samples/ra6e2.zip --out=out/ra6e2-zip --profile=bringup --pogo=P75

# 4. 量产 ICT 高密度模式 + 可选过孔开窗（内置 Delta-0 零新增错误门禁、POURED 锁与 4.0mm 压板）
node dist/cli/index.js forge fixtures/cybertrack-a4 --out=out/ct-ict --profile=ict --side=auto --pogo=P50 --untent-vias --patch-dut

# 5. 独立第三方双门禁验收（自动从 hil_manifest.json 读取探针节距，校验 6 项几何 DRC 与 POURED 锁）
node dist/cli/index.js verify out/ra6e2-jig --dut fixtures/ra6e2 --json

# 6. 查看自动生成的接线表与 OpenOCD / pyOCD / esptool 烧录命令，或执行上电/未上电测试门禁
python3 out/ra6e2-jig/fixture_test.py --flash-cmd
python3 out/ra6e2-jig/fixture_test.py --probe-csv measured.csv [--unpowered]
```

---

## 9 组可运行测试案例（TC1–TC9，23/23 测试全绿实测）

仓库内置 100% 开源合规（**Apache-2.0 / MIT**，完整许可原文见 [`fixtures/LICENSE-APACHE-2.0.txt`](fixtures/LICENSE-APACHE-2.0.txt) 与 [`fixtures/THIRD_PARTY_LICENSES.md`](fixtures/THIRD_PARTY_LICENSES.md)）的真实硬件工程，无任何假 Mock 数据（最新本地实测 `npm test` **23/23 PASS**）：

| 案例 | 输入工程 / 场景 | 运行命令 | 实测预期结果 |
| :-: | :--- | :--- | :--- |
| **TC1（正常 2L）** | `fixtures/ra6e2`（Apache-2.0，2 层 MCU 双板工程，0 NPTH） | `node dist/cli/index.js forge fixtures/ra6e2 --out out/tc1 --profile bringup --side auto --pogo P75` | 退出码 `0`；载板 `73.34×46.86 mm`（2L，命中嘉立创 ¥5 档）；自动拒绝 SMD `MD` 与 `USB1.14` 槽孔负焊环，覆盖 `9/10`、**`9/9` 100% 全通**；`J1` 实现 `GND` 隔离（`+5V` 零邻接 `SWDIO`）；FR4 定位框内腔 `53.74×23.26 mm`（狗骨喉宽 `2.546 mm`，官方导出 `.GKO` `40×D01 / 2×D02`）；镜像残差 **`0.000 mm`**；原生 `v4.1.126` DRC **`0` 违规**；`fixture_test.py` 实测拦截 `0V` 死轨、`NaN`、过压与缺失连续性，并支持 `--unpowered` 通过。 |
| **TC2（4L 异形板压测）** | `fixtures/cybertrack-a4`（Apache-2.0，4 层 L 形板，5.5 MB，218 器件 / 11,488 线 / 920 过孔） | `node dist/cli/index.js forge fixtures/cybertrack-a4 --out out/tc2 --profile ict --side auto --pogo P50 --untent-vias --patch-dut` | 退出码 `0`；载板 `124.00×107.36 mm`（4L），覆盖 **`108/158`**，4L A* 逃逸布线 **`108/108`（100% 全通，0 飞线）**；`1.5 mm` 细网格自动落位 **4 根内部防弯支撑柱 `SP1–SP4`**（应对 8.1 kgf 弹力，实测距探针最小 `4.80 mm ≥ 3.71 mm`）；多边排针高压隔离 **`HV-Logic: false`**；官方真引擎 `v4.1.126` 全量加载 `215/215` 铜线（`L1:88, L2:24, L15:37, L16:66`）、导出 `.G1/.G2` 内层 Gerber、SMT CPL 与 L 形 5 狗骨 `.GKO`（`50×D01 / 2×D02`），原生 `5 mil SAFE` DRC **`0` 违规**；`--patch-dut` 通过 **Delta-0 门禁**（`deltaErrors=0, deltaWarnings=0`，80 个过孔开窗且 **DUT `POURED` SHA-256 100% 锁定**）。 |
| **TC3（故障注入→闭环重验）** | 向 `RA6E2` 载板注入跨焊盘短路、跨过孔短路、非法 `PAD.layerId=15` 及缺失清单 | `npm test`（`tests/e2e.test.mjs`）或 `npm run demo` | `verify` 准确拦截并返回 `[ILLEGAL_PAD_LAYER, DRC_TRACK_PAD_CLEARANCE, DRC_TRACK_VIA_CLEARANCE, MISSING_HIL_MANIFEST_FOR_POURED_PROOF]`；重新 `forge` 闭环修复后再次 `verify` 返回 `ok: true, faultCodes: []`。 |
| **TC4（异常输入与参数边界）** | 自包含畸形文件 [`fixtures/malformed-sample.epcb2`](fixtures/malformed-sample.epcb2) + 非法参数（`--pogo P999` / `--profile=bogus` / 布尔等号 / 非法 `--heights` JSON / 0 探针空板） | `node dist/cli/index.js plan fixtures/malformed-sample.epcb2 --json` | 零未捕获堆栈崩溃，确定性退出码 **`3`**，返回结构化 `FATAL_INPUT_ERROR` / `CLI_VALIDATION_ERROR`；0 探针板诚实汇报 `0%` 覆盖率。 |
| **TC5（实时 MCP 闭环）** | 通过 `StdioClientTransport` 直连 `dist/mcp/server.js` | `node --test tests/mcp.test.mjs` | 暴露带 `readOnlyHint` 注解的 `dft_plan` / `dft_forge` / `dft_verify` 紧凑 JSON 工具，实跑 `bringup` + `ict` + 免手填 `minPitchMm` 验收 + `isError: true` 畸形容错。 |
| **TC6（水密 3D 顶层压板 CAD）** | `fixtures/ra6e2`（`3.0 mm`）& `fixtures/cybertrack-a4`（`4.0 mm`）顶层压板 `.dxf`/`.stl`/`.scad` 生成与拓扑核验 | `node --test tests/press-plate-web.test.mjs` | 校验通用 R12 `AC1009` DXF（含 4× Ø3.4 mm `MH1..MH4` 圆孔实体与 `RELIEF_WINDOW` 层）、**水密流形 STL**（`openEdges === 0`、`manifold: true`、严格 `V-E+F = 2-2g` 拓扑、零 `NaN`/`Infinity`、正体积、三角面数精准一致）及参数化 OpenSCAD（`linear_extrude` + `MH1..MH4`），TC1 实出 `3.0 mm`、TC2 实出 `4.0 mm`。 |
| **TC7（`.zip` 直读 + 浏览器同源包）** | `docs/samples/ra6e2.zip` & `docs/samples/cybertrack-a4.zip` 经 Node CLI/SDK 与 `180 KB` 压缩浏览器包 `docs/app/pogoforge-web.js` 全链路编译打包 | `node --test tests/press-plate-web.test.mjs` | Node SDK/CLI 直读 `.zip` 达成 `9/9` 全通；压缩版 `docs/app/pogoforge-web.js` 内存中跑通 `RA6E2`（`9/9`）与 `CyberTrack-A4`（4L `108/108`、`SP1–SP4`、`HV-Logic: false`、`0.000 mm` 残差、`0` 错、水密压板）；`buildFixtureZipBytes()` 输出并校验全部 **11 个完整交付文件**。 |
| **TC8（硬件栈叠与边界回归）** | `CyberTrack-A4`（`allowSmdPads=true` 偏置多边 + `dual` 双面）& `RA6E2`（`dual + smd`）+ `SP1–SP4` 螺钉头净空与 `1.2mm` 防压空栈叠 | `node --test tests/press-plate-web.test.mjs` | 偏置多边 110 针动态扩板零 `MH1..MH4` 溢出；双面 `dual` 模式防载板投影碰撞；`SP1–SP4` 与探针间距 `≥ 3.71 mm`；`1.2mm FR4` 定位框与标准整数铜柱+`0.5mm` 垫片分渠道可直购 BOM，`0` 违规全绿。 |
| **TC9（3D 仿真、原生 `.eext` 与 `--eda-drc`）** | `CyberTrack-A4` 3D 五层几何载荷 + 嘉立创专业版原生 `.eext` 插件构建 + `verify --eda-drc` 桌面桥接 + Layer 11 `LINE/ARC` 拼环 | `node --test tests/press-plate-web.test.mjs tests/format.test.mjs` | 验证浏览器内核输出完整 3D L 形多边形、狗骨腔与水密 STL 载荷；打包并校验 `71.3 KB` 原生 `.eext`（含 `extension.json` PCB 顶栏菜单 + 纯前端内核）；`LINE/ARC` 拼环闭环精确还原板框、旧版 `.epro` 给出中英转换提示、`verify --eda-drc` 无桌面端优雅降级。 |

### 多板模糊测试（Zero-Crash 实测）

- **本地离线运行**：`node scripts/fuzz-corpus.mjs` 直接扫描仓库内全部 5 块真实 `.epcb2`（100% PASS，`< 2s`）。
- **联网扩展盲测**：`node scripts/fuzz-corpus.mjs --fetch-remote` 克隆 GitHub 上 **5 个独立 MIT 仓**（加上仓库内置 **2 个 Apache-2.0 仓** = **共 7 仓 19 块 `.epcb2` 板卡**：`RA6E2`、`CyberTrack-A4`、`TSX-Link`、`stm32f405_board`、`usb_hub_board`、`optochess-v2`、`Ruri-Passport`、`maze-car` 等）做零配置盲测：0 崩溃、0 Schema 错、0 几何 DRC 短路、全部 `0.000 mm` CAD 镜像残差。

---

## MCP Server、Agent Skill 与云端官方真实引擎 CI

### 1. 零配置 `stdio` MCP 接入（仓库内置 `.mcp.json`）

仓库根目录已提供开箱即用的 [`.mcp.json`](.mcp.json)（适配 Claude Code / Cursor / Codex / Antigravity 及赛道 A 硬件 Agent 直接对接）。由于 `dist/` 不入 Git（已 `.gitignore`），**首次启用 MCP 前请先构建**：

```bash
npm ci && npm run build
```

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

### 2. 嘉立创 EDA 专业版原生扩展（`.eext`）与本地桌面 `--eda-drc` 桥接
- **原生编辑器扩展**：运行 `npm run build:eext`（或从 [Releases](https://github.com/XinOrigin/pogoforge/releases) 下载 `pogoforge-lceda-extension.eext`，`71.3 KB`），在嘉立创 EDA 专业版「设置 → 扩展管理器 → 导入扩展」即可在顶部 **`PogoForge 探针工坊`** 菜单一键编译当前 PCB 为 3 层治具 ZIP 或打开 3D 工作台（详见 [`extension/README.md`](extension/README.md)）。
- **本地桌面真引擎 DRC 桥接**：若本机安装了 `lceda-pro` / `easyeda-pro` v4.1+，运行 `node dist/cli/index.js verify out/ra6e2-jig --eda-drc` 将自动调用无头官方引擎执行原生 `eda.pcb_Drc.checkDetailed()`，未安装时自动优雅降级为纯离线双门禁。

### 3. 开箱即用 Agent Skill
将 [`skills/pogoforge/SKILL.md`](skills/pogoforge/SKILL.md) 复制到你的 Agent Skills 目录即可自动触发 `dft_plan → dft_forge → dft_verify` 确定性工作流（`dft_forge` 完整返回 3 层压板 `.dxf/.stl/.scad` 路径与流形统计）。

### 4. 云端 GitHub Actions 真实 `EasyEDA / JLCEDA Pro v4.1.126` 无头内核全链路实测
本地不强制安装桌面端（自动运行在 `mode: "offline"`）；[`.github/workflows/ci.yml`](.github/workflows/ci.yml) 在每次推送 `main` 时都会并行执行 Node 20/22 离线测试（含 `npm run build:web`、`npm run build:eext` 与 **`23/23` 测试**）并在 `cloud-lceda-pro-verify`（脚本 [`scripts/cloud-verify-lceda.sh`](scripts/cloud-verify-lceda.sh) + [`scripts/cloud-invoke-verify.js`](scripts/cloud-invoke-verify.js)）中于 Ubuntu 云端拉起**真实官方 `EasyEDA / JLCEDA Pro v4.1.126.e878aa07` Linux x64 进程**执行双阶段硬核断言（公开实跑记录见 [GitHub Actions CI](https://github.com/XinOrigin/pogoforge/actions/workflows/ci.yml)）：
- **Phase 1（官方 `format validate`）**：4 块生成板全部 `ok: true · error: 0, warning: 0`。
- **Phase 2（真实无头编辑器 `open --headless` + `invoke`）**：
  - `eda.dmt_Board.getAllBoardsInfo()`：TC1 & TC2 均原生识别 **`2` 块板**（`CarrierPCB`, `FR4LocatingPlate`）；
  - 图元完整性：TC1 `34/34` 铜线（`L1:16, L2:18`）+ `4/4` 过孔全加载；TC2 **`215/215` 四层铜线（`L1:88, L2:24, L15:37, L16:66`）** + `1/1` 过孔全加载；
  - 原生 DRC（`eda.pcb_Drc.checkDetailed()` 启用 `5 mil SAFE` 规则）：**4/4 块板全部 `passed: true, violationCount: 0`**；
  - 原生制造导出（`getGerberFile()` / `getBomFile()` / `getPickAndPlaceFile()`）：TC2 载板导出含 **`Gerber_InnerLayer1.G1` / `Gerber_InnerLayer2.G2`** 的完整 4L Gerber、`.xlsx` BOM 与 `15.0 KB` SMT CPL 坐标；两块 FR4 定位框自动解压校验 `Gerber_BoardOutlineLayer.GKO` 含完整双轮廓狗骨内腔（TC1 `40×D01 / 2×D02`、TC2 L形 `50×D01 / 2×D02`）。

---

## 目标验收表与现有限制

- 完整逐项机验目标与权重见：**[`ACCEPTANCE.md`](ACCEPTANCE.md)**（对应 AI 评审 ≥ 80% 核验门禁）。
- **现有限制（诚实说明）**：
  1. **顶层 3D 压板 CAD 已完整内置，但暂无实物打样焊接照片**：本版已直出完整 3 层机电文件（底层载板 + 中层狗骨 FR4 定位框 + 顶层水密压板 `.dxf`/`.stl`/`.scad`），并已通过 GitHub Actions 云端真实官方 Linux `v4.1.126` 引擎打开、原生 DRC（`0` 违规）及 Gerber/GKO/BOM 导出实测，但尚未附带物理打样治具实物焊接照片；
  2. **器件 3D 限高避让依赖封装查表**：`.epcb2` 文件本身不含器件 3D 高度，限高避让仍采用内置封装查表 + 用户 `--heights <json>` 覆盖（结果附带 `assumedHeightsHash` 溯源哈希）；
  3. **输入格式与超满载板边界**：支持嘉立创 EDA 专业版 `.eprj3` 文件夹、单文件 `.epcb2` 以及包含它们的 `.zip` / `.epro2` 压缩包（不支持旧标准版格式）；极端密集 150+ 针超满载板若 4L 通道饱和，未布通网络会诚实标记 `UNROUTED` 绝不强行短路，方便工程师在嘉立创 EDA 中微调或升级六层板。

---

**`#嘉立创EDA AI生态热身赛`** · MIT License · [English README](README_EN.md) · [零安装浏览器工作台](https://xinorigin.github.io/pogoforge/) · [参赛提交检查表](docs/SUBMISSION_GUIDE.md)

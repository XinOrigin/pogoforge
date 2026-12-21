# PogoForge（探针工坊）社区发布文案包（可直接复制发布）

> **用途**：面向立创开源硬件平台（OSHWHUB）、B 站演示视频、V2EX / 电子工程论坛 / 硬件技术群的一站式开源发布文案包。  
> **口径说明**：所有指标、CI 日志与限制项均严格对齐 [`README.md`](../README.md)、[`ACCEPTANCE.md`](../ACCEPTANCE.md) 及公开实跑记录 [GitHub Actions CI](https://github.com/XinOrigin/pogoforge/actions/workflows/ci.yml)，不夸大、不编造实物效果。  
> **必填参赛话题**：`#嘉立创EDA AI生态热身赛`（已在 Part 1、Part 2 正文与标题区预置）。

---

## 一、立创开源硬件平台（OSHWHUB）参赛作品主帖 / 社区开源贴

### 推荐标题（任选其一）

- **标题 A（推荐，突出即开即用与实测证据）**：  
  `#嘉立创EDA AI生态热身赛 PogoForge 探针工坊：浏览器离线直出 1:1 探针载板 + CNC 狗骨定位框 + 压板（官方 v4.1 引擎 0 DRC 实测）`
- **标题 B（偏痛点与工具属性）**：  
  `#嘉立创EDA AI生态热身赛 拖入 .epcb2 几秒生成三明治烧录/ICT 测试架：开源离线编译器 PogoForge（附免安装网页工作台）`

### 发帖前配图与附件清单（按正文占位符直接插入）

1. 纯浏览器 3D 五层三明治爆炸图 2 张：`docs/images/3d-sandwich-tc1-ra6e2.png`、`docs/images/3d-sandwich-tc2-cybertrack.png`
2. 官方 `v4.1.126` 真引擎渲染图 4 张：`docs/images/official-tc1-carrier.png`、`docs/images/official-tc1-guide_plate.png`、`docs/images/official-tc2-carrier.png`、`docs/images/official-tc2-guide_plate.png`
3. 交互式显微镜预览图 2 张（可选补充）：`docs/images/tc1-ra6e2-microscope.png`、`docs/images/tc2-cybertrack-microscope.png`
4. 演示视频：`docs/demo/pogoforge-demo-1080p.mp4`（`02:18`，含实机 3D 动效录屏 + 云希神经配音，建议上传 B 站后粘贴外链）

---

### 正文（直接复制以下内容发布）

#嘉立创EDA AI生态热身赛

> **🎬 演示视频（B 站 1080p · `02:18`）**：https://www.bilibili.com/video/BV1iiUfzYE3z/

做嵌入式打样或小批量 PCBA 烧录测试时，有两个反复踩坑的苦活：一是手捏杜邦线顶 `SWDIO/SWCLK/UART` 焊盘容易打滑短路；二是手画 1:1 探针载板和定位框，一不小心就把背面坐标镜像算反、误扎 USB-C 外壳槽孔（无有效焊环）、把 `+5V` 和 `SWDIO` 排成邻居，或者压针位置离大封装 MLCC 太近导致陶瓷电容微裂。

为此我写了一个 **100% 离线、零大模型运行时依赖的确定性治具编译器 —— PogoForge（探针工坊）**（MIT 开源，同时提供**零安装 3D 爆炸图浏览器工作台**、**嘉立创 EDA 专业版原生 `.eext` 菜单插件（71.3 KB）** 与 **3 工具 `stdio` MCP Server**）。不卖关子，最快的验证方式不是看 PPT，而是**直接打开链接 0 点击看 3D 压合仿真，再拖你自己的板子试 5 秒**。

---

### 1. 0 点击 5 秒体验：纯浏览器 3D 五层三明治工作台（零上传，不泄密）

- 👉 **零安装 3D 工作台主页（0 点击半秒自动加载 RA6E2 3D 模型）**：https://xinorigin.github.io/pogoforge/
- 👉 **一键直达 TC1（RA6E2 2L 烧录架）**：https://xinorigin.github.io/pogoforge/?demo=ra6e2
- 👉 **一键直达 TC2（CyberTrack-A4 4L L 形 108 针 ICT 治具）**：https://xinorigin.github.io/pogoforge/?demo=cybertrack

> **[必插配图 1/6 & 2/6：此处插入 2 张纯浏览器 3D 五层三明治爆炸图]**
> - `docs/images/3d-sandwich-tc1-ra6e2.png`
> - `docs/images/3d-sandwich-tc2-cybertrack.png`

- **纯浏览器本地计算（零 Three.js/CDN 依赖）**：拖动 `0% 压合导通 ↔ 100% 五层爆炸` 滑块即可实时观察探针弹性压缩行程、L 形狗骨定位框与实算 464 面水密 STL 顶层压板；直接拖放你的 **`.epcb2` / 整目录 `.eprj3` / `.zip`**（支持 Layer 11 `LINE/ARC` 拼接边框与旧版工程双语提示），**文件永不上传服务器**，断网同样可用；
- **嘉立创 EDA 专业版原生扩展（`.eext`，`71.3 KB`）**：从 [GitHub Releases](https://github.com/XinOrigin/pogoforge/releases) 下载 `pogoforge-lceda-extension.eext`（`v1.0.1` 资产待随最新主分支发布，以 Releases 页面为准）导入扩展管理器，即可在 PCB 顶部 **`PogoForge 探针工坊`** 菜单一键编译 3 层治具 ZIP 或打开 3D 工作台；
- **一键下载完整「3 层机电一体治具 ZIP（共 11 文件）」**：
  1. **底层 · 探针载板（`carrier.epcb2`，内嵌于双板 `.eprj3`）**：1:1 零偏移（`0.000 mm` CAD 镜像残差）载板 PCB，内嵌 `FOOTPRINT`/`DEVICE`/`COMPONENT`/顶层丝印/Pin-1 与 `5 mil SAFE` 规则，2L/4L 确定性 A* 逃逸布线，强制高低压物理隔离（`highVoltageAdjacentToLogic: false`）。
  2. **中层 · CNC 狗骨 FR4 定位框（`guide_plate.epcb2`）**：0 铜皮 **`1.2 mm` FR4**（刻意比标准 `1.6 mm` 目标板矮 `0.4 mm`，防板厚公差导致平板压板压死在框上压不住 DUT），按 DUT 真实外轮廓（支持矩形、L 形及 Layer 11 `LINE/ARC` 拼环异形板）在 `BOARD_OUTLINE` 层精准外扩 `+0.20 mm` 滑动配合腔体，所有凸角自动补 Ø2.0 mm 圆弧狗骨清角（入口喉宽 `2.546 mm ≥ 2.2 mm`，直接适配常规铣刀）+ 4× M3 NPTH 对位孔。
  3. **顶层 · 压合压板（`top_press_plate.dxf` / `.stl` / `.scad`）**：与 M3 公母铜柱孔位严格对齐，可直接拿去激光切割（亚克力/玻纤板 DXF）或 3D 打印（水密流形 STL / OpenSCAD 参数化源码）。
  4. **可采购分渠道 BOM 与实战在环测试脚本**：
     - `fixture_bom.csv`：按打样 / 手焊 / 压板 / 五金分渠道拆表，采用市面直购**标准整数 M3 公母黄铜六角铜柱 + `DIN988-M3x0.5mm-SHIM` 垫片**匹配工作高度，高弹力板自动配内部防弯尼龙支撑柱（`SP1..SP4`）；
     - `probe_map.csv` + `hil_manifest.json` + `fixture_test.py`：自动匹配 MCU 的 `pyocd` / `openocd -f target/...` / `esptool` 烧录命令与 `--run-flash` 安全刷机开关，按 `probe_ref` 独立索引并内置 `--probe-csv` / `--unpowered` 严苛门禁；
     - 单文件免 Chrome **可缩放交互式 3 层显微镜** `microscope.html`（滚轮缩放 + 拖拽平移 + 点击探针/排针高亮：[TC1 RA6E2 2L](https://xinorigin.github.io/pogoforge/demo/tc1-microscope.html) · [TC2 CyberTrack-A4 4L](https://xinorigin.github.io/pogoforge/demo/tc2-microscope.html)）。

> **[可选补充配图 1/2 & 2/2：如需展示 2D 交互显微镜预览，此处插入]**
> - `docs/images/tc1-ra6e2-microscope.png`
> - `docs/images/tc2-cybertrack-microscope.png`

---

### 2. 真实官方 `EasyEDA / JLCEDA Pro v4.1.126` 无头引擎实测证据

为了证明生成的 `.eprj3` 不是“纸面拼凑的假 JSON”，我们在 GitHub Actions Ubuntu 云端直接启动了**真实官方 `easyeda-pro-linux-x64-4.1.126` Linux 无头引擎**对每次提交跑全链路断言（公开实跑日志可逐行复核：[GitHub Actions CI](https://github.com/XinOrigin/pogoforge/actions/workflows/ci.yml)）：

> **[必插配图 3/6 – 6/6：此处插入 4 张官方 `v4.1.126` 真引擎直出渲染图]**
> - `docs/images/official-tc1-carrier.png`
> - `docs/images/official-tc1-guide_plate.png`
> - `docs/images/official-tc2-carrier.png`
> - `docs/images/official-tc2-guide_plate.png`

实测核心数据（全部来自开源合规的 Apache-2.0 真实工程，无 Mock）：

| 验证项目 | TC1：`RA6E2`（2 层 MCU 板，`bringup` + `P75`） | TC2：`CyberTrack-A4`（4 层 5.5 MB L 形板，`ict` + `P50`） |
| :--- | :--- | :--- |
| **原生多板识别** | `boards: 2`（`CarrierPCB` + `FR4LocatingPlate`） | `boards: 2`（`CarrierPCB` + `FR4LocatingPlate`） |
| **官方 `format validate`** | `error: 0 / warning: 0 / info: 0`（双板） | `error: 0 / warning: 0 / info: 0`（双板） |
| **探针覆盖与逃逸布通** | 拒扎 SMD `MD` 与 `USB1.14` 槽孔；**`9/9` 100% 全通** | 覆盖 `108/158` 网络；4L A* **`108/108`（100% 全通，0 飞线）** |
| **真引擎加载走线统计** | `34/34` 条（`L1:16, L2:18`）+ `4/4` 过孔 | **`215/215` 条**（`L1:88, L2:24, L15:37, L16:66`）+ `1/1` 过孔 |
| **官方原生 DRC（`5 mil SAFE`）** | **`0` 违规**（`passed: true`） | **`0` 违规**（`passed: true`，4/4 块板全过） |
| **原生 Gerber / BOM 导出** | 实出 `.GKO`（`1,611 B`，`40×D01 / 2×D02`，4 处狗骨） | 实出 **`.G1` / `.G2` 四层内层 Gerber**（`77.9 KB`）+ `.xlsx` BOM + L 形 5 狗骨 `.GKO`（`50×D01 / 2×D02`） |
| **硬件物理护栏与安全门禁** | 载板 `73.34×46.86 mm`（命中 ¥5 档）；`+5V` 与 `SWDIO` 由 `GND` 隔离；镜像残差 `0.000 mm` | 应对 8.1 kgf 弹力自动落位 **4 根防弯柱 `SP1–SP4`**；多边 `HV-Logic: false`；`--patch-dut` 80 过孔开窗通过 **Delta-0 门禁**且原板 **`POURED` 铺铜 SHA-256 100% 锁定** |

除此之外，本地还跑通了：
- **19 块开源真实 `.epcb2` 盲测**（来自 GitHub 上 7 个独立 Apache-2.0/MIT 开源仓）：19/19 通过，0 崩溃、0 几何 DRC 短路、全部 `0.000 mm` 镜像残差；
- **容错与故障注入闭环**：注入跨焊盘/过孔短路、非法 `PAD.layerId=15` 与缺清单均被 `verify` 准确拦截；畸形文件与 8 类非法 CLI 参数零堆栈崩溃，确定性返回退出码 `3`；
- **工具生态集成**：仓库内置零配置 `.mcp.json`（`stdio` MCP Server，提供 `dft_plan` / `dft_forge` / `dft_verify`，首次启动前先运行 `npm ci && npm run build` 生成 `dist/`）及 [`skills/pogoforge/SKILL.md`](https://github.com/XinOrigin/pogoforge/blob/main/skills/pogoforge/SKILL.md)，方便 Claude Code / Cursor / Codex / Antigravity 或其他硬件 Agent 直接调用。

---

### 3. 命令行 3 分钟本地复现（可选）

仅需 Node.js ≥ 20（零原生 C++ 编译、零 Chrome、零外部 API Key）：

```bash
git clone https://github.com/XinOrigin/pogoforge.git
cd pogoforge
npm ci
npm test      # 全部 23 项单元 / LINE-ARC 解析 / E2E / 3D压板 / 浏览器同源 / 硬件回归 / .eext / 实时 MCP 测试（TC1–TC9）
npm run demo  # 一键产出 TC1/TC2 双板 .eprj3 + 顶层压板 DXF/STL/SCAD + 交互显微镜（~4s）
```

---

### 4. 欢迎砸板子来测！（征集真实边界 Case）

工具好不好用，最终得拿真实工程板“虐”出来。非常欢迎各位硬件同好直接打开 https://xinorigin.github.io/pogoforge/ 拖入你的 `.epcb2` / `.eprj3` / `.zip`（纯本地运行，放心测），在评论区或 GitHub Issue 给我挑刺：

1. **砸「最奇葩的外轮廓 / 异形板」**：把你手里的 L 形、T 形、带大圆角/挖槽或无安装孔的 `.epcb2` 拖进去，检查中层狗骨定位框 `.GKO` 和上层 `top_press_plate.dxf/.stl` 在内凹角、薄壁边处有没有清角干涉或尺寸异常；
2. **砸「高密 4 层板 / 满载器件板」**：用带 USB-C 槽孔、大封装 MLCC、高器件（电解电容/电感/排针）的 4 层板试跑 `ict` 模式，看探针选点有没有躲开 MLCC 微应变区、有没有误扎 SMD 焊脚、4L 逃逸布线和防弯支撑柱落位是否顺手；
3. **砸「你的日常烧录板与习惯」**：拿一块你常用的 STM32 / ESP32 / RA / RP2040 开发板试跑 `bringup` 模式，对照 `probe_map.csv` 和 `fixture_test.py --flash-cmd` 看引脚排布与烧录命令合不合你胃口——如果遇到任何选点不合理、报退出码 `3` 或想加特定探针/排针规格（如 `P100`、2.0 mm 间距等），**直接回复「板子特征 + 现象/截图」**，能复现的我逐条修进主线并补进回归测试。

---

### 5. 现有限制（先说清楚，不藏着掖着）

1. **暂无实物焊接照片**：目前已完成 GitHub Actions 云端真实官方 `v4.1.126` 引擎打开、原生 DRC（0 违规）及 4L Gerber/GKO/BOM 导出实测，但**尚未实物打样焊接拍治具实拍图**（如果你实际打样拼装了，非常欢迎返图反馈装配公差）；
2. **器件 3D 限高避让依赖封装查表**：`.epcb2` 源码本身不含器件 3D 模型实体高度，当前通过内置封装高度表 + 用户 `--heights <json>` 覆盖（产物中附带 `assumedHeightsHash` 供核对）；
3. **格式与极限密度边界**：当前聚焦嘉立创 EDA 专业版 CRDT `.epcb2`（支持文件夹式 `.eprj3`、单 `.epcb2` 及含 `.epcb2` 的 `.zip`/`.epro2` 压缩包），不直接解析旧版标准版或 SQLite 格式；若 150+ 针极端满载板导致 4 层布线通道饱和，未布通网络会明确标为 `UNROUTED`，绝不强行跨线制造短路，便于进 EDA 手调或升 6 层。

---

### 相关链接

- **演示视频（`02:18`，1080p）**：https://www.bilibili.com/video/BV1iiUfzYE3z/（本地文件：`docs/demo/pogoforge-demo-1080p.mp4`）
- **5 秒免安装浏览器工作台**：https://xinorigin.github.io/pogoforge/
- **GitHub 开源仓库（MIT）**：https://github.com/XinOrigin/pogoforge
- **云端官方 `v4.1.126` 真实引擎 CI 公开日志**：https://github.com/XinOrigin/pogoforge/actions/workflows/ci.yml
- **嘉立创 EDA 专业版原生插件（`.eext`）**：https://github.com/XinOrigin/pogoforge/releases
- **免运行验厂交付包（GitHub Releases `v1.0.1`）**：https://github.com/XinOrigin/pogoforge/releases/tag/v1.0.1
- **问题反馈 / 砸板子专用 Issue**：https://github.com/XinOrigin/pogoforge/issues

---

## 二、B 站演示视频简介与置顶评论模板

### 视频标题建议

`拖入嘉立创 .epcb2 几秒生成 1:1 探针烧录架+狗骨定位框+压板（开源离线 / 官方 v4.1 引擎 0 DRC 实测）#嘉立创EDA AI生态热身赛`

### 视频简介（可直接复制）

```text
#嘉立创EDA AI生态热身赛

【5 秒零安装试玩｜纯浏览器本地计算，文件不上传服务器】
在线工作台：https://xinorigin.github.io/pogoforge/
GitHub 开源仓（MIT）：https://github.com/XinOrigin/pogoforge
云端官方 v4.1.126 真引擎 CI 公开日志：https://github.com/XinOrigin/pogoforge/actions/workflows/ci.yml

这是我开源的嘉立创 EDA 专业版离线治具编译器 PogoForge（探针工坊）：
把你的 .epcb2 / .eprj3 / .zip 拖进网页工作台（或本地跑 Node 20 CLI），几秒自动输出完整 3 层机电一体测试架 ZIP：
- 底层 carrier.epcb2：1:1 零偏移（0.000 mm 残差）探针载板，带高低压隔离与 2L/4L 确定性 A* 布线
- 中层 guide_plate.epcb2：真多边形 FR4 定位框，+0.20 mm 滑配内腔 + Ø2.0 mm CNC 狗骨清角（喉宽 2.546 mm）
- 顶层 top_press_plate.dxf/.stl/.scad：匹配 M3 公母铜柱的激光切割 / 3D 打印压板
- 配套交付：fixture_bom.csv + probe_map.csv + Python HIL 脚本 fixture_test.py + 交互式显微镜 + 零配置 MCP / Agent Skill

【GitHub Actions 官方 EasyEDA/JLCEDA Pro v4.1.126 无头引擎实测】
- 双板原生识别 boards: 2（CarrierPCB + FR4LocatingPlate）
- TC1（RA6E2 2L）：9/9 全通，拒扎 SMD 焊脚与 USB-C 槽孔，+5V/SWDIO 由 GND 隔离，原生 5 mil SAFE DRC 0 违规
- TC2（CyberTrack-A4 4L L 形板）：108/108 全通，真引擎全量加载 215/215 条四层线（含 L15:37 + L16:66），实出 .G1/.G2 内层 Gerber、SMT CPL 与 5 狗骨 L 形 .GKO，落位 4 根防弯柱 SP1-SP4，原生 DRC 0 违规，--patch-dut 通过 Delta-0 且原板 POURED SHA-256 100% 锁定
- 19 块开源真实 .epcb2 盲测 0 崩溃

【视频分段（总长 02:18 · 实机 3D 压合录屏 + 微软神经语音 Yunxi）】
00:00 开场实录：浏览器 0 点击 3D 五层三明治压合仿真（RA6E2 2L）
00:21 官方 v4.1.126 真实无头引擎直出渲染与 4 板 0 DRC 核验
00:40 实机录屏：CyberTrack-A4 四层 L 形 108 针 3D 爆炸图 + 可缩放显微镜
01:02 1.2mm FR4 防压空栈叠、标准整数铜柱可采购 BOM 与实战 HIL
01:25 Layer 11 LINE/ARC 拼环、旧版工程提示、故障注入与 Delta-0 锁铜
01:43 23/23 单测、71.3 KB 原生 .eext 插件、3 层 MCP 与云端真引擎 CI
02:02 G1–G5 验收总结、诚实边界与 5 秒 3D 体验 / 3 分钟本地复现

【诚实边界说明】
1. 尚未附带实物打样焊接照片（已完成云端官方引擎原生 DRC 0 违规与 Gerber/GKO/BOM 实测）；
2. .epcb2 不含器件 3D 高度，限高避让基于内置封装查表 + --heights JSON 覆盖；
3. 仅支持专业版 .eprj3/.epcb2（含 ZIP），150+ 针超满载板通道饱和时诚实标 UNROUTED 不强行短路。
```

### 置顶评论模板（发布后立即置顶）

```text
#嘉立创EDA AI生态热身赛 传送门放这了，不用装任何软件，打开就能拖自己的板子试（纯前端本地算，不上传图纸）：
- 5 秒浏览器工作台：https://xinorigin.github.io/pogoforge/
- GitHub 源码 & CLI/MCP：https://github.com/XinOrigin/pogoforge

欢迎各位硬件老哥直接「砸板子来测」，评论区抽三个最容易翻车的方向求实测反馈：
1. 异形板（L/T 形、带弧边挖槽、无定位孔）拖进去，看 CNC 狗骨定位框和 DXF/STL 压板有没有清角干涉；
2. 高密 4 层板（带 USB-C 槽孔 / 大封装 MLCC）跑 ict 模式，看探针避让、4L 逃逸和防弯柱位置合不合理；
3. 常用 STM32/ESP32/RA 板子跑 bringup，看引脚隔离和生成的 pyocd/openocd/esptool 命令顺不顺手。

测出任何边界 Bug、报错码或想加探针型号，直接评论区贴板子结构说明或提 GitHub Issue，我逐条修进主线！
```

---

## 三、V2EX / 电子工程论坛 / 技术群极简短贴（120 字内，不营销不浮夸）

> 以下两版均已严格控字（**含 URL 完整字符数均 ≤ 120 字**），去营销词、直奔工程事实，按平台直接复制即可。

### 版本 A：V2EX / 电子工程论坛短贴（共 115 字符含链接）

```text
做了个离线工具：浏览器拖入嘉立创 .epcb2（零上传），秒出探针载板+狗骨框+STL压板+BOM，过官方 v4.1 0 DRC，求拿异形/4层板测翻车：https://xinorigin.github.io/pogoforge/
```

### 版本 B：硬件技术群 / 微信群极简版（共 119 字符含链接）

```text
开源 PogoForge：浏览器拖嘉立创 .epcb2/.eprj3（零上传），几秒出载板+狗骨框+DXF/STL压板，过官方v4.1 0 DRC，求砸板测边界：https://xinorigin.github.io/pogoforge/
```

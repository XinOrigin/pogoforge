# 立创开源平台参赛提交包与核对清单

> 赛事官网：`https://oshwhub.com/activities/ai-hardware-tool-ecosystem`  
> 报名与提交截止：**2027-02-12** · 公示期：**2027-03-01 至 2027-03-08**  
> 现场领奖提醒：**特等奖 / 金奖 / 银奖须本人参加 2027 年 5–6 月星火会现场领奖**（主办方承担差旅并安排参观珠海生产基地，缺席视为放弃奖金）。  
> 统一参赛话题：`#嘉立创EDA AI生态热身赛`  
> 社区宣发与立创开源主帖成稿见：**[`docs/OSHWHUB_LAUNCH_POST.md`](OSHWHUB_LAUNCH_POST.md)**（可直接复制发布至立创开源平台、B 站与硬件技术社区）。

---

## 1. 报名立项标准文案（可直接复制）

- **项目名称**：`PogoForge（探针工坊）— 嘉立创 EDA 双模式 DFT 求解与 1:1 三层机电针床治具编译器`
- **开源仓库**：`https://github.com/XinOrigin/pogoforge`
- **零安装浏览器离线工作台（100% 客户端本地 · 零上传）**：`https://xinorigin.github.io/pogoforge/`
  - 一键试跑 TC1（RA6E2 2L）：`https://xinorigin.github.io/pogoforge/?demo=ra6e2`
  - 一键试跑 TC2（CyberTrack-A4 4L）：`https://xinorigin.github.io/pogoforge/?demo=cybertrack`
- **参赛赛道**：`工具生态赛道`（零安装浏览器工作台 / CLI / SDK / 零配置 MCP / Agent Skill / CI 脚本）
- **目标用户与痛点**：面向嵌入式创客（SWD/UART/供电快速烧录调试）与 PCBA 量产测试工程师（高密度 ICT 针床设计），解决手工选点易压裂 MLCC、错扎已贴片 SMD 焊脚或槽孔负焊环（如 USB-C 外壳槽孔）、背面镜像坐标算反、`+5V` 紧邻 `SWDIO` 烧毁芯片、高弹力板缺防弯支撑柱，以及无定位孔/L 形异形板缺少机械定位框与顶层压板的痛点。
- **嘉立创 EDA 接入方式**：原生解析 `.eprj3` 文件夹索引、`DOCHEAD` 分段 CRDT `.epcb2`/`.esch2` 源码及直读 `.zip`/`.epro2` 压缩包，精确执行 $R(+\theta)\cdot M_y$ 背面坐标映射、孔型/焊环检查与 `RULE("SOLDER")`/`LAYER_PHYS` 溯源；输出**完整 3 层机电一体治具（共 11 个交付文件）**：
  1. 底层 `pcb/carrier.epcb2`（与中层封装为含 `config` `BOARD` CRDT 的单工程双板 `.eprj3`，含内嵌 `FOOTPRINT`/`DEVICE`/`COMPONENT`/顶层丝印/Pin-1/`5 mil SAFE` 规则与原生 `SIGNAL` 4L 内层）；
  2. 中层 `pcb/guide_plate.epcb2`（0 铜皮 `1.2 mm` FR4 防压空定位框，`POLY(11, BOARD_OUTLINE)` 真实多边形 CNC 狗骨腔 + Layer 11 `LINE/ARC` 自动拼环支持）；
  3. 顶层 `top_press_plate.dxf`（通用 R12 `AC1009` 激光/CNC DXF）+ `top_press_plate.stl`（水密流形 3D 打印网格，`0` 开放边、严格 `V-E+F=2-2g` 拓扑、4× Ø3.4 mm `MH1..MH4` 滑配孔与内部器件避空窗）+ `top_press_plate.scad`（参数化 OpenSCAD）；
  同时提供 **0 点击自动预载的纯前端 3D 五层三明治爆炸图工作台**（`docs/app/viewer-3d.js` + `pogoforge-web.js`，拖放 `.epcb2`/递归 `.eprj3`/`.zip` 实时看 3D 压合动画并一键下载 11 文件 `.zip`）、**嘉立创专业版原生 `.eext` 扩展（`71.3 KB`）**、本地桌面 `verify --eda-drc` 桥接、内置官方 MIT `validate-source.js` + 6 项 2D 几何 DRC + `--patch-dut` Delta-0 离线门禁、零配置 `.mcp.json` 3 工具 `stdio` MCP Server（首次启用前先执行 `npm ci && npm run build` 生成被 `.gitignore` 忽略的 `dist/`；核心引擎为确定性工具生态编译器，零 LLM API 依赖，不虚构任何多模型厂商联调记录），并在 GitHub Actions Ubuntu 云端以**真实官方 `EasyEDA / JLCEDA Pro v4.1.126` Linux 无头引擎**自动化实测打开、原生 DRC（0 违规）、4L Gerber（`.G1/.G2`）、SMT CPL 与定位框 `.GKO` 狗骨轮廓导出及官方渲染 PNG 截取。
- **核心目标与正常/异常验收样例（TC1–TC9，本地 `npm test` 23/23 PASS）**：
  - 正常样例 1（`RA6E2-eprj3`，2 层 Apache-2.0）：`bringup` 模式 1 秒内生成 ≤100×100mm ¥5 档载板 + FR4 狗骨定位框（入口喉宽 `2.546 mm`，官方导出 `.GKO` `40×D01 / 2×D02`）+ `3.0 mm` 顶层压板 CAD，自动拒扎 SMD `MD` 与 `USB1.14` 槽孔，`9/9` 全通且 `GND` 隔离防 `+5V` 邻接 `SWDIO`，镜像残差 `0.000 mm`，真引擎原生 DRC `0` 违规，`fixture_test.py` 自动生成 `pyocd`/`openocd` 命令并严格拦截 `0V` 死轨/`NaN`/空连续性且支持 `--unpowered`。
  - 正常样例 2（`CyberTrack-A4`，4 层 L 形异形板 5.5MB Apache-2.0）：`ict` 模式 + 可选 `--untent-vias --patch-dut` 覆盖 **`108/158`** 网络，4L A* 逃逸布线 **`108/108`（100% 全通）**，自动落位 **4 根防弯支撑柱 `SP1–SP4`**、多边高压隔离（`HV-Logic: false`）与 `4.0 mm` 顶层压板 CAD，官方真引擎完整加载 `215/215` 铜线（含 `L15:37, L16:66`）并导出 `.G1/.G2`、SMT CPL 与 L 形 5 狗骨 `.GKO`（`50×D01 / 2×D02`），原生 `5 mil SAFE` DRC `0` 违规，`--patch-dut` 通过 **Delta-0 门禁**且 DUT `POURED` SHA-256 100% 锁定。
  - 异常样例 1（TC3 故障注入闭环）：注入 Track-Pad/Track-Via 短路 + 非法 `PAD.layerId=15` + 缺清单后 `verify` 准确拦截并报精确错误码，重新 `forge` 闭环归零。
  - 异常样例 2（TC4 畸形文件与非法参数容错）：自包含畸形样本 `fixtures/malformed-sample.epcb2` 与 8 类非法参数（含 `--flag=val` 与 Zod JSON 校验）零崩溃退出码 `3` 并返回结构化 JSON 错误。
  - 扩展闭环实测（TC5–TC9 + 19 板盲测）：TC5 带 `readOnlyHint` 注解的实时 3 层 `stdio` MCP 闭环；TC6 水密流形 3D 顶层压板 `.dxf`/`.stl`/`.scad`（`0` 开放边、`V-E+F=2-2g`、`3.0 mm` TC1 / `4.0 mm` TC2）；TC7 直读 `.zip` 与纯前端离线同源包编译打包全部 11 文件 `.zip`；TC8 偏置多边防溢出、双面投影保护、M3 螺钉头净空与 `1.2mm` 定位框+标准整数铜柱+`0.5mm` 垫片可直购 BOM 回归；TC9 3D 五层仿真载荷、`71.3 KB` 原生 `.eext` 插件、Layer 11 `LINE/ARC` 拼环与 `verify --eda-drc` 降级；19 块真实 Apache-2.0/MIT 开源板盲测 19/19 通过。

---

## 2. 提交前最终检查表

- [x] 仓库根目录包含完整中英文 `README.md` / `README_EN.md`（首屏置顶 0 点击 3D 五层三明治浏览器工作台、3D 渲染实拍、真实官方 `v4.1.126` 渲染图、30 秒下单组装指引）、`ACCEPTANCE.md`（目标验收表）与 `.mcp.json`
- [x] `README.md`、`README_EN.md`、`ACCEPTANCE.md`、GitHub 仓库简介/Topics、社区主帖文案与演示视频均完整包含必填参赛话题：`#嘉立创EDA AI生态热身赛`
- [x] 仓库内置 **9 组可运行测试案例（TC1–TC9，`npm test` 23/23 全绿实测**，覆盖 Layer 11 `LINE/ARC` 拼环、3D 水密压板、`.zip` 直读、原生 `.eext` 插件、硬件栈叠回归与自包含畸形样本 `fixtures/malformed-sample.epcb2`）
- [x] 全部内嵌样例为合法 Apache-2.0 / MIT 开源许可并随仓附带完整 `fixtures/LICENSE-APACHE-2.0.txt` 与归属声明
- [x] GitHub Pages 零安装 3D 浏览器离线工作台（`docs/index.html` + `viewer-3d.js` + `pogoforge-web.js` + `docs/samples/*.zip` + 交互缩放静态显微镜 `docs/demo/tc1-microscope.html` / `tc2-microscope.html`）已就绪
- [x] 社区发布文案包 **[`docs/OSHWHUB_LAUNCH_POST.md`](OSHWHUB_LAUNCH_POST.md)**（立创开源平台参赛主帖 / B 站视频简介与置顶评论 / V2EX 与硬件群极简短贴）已同步完稿
- [x] 演示视频（`docs/demo/pogoforge-demo-1080p.mp4`，1080p 30fps，含实机 3D 五层压合动效录屏 + 官方真引擎渲染 + 微软神经语音 `YunxiNeural` 配音）及口播替换指南（`docs/VIDEO_VOICEOVER_SCRIPT.md`）已就绪
- [x] 已推送至公开 GitHub `https://github.com/XinOrigin/pogoforge`，GitHub Actions 中 `offline-test-and-demo`（Node 20/22，含 `build:web` + `build:eext` + `23/23` 测试）与 `cloud-lceda-pro-verify`（官方 Linux `v4.1.126` 真引擎 0 DRC / Gerber / GKO / CPL 导出）全链路绿灯（[GitHub Actions CI](https://github.com/XinOrigin/pogoforge/actions/workflows/ci.yml)）
- [x] 已上传 `docs/demo/pogoforge-demo-1080p.mp4` 至 B 站（https://www.bilibili.com/video/BV1iiUfzYE3z/），公开视频链接已回填至 `README.md` 顶部、`README_EN.md` 顶部、`docs/OSHWHUB_LAUNCH_POST.md` 与活动报名「提交作品」表单
- [x] 已推送最新 `main`（`8d392e5`）并切出 **`v1.0.1` GitHub Release**（https://github.com/XinOrigin/pogoforge/releases/tag/v1.0.1 ，含最新 CI `50752388908` 产出的 8 个 `Official-v4.1.126-*` Gerber/BOM/CPL、`.eext` 与 TC1/TC2 验厂压缩包）
- [x] `docs/images/official-tc1-guide_plate.png` 与 `docs/images/official-tc2-guide_plate.png` 已从 CI `48013142890`（`HEAD 354e4f1`）替换为真实 `FR4 1.2MM LOCATING PLATE` 官方渲染图

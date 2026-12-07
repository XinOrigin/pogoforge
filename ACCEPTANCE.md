# PogoForge（探针工坊）— 目标验收表

> 面向「嘉立创 EDA AI 驱动硬件开发—工具生态热身赛（工具生态赛道）」AI 评审与专家复核的机器可核验目标清单（加权总分 100%，核心门槛 ≥ 80%）。  
> 统一参赛话题：`#嘉立创EDA AI生态热身赛`

| 编号 | 验收目标 | 权重 | 状态 | 机器可核验命令与硬断言依据 |
| :-: | :--- | :-: | :-: | :--- |
| **G1** | **原生 `.eprj3`/`.epcb2`/`.esch2` CRDT 解析与精确背面变换** | 20% | **已达成 (20/20)** | `npm test`（`tests/format.test.mjs`）：正确解析 `DOCHEAD` 分段 CRDT、`PAD_NET` 关联、孔型（`ROUND`/`SLOT` 与焊环尺寸）、`RULE("SOLDER")` 与缺失内层 `LAYER_PHYS` 溯源哈希；验证 `RA6E2` 90°/270° 背面焊盘经 $R(+\theta)\cdot M_y$ 变换后精准命中走线端点（≥20 处），镜像往返误差 `< 1e-6 mm`。 |
| **G2** | **硬件级双模式 DFT 约束求解（`bringup` / `ict`）** | 25% | **已达成 (25/25)** | `node dist/cli/index.js plan fixtures/ra6e2 --profile=bringup --json && node dist/cli/index.js plan fixtures/cybertrack-a4 --profile=ict --pogo=P50 --untent-vias --json`：自动挖掘 `SWD/NRST/USB/3V3/5V/GND`（修正 `AUX_EN` 不误归类）；拒绝槽孔与单边焊环 `<0.15 mm` 焊盘（拦截 `USB1.14`）；强制 P50/P75/P100 间距、高速桩线、IPC-9704 `≥2.5 mm` MLCC 应变避让、默认禁扎 SMD 与盖油过孔、`1.5 mm` 细网格 `SP1..SP4` 防弯支撑柱与 0 探针诚实报 `0%`。 |
| **G3** | **单工程双板 `.eprj3` 合成（载板 + 真多边形 FR4 狗骨框）与真引擎核验** | 30% | **已达成 (30/30)** | `npm run demo` & `tests/e2e.test.mjs` & GitHub Actions [Run #47797035034](https://github.com/XinOrigin/pogoforge/actions/runs/47797035034)：输出含 `config` `BOARD` CRDT 的双板 `.eprj3`（真引擎识别 `2` 块板）；`carrier.epcb2` 含 `SIGNAL` 4L 内层、`5 mil SAFE` 规则矩阵、无尾换行防丢末条 VIA、TC1 & TC2 双向高压隔离（`highVoltageAdjacentToLogic: false`）、A* 过孔净空光环实现 TC1 **`9/9`** 与 TC2 **`108/108`（100% 全通）**；`guide_plate.epcb2` 含 `POLY(11, BOARD_OUTLINE)` 真实 L 形/矩形狗骨腔（喉宽 `2.546 mm`）；官方 `v4.1.126` 真引擎加载 `223/223` 铜线（`L15:37, L16:73`）、导出 `.G1/.G2` 与 `.GKO`（`40/50×D01`）且原生 DRC **4 板 `0` 违规**；`--patch-dut` 通过 **Delta-0 门禁**且 DUT `POURED` SHA-256 100% 锁定。 |
| **G4** | **多形态交付（CLI / 3-Tool `stdio` MCP / Skill / 在线显微镜 / 严苛 HIL / 容错）** | 15% | **已达成 (15/15)** | `npm test`（`tests/e2e.test.mjs` + `tests/mcp.test.mjs`）：TC3 注入 Track-Pad/Track-Via 短路、非法 `PAD.layerId=15` 及缺清单后准确拦截并闭环归零；TC4 畸形文件及 8 种非法 CLI 参数（支持 `--flag=val`、Zod JSON 校验与 `info` 人读/机读分流）零崩溃退出码 `3`；TC5 实时 `stdio` MCP 闭环；`fixture_test.py` 实测拦截 `NaN`/`0V` 死轨/空连续性并支持 `--unpowered`；BOM 统一为 M-F 公母铜柱+顶部压合压板零孔位冲突。 |
| **G5** | **开源合规、多板模糊测试、在线展示与云端官方真引擎 CI 实测全绿** | 10% | **已达成 (10/10)** | 全部内嵌样例为合法 Apache-2.0/MIT 并附完整许可原文；离线 `fuzz-corpus` 5/5（联网 `--fetch-remote` 19/19 开源板 0 崩溃）；中英文 README 置顶真实官方 `v4.1.126` 渲染图、GitHub Pages 在线交互式显微镜、根级 `.mcp.json`、GitHub Actions Node 20/22 + 官方 Linux `v4.1.126` 真引擎（`format validate` + 无头 `open/invoke` DRC/Gerber/GKO/PNG）全链路实测绿灯（[Run #47797035034](https://github.com/XinOrigin/pogoforge/actions/runs/47797035034)）。 |

**当前加权完成度：`100% / 100%`（G1–G5 离线项与 GitHub Actions 云端真实 `EasyEDA / JLCEDA Pro v4.1.126` 引擎全链路验证已全部实测绿灯通过）。**

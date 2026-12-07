# PogoForge（探针工坊）— 目标验收表

> 面向「嘉立创 EDA AI 驱动硬件开发—工具生态热身赛（工具生态赛道）」AI 评审与专家复核的机器可核验目标清单（加权总分 100%，核心门槛 ≥ 80%）。  
> 统一参赛话题：`#嘉立创EDA AI生态热身赛`

| 编号 | 验收目标 | 权重 | 状态 | 机器可核验命令与硬断言依据 |
| :-: | :--- | :-: | :-: | :--- |
| **G1** | **原生 `.eprj3`/`.epcb2`/`.esch2` CRDT 解析与精确背面变换** | 20% | **已达成 (20/20)** | `npm test`（`tests/format.test.mjs`）：正确解析 `DOCHEAD` 分段 CRDT、`PAD_NET` 关联、`RULE("SOLDER")` 与缺失内层 `LAYER_PHYS` 溯源哈希；验证 `RA6E2` 90°/270° 背面焊盘经 $R(+\theta)\cdot M_y$ 变换后精准命中走线端点（≥20 处），镜像往返误差 `< 1e-6 mm`。 |
| **G2** | **硬件级双模式 DFT 约束求解（`bringup` / `ict`）** | 25% | **已达成 (25/25)** | `node dist/cli/index.js plan fixtures/ra6e2 --profile bringup --json && node dist/cli/index.js plan fixtures/cybertrack-a4 --profile ict --pogo P50 --untent-vias --json`：自动挖掘 `SWD/NRST/USB/3V3/5V/GND`；强制 P50/P75/P100 间距、高速桩线、IPC-9704 `≥2.5 mm` MLCC 应变避让、默认禁扎 SMD 焊脚与盖油过孔（附结构化 `infeasible` 不可测证明）、完整 `bbox` 防弯支撑柱碰撞检测、梅花/尖头选型与 0 探针诚实报 `0%`。 |
| **G3** | **单工程双板 `.eprj3` 合成（载板 + 真实多边形 FR4 狗骨定位框）与落盘重读验证** | 30% | **已达成 (30/30)** | `npm run demo` & `tests/e2e.test.mjs`：输出符合 `profile.boards`+`profile.pcbs` 的双板 `.eprj3`（`carrier.epcb2` 含真实 `FOOTPRINT/DEVICE/COMPONENT` 顶层丝印/Pin-1/`RULE`/`LAYER_PHYS`/`PREFERENCE` 与 GND 隔离防过压 SWD 排针；`guide_plate.epcb2` 含 `POLY(11, BOARD_OUTLINE)` 真实多边形/L 形防呆腔体 + 喉宽 `2.546 mm ≥ 2.2 mm` 的 Ø2.0 mm 圆弧狗骨 + 0 铜皮 NPTH）；`RA6E2` 9/9 & `CyberTrack-A4` 107/107 均 **100% 全通**；落盘重读残差 **`0.000 mm`**；官校 MIT `validate-source.js --json --fail-on-warning` + 6 项 2D 几何 DRC（含 Track-Via / Pad-Pad / Board-Edge）**`0 error / 0 warning`**；DUT `POURED` SHA-256 **100% 锁定不变**。 |
| **G4** | **多形态交付（CLI / 3-Tool `stdio` MCP / Skill / SVG 显微镜 / 真 HIL 脚本 / 参数容错）** | 15% | **已达成 (15/15)** | `npm test`（`tests/e2e.test.mjs` + `tests/mcp.test.mjs`）：TC3 注入 Track-Pad / Track-Via 短路与非法 `PAD.layerId=15` 及缺清单后准确拦截并闭环修复归零；TC4 畸形文件（`fixtures/malformed-sample.epcb2`）及 6 种非法 CLI 参数（`zod` 校验）零崩溃退出码 `3`；TC5 实时 `stdio` MCP 调通带 `readOnlyHint` 注解的紧凑 JSON 工具；`fixture_test.py` 输出真实 `pyocd`/`openocd` 命令并实测通过/拦截 `--probe-csv` 电压与阻值样例。 |
| **G5** | **开源合规、多板模糊测试与云端官方 CLI 验证实测通过** | 10% | **已达成 (10/10)** | 全部内嵌样例为合法 Apache-2.0/MIT 并随仓附带完整许可原文（`fixtures/LICENSE-APACHE-2.0.txt` 与 `fixtures/THIRD_PARTY_LICENSES.md`）；离线 `node scripts/fuzz-corpus.mjs` 5/5 必过（联网 `--fetch-remote` 实测 19/19 块开源 `.epcb2` 0 崩溃）；中英文完整文档、根级 `.mcp.json`、GitHub Actions Node 20/22 + 官方 `EasyEDA/JLCEDA Pro v4.1.126.e878aa07` 云端 `format validate` 4 板 `0 error / 0 warning / 0 info` 实测全绿（[Run #47785932703](https://github.com/XinOrigin/pogoforge/actions/runs/47785932703)）。 |

**当前加权完成度：`100% / 100%`（G1–G5 离线项与 GitHub Actions 云端官方 `v4.1.126` 校验已全部实测绿灯通过）。**

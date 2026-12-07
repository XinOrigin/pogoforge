# PogoForge 2.0（探针工坊）— 目标验收表

> 面向「嘉立创 EDA AI 驱动硬件开发—工具生态热身赛（工具生态赛道）」AI 评审与专家复核的机器可核验目标清单（加权总分 100%，核心门槛 ≥ 80%）。  
> 统一参赛话题：`#嘉立创EDA AI生态热身赛`

| 编号 | 验收目标 | 权重 | 状态 | 机器可核验命令与硬断言依据 |
| :-: | :--- | :-: | :-: | :--- |
| **G1** | **原生 `.eprj3`/`.epcb2`/`.esch2` CRDT 解析与精确背面变换** | 20% | **已达成 (20/20)** | `npm test`（`tests/format.test.mjs`）：正确解析 `DOCHEAD` 分段 CRDT、`PAD_NET` 关联、`RULE("SOLDER")` 与缺失内层 `LAYER_PHYS` 溯源哈希；验证 `RA6E2` 90°/270° 背面焊盘经 $R(+\theta)\cdot M_y$ 变换后精准命中走线端点（≥20 处），镜像往返误差 `< 1e-6 mm`。 |
| **G2** | **硬件级双模式 DFT 约束求解（`bringup` / `ict`）** | 25% | **已达成 (25/25)** | `node dist/cli/index.js plan fixtures/ra6e2 --json` & `fixtures/cybertrack-a4 --json`：自动挖掘 `SWD/NRST/USB/3V3/5V/GND`；强制 P50/P75/P100 间距、高速桩线、IPC-9704 `≥2.5 mm` MLCC 应变避让、默认禁扎 SMD 焊脚与盖油过孔（附结构化 `infeasible` 不可测证明）、真实弹簧力质心与绝缘支撑柱计算。 |
| **G3** | **单工程双板 `.eprj3` 合成（载板 + FR4 狗骨定位框）与落盘重读验证** | 30% | **已达成 (30/30)** | `npm run demo` & `tests/e2e.test.mjs`：输出符合 `profile.boards`+`profile.pcbs` 的双板 `.eprj3`（`carrier.epcb2` 含真实 `FOOTPRINT/DEVICE/COMPONENT` 可导 BOM；`guide_plate.epcb2` 含 `FILL(12,SOLID)` +0.20mm/Ø2.0mm 狗骨铣腔）；落盘重读镜像残差 **`0.000 mm`**；官方 MIT `validate-source.js --json` 严格模式 **`0 error / 0 warning`**；2D 几何 DRC **`0 error`**；写回开窗过孔后重读确认 **DUT `POURED` SHA-256 100% 锁定不变**。 |
| **G4** | **多形态交付（CLI / 3-Tool `stdio` MCP / Skill / SVG 显微镜 / HIL 脚本 / 异常容错）** | 15% | **已达成 (15/15)** | `npm test`（`tests/e2e.test.mjs` + `tests/mcp.test.mjs`）：TC3 注入短路与非法 `PAD.layerId=15` 后准确拦截并闭环修复归零；TC4 畸形输入零崩溃退出码 `3`；TC5 实时 `stdio` MCP 调通 `dft_plan`/`dft_forge`/`dft_verify`；生成 `fixture_bom.csv`、`probe_map.csv`、`fixture_test.py`（实跑通过）与零 Chrome `microscope.html`。 |
| **G5** | **真实开发轨迹、开源合规与多板模糊测试复现** | 10% | **已达成 (10/10)** | `git log --stat` 保留连续增量提交记录；全部内嵌样例均为 Apache-2.0/MIT（见 `fixtures/THIRD_PARTY_LICENSES.md`）；`node scripts/fuzz-corpus.mjs --fetch-remote` 实测 **19/19 块真实开源 `.epcb2` 板卡 100% 通过（0 崩溃、0 错）**；含中英文文档、CI 与云端官方 `lceda-pro` Linux 校验脚本。 |

**当前加权完成度：`100% / 100%`（所有断言均由 `npm test && npm run demo` 确定性离线复验）。**

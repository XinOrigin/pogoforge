# 立创开源平台参赛提交包与核对清单

> 赛事官网：`https://oshwhub.com/activities/ai-hardware-tool-ecosystem`  
> 报名与提交截止：**2027-02-12** · 公示期：**2027-03-01 至 2027-03-08**  
> 现场领奖提醒：**特等奖 / 金奖 / 银奖须本人参加 2027 年 5–6 月星火会现场领奖**（主办方承担差旅并安排参观珠海生产基地，缺席视为放弃奖金）。

---

## 1. 报名立项标准文案（可直接复制）

- **项目名称**：`PogoForge（探针工坊）— 嘉立创 EDA 双模式 DFT 求解与 1:1 针床治具编译器`
- **开源仓库**：`https://github.com/XinOrigin/pogoforge`
- **在线体验（交互式显微镜 + 真引擎渲染）**：`https://xinorigin.github.io/pogoforge/`
- **参赛赛道**：`工具生态赛道`（CLI / SDK / 零配置 MCP / Agent Skill / CI 脚本）
- **目标用户与痛点**：面向嵌入式创客（SWD/UART/供电快速烧录调试）与 PCBA 量产测试工程师（高密度 ICT 针床设计），解决手工选点易压裂 MLCC、错扎已贴片 SMD 焊脚或槽孔负焊环（如 USB-C 外壳槽孔）、背面镜像坐标算反、`+5V` 紧邻 `SWDIO` 烧毁芯片、高弹力板缺防弯支撑柱以及无定位孔/L 形异形板难以机械对位的痛点。
- **嘉立创 EDA 接入方式**：原生解析 `.eprj3` 文件夹索引与 `DOCHEAD` 分段 CRDT `.epcb2`/`.esch2` 源码，精确执行 $R(+\theta)\cdot M_y$ 背面坐标映射、孔型/焊环检查与 `RULE("SOLDER")`/`LAYER_PHYS` 溯源；输出含 `config` `BOARD` CRDT 的单工程双板 `.eprj3`（`carrier.epcb2` 含内嵌 `FOOTPRINT`/`DEVICE`/`COMPONENT`/顶层丝印/Pin-1/`5 mil SAFE` 规则与原生 `SIGNAL` 4L 内层；`guide_plate.epcb2` 含 `POLY(11, BOARD_OUTLINE)` 真实多边形 FR4 狗骨定位框），内置官方 MIT `validate-source.js` + 6 项 2D 几何 DRC + `--patch-dut` Delta-0 离线门禁、零配置 `.mcp.json` `stdio` MCP Server，并在 GitHub Actions Ubuntu 云端以**真实官方 `EasyEDA / JLCEDA Pro v4.1.126` Linux 无头引擎**自动化实测打开、原生 DRC（0 违规）、4L Gerber（`.G1/.G2`）与定位框 `.GKO` 狗骨轮廓导出及官方渲染 PNG 截取。
- **核心目标与正常/异常验收样例**：
  - 正常样例 1（`RA6E2-eprj3`，2 层 Apache-2.0）：`bringup` 模式 1 秒内生成 ≤100×100mm ¥5 档载板 + FR4 狗骨定位框（入口喉宽 `2.546 mm`，官方导出 `.GKO` `40×D01 / 2×D02`），自动拒扎 SMD `MD` 与 `USB1.14` 槽孔，`9/9` 全通且 `GND` 隔离防 `+5V` 邻接 `SWDIO`，镜像残差 `0.000 mm`，真引擎原生 DRC `0` 违规，`fixture_test.py` 自动生成 `pyocd`/`openocd` 命令并严格拦截 `0V` 死轨/`NaN`/空连续性且支持 `--unpowered`。
  - 正常样例 2（`CyberTrack-A4`，4 层 L 形异形板 5.5MB Apache-2.0）：`ict` 模式 + 可选 `--untent-vias --patch-dut` 覆盖 **`108/158`** 网络，4L A* 逃逸布线 **`108/108`（100% 全通）**，自动落位 **4 根防弯支撑柱 `SP1–SP4`** 与多边高压隔离（`HV-Logic: false`），官方真引擎完整加载 `223/223` 铜线（含 `L15:37, L16:73`）并导出 `.G1/.G2` 与 L 形 5 狗骨 `.GKO`（`50×D01 / 2×D02`），原生 `5 mil SAFE` DRC `0` 违规，`--patch-dut` 通过 **Delta-0 门禁**且 DUT `POURED` SHA-256 100% 锁定。
  - 异常样例 1（故障注入闭环）：注入 Track-Pad/Track-Via 短路 + 非法 `PAD.layerId=15` + 缺清单后 `verify` 准确拦截并报精确错误码，重新 `forge` 闭环归零。
  - 异常样例 2（畸形文件与非法参数容错）：自包含畸形样本 `fixtures/malformed-sample.epcb2` 与 8 类非法参数（含 `--flag=val` 与 Zod JSON 校验）零崩溃退出码 `3` 并返回结构化 JSON 错误。
  - 扩展实测：19 块真实 Apache-2.0/MIT 开源板盲测 19/19 通过 + 带 `readOnlyHint` 注解的实时 `stdio` MCP 闭环测试。

---

## 2. 提交前最终检查表

- [x] 仓库根目录包含完整中英文 `README.md` / `README_EN.md`（首屏置顶真实官方 `v4.1.126` 渲染图）、`ACCEPTANCE.md`（目标验收表）与 `.mcp.json`
- [x] `README.md` 与演示视频完整包含必填参赛话题：`#嘉立创EDA AI生态热身赛`
- [x] 仓库内置 5 组可运行测试案例（TC1–TC5，全离线 `<10s` 跑通，含自包含 `fixtures/malformed-sample.epcb2`）
- [x] 全部内嵌样例为合法 Apache-2.0 / MIT 开源许可并随仓附带完整 `fixtures/LICENSE-APACHE-2.0.txt` 与归属声明
- [x] GitHub Pages 在线交互式显微镜与真引擎展示页（`docs/index.html` + `docs/demo/tc1-microscope.html` + `docs/demo/tc2-microscope.html`）已就绪
- [x] 演示视频（`docs/demo/pogoforge-demo-1080p.mp4`，1080p 30fps，约 2 分钟）已包含真实官方 `v4.1.126` 渲染图、4L Gerber/GKO 实测证据、实机终端与 HIL 门禁演示，并随附真人配音口播稿（`docs/VIDEO_VOICEOVER_SCRIPT.md`）
- [x] 已推送至公开 GitHub `https://github.com/XinOrigin/pogoforge`，GitHub Actions 中 `offline-test-and-demo`（Node 20/22）与 `cloud-lceda-pro-verify`（官方 Linux `v4.1.126` `format validate` + 真实无头引擎打开/原生 DRC 0 违规/4L Gerber & GKO 导出）全部实测全绿（[Run #47797035034](https://github.com/XinOrigin/pogoforge/actions/runs/47797035034)）
- [ ] （推荐）使用 `docs/VIDEO_VOICEOVER_SCRIPT.md` 录制 90 秒真人旁白覆盖 TTS 音轨后，将 `docs/demo/pogoforge-demo-1080p.mp4` 上传至 B 站 / 立创开源平台并粘贴公开视频链接至报名表（保留话题 `#嘉立创EDA AI生态热身赛`）

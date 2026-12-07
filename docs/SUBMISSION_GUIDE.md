# 立创开源平台参赛提交包与核对清单

> 赛事官网：`https://oshwhub.com/activities/ai-hardware-tool-ecosystem`  
> 报名与提交截止：**2027-02-12** · 公示期：**2027-03-01 至 2027-03-08**  
> 现场领奖提醒：**特等奖 / 金奖 / 银奖须本人参加 2027 年 5–6 月星火会现场领奖**（主办方承担差旅并安排参观珠海生产基地，缺席视为放弃奖金）。

---

## 1. 报名立项标准文案（可直接复制）

- **项目名称**：`PogoForge（探针工坊）— 嘉立创 EDA 双模式 DFT 求解与 1:1 针床治具编译器`
- **开源仓库**：`https://github.com/XinOrigin/pogoforge`
- **参赛赛道**：`工具生态赛道`（CLI / SDK / 零配置 MCP / Agent Skill / CI 脚本）
- **目标用户与痛点**：面向嵌入式创客（SWD/UART/供电快速烧录调试）与 PCBA 量产测试工程师（高密度 ICT 针床设计），解决手工选点易压裂 MLCC、错扎已贴片 SMD 焊脚、背面镜像坐标算反、`+5V` 紧邻 `SWDIO` 烧毁芯片以及无定位孔/L 形异形板难以机械对位的痛点。
- **嘉立创 EDA 接入方式**：原生解析 `.eprj3` 文件夹索引与 `DOCHEAD` 分段 CRDT `.epcb2`/`.esch2` 源码，精确执行 $R(+\theta)\cdot M_y$ 背面坐标映射与 `RULE("SOLDER")`/`LAYER_PHYS` 溯源；输出符合官方规范的单工程双板 `.eprj3`（内嵌真实 `FOOTPRINT`/`DEVICE`/`COMPONENT`/顶层丝印/Pin-1/`RULE`/`LAYER_PHYS` 载板 + `POLY(11, BOARD_OUTLINE)` 真实多边形 FR4 狗骨定位框），内置官方 MIT `validate-source.js` + 语义枚举 + 6 项 2D 几何 DRC 双门禁离线验收，并支持零配置 `.mcp.json` `stdio` MCP Server 与 Ubuntu `xvfb` 云端官方 `lceda-pro format validate` 校验。
- **核心目标与正常/异常验收样例**：
  - 正常样例 1（`RA6E2-eprj3`，2 层 Apache-2.0）：`bringup` 模式 1 秒内生成 ≤100×100mm ¥5 档载板 + FR4 狗骨定位框（入口喉宽 `2.546 mm`），`9/9` 全通且 `GND` 隔离防 `+5V` 邻接 `SWDIO`，落盘重读残差 `0.000 mm`，双门禁 `0 error / 0 warning`，`fixture_test.py` 自动生成 `pyocd`/`openocd` 命令并通过/拦截电压阻值实测 CSV。
  - 正常样例 2（`CyberTrack-A4`，4 层 L 形异形板 5.5MB Apache-2.0）：`ict` 模式 + 可选 `--untent-vias --patch-dut` 覆盖 `107/158` 网络，4L A* 逃逸布线 **`107/107`（100% 全通，0 DRC 错）**，自动生成真实 L 形防呆定位框（5 处凸角狗骨），重读验证 DUT `POURED` SHA-256 100% 锁定未篡改。
  - 异常样例 1（故障注入闭环）：注入 Track-Pad/Track-Via 短路 + 非法 `PAD.layerId=15` + 缺清单后 `verify` 准确拦截并报精确错误码，重新 `forge` 闭环归零。
  - 异常样例 2（畸形文件与非法参数容错）：自包含畸形样本 `fixtures/malformed-sample.epcb2` 与非法参数（`--pogo P999` 等）零崩溃退出码 `3` 并返回结构化 JSON 错误。
  - 扩展实测：19 块真实 Apache-2.0/MIT 开源板盲测 19/19 通过 + 带 `readOnlyHint` 注解的实时 `stdio` MCP 闭环测试。

---

## 2. 提交前最终检查表

- [x] 仓库根目录包含完整中英文 `README.md` / `README_EN.md`、`ACCEPTANCE.md`（目标验收表）与 `.mcp.json`
- [x] `README.md` 与演示视频完整包含必填参赛话题：`#嘉立创EDA AI生态热身赛`
- [x] 仓库内置 5 组可运行测试案例（TC1–TC5，全离线 `<7s` 跑通，含自包含 `fixtures/malformed-sample.epcb2`）
- [x] 全部内嵌样例为合法 Apache-2.0 / MIT 开源许可并随仓附带完整 `fixtures/LICENSE-APACHE-2.0.txt` 与归属声明
- [x] 演示视频（`docs/demo/pogoforge-demo-1080p.mp4`）为 30fps 有声中文字幕动画演示，覆盖场景痛点、实机运行与显微镜、故障注入/异常容错及验收完成度与现有限制
- [x] 已推送至公开 GitHub `https://github.com/XinOrigin/pogoforge`，GitHub Actions 中 `offline-test-and-demo`（Node 20/22）与 `cloud-lceda-pro-verify`（官方 Linux `v4.1.126.e878aa07` `format validate` 4 板 `0 error / 0 warning`）已实测全绿（[Run #47785932703](https://github.com/XinOrigin/pogoforge/actions/runs/47785932703)）
- [ ] 将 `docs/demo/pogoforge-demo-1080p.mp4` 上传至 B 站/立创开源平台并粘贴公开视频链接至报名表（保留话题 `#嘉立创EDA AI生态热身赛`）

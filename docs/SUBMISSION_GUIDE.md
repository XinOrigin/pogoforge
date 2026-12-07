# 立创开源平台参赛提交包与核对清单

> 赛事官网：`https://oshwhub.com/activities/ai-hardware-tool-ecosystem`  
> 报名与提交截止：**2027-02-12** · 公示期：**2027-03-01 至 2027-03-08**  
> 现场领奖提醒：**特等奖 / 金奖 / 银奖须本人参加 2027 年 5–6 月星火会现场领奖**（主办方承担差旅并安排参观珠海生产基地，缺席视为放弃奖金）。

---

## 1. 报名立项标准文案（可直接复制）

- **项目名称**：`PogoForge 2.0（探针工坊）— 嘉立创 EDA 双模式 DFT 求解与 1:1 针床治具编译器`
- **参赛赛道**：`工具生态赛道`（CLI / SDK / MCP / Agent Skill / CI 脚本）
- **目标用户与痛点**：面向嵌入式创客（SWD/UART/供电快速烧录调试）与 PCBA 量产测试工程师（高密度 ICT 针床设计），解决手工选点易压裂 MLCC、错扎已贴片 SMD 焊脚、背面镜像坐标算反以及无定位孔板卡难以机械对位的痛点。
- **嘉立创 EDA 接入方式**：原生解析 `.eprj3` 文件夹索引与 `DOCHEAD` 分段 CRDT `.epcb2`/`.esch2` 源码，精确执行 $R(+\theta)\cdot M_y$ 背面坐标映射与 `RULE("SOLDER")`/`LAYER_PHYS` 溯源；输出符合官方规范的单工程双板 `.eprj3`（内嵌真实 `FOOTPRINT`/`DEVICE`/`COMPONENT` 载板 + `FILL(12,SOLID)` FR4 狗骨定位框），内置官方 MIT `validate-source.js` + 语义枚举 + 2D 几何 DRC 双门禁离线验收，并支持可选 `lceda-pro` 桌面/云端 CLI 校验与零配置 `stdio` MCP Server。
- **核心目标与正常/异常验收样例**：
  - 正常样例 1（`RA6E2-eprj3`，2 层 Apache-2.0）：`bringup` 模式 1 秒内生成 ≤100×100mm ¥5 档载板 + 狗骨定位框，9/9 满布通，落盘重读镜像残差 `0.000 mm`，双门禁 `0 error / 0 warning`。
  - 正常样例 2（`CyberTrack-A4`，4 层 5.5MB Apache-2.0）：`ict` 模式 + 可选 `--untent-vias --patch-dut` 覆盖 107/158 网络，重读验证 DUT `POURED` SHA-256 100% 锁定未篡改。
  - 异常样例 1（故障注入闭环）：注入跨焊盘短路 + 非法 `PAD.layerId=15` 后 `verify` 准确拦截并报精确错误码，重新 `forge` 闭环归零。
  - 异常样例 2（畸形文件容错）：截断/损坏 `.epcb2` 零崩溃确定性退出码 `3` 并返回结构化 JSON 错误。
  - 扩展实测：19 块真实 Apache-2.0/MIT 开源板模糊测试 19/19 通过 + 实时 `stdio` MCP 闭环测试。

---

## 2. 提交前最终检查表

- [x] 本地已保留真实、连续的多阶段 Git Commit 记录（推送前只需绑定你的公开 GitHub 远端并 `git push -u origin main`，同时替换 `README.md` 中的 `<your-repo-url>`）
- [x] 仓库根目录包含中文 `README.md` 与 `ACCEPTANCE.md`（目标验收表）
- [x] `README.md` 与演示视频简介完整包含必填参赛话题：`#嘉立创EDA AI生态热身赛`
- [x] 仓库内置 ≥3 个可运行测试案例（实含 TC1–TC5 共 5 组，全离线 `<6s` 跑通）
- [x] 全部内嵌样例为合法 Apache-2.0 / MIT 开源许可（无未授权文件分发）
- [x] 演示视频（`docs/demo/pogoforge-demo-1080p.mp4`）覆盖：使用场景、真实输入与可核验输出、条件变化/异常处理（TC3/TC4）、完成情况与现有限制
- [ ] 将仓库推送至公开 GitHub 后，触发 `.github/workflows/ci.yml` 中的 `cloud-lceda-pro-verify` 任务完成官方 Linux `lceda-pro format validate` 云端实证，并将演示视频上传至 B 站/立创平台后填入报名表

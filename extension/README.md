# PogoForge（探针工坊）嘉立创 EDA 专业版原生扩展（`.eext`）

本扩展直接复用 PogoForge 100% 纯前端确定性求解内核（零外部后端、零运行时 LLM），可在嘉立创 EDA 专业版（JLCEDA / EasyEDA Pro）顶部菜单栏一键编译完整 3 层机电测试治具：

## 安装步骤
1. 在本项目 [GitHub Releases](https://github.com/XinOrigin/pogoforge/releases) 下载 `pogoforge-lceda-extension.eext`（或本地运行 `npm run build:eext` 构建 `dist/pogoforge-lceda-extension.eext`）。
2. 打开 **嘉立创 EDA 专业版** → 顶部菜单 **`设置 → 扩展 → 扩展管理器 → 导入扩展`**，选择 `pogoforge-lceda-extension.eext`。
3. 打开任意专业版 PCB 文档，点击顶部 **`PogoForge 探针工坊`** 菜单：
   - **一键编译 3 层烧录架 (Bring-Up · P75)**
   - **一键编译 4L 高密 ICT 治具 (P50 · 过孔开窗)**
   - **打开 3D 五层三明治爆炸图工作台**

# A3 矩阵与浅色取证（3.2.1）

> 对应 `docs/VISUAL-A3-3.2.1.md` §4 的未完成项。本文件记录补齐后的实测结果；未做的仍标未做。

## 1. 矩阵重拍（含官网两页）

- 脚本：`scripts/p0-baseline.mjs`，页面由 14 → **16**（新增 `/site`、`/site/downloads`；公开页 `auth: false`）
- 运行：`P0_OUT=test-results/a3-after P0_DOC=docs/A3-AFTER-BASELINE-3.2.1.md node scripts/p0-baseline.mjs`
- 结果：**16 页 × 5 档宽度 = 80 张截图 + 80 份 DOM 快照，溢出 0、加载失败 0**（脚本输出 `shots=80 overflow=0 errors=0`，`summary.json` 80 行 `overflow:false`）
- 快照位置：`test-results/a3-after/shots/`、`test-results/a3-after/dom/`
- 自动报告：`docs/A3-AFTER-BASELINE-3.2.1.md`

## 2. 浅色主题官网取证

- 方式：Playwright `addInitScript` 预设 `localStorage.kg_theme = "light"`，再打开 `/site`
- 结果（实测输出）：`theme=light`、`body` 背景 `rgb(246, 248, 251)`、`h1` 颜色按浅色 token、`scrollWidth=1440`
- 截图：`test-results/a3-site/site-light-1440.png`

## 3. 应用内逐页复核（本轮范围与结论）

- 依据 80 张矩阵的 `headings`、`main`、`navs`、`scrollHeight` 与溢出字段做结构级复核：16 页均检出 `main` 地标与标题层级，登录/注册/官网两页无侧栏（符合公开页结构），无页面出现 `overflow:true`。
- **未做**：逐页视觉放大（细节像素级）复核、每页浅色截图重拍。这两项仍是 A3 的未完成项，不做视觉结论。

## 4. 仍未完成（如实）

1. 应用内每页 200% 缩放下的对齐检查（`verify-zoom-200` 覆盖 5 页溢出，未做放大后细节判断）。
2. 官网 axe 全规则扫描（本轮 axe 脚本页面列表未包含 `/site`）。
3. 逐页浅色截图归档（仅官网首页一张）。
4. 拖拽/动画帧率与 Bunny 动作在浅色下的对比度（未重测）。
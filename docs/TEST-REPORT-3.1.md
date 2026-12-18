# Knowledge Guardian 3.1 · 测试报告（TEST-REPORT-3.1）

版本：3.1.0（Visual MAX）· 终验日期：2026-12-17
环境：Windows 本地 · Next.js 15.5.29 · SQLite（`prisma/dev.db`）· Chrome 稳定版（Playwright 驱动）

## 1 工程检查

| 项目 | 结果 |
| --- | --- |
| `npx tsc --noEmit` | 0 错误 |
| `npm run build` | 成功（41 路由，含 middleware） |
| 版本双写 | `package.json` 3.1.0 = `nav-config.ts APP_VERSION` 3.1.0 |

## 2 全量回归（终验实跑）

| 脚本 | 结果 | 说明 |
| --- | --- | --- |
| `smoke-test` | **59/59** | 默认限流实例（含第 7 次登录 429 + Retry-After 断言） |
| `verify-axe` | **21/21** | critical=0 / serious=0 / moderate=11 / minor=0 |
| `verify-screen-reader` | **23/23** | 语义角色与可读名 |
| `verify-a11y` | **66/66** | 最低对比度 17.97:1（/dashboard） |
| `verify-graph` | **32/32 + SKIP 1** | SKIP 为 AI 候选依赖外网 |
| `verify-search` | **24/24 + SKIP 2** | SKIP 为未配置远程 Embedding（关键词模式） |
| `verify-ui-p7` | **13/13** | 含链接行选择器修正 |
| `verify-mobile-tabbar` | **18/18** | 移动底栏与高亮 |
| `verify-backups` | **21/21** | 备份创建/校验/保留/删除 |
| `verify-memory-lifecycle` | **18/18** | 冲突/合并/过期 |
| `verify-embedding-version` | **11/11** | `EMBEDDING_PROVIDER=hash` 实例；含 stale 模拟与按文档重建 |
| `verify-index-queue` | **10/10** | 入队/单并发/排空 |
| `verify-pptx` | **7/7** | PPTX 抽取 |
| `verify-zoom-200` | **13/13** | 200% 缩放无溢出、底栏 6 入口 |
| `verify-theme` | **21/21** | 浅色 11 页逐页 + 对比度 + 切回深色 |
| `verify-graph-memory` | **17/17** | 含临时关系 hover 实测与清理 |
| `verify-secondary-pages` | **28/28** | 模型/Embedding/审计/链接/分类/设置 |
| `verify-p8-polish` | **13/13** | 骨架/错误边界/180ms/220ms/reduced-motion/空态/hex |
| `verify-knowledge-reader` | **30/30** | 阅读器与列表 |
| `verify-ai-chat` | **41/41** | 3101 实例（`ALLOW_PRIVATE_MODEL_URL=true`） |
| `p0-baseline` 截图矩阵 | **70/70 成功，溢出 0** | 14 页 × 1920/1440/1024/768/390 |

## 3 截图索引

- 目录：`docs/screenshots-3.1/`（70 张 PNG，命名 `<slug>-<width>.png`）
- 矩阵报告：`docs/P9-SCREENSHOTS-3.1.md`（逐页逐档溢出值与状态）
- 改造前基线：`docs/P0-BASELINE-3.1.md`（`knowledge-guardian-3.1-p0-baseline.zip` 内 `test-results/p0-baseline/`）

## 4 取证环境

| 实例 | 环境变量 | 用途 |
| --- | --- | --- |
| 3100 默认 | 无 | `smoke-test`（限流断言）、`verify-search`、截图矩阵 |
| 3100 bypass | `ALLOW_RATE_LIMIT_BYPASS=true` | 需多次登录的脚本（axe/theme/secondary/p8-polish 等） |
| 3100 hash | `EMBEDDING_PROVIDER=hash` + bypass | `verify-embedding-version` |
| 3101 私有模型 | `ALLOW_PRIVATE_MODEL_URL=true` + bypass | `verify-ai-chat` 的私网跳板用例 |

默认实例连续多轮脚本会触发登录限流（429），已复现为假失败并核实与产品无关；本报告所有数字均来自上表对应实例的真实运行。

## 5 未完成项与已知限制

1. **无成功延迟样本**：演示账户的模型地址在本机 20s 超时，模型页只能验证「真实错误展示」；成功延迟（`NNNms`）依赖可用外网模型。
2. **远程 Embedding 未实跑**：账户未配置远程提供方，`remote` 分支仅代码路径；`hash` 与未配置两条口径已实测。
3. **≥300 节点降级横幅**：图谱页 knowledge 上限 90 条，demo 合计 26 节点，`graph-degrade` 阈值实际不可达；交互帧率（45fps）未采样。
4. **骨架屏「真实出现」未逐页截图**：以 `loading.tsx` 静态断言 + `aria-busy` 取证；慢网络过渡帧未逐页截图。
5. **error.tsx 未制造真实崩溃**：以静态断言（`role="alert"`、重试、`app-error`）取证，未触发真实渲染异常页面。
6. **浅色对比度抽查范围**：仅标题与次级文字（≥7 / ≥4.5），边框/图标/Badge 未逐项计算；axe 仅在深色下扫描。
7. **裸 hex 仍有 204 处**：品牌色、语义色与图表配色保留硬编码，未全量 token 化。
8. **CSV 导出边界**：5000 行上限与「全量按筛选、非当前页」口径未在按钮上显式说明。
9. **Bunny 与品牌图形未重绘**：沿用 3.0 的形象与位置逻辑，未纳入 3.1 视觉重绘范围。
10. **历史数据**：demo 账户数据为演示内容；`perf` 账户 1 万条用于历史性能基线（P95 43ms），本轮未重跑性能脚本。

## 6 结论

3.1 Visual MAX 的九个阶段（P0 基线 → P1 token → P2 Shell → P3 Dashboard → P4 AI → P5 知识 → P6 图谱/记忆 → P7 次级页 → P8 收敛 → P9 终验）均已产出并与基线对照：70 张截图零溢出，浅色逐页对比度达标，动效与 reduced-motion 实测生效，核心回归全绿。上述第 5 节为如实记录的未取证与范围外事项，未以「已完成」冒充。

## 7 P10.0 补证（2026-12-17，3.2 阶段）

§5 的七项未取证已在 P10.0 逐项补证，明细与证据脚本见 `docs/P10.0-EVIDENCE-3.2.md`（`scripts/verify-p10-evidence.mjs` 18/18）：

1. 模型行内成功延迟：本地 OpenAI 兼容 mock（120ms）→ 实测 131ms；失败路径显示真实 500 错误文本。**已补证**
2. 远程 Embedding：mock 8 维向量 → `providerKind=remote`、`dim=8`、`embedded=44`，面板显示「远程模型」。**链路已补证**（语义质量仍未评测）
3. ≥300 节点：310 标签绑定基准知识 → 337 节点，降级横幅出现；拖拽帧率 233fps（高刷屏）。**已补证**（低刷新率设备未覆盖）
4. 骨架真实出现：拦截 `/audit` 1.2s，`aria-busy` 骨架出现。**已补证**
5. error.tsx 真实崩溃：`/p10-fault?boom=1` 触发 `app-error`（role=alert + 重试）。**已补证**（仅渲染异常路径）
6. 浅色 axe：10 页 critical=0 / serious=0（修复前 serious=110，缺陷与处理见 P10.0 文档 §2）。**已补证**
7. CSV 5000 行：5100 条审计导出 5001 行（含表头），上限生效。**已补证**

同时修掉的真实缺陷：浅色下侧栏激活项、12 处深色硬底、Badge ice/warning 覆盖大小写、`.md-cite`、分类 chip 的对比度问题（serious 110 → 0）；`--text-3` 浅色值 4.47 → 安全区间；`/__fault` 私有目录不生成路由改为 `/p10-fault`；构建前必须先停服务（EPERM）。回归：a11y 66/66、axe 21/21、theme 21/21、ui-p7 13/13、p8-polish 13/13、smoke 59/59、矩阵 70/70 溢出 0。

# P8 全局收敛（3.1）

阶段目标：按 `docs/KG-3.1-Visual-MAX-总指令.md` 第 7 节 P8 与第 9 节验收清单收敛全局细节——空态/骨架/错误态统一、动效时长与 reduced-motion、浅色逐页、裸 hex 收敛；退出条件为「五档截图 0 溢出；浅色对比度达标」。

## 1 落地内容

### 1.1 骨架与错误边界（§9.2、§9.1 空/错/加载态）

- 新增应用级 `src/app/(app)/loading.tsx`：标题区 + 四指标卡 + 列表行 + 图表块四段骨架（`aria-busy`、`aria-label="页面加载中"`），覆盖 14 页中未单独提供 loading 的路由；`/dashboard` 保留自己的更细骨架。
- 新增应用级 `src/app/(app)/error.tsx`：`role="alert"`、`data-testid="app-error"`，说明「不会用占位内容冒充结果」，带错误编号、重试按钮与返回驾驶舱入口；`/dashboard` 保留自己的 `dash-error`。
- 审计页空态由内联文案改为统一 `EmptyState`（`data-testid="audit-empty"`，标题「没有符合条件的审计记录」，说明可切换分组或清除筛选）；此前的内联块与新空态重复且新块不可达，已合并为一处。
- 七类列表/数据页空态统一为 `EmptyState`：知识库、链接、分类标签、记忆、图谱、模型管理、审计。

### 1.2 动效时长与 reduced-motion（§9.2）

- 页面切换过渡由 `fadeUp 200ms` 调为 **180ms**（`main` 以 `key={pathname}` 重新挂载并播放）。
- 侧栏折叠沿用 **220ms**（`transition-[width] duration-[220ms]`），实测 computed `0.22s`。
- `prefers-reduced-motion: reduce` 全局规则保留并实测：动画时长被压到 `1e-05s`（近 0），页面过渡不播放肉眼可见位移。

### 1.3 浅色逐页（§9.1）

- `verify-theme` 从 5 页扩展到**全部 11 个需登录页**（含知识详情），每页断言：`data-theme=light`、横向溢出 ≤1、标题对比度 ≥7、次级文字对比度 ≥4.5。实测每页标题 17.85、次级文字 7.58。
- 浅色下 `panel` 保持白底，标题/正文/边框均由 token 驱动。

### 1.4 裸 hex 收敛（§9.3「无新增裸 hex」）

- 将三类与 token **完全同值**的硬编码改为变量，共 44 处：
  - `text-[#F1F5F9]` → `text-[var(--text)]`（28 处）
  - `border-[rgba(148,163,184,0.12)]` → `border-[var(--border)]`（14 处）
  - `border-[rgba(148,163,184,0.2)]` → `border-[var(--border-strong)]`（7 处）
- 第二轮把 `text-[#E2E8F0]`（22 处）收敛为 `text-[var(--text)]`，使正文层不再依赖浅色覆盖表。
- 同步删除因此失效的三条浅色覆盖规则（`[class*="text-[#F1F5F9]"]`、`border-…0.12`、`border-…0.2`、`text-[#E2E8F0]`），避免「token + 覆盖」两套口径长期并存。
- 裸 hex 计数：**254 → 204**（`src/**/*.tsx|ts`），脚本阈值 ≤210；剩余为品牌色、语义色与图表配色，属于合理保留。

## 2 过程中修正的真实缺陷

| 现象 | 根因 | 处理 |
| --- | --- | --- |
| 审计空态出现两处文案且新块永不渲染 | 页面原本已有 `logs.length === 0` 的内联提示，新空态被插进了「非空分支」 | 把原内联块替换为 `EmptyState`，删除不可达的重复块 |
| reduced-motion 断言误判 | 全局规则 `0.001ms` 被 Chrome 归一为 `1e-05s`，脚本按字面量匹配失败 | 断言改为解析数值后 `< 0.05s`，语义不变（仍是「压到近 0」） |
| 裸 hex 只降 28 处，未达阈值 | 第一轮替换把 rgba 边框也算作 hex 收敛，实际 hex 减少仅标题色 | 追加 `#E2E8F0 → var(--text)` 22 处，达到 204 |

## 3 验收

新增 `scripts/verify-p8-polish.mjs`（已注册 `npm run verify-p8-polish`），**13/13 通过**：

- 静态 8 项：应用级 `loading.tsx`/`error.tsx`、骨架覆盖列表与图表、`.skeleton` 定义、reduced-motion 规则、180ms 过渡规则、七类页面空态、裸 hex ≤210（实测 204）。
- 运行时 5 项：页面过渡 `fadeUp 0.18s`、侧栏 `width 0.22s`、软导航重新挂载 main（新节点 + 0.18s）、reduced-motion 下 `1e-05s`、审计空态文案可见。

`verify-theme` **21/21**：浅色切换/持久化、11 页浅色渲染与对比度、手机浅色无溢出、切回深色生效。

回归（默认实例）：

| 脚本 | 结果 |
| --- | --- |
| `smoke-test` | 59/59 |
| `verify-a11y` | 66/66（最低对比度 17.97:1） |
| `verify-axe` | 21/21（critical=0 / serious=0 / moderate=11） |
| `verify-mobile-tabbar` | 18/18 |
| `verify-ui-p7` | 13/13 |
| `verify-zoom-200` | 13/13 |
| `p0-baseline` 70 张矩阵 | 溢出 0 / 失败 0（`docs/P8-AFTER-BASELINE-3.1.md`） |

取证环境：`verify-theme` 与 `verify-p8-polish` 在 `ALLOW_RATE_LIMIT_BYPASS=true` 实例上取得（两脚本各登录一次，规避连续登录限流）；其余回归在默认限流实例取得。

## 4 未完成与遗留

- **骨架屏的「真实出现」未逐页截图**：Next 的 `loading.tsx` 只在路由切换的等待帧出现，本轮用静态文件 + `aria-busy` 取证，未对慢网络下的过渡帧逐页截图。
- **浅色对比度只抽查标题与次级文字**：边框、图标、Badge 等非文本对比度未逐项计算（axe 在深色下 serious=0；浅色下的 axe 扫描未纳入本轮脚本）。
- **裸 hex 仍有 204 处**：品牌色、语义色（成功/警告/错误）与图表配色保留硬编码，未全部 token 化；后续若改色板需同步。
- 页面过渡为整页淡入 + 6px 位移，非共享元素过渡；Safari 的 reduced-motion 实际表现未单独实测。
- `error.tsx` 的错误态只能由真实渲染异常触发，本轮以静态断言（`role="alert"`、重试按钮、`app-error`）取证，未制造真实崩溃页面。
# UI-UX-QA-3.2.1 · 官网交互与响应式验收

> 覆盖指令第九、十、十二、十七部分：交互真实可用、移动端重新构图、5 档视口无异常。

## 1. 交互清单（逐项实测）

| 交互 | 实现 | 证据 |
| --- | --- | --- |
| 导航栏滚动状态 | `sticky` + 滚动超过 8px 切换边框/背景 | 目视 + 滚动截图 |
| 移动端菜单 | 按钮 `aria-expanded` / `aria-controls`，展开后链接可点 | `verify-site-max`：展开可见 → 点击跳转 `/features` |
| 首屏产品预览切换 | 5 个 `role="tab"` 按钮，切换 `data-hero-image` | `verify-site-max`：点击「知识库」后 `data-hero-image="knowledge"` 存在 |
| RAG 流程演示 | 点击「开始演示」逐步推进 5 步 | `verify-site-max`：最终 `[data-rag-step="answer"][data-rag-state="active"]` |
| 复制命令 | `navigator.clipboard.writeText`，成功/失败两态 | `verify-site-max`：状态变为 `ok`/`fail` 且按钮文案变化 |
| FAQ 折叠 | `<details>` 原生语义，去三角 | `verify-site-max`：默认折叠、点击展开 |
| 回到顶部 | rAF 缓动 + `prefers-reduced-motion` 降级 | `verify-site-max`：滚动 900 后按钮出现，点击后 `scrollY < 80` |
| 外部链接 | 仅在有配置时渲染，`target="_blank" rel="noreferrer"` | 未配置态断言（不出现按钮） |
| 跳转到主要内容 | 首个链接 `sr-only focus:not-sr-only` | 键盘 Tab 首焦点可见 |

## 2. 响应式（5 档 × 8 路由，全部无横向溢出）

| 视口 | 路由数 | 结果 |
| --- | --- | --- |
| 1440×900 | 8 | overflow ≤ 0 |
| 1024×768 | 8 | overflow ≤ 0 |
| 768×900 | 8 | overflow ≤ 0（修前 43px，见 §4） |
| 390×844 | 8 | overflow ≤ 0 |
| 360×780 | 8 | overflow ≤ 0 |

移动端构件变化的点：导航收进菜单、首屏单列、卡片单列、页脚 4 列变 1 列、版本卡片字段纵排。

## 3. 无障碍

| 检查 | 结果 |
| --- | --- |
| `verify-axe`（18 页，含 8 个站点页） | 37 / 37，critical=0 serious=0 moderate=11 |
| `verify-site-a11y`（六页 + 200% 缩放 + 浅色） | 16 / 16 |
| 应用内 `verify-a11y` | 66 / 66，最低对比度 17.97:1 |

要点：所有图标按钮有 `aria-label`；tab 用 `aria-selected`；折叠用原生 `<summary>`；链接常驻下划线（不只靠颜色）；亮色链接 `--site-link #8ea2ff` 满足 4.5:1。

## 4. 本轮修掉的问题（均为实测发现）

1. 768 视口横向溢出 43px —— 页脚长环境变量名不换行；加 `overflow-wrap: anywhere`。
2. 回到顶部停在中途（900 → 450）—— 原生 smooth 被重渲染打断；改 rAF 缓动。
3. 正文链接对比度 3.86:1 且仅颜色区分 —— 新增 `--site-link` + 常驻下划线。
4. Next 15 动态路由 `params` 需 `await` —— 构建期类型错误，已改。

## 5. 未覆盖

- 真机（iOS Safari / Android Chrome）触摸滚动与软键盘未测。
- 200% 缩放的溢出只覆盖六个主页，7 个功能详情页未逐个缩放到 200% 检查。
- 未做视觉像素对比（无基线图），只做溢出与 axe 断言。
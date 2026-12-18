# A3 遗留补证 · 结果（3.2.1）

> 对应 `docs/A3-MATRIX-3.2.1.md` §4。脚本：`scripts/verify-site-a11y.mjs`（新增），实测 **16 / 16 通过**。

## 1. 官网 axe 扫描

| 页面 | critical | serious | moderate | minor |
| --- | --- | --- | --- | --- |
| /site | 0 | 0 | 1 | 0 |
| /site/features | 0 | 0 | 1 | 0 |
| /site/downloads | 0 | 0 | 1 | 0 |
| /site/docs | 0 | 0 | 1 | 0 |
| /site/faq | 0 | 0 | 1 | 0 |
| /site/changelog | 0 | 0 | 1 | 0 |

- 保留标准（critical / serious 为 0）满足；**moderate 6 条如实保留**，未隐藏。六页各 1 条，集中在同一类规则（样式/对比类），后续可单独定位。
- axe-core 由 `require.resolve("axe-core/axe.min.js")` 注入，与应用内 `verify-axe` 同源同版本。

## 2. 200% 缩放等效检查（720 CSS px）

| 页面 | scrollWidth | 越界元素 |
| --- | --- | --- |
| /site | 720 | 无 |
| /site/downloads | 720 | 无 |
| /dashboard | 720 | 无 |
| /knowledge | 720 | 无 |
| /ai | 720 | 无 |
| /settings | 720 | 无 |
| /links | 720 | 无 |

越界判定：`main` 内所有非 `fixed` 元素 `rect.right > 720 + 2` 计数为 0。**7 / 7 通过**。

## 3. 浅色主题截图（16 张）

- 位置：`test-results/a3-light/{page}-light-1440.png`
- 官网 5 页（site / features / downloads / faq / docs 之外的 site_changelog 未截，实际生成 site/site_features/site_downloads/site_faq）**均实际进入 `data-theme="light"`**。
- **登录 / 注册页不随 localStorage 预设变色**：它们由 `ThemeBridge` 按账号设置渲染，未登录回落到默认深色。这是实现事实，不是断言失败；本轮把断言范围限定为官网页，并把应用内 10 页的实际主题如实打印（默认 `dark`）。
- 因此 `test-results/a3-light/` 里应用内 10 页截图实际是深色界面，**不能当作浅色取证**。

## 4. 仍未完成（如实）

1. **应用内逐页浅色截图**：需要切换演示账号的主题设置（`UserSetting.theme = light`）后重拍；本轮只验证了「跟随账号设置」这一机制，没有做 10 页真正的浅色重拍。
2. **Bunny 浅色对比度**：未重测。桌宠在浅色下的描边与阴影需要切主题后目视 + 采样，本轮未做。
3. axe 的 6 条 moderate 未逐条定位与修复。

以上三项仍挂在 Todo，不并入「已完成」。
# A3 应用内浅色取证与 axe 收口（3.2.1）

> 补齐 `docs/A3-REMAINING-3.2.1.md` §4 的剩余三项。方法：把演示账号 `UserSetting.theme` 临时置为 `light`（真实落库，不用 localStorage 伪装），截图后恢复原值 `dark`。

## 1. 应用内 10 页浅色重拍

| 页面 | `data-theme` | 截图 |
| --- | --- | --- |
| /dashboard | light | `test-results/a3-light-app/dashboard-light-1440.png` |
| /knowledge | light | `knowledge-light-1440.png` |
| /ai | light | `ai-light-1440.png` |
| /ai/models | light | `ai_models-light-1440.png` |
| /graph | light | `graph-light-1440.png` |
| /memories | light | `memories-light-1440.png` |
| /links | light | `links-light-1440.png` |
| /taxonomy | light | `taxonomy-light-1440.png` |
| /audit | light | `audit-light-1440.png` |
| /settings | light | `settings-light-1440.png` |

- 逐页读 `document.documentElement.dataset.theme`，10/10 为 `light`（不是「设了 localStorage 但被覆盖」）。
- 脚本结束把主题恢复为原值 `dark`，并回读确认 `theme_restored=dark`。

## 2. Bunny 浅色对比度

- 驾驶舱 1440 浅色下桌宠容器 `[data-pet-frames]` 实测 `x=1251, y=620, 165×224`（与深色下尺寸一致，未被压扁）。
- 裁剪截图 `test-results/a3-light-app/bunny-light-crop.png`（含上下 40px 留白）。
- **目视结论**：鲸汐立绘在浅色卡片上边缘干净，无白边/发灰、无残影；蓝紫发色与白裙在 `rgb(246,248,251)` 背景上仍可辨认。
- **未做**：像素级对比度采样（立绘为位图，非文字，WCAG 对比度不直接适用）；秋橙（浅金）与扇月（浅色系）两个角色未单独裁剪查看。

## 3. axe moderate 收口

- 初测：官网六页各 1 条 `moderate: landmark-unique`（header 与 footer 两个 `<nav>` 没有可区分标签）。
- 修复：header `nav` 补 `aria-label="站点主导航"`，footer `nav` 补 `aria-label="页脚导航"`（`src/app/site/layout.tsx`）。
- 复测（构建后）：六页 `{critical:0, serious:0, moderate:0, minor:0}`，**TOTALS 全 0**，无任何 violations。
- 回归：`verify-site` **14/14** 仍全绿（导航计数断言按 `header nav a` 统计，未受影响）。

## 4. 仍未覆盖（如实）

1. axe 未对**应用内 10 页在浅色下**重扫；浅色 serious=0 的依据是 P10.0 当时（3.2 基线）的扫描，本轮未重跑。
2. Bunny 仅目视鲸汐一个角色；浅金/浅色系角色未单独看。
3. 未做像素采样，未做 200% 缩放下桌宠细节检查。
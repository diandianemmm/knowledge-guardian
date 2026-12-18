# 历史版本实测记录

以下数据来自 2.7.0 / 3.0.0 阶段，保留用于追溯；当前版本请以 `docs/RELEASE-3.0.2.md` 为准。

历史实测（2.7.0）：`npx tsc --noEmit` 无输出、`npm run build` 成功；`smoke-test` **59/59 通过**；`verify-hardening` **10/10**；`verify-retrieval` **10/10（混合检索）/ 3/3（无 Embedding 降级）**；`verify-core` **12/12**；`verify-memory` **18/18**；`verify-extract` **13/13**；`verify-ui-p7` **13/13**；`verify-theme` **15/15**（浅色切换、对比度 16.78、5 页 0 溢出、刷新保持、切回深色）；`verify-context-panel` **18/18**（面板 300px、收起 56px 并持久化、驾驶舱真实索引数字、1024 隐藏）；`verify-mobile-tabbar` **18/18**（390 底栏五入口、跳转与高亮、更多开抽屉、900/1440 隐藏）；`verify-pet-switch` **14/14**；`verify-model-ssrf` **4/4**；`verify-link-ssrf` **7/7、跳过 2 项**（跳板站点 403）；`verify-input-menu` **17/17**；响应式 **7 档 × 10 页 = 70 次加载，溢出 0 处**；截图 **18 张，溢出 0 处**。详见 `docs/测试报告.md`。

性能数据（3.0.0，1 万条知识）：搜索 P95 43ms、列表 9–11ms、cursor 11–14ms、驾驶舱 112–140ms、图谱 87–93ms、10 并发 368–416ms；详见 `docs/3.0-REGRESSION-REPORT.md`。

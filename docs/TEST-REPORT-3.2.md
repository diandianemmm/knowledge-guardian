# TEST-REPORT-3.2 · 全量回归与验收（Evidence & Completion）

> 版本：**3.2.0**　日期：2026-12-18　基线：`knowledge-guardian-3.2-p10.6-after.zip`（570 文件 / 151.5 MB）
> 原则：所有数字来自本轮真实执行；未实测项单列，不冒充通过。

## 1. 环境

| 项 | 值 |
| --- | --- |
| Node / npm | v22.22.3 / 10.9.8 |
| 浏览器 | 本机 Chrome（Playwright chromium）、Firefox 1495、WebKit 2215 |
| 数据库 | SQLite `prisma/dev.db`（13 个迁移全部应用） |
| 服务 | 3100 默认策略（含限流断言）；3101 `ALLOW_RATE_LIMIT_BYPASS=true` + `ALLOW_PRIVATE_MODEL_URL=true`（多次登录/本地 mock） |
| 账户 | `demo@kg.local`（演示）、`perf@kg.local`（1 万条样本） |
| 构建 | `npm run build` 成功（BUILD_EXIT=0），`tsc` 0 错，`lint` 0 errors / 19 warnings |

## 2. 终验全量回归（本轮实跑）

| # | 脚本 | 项数 | 结果 | 环境 / 备注 |
| --- | --- | --- | --- | --- |
| 1 | smoke-test.mjs | 60 | **60/60** | 3100 默认（含第 7 次登录 429 + Retry-After） |
| 2 | verify-a11y.mjs | 66 | **66/66** | 最低对比度 17.97（/dashboard） |
| 3 | verify-axe.mjs | 21 | **21/21** | critical=0 / serious=0 / moderate=11 / minor=0 |
| 4 | verify-theme.mjs | 21 | **21/21** | 11 页浅色逐页 |
| 5 | verify-secondary-pages.mjs | 29 | **29/29** | 模型/审计/分类/链接/设置 |
| 6 | verify-ui-p7.mjs | 13 | **13/13** | Drawer/链接列表/审计分组/锚点/全屏 |
| 7 | verify-p8-polish.mjs | 13 | **13/13** | 骨架/错误边界/空态/reduced-motion/hex 阈值内 |
| 8 | verify-knowledge-reader.ts | 30 | **30/30** | 3100；`node --experimental-strip-types` |
| 9 | verify-ai-chat.ts | 41 | **41/41** | 3100 + 3101 + 本地 OpenAI 兼容 mock（SSE 分块/双向引用） |
| 10 | verify-search.mjs | 28 | **28/28（SKIP 2）** | 3101；无 Embedding 环境，向量路按设计 SKIP |
| 11 | verify-graph.mjs | 33 | **33/33** | 3101；关系确认态/路径/全屏 |
| 12 | verify-graph-memory.mjs | 17 | **17/17** | 3101；簇折叠/拖拽/记忆时间线 |
| 13 | verify-notify.mjs | 28 | **28/28** | 3101；6 个真实触发点 + 隔离 + 清理 0 |
| 14 | verify-account.mjs | 39 | **39/39** | 3101；邮箱验证/找回/2FA |
| 15 | verify-data-lifecycle.mjs | 41 | **41/41** | 3101；回滚/物理删除/数据包/注销 |
| 16 | verify-ai-enrich.mjs | 26 | **26/26** | 3101 + mock；大纲/翻译/标签，超时 504 |
| 17 | verify-scale.mjs | 33 | **33/33** | 3101；perf 账户，5000 节点 530ms / 拖拽 241fps / cursor P95 12ms / 驾驶舱 129ms |
| 18 | verify-bunny-frames.mjs | 42 | **42/42** | 3101；idle + 55 张动作 + 分享触发 + 390 无溢出 |
| 19 | verify-compat.mjs | 22 | **22/22** | Firefox 1495 + WebKit 2215 |
| 20 | vitest（`npm test`） | 87 | **87/87** | 7 个测试文件，1.13s |
| 21 | verify-multi-instance-rate.mjs | 9 | **9/9** | 自起 3190/3191，共享桶 1 行 count=8 |
| 22 | p0-baseline.mjs 矩阵 | 70 | **70/70** | 14 页 × 5 档，横向溢出 0、加载失败 0 |
| 23 | tsc / build / lint | — | **0 错 / 成功 / 0 errors·19 warnings** | — |

## 3. 3.2 新增能力证据（逐期）

| 期 | 能力 | 关键实测 |
| --- | --- | --- |
| P10.0 | 七项未取证补洞 | `verify-p10-evidence` 18/18：mock 延迟 131ms、远程 Embedding dim=8、337 节点降级 + 233fps、骨架 aria-busy、error 页 role=alert、浅色 serious 110→0、CSV 5001 行 |
| P10.1 | 版本回滚 / 物理删除 / 数据包 / 注销 | `verify-data-lifecycle` 41/41：回滚 v4、影响清单五项、删除后 0 残留、ZIP manifest SHA-256 30/30、Range 206、注销三道校验 |
| P10.2 | 邮箱验证 / 找回密码 / TOTP 2FA | `verify-account` 39/39：未验证三接口 403、令牌重放 400、2FA 挑战无会话 Cookie、恢复码一次性 |
| P10.3 | 500 节点 / cursor / 驾驶舱缓存 | `verify-scale` 33/33：5000 节点首屏 530ms、展开 5003 展开 145fps、cursor 50 页 600 条无重复、缓存命中 10ms |
| P10.4 | 大纲 / 翻译 / 批量标签 | `verify-ai-enrich` 26/26：确认前不写回、三类审计、失败 502 / 超时 504 |
| P10.5 | 共享限流 / 单测 / CI / 每日备份 / PG 审计 | 多实例 9/9、vitest 87/87（覆盖率 74.38% lines）、`db:backup:daily` 实跑、PG 静态结论 blocked（FTS5/PRAGMA/运行时 MATCH） |
| P10.6 | 通知中心 / 时间筛选 / Bunny 全动作 / 双浏览器 | notify 28/28、search 28/28、bunny 42/42、compat 22/22 |
| P10.7 | 终验 | 本报告 + 70 张截图 + 本包 |

## 4. 3.2 修掉的真实缺陷（汇总）

- 检索/数据：向量分支忽略筛选条件（3.0.2 P10 回归发现并修复）；`chunker` 重叠导致 300 上限产出 421 字块（P10.5，单测回归）。
- 生命周期：删除知识后多态关系残留（P10.1，单条/批量显式清理）；回收站「永久删除」误调软删除 API（P10.1）；导出 ZIP 被 Next gzip 破坏 Content-Length/Range（P10.1，`Content-Encoding: identity`）。
- 账户：2FA 挑战期不得预发会话 Cookie（P10.2，challengeToken 方案）；令牌重放一律 400。
- 规模：连线渲染 `nodes.find` O(E×N) 拖拽仅 36fps（P10.3，改 Map 后 241fps）；簇节点缺坐标不渲染（P10.3）；设置导航缺 `danger` 锚点（P10.3）；锚点点击高亮被滚动推算抢走（P10.3）。
- 体验：浅色 12 处硬编码深底导致 serious 110（P10.0，改 token 后 0）；danger 按钮浅色对比度不足（P10.3，新增 `--danger-text`）；通知触发点补齐（P10.6：索引重建 done/failed、记忆提炼、备份清理）。
- Bunny 帧动画三类坑（P10.6/终验前）：idle 关键帧 `-87.5%`+steps(8) 帧内错位（改 `-100%`）；动作与 idle 同名关键帧被判定同一动画立即 `animationend`（拆 `bunnyActionSlide`）；动作间切换需 `key` 重挂载（同参数更新同样立即结束）。
- 测试脚本自身缺陷（非产品）：`verify-search` 面板选择器漂移、`verify-embedding-version` 未限定用户、`verify-ui-p7` 链接行选择器过期（3.1 P9），均已修并注明。

## 5. 未完成 / 未覆盖（如实，不冒充通过）

1. **Docker / PostgreSQL 未实测**（本机无 docker/psql）；PG 静态审计结论 blocked，需先替换 FTS5 全文检索（`sqlite_master`/`MATCH`/`bm25`）。
2. **CI 未在 GitHub 实跑**（无远程仓库/运行器）：`.github/workflows/ci.yml` 只做过静态审阅。
3. **Safari 真机未测**：仅 WebKit 引擎断言。
4. **真实外部模型**：行内成功延迟用本地 mock（131ms）取证；翻译/大纲/标签质量未评测；记忆提炼通知无密钥未端到端。
5. **规模边界**：低刷新率设备帧率、ANN（仅预留适配器）、LIKE 1.5s 超时分支、5003 节点虚拟化、驾驶舱缓存多实例延迟，均未取证。
6. **Bunny 触发面**：悬浮/开心/舞蹈/害羞/惊讶/特效需右键菜单手动演示，无事件总线业务联动（不做假事件）。
7. **浅色**：仅标题/次级文字与 axe 规则覆盖，边框/图标未逐项。
8. **邮箱**：未接 SMTP，令牌写 `storage/dev/tokens.log`（界面明确开发模式）。

## 6. 截图与产物

- 截图：`docs/screenshots-3.2/shots/`（**70 张**，14 页 × 1920/1440/1024/768/390）+ `dom/` 70 份 + `summary.json`；报告 `docs/P10.7-SCREENSHOTS-3.2.md`。
- 交付包：`knowledge-guardian-3.2.0.zip`（含源码、docs、截图、迁移、`prisma/dev.db`；不含 `.env` / `node_modules` / `.next` / `test-results` / `storage`）。
- 回归日志：`test-results/`（smoke-report.json、scale-report.json、p10.6-bunny/、p10.6-compat/ 等）。

## 7. 结论

23 项回归全部通过、矩阵 70/70 无溢出，相对 3.1.0 无功能回退；P10.0–P10.6 新增能力均有脚本或实跑证据。**3.2.0 可交付**；未覆盖项已在 §5 如实列出。
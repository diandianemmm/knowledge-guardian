# BUNNY-WIRING-3.2.1 · 业务埋点、§11 设置、情绪引擎与 rAF 帧播放（最终状态）

> 目标：把 `emitBunnyEvent` 接到知识收藏/新增与 AI 请求的真实回调；补 §11 气泡开关与频率设置；
> 3.2.1 追加：能量跨设备持久化、毫秒精度衰减、低落窗口持久化、rAF 帧率自适应（§7–§9）；
> 并把「低频倍数」「error 覆盖面」「情绪引擎」「rAF 单循环动画」四项遗留全部收口。
> 本文档记录**修复后**的最终状态，早期草稿的问题与根因见 §4。

## 1. 已接的业务回调（真实分支，非定时器伪造）

| 位置 | 接线 | 触发条件 |
| --- | --- | --- |
| `knowledge-reader.tsx` `patch()` | `knowledge-favorited` | PATCH 返回 `ok` 且 `body.isFavorite === true` |
| `knowledge-editor.tsx` `toggle()` | `knowledge-favorited` | `save()` 成功且 `isFavorite && value === true` |
| `knowledge-workspace.tsx` 创建流程 | `knowledge-created` | 服务端 `payload.ok` 为真 |
| `ai/chat-center.tsx` 发问 | `ai-start` | 流式请求真正发出前 |
| `ai/chat-center.tsx` 流 `done` | `ai-done` | 服务端明确 `done` 且 `payload.aborted !== true` |
| `ai/chat-center.tsx` 流 `error` / `catch` | `error` | 服务端流内错误，或客户端网络/服务端失败（主动停止不算） |
| `links-workspace.tsx` 保存链接 | `error` | 服务端 `fetchStatus === "failed"`（抓取失败）或保存网络异常 |
| `settings/backup-panel.tsx` 创建/校验/删除 | `error` | 请求失败；或校验结果 `status !== "ready"`（哈希/完整性/行数不一致） |
| `ai/ai-workspace.tsx` 重建索引 | `error` | `/api/ai/index` 返回 `ok === false` |

映射（`bunny.tsx`）：`knowledge-*` → `knowledge`（播报）；`ai-start` → `ai`（静默）；`ai-done` → `ai`（播报 + `supersede` 覆盖同类冷却）；`error`（必带 `reason`）→ `error`（播报）。

## 2. §11 设置项（默认值 + localStorage 持久化 + 真实生效）

| 键 | 默认 | 效果（已验证） |
| --- | --- | --- |
| `kg_bunny_bubbles` | 开 | 关掉后任何来源都不出气泡（含首屏 900ms 的问候定时器） |
| `kg_bunny_quiet` | 关 | 只保留用户主动触发（`forced`）气泡，问候/自主/悬浮/休眠静音 |
| `kg_bunny_freq` | 标准 | 低频把真实排程延迟乘 2（60–180s → 120–360s） |
| `kg_bunny_motion` | 完整 | 克制动画：关闭悬浮位移、自动眨眼与 30 秒自动打盹 |

菜单四键带 `data-pet-pref` / `data-pet-pref-value` / `aria-pressed`；气泡节点带 `data-pet-bubble-cat`（仅取证用）。

## 3. 情绪引擎（能量 + 衰减）

- 状态：`energy` 0–100（默认 80）、`lastErrorAt`；每分钟 −1 衰减（暂停时不衰减）。
- 事件增减（`ENERGY_DELTA`）：知识新增/收藏 +6、AI 开始 +2、AI 完成 +4、失败 −8、点击 +5。
- 情绪折算（`emotionForVitals`）：失败后 60s 内 `sad`；能量 <25 `sleepy`；>75 `happy`；其余 `calm`。
- 情绪进入文案抽取权重（同情绪文案 ×1.8），文案集合不变、不凭空生成情绪。
- 便于取证：`data-pet-energy` / `data-pet-emotion`。

## 4. 帧播放（rAF + backgroundPosition 单循环）

- 渲染：单帧大小的 `div` + `backgroundImage`（整张横向图集），`backgroundSize = 单帧宽 × 帧数`。
- 播放：**一个** `requestAnimationFrame` 循环写 `backgroundPosition`，帧序列由纯函数 `frameAt(elapsed, plan)` 决定（0.12s/帧）；单次播放播完由 `frameAt().done` 回 idle，不再依赖 `animationend`。
- 暂停/减少动效/克制动画：`data-pet-play="static"`，停首帧，rAF 不启动。
- 取证属性：`data-pet-sheet` / `data-pet-frame` / `data-pet-frame-ms` / `data-pet-play`。
- 删除不再使用的 `@keyframes bunnyIdleSlide` / `bunnyActionSlide` 与 `.bunny-idle-slide`（CSS 里已注明原因）。

## 5. 实测（全部实跑）

- `scripts/verify-bunny-wiring.mjs`：**22 / 22 通过**（3101 + bypass + 私网模型放行，本地 OpenAI 兼容 mock 4598）
  - W1 AI 完成：`ai/quiet` → `ai/announce`；W2 失败：`error/announce`，且能量下降、情绪转 `sad`
  - W3 新建知识 → `knowledge/announce`；W4 气泡开关关/开；W5 安静模式抑制问候、关闭后恢复
  - W6 克制动画写入并刷新保持；W7 低频写入；W8 标准频率真实排程 156022ms、低频 319803ms、复位 155280ms
  - W9 点击交互提升能量；收尾四项复位默认并清理临时知识/mock 模型/会话
- `scripts/verify-bunny-bubbles.mjs`：**6 / 6**（问候 quiet / 点击 announce / 文案合规 / 去重 / 暂停无气泡 / reduced-motion 无问候）
- `scripts/verify-bunny-frames.mjs`：**46 / 46**（已改为 rAF 口径：帧下标推进、背景位移整帧对齐、单次/循环、暂停不推进、静止首帧、75 张图集 200）
- `vitest`：**103 / 103**（新增 `bunny-idle-delay` 5 项、`bunny-vitals` 6 项、`bunny-frame-player` 8 项）
- `smoke-test`：60 / 60；`tsc` 0 错；`build` 成功

## 6. 本轮修掉的真实缺陷

1. 菜单被推出视口（固定向上偏移未按视口钳制）→ `openMenuAbovePet()` 按可用空间与视口高度取小值。
2. 早期误判「菜单双份渲染」：`data-pet-menu` 全文件唯一，另一组 `data-pet-action` 来自底部控制条。
3. 收藏复验假阴性：演示首条已收藏，脚本点到的是「取消收藏」。
4. §11 设置在首屏 900ms 内失效：`speak` 闭包捕获初始 `prefs` → 改 `prefsRef` 读当前值。
5. `ai-start` 的同类 60s 冷却吞掉 `ai-done` → 新增 `supersede`（不绕过安静模式、不清同句去重）。
6. `frameOffsetX` 在 0 帧返回 `-0`，会写出 `background-position: -0px` → 0 时返回 `+0`。

## 7. 能量持久化（跨设备）与低落窗口

| 层 | 做法 | 取值口 |
| --- | --- | --- |
| 服务端（权威） | `UserSetting.petEnergy / petEnergyAt / petSadUntil`，接口 `/api/pet/vitals`（GET/PATCH） | 迁移 `20261218223500_pet_vitals`，三列均可空、pure additive |
| 本机缓存 | `localStorage["kg_bunny_vitals"]` = `{energy, sadUntil, at}`，仅做离线兜底 | hydrate 前不写服务端，避免用默认值覆盖 |
| 载入顺序 | 先读缓存（离线可用）→ 再以服务端为准，两边都按「毫秒差」补算离线衰减 | `decayEnergyByMs(energy, now - at)` |
| 写回 | 缓存立即写，服务端防抖 1.2s 写一次；失败只影响跨设备，不弹错 | `PATCH /api/pet/vitals` |
| 低落窗口 | 用绝对截止时间 `sadUntil`（失败时刻 + 60s），可持久化 | `emotionForVitals` 判 `now < sadUntil` |

- 衰减精度改为毫秒小数：`energy - elapsedMs / 60000`，不再丢不足 1 分钟的零头；暂停时既不衰减也不推进计量点。
- 非法值防护：服务端对非数字能量返回 400；客户端缓存为垃圾串/越界值时退回默认 80 且不阻塞渲染。

## 8. 帧率自适应

`adaptiveFrameMs(avgDeltaMs, currentMs)` 带滞回：平均 rAF 间隔 ≥45ms → 帧间隔 ×1.5（上限 360ms）；≤22ms → 逐步收回（最快 120ms）；中间区间不动。动画总时长仍由时间驱动，这里只降低「切帧频率」，避免低端机出现半帧闪烁。

## 9. 与 dsh-pet 的做法对照

| 问题 | dsh-pet 的做法 | 我们的做法 | 结论 |
| --- | --- | --- | --- |
| 状态跨设备 | 状态落宿主侧文件（`$DSH_HOME/dsh-pet/main-config.jsonc` 与素材目录），插件随宿主走；聊天记忆另有持久化 | 落 `UserSetting` 表 + 本机缓存，接口按登录用户读写 | 等价，保持我们的做法（我们是 Web SaaS，没有宿主文件系统） |
| 衰减零头 | dsh-pet 没有「能量」这个概念，不存在衰减；它的行为是**概率动画链**（idle/turn/move/随机动作按权重掷骰） | 陪伴向的自定义能量机制，按毫秒累计衰减 | 规则是我们自己的，谈不上对齐；只保证计量不丢零头 |
| sad/低落 | 由**真实工作状态事件**驱动（`session-watch` 监听工具失败 → sad，成功后 happy），后一条事件覆盖前一条，不靠时间窗 | 失败写 `sadUntil`（60s 窗口），可持久化，刷新/换设备仍低落 | dsh-pet 的「事件覆盖」更贴合状态语义，我们保留时间窗以便「无新事件时自动恢复」 |
| 帧动画与掉帧 | 动画是**透明 WebM（VP9 alpha，24fps）**由 `<video>` 播放，解码与掉帧交给浏览器/Electron；JS 只跑物理与动画链 | 横向 sprite sheet + 单一 rAF 写 `backgroundPosition`，时间驱动 + `adaptiveFrameMs` 降切帧频率 | 两种都能不掉速；WebM 省心但要转码素材（75 张 sheet 已接入），不换 |
| 物理手感 | `physics.ts` 纯函数：过阻尼弹簧跟随（刚度 200/阻尼 30）、150ms 轨迹估速、重力 1400/恢复 0.78/摩擦 2.5、多宠物弹性碰撞 | 只做指针跟随 + 甩抛基础位移，未做弹簧与碰撞 | 这是我们还没搬的部分，属可玩性增强，非本阶段目标 |

参考来源：dsh-pet 仓库 README 与《点击 Q 弹、拖拽甩抛、屏幕漫游：dsh-pet 桌宠核心交互全指南》（CSDN，2026-11-13）、架构解析文（host/client/shared/standalone 四层）。GitHub 与 gitcode 的源码直链在本机网络下取不到（代理 502 / ECONNRESET），上述结论基于公开文章描述，未核对源码逐行。

## 10. 仍未完成（如实）

1. **低频倍数**：以「产品实际交给 `setTimeout` 的延迟」为证据（156s / 320s 采样），未等待 2–6 分钟观察气泡真实出现。
2. **error 覆盖面**：AI 问答、链接抓取、备份创建/校验/删除、索引重建已接；通知中心、上传解析、附件处理等失败路径未接。
3. **能量只同步「值」**：形象、大小、位置、气泡偏好仍在 localStorage，换设备不跟随（本次只按要求同步能量与低落窗口）。
4. **迁移只在 SQLite 实跑**：`pet_vitals` 迁移未在 PostgreSQL 上验证（本机无 Docker/PG）。
5. **快速切页竞态未专项测**：1.2s 防抖期间关页可能丢最后一次写回，未做 `visibilitychange` 立即 flush。
# P2 加固方案：限流与 CSRF（设计方案，未实施）

版本基线：Knowledge Guardian 2.0.2。本文只给方案与验收口径；所有"现状"结论均来自当前源码，标注了文件与行号。

> **实施状态（2026-12-15，2.0.4）**：S1–S3 已按本文推荐默认值落地——单实例 MemoryStore、CSRF 默认 `enforce`（脚本无 Origin 放行）、AI 问答 30 次/10 分钟；**S4 多实例 Postgres 存储、AI 并发上限、上传日流量配额未实施**。实测与行为变化见 `docs/测试报告.md` 9.9 节。

## 一、现状核查（证据）

| 项 | 现状 | 依据 |
| --- | --- | --- |
| 限流实现 | 仅进程内 `Map` 固定窗口：`rateLimit(key, limit, windowMs)` 返回 `{allowed, remaining, retryAfterMs}` | `src/lib/rate-limit.ts:1-24` |
| 限流覆盖面 | 只有 3 个入口：登录 `login:{ip}:{email}` 6 次/5 分钟、注册 `register:{ip}` 8 次/10 分钟、改密 `password:{userId}` 5 次/10 分钟 | `api/auth/login/route.ts:15`、`api/auth/register/route.ts:14`、`api/account/password/route.ts:13` |
| 桶回收 | `cleanupRateLimits()` 已实现但**没有任何调用点**，Map 会随 key 增长不释放 | `src/lib/rate-limit.ts:19-24`（全仓搜索仅定义处命中） |
| 429 响应 | 手写文案，无 `Retry-After` 头、无 `X-RateLimit-*`，客户端拿不到结构化等待时间 | `api/auth/login/route.ts:16-21` |
| CSRF | **零防护**：全仓无 `Origin` / `Referer` / `Sec-Fetch-*` 校验 | 全仓 grep 无命中 |
| Cookie | `httpOnly: true`、`sameSite: "lax"`、生产 `secure: true` | `src/lib/session.ts:23-29` |
| 中间件 | 只做页面登录跳转，`matcher` 显式排除 `/api` | `src/middleware.ts:38-40` |
| 写接口面 | 28 个 API 路由文件，其中 23 个含 POST/PATCH/PUT/DELETE | `grep -rln "export async function (POST\|PATCH\|PUT\|DELETE)"` |
| 客户端调用点 | 13 处 `fetch("/api/...")`（settings 5、knowledge-workspace 4、knowledge-editor 2、app-shell 1、ai-workspace 1） | `grep -rn 'fetch("/api' src --include=*.tsx` |
| 其他上限 | 上传 10 MB（`MAX_UPLOAD_MB`）、搜索 `limit ≤ 30`、AI 问答 45 s 超时、模型响应 1 MiB | `api/files/route.ts:10,38-40`、`api/search/route.ts:10`、`lib/ai.ts:5`、`lib/outbound.ts` |

**结论**：能挡住脚本无脑爆破的只有登录/注册/改密三处；AI 调用（按 token 计费）、模型连接测试（会出网）、批量写、导入导出、上传都没有配额。CSRF 目前仅靠 `SameSite=Lax` 这一个浏览器侧默认值兜底，服务端不做任何来源判断。

## 二、目标与验收口径

| 编号 | 目标 | 验收标准（可实测） |
| --- | --- | --- |
| G1 | 认证入口不可被暴力枚举 | 同一 IP+邮箱第 7 次登录返回 429 + `Retry-After`；同 IP 跨邮箱 30 次/15 分钟后 429 |
| G2 | AI 调用有成本上限 | 单用户 10 分钟内第 31 次 `/api/ai/chat` 返回 429；超限请求不写 AIUsage、不计费 |
| G3 | 写入与上传有配额 | 单用户 1 分钟内第 121 次写请求 429；上传 30 次/小时后 429 |
| G4 | 跨站写请求被服务端阻断 | `Origin: https://evil.example` 的 POST 返回 403，且不改数据、不写审计成功记录 |
| G5 | 浏览器正常使用零感知 | 正常流程（登录→建知识→上传→问答→改设置）无 403/429；13 处客户端调用点全部自动带 token |
| G6 | 单实例内存不膨胀 | 24 小时压测后桶数量 ≤ 5 万，命中 `cleanup` 逻辑 |

## 三、限流方案

### 3.1 分层配额（建议值，可按实测调整）

| 面 | Key | 限额 | 窗口 | 超限 | 说明 |
| --- | --- | --- | --- | --- | --- |
| 登录（已有） | `login:{ip}:{email}` | 6 | 5 min | 429 | 保留现有阈值 |
| 登录 IP 侧（新增） | `login-ip:{ip}` | 30 | 15 min | 429 | 防换邮箱撞库 |
| 注册（已有） | `register:{ip}` | 8 | 10 min | 429 | 保留 |
| 注册 IP 日限（新增） | `register-day:{ip}` | 20 | 24 h | 429 | 防批量注册 |
| 改密（已有） | `password:{userId}` | 5 | 10 min | 429 | 保留 |
| AI 问答 | `ai-chat:{userId}` | 30 | 10 min | 429 | 同时限制并发 2（超出发 429） |
| AI 摘要/关键词 | `ai-enrich:{userId}` | 20 | 10 min | 429 | 与问答分桶，避免互相挤占 |
| 模型连接测试 | `model-test:{userId}` | 10 | 10 min | 429 | 会真实出网，单独限 |
| 业务写操作 | `write:{userId}` | 120 | 1 min | 429 | POST/PATCH/DELETE 聚合计数 |
| 导入 | `import:{userId}` | 5 | 1 h | 429 | 重操作 |
| 导出 | `export:{userId}` | 10 | 1 h | 429 | 重操作 |
| 上传 | `upload:{userId}` | 30 | 1 h | 429 | 另加日流量 200 MB 上限 |
| 搜索 | `search:{userId}` | 60 | 1 min | 429 | 防拖库式遍历 |
| 全局 IP 兜底 | `global:{ip}` | 600 | 1 min | 429 | 中间件层，防扫接口 |

普通 GET 列表接口不单独限（已受全局 IP 兜底），避免误伤刷新。

### 3.2 算法与存储

- 算法：沿用固定窗口（简单、可解释、够用），但把时间戳分段（`windowStart = floor(now / windowMs) * windowMs`），避免"窗口尾部双倍突发"。
- 存储抽象：
  ```ts
  // src/lib/rate-limit.ts
  export type RateResult = { allowed: boolean; remaining: number; resetAt: number; limit: number };
  export interface RateStore {
    hit(key: string, limit: number, windowMs: number): Promise<RateResult>;
    cleanup(now: number): Promise<void>;
  }
  ```
  - `MemoryStore`（默认）：`Map` + 单桶上限 5 万，超过按最早过期淘汰；每次 `hit` 时按 1% 概率触发一次懒清理，另在 `instrumentation.ts` 注册 5 分钟 `setInterval(...).unref()` 兜底。
  - `PostgresStore`（多实例开关，`RATE_LIMIT_STORE=postgres`）：建表 `RateLimitBucket(key PK, windowStart, count, expiresAt)`，`INSERT ... ON CONFLICT DO UPDATE count = count + 1` 单条语句完成自增，`expiresAt` 过期行由清理任务删除。
  - Redis 适配器留接口，不在此期实现。
- 多实例现实：进程内计数在 N 个实例下等效阈值 ×N。**如果坚持单实例（当前部署形态），MemoryStore 足够**；一旦上多实例，必须切 PostgresStore，否则 G1/G2 的验收数字不成立。

### 3.3 接入方式

不改 23 个路由文件的返回结构，只加一行守卫：

```ts
// src/lib/guards.ts（新增）
export async function enforce(request: Request, scope: RateScope, userId?: string): Promise<void> {
  const ip = clientIp(request);
  const rule = RULES[scope];
  const key = rule.key({ ip, userId: userId ?? "anon" });
  const result = await store.hit(key, rule.limit, rule.windowMs);
  if (!result.allowed) {
    const retry = Math.max(1, Math.ceil((result.resetAt - Date.now()) / 1000));
    throw new ApiError(429, `请求过于频繁，请 ${retry} 秒后重试`, { retryAfter: retry });
  }
}
```

- 调用点：`ai/chat`、`ai/enrich`、`models/[id]/test`、`import`、`export`、`files`、`search` 各加一行 `await enforce(request, "ai-chat", user.id)`；写操作聚合在 `api()` 包装器里按 `request.method` 自动计数（`lib/http.ts` 的 `api()` 增加可选 `request` 参数，或在 `middleware` 层按路径归组，二选一，推荐后者以免改动 28 个文件）。
- 429 统一格式（改 `ApiError` 支持 `extra`，`fail()` 透传）：
  ```json
  { "ok": false, "error": "请求过于频繁，请 42 秒后重试", "retryAfter": 42 }
  ```
  响应头：`Retry-After: 42`、`X-RateLimit-Limit`、`X-RateLimit-Remaining`、`X-RateLimit-Reset`。
- 豁免：`ALLOW_RATE_LIMIT_BYPASS=true` 仅供本地压测；生产禁止。审计：429 不写 `recordAudit`（避免放大写入），改为 `console.warn("[ratelimit]", scope, key, count)` 采样 1/10。

## 四、CSRF 方案

### 4.1 为什么仅靠 `SameSite=Lax` 不够

`Lax` 已阻断跨站 POST 携带 Cookie，这是当前最主要的一道防线，但它：① 依赖浏览器实现，老浏览器/内置 WebView 可能忽略；② 同站不同子域（如 `evil.example.com` → `kg.example.com`）属 same-site，Cookie 照发；③ 未来若因嵌入或跨域前端改 `SameSite=None`，防线立刻归零；④ 登录 CSRF（把受害者登进攻击者账号）不受 Lax 保护；⑤ 服务端无法审计"谁在跨站调用"。

### 4.2 三层组合

| 层 | 做什么 | 覆盖 |
| --- | --- | --- |
| L1 来源校验 | 对 `/api/*` 的 POST/PATCH/PUT/DELETE 校验 `Origin`（缺失则看 `Referer`，再缺则看 `Sec-Fetch-Site`）必须同源 | 所有写接口，零客户端改动 |
| L2 双提交 Token | 登录/注册时下发 `kg_csrf`（随机 32 B，`httpOnly:false`、`SameSite=Lax`、`Secure`(prod)），客户端写请求带 `X-CSRF-Token`，服务端比对 Cookie 与 Header 是否一致 | 会话建立后的全部写操作 |
| L3 收敛语义 | 状态变更只走写方法；GET 一律无副作用（已满足）；`Content-Type` 非 `application/json`/`multipart` 的写请求拒绝 | 防 `text/plain` 简单请求绕过 |

### 4.3 具体规则

- 同源判定：`origin` 的 host 与 `request.nextUrl.host` 相同即通过；允许 `APP_ORIGIN` 环境变量列出额外来源（如 `http://localhost:3100`）。
- 无 Origin 且无 Referer：仅当 `Sec-Fetch-Site` 缺失（非浏览器，如 curl、脚本、服务端调用）时放行，并记 debug 日志；浏览器请求若 `Sec-Fetch-Site: cross-site`/`same-site` 一律 403。
- Token 校验：仅当请求携带会话 Cookie 时执行；登录/注册无会话，只做 L1。比对用常量时间比较（`crypto.timingSafeEqual` 在 Node 运行时、`crypto.subtle` 在 Edge）。
- Token 生命周期：登录/注册签发并**每次登录轮换**；登出删除；30 天与会话同步过期；一个会话一个 token（不跨设备共享）。
- 客户端注入：新增 `src/lib/api-client.ts` 的 `apiFetch()`，从 `document.cookie` 读 `kg_csrf` 自动加头，并统一处理 403（提示"会话校验失败，请刷新页面"）与 429（展示 `retryAfter`）；把 13 处 `fetch("/api/...")` 替换为 `apiFetch`。
- `CSRF_MODE`：`off | warn | enforce`（默认 `warn` 上线一周，日志统计误拦；确认无误拦后切 `enforce`）。warn 模式只记录不阻断，便于灰度。
- 实施位置：`src/middleware.ts` 增加 `/api` 匹配（当前 matcher 排除 api），在 Edge 中完成 L1+L2，一处覆盖 23 个写路由，不必逐路由改造；签发/清除 token 放在 `lib/session.ts` 的 `createSession` / `destroyCurrentSession`。

## 五、改动文件清单（实施时）

| 文件 | 改动 |
| --- | --- |
| `src/lib/rate-limit.ts` | 增加 `RateStore` 抽象、时间戳分段、`cleanup` 调用、`RULES` 配额表 |
| `src/lib/postgres-rate-store.ts`（新增） | 多实例存储实现 + 清理任务 |
| `src/lib/guards.ts`（新增） | `enforce(request, scope, userId)`，统一 429 文案与响应头 |
| `src/lib/csrf.ts`（新增） | token 生成、常量时间比较、Cookie 读写 |
| `src/lib/session.ts` | 签发/轮换/清除 `kg_csrf`；登出同时清 |
| `src/middleware.ts` | matcher 纳入 `/api`；L1 来源校验 + L2 token 校验（`CSRF_MODE` 控制） |
| `src/lib/http.ts` | `ApiError` 支持 `extra`；`fail()` 透传 `retryAfter` 与响应头 |
| `src/lib/api-client.ts`（新增） | `apiFetch` 自动带 token、统一 403/429 处理 |
| 13 处客户端 `fetch("/api/...")` | 替换为 `apiFetch` |
| `src/app/api/{ai/chat,ai/enrich,models/[id]/test,import,export,files,search}` | 各加一行 `enforce(...)` |
| `src/instrumentation.ts`（新增，若未启用） | 注册限流清理定时器 |
| `scripts/smoke-test.mjs` 等测试脚本 | 登录后读取 `kg_csrf` 并附带 `X-CSRF-Token`；新增 429/403 用例 |

## 六、实施阶段与验收

| 阶段 | 内容 | 工作量 | 验收 |
| --- | --- | --- | --- |
| S1 | 配额表 + MemoryStore 重构 + 7 个重接口接 `enforce` + 429 响应头 | 0.5 天 | G2/G3 用例通过；现有 50 项 smoke 全绿 |
| S2 | `csrf.ts` + 中间件 L1/L2（`warn` 模式）+ `apiFetch` 替换 13 处 | 1 天 | warn 日志 24 h 无误拦；G4 用例在 enforce 下 403 |
| S3 | 切 `enforce` + 新增 CSRF/限流用例 + 文档 | 0.5 天 | 全量 smoke（预计 64 项）通过；G1–G6 全绿 |
| S4（可选） | PostgresStore + 多实例压测 | 1 天 | 2 实例下阈值不翻倍 |

## 七、测试计划（实施后执行）

| # | 用例 | 期望 |
| --- | --- | --- |
| 1 | 同 IP+邮箱第 7 次登录 | 429，`Retry-After` ≥ 1 |
| 2 | 同 IP 换 6 个邮箱连续登录 | 第 31 次 429（IP 桶） |
| 3 | 单用户 10 分钟内第 31 次 `/api/ai/chat` | 429，且无新增 AIUsage |
| 4 | 单用户 1 分钟内第 121 次写请求 | 429 |
| 5 | 第 31 次上传 | 429 |
| 6 | 正常流程（登录→建知识→上传→问答→改设置） | 全部 2xx，无 429 |
| 7 | `Origin: https://evil.example` + 合法 Cookie 的 POST | 403，数据未变 |
| 8 | 缺 `X-CSRF-Token` 的浏览器写请求（带 `Sec-Fetch-Site: same-origin`） | 403 |
| 9 | 错误 token | 403 |
| 10 | 正确 token（同源） | 200 |
| 11 | GET 请求无 token | 200 |
| 12 | `OPTIONS` 预检 | 204 |
| 13 | 登录后 token 是否轮换 | 新旧 token 不同，旧 token 失效 |
| 14 | 登出后 `kg_csrf` 清除 | Cookie 消失，重放旧 token 403 |
| 15 | 跨站 `Sec-Fetch-Site: cross-site` 无 Origin | 403 |
| 16 | 非浏览器无 Origin/Referer/Sec-Fetch | 放行（脚本兼容） |
| 17 | multipart 上传带 token | 200 |
| 18 | 24 h 桶数量 | ≤ 5 万，`cleanup` 生效 |

## 八、风险与待确认

| 风险 | 影响 | 缓解 |
| --- | --- | --- |
| 配额过紧误伤批量导入 | 用户操作中断 | 导入单独桶 + 429 文案给出等待秒数；上线首周观察 429 率 |
| 脚本/自动化调用被 CSRF 拦 | 现有 smoke 与第三方脚本失败 | 无浏览器指纹的请求放行（#16），测试脚本补 token |
| 中间件跑在 Edge，不能读 Node 加密库 | 常量时间比较实现差异 | 用 Web Crypto HMAC 比较，或把 CSRF 校验移到 `api()` 包装器（Node 运行时） |
| 多实例下内存限流失效 | 阈值 ×N | 切 PostgresStore（S4），或用 `INSTANCE_COUNT` 分摊阈值 |
| `warn` 模式被遗忘不切 `enforce` | 长期只记录不阻断 | 文档与启动日志显式打印当前 `CSRF_MODE`，并在设置页展示 |

**需要你确认的三件事**（决定实施范围）：

1. **部署形态**：继续保持单实例（MemoryStore 足够），还是现在就把 PostgresStore 一起做？
2. **CSRF 严格度**：是否接受"浏览器请求必须带 token、脚本请求无 Origin 放行"这一折中；还是要对全部写请求（含脚本）强制 token 并提供 CLI 专用 API Key？
3. **AI 配额数值**：`ai-chat` 30 次/10 分钟是否合适（按你实际使用频率调），以及并发上限是否需要（当前建议 2）。

本方案不改数据库结构即可落地 S1–S3；只有 S4 需要新增 `RateLimitBucket` 表。
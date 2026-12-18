# 贡献指南（CONTRIBUTING）

> 许可证尚未确定：在发布方确认许可证之前，本仓库不接受外部代码贡献并入主分支；
> 可以先提 Issue 描述问题与复现步骤。

## 1. 环境

- Node.js 20+，npm 10+
- 默认 SQLite（`DATABASE_URL=file:./dev.db`），无需单独安装数据库
- 可选 PostgreSQL：按 `docs/PG-3.2.1.md` 生成建库脚本

## 2. 本地开发

```bash
npm install
cp .env.example .env
npm run db:migrate
npm run dev            # http://127.0.0.1:3100
```

演示数据（可选）：`node scripts/seed-demo.mjs`（需先启动服务）。

## 3. 提交前必须通过的检查

| 检查 | 命令 | 基线 |
| --- | --- | --- |
| 类型 | `npx tsc --noEmit` | 0 错误 |
| 构建 | `npm run build` | 成功 |
| 单元测试 | `npm test` | 全绿（PG_REAL 默认跳过） |
| 冒烟 | `node scripts/smoke-test.mjs` | 60 / 60 |
| 官网验收 | `node scripts/verify-site-max.mjs` | 73 / 73 |
| 官网无障碍 | `node scripts/verify-site-a11y.mjs` | 16 / 16 |
| axe | `node scripts/verify-axe.mjs` | critical/serious = 0 |

注意：

- 构建前先停掉正在运行的服务进程（Windows 会锁 Prisma 引擎 DLL，报 `EPERM: rename query_engine-windows.dll.node`）。
- 需要多次登录的脚本请跑在开启 `ALLOW_RATE_LIMIT_BYPASS=true` 的实例上，避免触发登录限流造成假失败。
- 数据库变更只用 `npm run db:migrate`（`prisma migrate deploy`），不要用 `migrate dev` 生成新历史；变更前先 `npm run db:backup`。

## 4. 代码约定

- 不删除既有功能、不修改对外接口契约、不做破坏性数据迁移。
- 任何「未配置」「未实测」的状态必须在界面与文档里如实标注，不允许用占位数据伪装。
- 官网链接只从 `src/lib/site-config.ts` 读取，不在页面里硬编码地址。
- 提交信息说明「为什么」，而不是列举改动文件。

## 5. 报告问题

请附：复现步骤、期望与实际结果、运行环境（Node/npm 版本、数据库类型）、相关日志片段（注意隐去密钥与个人信息）。
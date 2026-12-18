/**
 * 3.2 · P10.5 Postgres 兼容性静态审计
 *
 * 本机没有 Docker 与 PostgreSQL，无法做真实 PG 实测；本脚本改为对迁移与 Prisma schema 做
 * 静态审计，把「切到 Postgres 一定会失败/需要改写」的点逐条列出，避免用未验证的配置宣称可用。
 *
 * 检查项：
 * 1. SQLite 专属 DDL（fts5 虚拟表、AUTOINCREMENT、WITHOUT ROWID、PRAGMA、datetime('now')、strftime）
 * 2. Prisma datasource provider
 * 3. 依赖 SQLite 方言的运行时查询（$queryRaw 中使用 fts5 语法）
 *
 * 用法：node scripts/pg-compat-audit.mjs
 * 输出：控制台摘要 + test-results/pg-compat-audit.json
 */
import { promises as fs } from "node:fs";
import path from "node:path";

const ROOT = process.cwd();
const MIGRATIONS = path.join(ROOT, "prisma", "migrations");

const RULES = [
  { id: "fts5", label: "FTS5 虚拟表（Postgres 无此语法，需换 tsvector/pg_trgm）", pattern: /USING\s+fts5|VIRTUAL\s+TABLE/i },
  { id: "autoincrement", label: "AUTOINCREMENT（Postgres 用 SERIAL/IDENTITY）", pattern: /\bAUTOINCREMENT\b/i },
  { id: "without-rowid", label: "WITHOUT ROWID（Postgres 不支持）", pattern: /WITHOUT\s+ROWID/i },
  { id: "pragma", label: "PRAGMA 语句（Postgres 无 PRAGMA）", pattern: /\bPRAGMA\b/i },
  { id: "datetime-now", label: "datetime('now')（Postgres 用 now()）", pattern: /datetime\s*\(\s*'now'/i },
  { id: "strftime", label: "strftime（Postgres 无此函数）", pattern: /\bstrftime\s*\(/i },
  { id: "insert-or-replace", label: "INSERT OR REPLACE（Postgres 用 ON CONFLICT）", pattern: /INSERT\s+OR\s+(REPLACE|IGNORE)/i },
];

async function walk(dir) {
  const out = [];
  for (const entry of await fs.readdir(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...(await walk(full)));
    else if (entry.name.endsWith(".sql")) out.push(full);
  }
  return out;
}

const findings = [];
const files = await walk(MIGRATIONS);
for (const file of files) {
  const rel = path.relative(ROOT, file).replace(/\\/g, "/");
  const lines = (await fs.readFile(file, "utf8")).split(/\r?\n/);
  lines.forEach((line, index) => {
    if (line.trimStart().startsWith("--")) return;
    for (const rule of RULES) {
      if (rule.pattern.test(line)) {
        findings.push({ rule: rule.id, label: rule.label, file: rel, line: index + 1, snippet: line.trim().slice(0, 120) });
      }
    }
  });
}

// Prisma schema provider 与预览特性
const schema = await fs.readFile(path.join(ROOT, "prisma", "schema.prisma"), "utf8");
const provider = /provider\s*=\s*"([a-z]+)"/.exec(schema)?.[1] ?? "";
const datasourceUrl = /url\s*=\s*env\("([A-Z_]+)"\)/.exec(schema)?.[1] ?? "";

// 运行时 SQLite 方言：搜索层直接用 fts5 语法查询
const runtimeFiles = ["src/lib/search.ts", "src/lib/rate-store-db.ts"];
const runtimeFindings = [];
for (const rel of runtimeFiles) {
  const full = path.join(ROOT, rel);
  let text = "";
  try {
    text = await fs.readFile(full, "utf8");
  } catch {
    continue;
  }
  text.split(/\r?\n/).forEach((line, index) => {
    if (/fts5|bm25\(|KnowledgeFts|MATCH\s+/i.test(line) && !line.trimStart().startsWith("*") && !line.trimStart().startsWith("//")) {
      runtimeFindings.push({ file: rel, line: index + 1, snippet: line.trim().slice(0, 110) });
    }
  });
}

const report = {
  generatedAt: new Date().toISOString(),
  environment: {
    docker: "unavailable（本机未安装 docker，未能做容器实测）",
    psql: "unavailable（本机未安装 PostgreSQL 客户端）",
  },
  prismaProvider: provider,
  datasourceUrlEnv: datasourceUrl,
  migrationFiles: files.length,
  findings,
  runtimeFindings,
  verdict:
    findings.some((item) => item.rule === "fts5")
      ? "blocked：存在 FTS5 虚拟表迁移，切 Postgres 会直接失败，需先替换全文检索实现"
      : findings.length > 0
        ? "partial：存在 SQLite 方言语句，需要逐条改写"
        : "ok：静态检查未发现 SQLite 方言",
};

const dir = path.join(ROOT, "test-results");
await fs.mkdir(dir, { recursive: true });
await fs.writeFile(path.join(dir, "pg-compat-audit.json"), JSON.stringify(report, null, 2), "utf8");

console.log(`迁移文件：${files.length} · Prisma provider=${provider} · url env=${datasourceUrl}`);
console.log(`静态结论：${report.verdict}`);
for (const item of findings) {
  console.log(`  [${item.rule}] ${item.file}:${item.line} — ${item.snippet}`);
}
if (runtimeFindings.length) {
  console.log("运行时方言引用：");
  for (const item of runtimeFindings) console.log(`  ${item.file}:${item.line} — ${item.snippet}`);
}
console.log("报告写入 test-results/pg-compat-audit.json");
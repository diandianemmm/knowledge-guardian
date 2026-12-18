/**
 * 3.2.1 · 发布包打包脚本（可脱敏）
 *
 * 目标：把工程打成可交付 zip，并在打包时就地校验——
 *  - 默认排除 `prisma/dev.db`（演示数据库含演示用户数据，发布包不带）、`.env*`、`.next`、`node_modules`、
 *    `storage/`（本机令牌与附件）、`test-results/`、`coverage/`、日志与 tsbuildinfo；
 *  - 打完立即回读 zip 校验必需文件存在、敏感文件不存在，任一不通过以非 0 退出，不产出「看起来成功」的包。
 *
 * 用法：
 *   node scripts/pack-release.mjs [输出文件] [--with-db]
 * 依赖：仅 Node 内置 zlib（自己写 ZIP 结构，不引入 archiver 等依赖）。
 */
import { promises as fs } from "node:fs";
import path from "node:path";
import zlib from "node:zlib";

const ROOT = process.cwd();
const out = process.argv[2] && !process.argv[2].startsWith("--") ? path.resolve(process.argv[2]) : path.join(ROOT, "..", `knowledge-guardian-3.2.1.zip`);
const withDb = process.argv.includes("--with-db");

const SKIP_DIRS = new Set([".next", "node_modules", ".git", "test-results", "storage", ".turbo", "coverage", ".swc"]);
// 只排真实的密钥文件；`.env.example` 是模板，必须留在发布包里
const ENV_SECRET = /^\.env$|^\.env\.(local|production|development|test)$|^\.env\..+\.local$/;
const SKIP_FILES = [
  ENV_SECRET,
  /\.log$/,
  /\.tsbuildinfo$/,
  /^dev\.db(-journal)?$/,
];
const REQUIRED = [
  "package.json",
  "prisma/schema.prisma",
  "src/app/layout.tsx",
  "src/components/bunny.tsx",
  "public/pets/moon-idle-sheet.png",
  "docs/BUNNY-FRAME-SPEC.md",
  "docs/AUDIT-3.2.1.md",
  ".env.example",
];

function skipFile(rel) {
  const base = path.basename(rel);
  if (SKIP_FILES.some((re) => re.test(base))) return true;
  if (!withDb && (rel === "prisma/dev.db" || rel === "prisma/dev.db-journal")) return true;
  return false;
}

async function walk(dir, acc = []) {
  const entries = await fs.readdir(dir, { withFileTypes: true });
  for (const entry of entries) {
    if (entry.isDirectory()) {
      if (SKIP_DIRS.has(entry.name)) continue;
      await walk(path.join(dir, entry.name), acc);
    } else if (entry.isFile()) {
      const full = path.join(dir, entry.name);
      const rel = path.relative(ROOT, full).split(path.sep).join("/");
      if (!skipFile(rel)) acc.push({ full, rel });
    }
  }
  return acc;
}

const CRC_TABLE = (() => {
  const table = new Int32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c;
  }
  return table;
})();

function crc32(buffer) {
  let crc = -1;
  for (let i = 0; i < buffer.length; i += 1) crc = CRC_TABLE[(crc ^ buffer[i]) & 0xff] ^ (crc >>> 8);
  return (crc ^ -1) >>> 0;
}

function dosTime(date) {
  const time = ((date.getHours() << 11) | (date.getMinutes() << 5) | Math.floor(date.getSeconds() / 2)) & 0xffff;
  const day = ((((date.getFullYear() - 1980) & 0x7f) << 9) | ((date.getMonth() + 1) << 5) | date.getDate()) & 0xffff;
  return { time, day };
}

const files = await walk(ROOT);
const local = [];
const central = [];
let offset = 0;
let rawBytes = 0;

for (const file of files) {
  const data = await fs.readFile(file.full);
  const deflated = zlib.deflateRawSync(data, { level: 6 });
  const name = Buffer.from(file.rel, "utf8");
  const crc = crc32(data);
  const stat = await fs.stat(file.full);
  const { time, day } = dosTime(stat.mtime);

  const header = Buffer.alloc(30);
  header.writeUInt32LE(0x04034b50, 0);
  header.writeUInt16LE(20, 4);
  header.writeUInt16LE(0x0800, 6);
  header.writeUInt16LE(8, 8);
  header.writeUInt16LE(time, 10);
  header.writeUInt16LE(day, 12);
  header.writeUInt32LE(crc, 14);
  header.writeUInt32LE(deflated.length, 18);
  header.writeUInt32LE(data.length, 22);
  header.writeUInt16LE(name.length, 26);
  header.writeUInt16LE(0, 28);
  local.push(header, name, deflated);

  const cd = Buffer.alloc(46);
  cd.writeUInt32LE(0x02014b50, 0);
  cd.writeUInt16LE(20, 4);
  cd.writeUInt16LE(20, 6);
  cd.writeUInt16LE(0x0800, 8);
  cd.writeUInt16LE(8, 10);
  cd.writeUInt16LE(time, 12);
  cd.writeUInt16LE(day, 14);
  cd.writeUInt32LE(crc, 16);
  cd.writeUInt32LE(deflated.length, 20);
  cd.writeUInt32LE(data.length, 24);
  cd.writeUInt16LE(name.length, 28);
  cd.writeUInt32LE(offset, 42);
  central.push(cd, name);

  offset += header.length + name.length + deflated.length;
  rawBytes += data.length;
}

const centralSize = central.reduce((sum, buf) => sum + buf.length, 0);
const eocd = Buffer.alloc(22);
eocd.writeUInt32LE(0x06054b50, 0);
eocd.writeUInt16LE(files.length, 8);
eocd.writeUInt16LE(files.length, 10);
eocd.writeUInt32LE(centralSize, 12);
eocd.writeUInt32LE(offset, 16);

await fs.writeFile(out, Buffer.concat([...local, ...central, eocd]));

// ===== 回读校验：必需文件在、敏感文件不在 =====
const zipData = await fs.readFile(out);
const names = [];
let p = 0;
while (zipData.readUInt32LE(p) === 0x04034b50) {
  const nameLen = zipData.readUInt16LE(p + 26);
  const extraLen = zipData.readUInt16LE(p + 28);
  const compSize = zipData.readUInt32LE(p + 18);
  names.push(zipData.toString("utf8", p + 30, p + 30 + nameLen));
  p += 30 + nameLen + extraLen + compSize;
}

const missing = REQUIRED.filter((item) => !names.includes(item));
const leaked = names.filter(
  (name) => ENV_SECRET.test(path.basename(name)) || /(^|\/)prisma\/dev\.db$/.test(name) || name.startsWith("storage/") || name.startsWith("test-results/"),
);
const size = zipData.length;
await fs.writeFile(
  path.join(ROOT, "release-check.json"),
  JSON.stringify({ out, files: names.length, rawMB: +(rawBytes / 1048576).toFixed(1), zipMB: +(size / 1048576).toFixed(1), withDb, missing, leaked }, null, 2),
);

console.log(`[pack-release] 文件 ${names.length} · 原始 ${(rawBytes / 1048576).toFixed(1)} MB · 压缩 ${(size / 1048576).toFixed(1)} MB`);
console.log(`[pack-release] 输出 ${out}`);
if (missing.length || leaked.length) {
  console.error(`[pack-release] 校验失败 missing=${missing.join(",")} leaked=${leaked.join(",")}`);
  process.exit(1);
}
console.log("[pack-release] 校验通过：必需文件齐全、无 .env / dev.db / storage / test-results");
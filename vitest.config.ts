import { defineConfig } from "vitest/config";
import path from "node:path";

/**
 * 单元测试配置（3.2 P10.5 生产化）
 * 只覆盖纯函数模块（不依赖数据库/网络），保证 `npm test` 在无服务、无网络的环境下可重复运行。
 * 覆盖率只统计核心纯函数模块，避免把依赖 Prisma 的文件计入分母造成虚假百分比。
 */
export default defineConfig({
  resolve: {
    alias: { "@": path.resolve(__dirname, "src") },
  },
  test: {
    environment: "node",
    include: ["tests/**/*.test.ts"],
    reporters: ["default"],
    coverage: {
      provider: "v8",
      reporter: ["text", "json-summary"],
      include: [
        "src/lib/rate-core.ts",
        "src/lib/rate-rules.ts",
        "src/lib/ip.ts",
        "src/lib/ssrf.ts",
        "src/lib/chunker.ts",
        "src/lib/prompt-safety.ts",
        "src/lib/text-diff.ts",
        "src/lib/totp.ts",
        "src/lib/utils.ts",
      ],
      all: true,
    },
  },
});
import { prisma } from "./db";
import { requestMeta } from "./session";

// 审计页与 CSV 导出共用同一分组口径，避免两处 prefix 漂移
export const AUDIT_GROUPS: { key: string; label: string; prefix: string }[] = [
  { key: "all", label: "全部", prefix: "" },
  { key: "auth", label: "登录账户", prefix: "auth." },
  { key: "profile", label: "资料设置", prefix: "profile." },
  { key: "knowledge", label: "知识操作", prefix: "knowledge." },
  { key: "link", label: "链接操作", prefix: "link." },
  { key: "memory", label: "记忆操作", prefix: "memory." },
  { key: "taxonomy", label: "分类标签", prefix: "tag." },
  { key: "ai", label: "AI 调用", prefix: "ai." },
  { key: "model", label: "模型配置", prefix: "model." },
  { key: "data", label: "导入导出", prefix: "data." },
];

export type AuditInput = {
  userId: string;
  action: string;
  objectType?: string;
  objectId?: string;
  result?: "success" | "failure";
  summary?: string;
  ip?: string;
  userAgent?: string;
};

/** 会改变驾驶舱统计口径的动作前缀（知识/链接/记忆/分类标签/附件/模型/索引/导入/关系） */
const DATA_MUTATION_PREFIX = /^(knowledge|link|memory|tag|category|file|model|graph\.relation|ai\.index|data\.import)\./;

/**
 * 审计写入：失败不阻断主流程，但会在服务端日志留痕。
 * 注意：summary 中禁止放入密码、API Key 等敏感内容。
 */
export async function recordAudit(input: AuditInput) {
  try {
    let ip = input.ip;
    let userAgent = input.userAgent;
    if (ip === undefined || userAgent === undefined) {
      const meta = await requestMeta().catch(() => ({ ip: "", userAgent: "" }));
      ip = ip ?? meta.ip;
      userAgent = userAgent ?? meta.userAgent;
    }
    await prisma.auditLog.create({
      data: {
        userId: input.userId,
        action: input.action,
        objectType: input.objectType ?? "",
        objectId: input.objectId ?? "",
        result: input.result ?? "success",
        summary: (input.summary ?? "").slice(0, 500),
        ip: (ip ?? "").slice(0, 64),
        userAgent: (userAgent ?? "").slice(0, 300),
      },
    });
    // 数据变更统一失效驾驶舱聚合缓存（30s TTL）：所有写路由都会写审计，
    // 在此集中挂钩避免逐路由遗漏；动态 import 规避模块循环依赖。
    if (DATA_MUTATION_PREFIX.test(input.action)) {
      const { invalidateDashboardCache } = await import("./dashboard");
      invalidateDashboardCache(input.userId);
    }
  } catch (error) {
    console.error("[audit] 审计写入失败", error);
  }
}
import { prisma } from "./db";
import { logger } from "./core/logger";

/** 通知分类：系统 / AI 任务 / 安全 / 数据（与审计中心的分组口径不同，互不复制） */
export const NOTIFY_KINDS = ["system", "ai", "security", "data"] as const;
export type NotifyKind = (typeof NOTIFY_KINDS)[number];

export const NOTIFY_KIND_LABEL: Record<NotifyKind, string> = {
  system: "系统",
  ai: "AI 任务",
  security: "安全",
  data: "数据",
};

/**
 * 写入一条通知。
 * 定位是「用户可见的结果指针」：标题 + 一句结果 + 跳转地址；
 * 审计日志仍由 recordAudit 单独记录，两者不互抄内容。
 * 通知失败不阻断主流程（与审计同样策略）。
 */
export async function notify(
  userId: string,
  input: { kind: NotifyKind; title: string; body?: string; href?: string },
) {
  try {
    await prisma.notification.create({
      data: {
        userId,
        kind: input.kind,
        title: input.title.slice(0, 160),
        body: (input.body ?? "").slice(0, 500),
        href: (input.href ?? "").slice(0, 300),
      },
    });
  } catch (error) {
    logger.warn("notify.write.failed", { kind: input.kind, message: (error as Error).message });
  }
}

export async function unreadCount(userId: string) {
  return prisma.notification.count({ where: { userId, readAt: null } });
}
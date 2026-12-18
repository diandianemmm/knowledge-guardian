import { prisma } from "../db";
import type { Prisma } from "@prisma/client";
import { logger, errorFields } from "./logger";

/**
 * 3.0 · 事务封装
 *
 * 统一超时与失败日志，避免每个 handler 自己写 $transaction 却漏掉超时/回滚语义。
 * 单实例 SQLite 下超时不宜过长（写锁），默认 8s。
 */
export async function withTransaction<T>(
  run: (tx: Prisma.TransactionClient) => Promise<T>,
  options: { timeoutMs?: number; label?: string } = {},
): Promise<T> {
  const timeout = options.timeoutMs ?? 8000;
  try {
    return await prisma.$transaction(run, { timeout });
  } catch (error) {
    logger.error("db.transaction.failed", { label: options.label ?? "", timeout, ...errorFields(error) });
    throw error;
  }
}

export function withTx<T>(run: (tx: Prisma.TransactionClient) => Promise<T>) {
  return withTransaction(run);
}
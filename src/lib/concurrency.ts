/**
 * 进程内并发名额（信号量）。用于「同一用户同时进行中的 AI 请求不超过 N 个」。
 *
 * 采用租约（lease）模型：每个名额带过期时间，请求结束时 release；
 * 若进程内某次请求异常中断未释放，租约到期后自动回收，不会永久占用名额。
 * 单实例部署有效；多实例需换成共享存储（与限流同一前提）。
 */

type Lease = { token: string; expiresAt: number };

const leases = new Map<string, Lease[]>();
const DEFAULT_TTL_MS = Number(process.env.AI_CONCURRENCY_TTL_MS || 120_000);

function sweep(key: string, now: number) {
  const list = leases.get(key);
  if (!list) return;
  const alive = list.filter((lease) => lease.expiresAt > now);
  if (alive.length) leases.set(key, alive);
  else leases.delete(key);
}

export type Slot = { ok: true; release: () => void; active: number } | { ok: false; active: number; retryAfterMs: number };

export function acquireSlot(key: string, limit: number, ttlMs = DEFAULT_TTL_MS): Slot {
  const now = Date.now();
  sweep(key, now);
  const list = leases.get(key) ?? [];
  if (list.length >= limit) {
    const earliest = Math.min(...list.map((lease) => lease.expiresAt));
    return { ok: false, active: list.length, retryAfterMs: Math.max(500, earliest - now) };
  }
  const token = `${now.toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
  const lease: Lease = { token, expiresAt: now + ttlMs };
  list.push(lease);
  leases.set(key, list);

  let released = false;
  return {
    ok: true,
    active: list.length,
    release: () => {
      if (released) return;
      released = true;
      const current = leases.get(key) ?? [];
      const next = current.filter((item) => item.token !== token);
      if (next.length) leases.set(key, next);
      else leases.delete(key);
    },
  };
}

export function activeSlots(key: string) {
  sweep(key, Date.now());
  return leases.get(key)?.length ?? 0;
}

/** 仅测试用：清空所有名额 */
export function resetSlots() {
  leases.clear();
}
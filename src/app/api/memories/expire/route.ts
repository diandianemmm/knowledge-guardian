import { api, ok, readJson } from "@/lib/http";
import { requireApiUser } from "@/lib/auth";
import { recordAudit } from "@/lib/audit";
import { expireStaleMemories } from "@/lib/memory-lifecycle";

/** 手动触发过期归档（也可由定时任务调用）；days 默认 180，minUsage 默认 1 */
export async function POST(request: Request) {
  return api(async () => {
    const user = await requireApiUser();
    const body = await readJson<{ days?: number; minUsage?: number }>(request).catch(() => ({} as { days?: number; minUsage?: number }));
    const days = Math.min(3650, Math.max(7, Number(body.days ?? 180) || 180));
    const minUsage = Math.min(100, Math.max(0, Number(body.minUsage ?? 1) || 0));

    const result = await expireStaleMemories(user.id, days, minUsage);
    if (result.archived > 0) {
      await recordAudit({
        userId: user.id,
        action: "memory.expire",
        objectType: "memory",
        result: "success",
        summary: `归档 ${result.archived} 条超过 ${days} 天未核验的记忆`,
      });
    }
    return ok({ archived: result.archived, cutoff: result.cutoff.toISOString(), days, minUsage });
  });
}
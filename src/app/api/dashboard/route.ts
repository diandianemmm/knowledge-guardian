import { api, ok } from "@/lib/http";
import { requireApiUser } from "@/lib/auth";
import { getDashboardStats, normalizeRange } from "@/lib/dashboard";

/**
 * 驾驶舱统计接口（真实数据）
 * GET /api/dashboard?range=7|30|90
 * 页面与验证脚本共用同一份统计层，保证图表数字可被外部核对。
 */
export async function GET(request: Request) {
  return api(async () => {
    const user = await requireApiUser();
    const url = new URL(request.url);
    const range = normalizeRange(url.searchParams.get("range"));
    const stats = await getDashboardStats(user.id, range);
    return ok(stats);
  });
}
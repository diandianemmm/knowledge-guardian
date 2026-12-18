import { api, ok } from "@/lib/http";
import { getCurrentUser } from "@/lib/auth";
import { destroyCurrentSession, requestMeta } from "@/lib/session";
import { recordAudit } from "@/lib/audit";

export async function POST() {
  return api(async () => {
    const user = await getCurrentUser();
    const meta = await requestMeta();
    if (user) {
      await recordAudit({
        userId: user.id,
        action: "auth.logout",
        objectType: "user",
        objectId: user.id,
        summary: "退出登录",
        ip: meta.ip,
        userAgent: meta.userAgent,
      });
    }
    await destroyCurrentSession();
    return ok({ loggedOut: true });
  });
}
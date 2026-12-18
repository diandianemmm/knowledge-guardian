import { api, ok } from "@/lib/http";
import { getCurrentUser } from "@/lib/auth";

export async function GET() {
  return api(async () => {
    const user = await getCurrentUser();
    if (!user) return ok({ user: null });
    return ok({
      user: { id: user.id, email: user.email, name: user.name, avatarColor: user.avatarColor },
    });
  });
}
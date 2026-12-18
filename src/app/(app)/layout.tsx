import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { AppShell } from "@/components/shell/app-shell";
import { ThemeBridge } from "@/components/shell/theme-bridge";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const user = await requireUser();

  const [settings, models, connected] = await Promise.all([
    prisma.userSetting.findUnique({ where: { userId: user.id } }),
    prisma.aIModel.count({ where: { userId: user.id } }),
    prisma.aIModel.count({ where: { userId: user.id, status: "connected" } }),
  ]);

  return (
    <AppShell
      user={{
        id: user.id,
        name: user.name,
        email: user.email,
        avatarColor: user.avatarColor,
      }}
      bunny={{
        enabled: settings?.bunnyEnabled ?? true,
        paused: settings?.bunnyPaused ?? false,
      }}
      aiStatus={{ models, connected }}
    >
      <ThemeBridge theme={settings?.theme ?? "dark"} />
      {children}
    </AppShell>
  );
}
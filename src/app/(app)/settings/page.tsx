import { prisma } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { SettingsWorkspace } from "@/components/settings/settings-workspace";

export const dynamic = "force-dynamic";

export default async function SettingsPage() {
  const user = await requireUser();
  const [settings, counts, models, sessions] = await Promise.all([
    prisma.userSetting.upsert({
      where: { userId: user.id },
      update: {},
      create: { userId: user.id },
    }),
    Promise.all([
      prisma.knowledge.count({ where: { userId: user.id, deletedAt: null } }),
      prisma.link.count({ where: { userId: user.id } }),
      prisma.memory.count({ where: { userId: user.id } }),
    ]),
    prisma.aIModel.findMany({
      where: { userId: user.id },
      select: { id: true, name: true, status: true },
      orderBy: { createdAt: "desc" },
    }),
    prisma.session.count({ where: { userId: user.id, expiresAt: { gt: new Date() } } }),
  ]);

  return (
    <SettingsWorkspace
      profile={{
        name: user.name,
        email: user.email,
        bio: user.bio,
        avatarColor: user.avatarColor,
        emailVerified: Boolean(user.emailVerifiedAt),
        twoFactorEnabled: user.totpEnabled,
        createdAt: user.createdAt.toISOString(),
      }}
      settings={{
        theme: settings.theme,
        accent: settings.accent,
        density: settings.density,
        bunnyEnabled: settings.bunnyEnabled,
        bunnyPaused: settings.bunnyPaused,
        aiReadScope: settings.aiReadScope,
        defaultModelId: settings.defaultModelId,
      }}
      counts={{ knowledge: counts[0], links: counts[1], memories: counts[2], sessions }}
      models={models}
    />
  );
}
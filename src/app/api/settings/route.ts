import { api, ok, readJson, bool, ApiError } from "@/lib/http";
import { prisma } from "@/lib/db";
import { requireApiUser } from "@/lib/auth";
import { recordAudit } from "@/lib/audit";

export async function GET() {
  return api(async () => {
    const user = await requireApiUser();
    const settings = await prisma.userSetting.upsert({
      where: { userId: user.id },
      update: {},
      create: { userId: user.id },
    });
    return ok(settings);
  });
}

export async function PATCH(request: Request) {
  return api(async () => {
    const user = await requireApiUser();
    const body = await readJson<{
      theme?: string;
      accent?: string;
      density?: string;
      bunnyEnabled?: boolean;
      bunnyPaused?: boolean;
      aiReadScope?: string;
      defaultModelId?: string;
      bunnyPosition?: string;
    }>(request);

    const data: Record<string, unknown> = {};
    if (body.theme !== undefined) {
      if (!["dark", "deep", "light"].includes(body.theme)) throw new ApiError(400, "不支持的界面主题");
      data.theme = body.theme;
    }
    if (body.accent !== undefined) {
      if (!["ice", "aurora", "violet"].includes(body.accent)) throw new ApiError(400, "不支持的主题色");
      data.accent = body.accent;
    }
    if (body.density !== undefined) {
      if (!["comfortable", "compact"].includes(body.density)) throw new ApiError(400, "不支持的密度");
      data.density = body.density;
    }
    if (body.aiReadScope !== undefined) {
      if (!["all", "favorites"].includes(body.aiReadScope))
        throw new ApiError(400, "不支持的 AI 读取范围");
      data.aiReadScope = body.aiReadScope;
    }
    if (body.bunnyEnabled !== undefined) data.bunnyEnabled = bool(body.bunnyEnabled, true);
    if (body.bunnyPaused !== undefined) data.bunnyPaused = bool(body.bunnyPaused, false);
    if (body.bunnyPosition !== undefined) data.bunnyPosition = String(body.bunnyPosition).slice(0, 40);
    if (body.defaultModelId !== undefined) {
      if (body.defaultModelId) {
        const model = await prisma.aIModel.findFirst({
          where: { id: body.defaultModelId, userId: user.id },
        });
        if (!model) throw new ApiError(400, "默认模型不存在");
        await prisma.aIModel.updateMany({ where: { userId: user.id }, data: { isDefault: false } });
        await prisma.aIModel.update({ where: { id: model.id }, data: { isDefault: true } });
      }
      data.defaultModelId = body.defaultModelId;
    }

    if (Object.keys(data).length === 0) throw new ApiError(400, "没有需要更新的设置");

    const settings = await prisma.userSetting.upsert({
      where: { userId: user.id },
      update: data,
      create: { userId: user.id, ...data },
    });

    await recordAudit({
      userId: user.id,
      action: "settings.update",
      objectType: "settings",
      objectId: settings.id,
      summary: `更新设置（${Object.keys(data).join("、")}）`,
    });

    return ok(settings);
  });
}
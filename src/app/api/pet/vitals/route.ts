import { api, ok, readJson, ApiError } from "@/lib/http";
import { prisma } from "@/lib/db";
import { requireApiUser } from "@/lib/auth";

/**
 * 桌宠能量与情绪窗口（3.2.1）
 *
 * 存在的理由：能量原先只落本机 localStorage，换浏览器/换机器就丢。
 * 这里以用户为维度持久化，客户端登录后以服务端为准，localStorage 只做缓存与离线兜底。
 * 只存三个字段：能量值、计量时刻、失败情绪截止时刻；不记录任何交互明细。
 */

const DEFAULT_ENERGY = 80;

function shape(setting: {
  petEnergy: number | null;
  petEnergyAt: Date | null;
  petSadUntil: Date | null;
  updatedAt: Date;
}) {
  return {
    energy: setting.petEnergy ?? DEFAULT_ENERGY,
    // 没有 explicit 计量时刻时退回到设定更新时间，避免离线衰减没有起点
    energyAt: (setting.petEnergyAt ?? setting.updatedAt).toISOString(),
    sadUntil: setting.petSadUntil ? setting.petSadUntil.toISOString() : null,
  };
}

export async function GET() {
  return api(async () => {
    const user = await requireApiUser();
    const setting = await prisma.userSetting.upsert({
      where: { userId: user.id },
      update: {},
      create: { userId: user.id },
    });
    return ok(shape(setting));
  });
}

export async function PATCH(request: Request) {
  return api(async () => {
    const user = await requireApiUser();
    const body = await readJson<{ energy?: number; sadUntil?: number | null }>(request);

    const data: Record<string, unknown> = {};
    if (body.energy !== undefined) {
      if (typeof body.energy !== "number" || !Number.isFinite(body.energy)) {
        throw new ApiError(400, "能量值必须是有限数字");
      }
      data.petEnergy = Math.min(100, Math.max(0, Math.round(body.energy * 100) / 100));
      data.petEnergyAt = new Date();
    }
    if (body.sadUntil !== undefined) {
      if (body.sadUntil === null) {
        data.petSadUntil = null;
      } else if (typeof body.sadUntil === "number" && Number.isFinite(body.sadUntil)) {
        data.petSadUntil = new Date(body.sadUntil);
      } else {
        throw new ApiError(400, "情绪截止时间必须是毫秒时间戳或 null");
      }
    }
    if (Object.keys(data).length === 0) throw new ApiError(400, "没有可更新的字段");

    const setting = await prisma.userSetting.upsert({
      where: { userId: user.id },
      update: data,
      create: { userId: user.id, ...data },
    });
    return ok(shape(setting));
  });
}
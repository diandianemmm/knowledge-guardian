import { api, ok, readJson, str, ApiError } from "@/lib/http";
import { requireApiUser } from "@/lib/auth";
import { recordAudit } from "@/lib/audit";
import { deleteBackup, verifyBackup } from "@/lib/backup";

/** 校验备份：重算 SHA-256 / integrity_check / 逐表行数并回写状态。运行中的服务不提供在线恢复（会覆盖在线库） */
export async function PATCH(request: Request, ctx: { params: Promise<{ id: string }> }) {
  return api(async () => {
    const user = await requireApiUser();
    const { id } = await ctx.params;
    const body = await readJson<{ action?: string }>(request).catch(() => ({}));
    const action = str((body as { action?: string }).action, "操作", { required: true });
    if (action !== "verify") {
      throw new ApiError(400, "仅支持校验操作；恢复请停止服务后执行 npm run db:restore");
    }
    const result = await verifyBackup(id, user.id);
    if (!result) throw new ApiError(404, "备份不存在或无权访问");
    await recordAudit({
      userId: user.id,
      action: "backup.verify",
      objectType: "backup",
      objectId: id,
      result: result.row.status === "ready" ? "success" : "failure",
      summary: `校验备份：哈希${result.shaMatches ? "匹配" : "不符"}，完整性 ${result.integrity}`,
    });
    return ok({
      id: result.row.id,
      status: result.row.status,
      shaMatches: result.shaMatches,
      integrity: result.integrity,
      countsMatch: "countsMatch" in result ? result.countsMatch : false,
    });
  });
}

export async function DELETE(_request: Request, ctx: { params: Promise<{ id: string }> }) {
  return api(async () => {
    const user = await requireApiUser();
    const { id } = await ctx.params;
    const removed = await deleteBackup(id, user.id);
    if (!removed) throw new ApiError(404, "备份不存在或无权访问");
    await recordAudit({
      userId: user.id,
      action: "backup.delete",
      objectType: "backup",
      objectId: id,
      summary: "删除备份文件与记录",
    });
    return ok({ id, deleted: true });
  });
}
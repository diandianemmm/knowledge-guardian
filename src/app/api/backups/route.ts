import { api, ok, readJson, str } from "@/lib/http";
import { requireApiUser } from "@/lib/auth";
import { recordAudit } from "@/lib/audit";
import { BACKUP_KEEP, createBackup, listBackups } from "@/lib/backup";
import { notify } from "@/lib/notify";

/** 3.0.2 P1-2：备份列表（含文件是否存在、恢复命令与保留份数） */
export async function GET() {
  return api(async () => {
    const user = await requireApiUser();
    return ok({ items: await listBackups(user.id), keep: BACKUP_KEEP });
  });
}

/** 创建备份：VACUUM INTO 快照 + SHA-256 + 逐表行数，按保留策略清理旧备份 */
export async function POST(request: Request) {
  return api(async () => {
    const user = await requireApiUser();
    const body = await readJson<{ note?: string }>(request).catch(() => ({}));
    const note = str((body as { note?: string }).note ?? "", "备注", { max: 200 });
    const { row, integrity } = await createBackup(user.id, note);
    await recordAudit({
      userId: user.id,
      action: "backup.create",
      objectType: "backup",
      objectId: row.id,
      result: integrity === "ok" ? "success" : "failure",
      summary: `创建备份 ${row.filename}（${(row.size / 1024 / 1024).toFixed(2)} MB，完整性 ${integrity}）`,
    });
    await notify(user.id, {
      kind: "data",
      title: integrity === "ok" ? "备份已完成" : "备份完整性异常",
      body: `${row.filename} · ${(row.size / 1024 / 1024).toFixed(2)} MB · 完整性 ${integrity}`,
      href: "/settings#backup",
    });
    return ok({
      item: {
        id: row.id,
        filename: row.filename,
        size: row.size,
        sha256: row.sha256,
        status: row.status,
        createdAt: row.createdAt.toISOString(),
      },
      integrity,
    });
  });
}
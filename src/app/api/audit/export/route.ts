import { requireApiUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { AUDIT_ACTION_LABELS } from "@/lib/constants";
import { AUDIT_GROUPS } from "@/lib/audit";
import { formatDateTime } from "@/lib/utils";

function cell(value: string | number) {
  const text = String(value ?? "");
  return `"${text.replace(/"/g, '""')}"`;
}

// 审计导出：与页面同一分组/结果筛选口径，最多 5000 行；BOM 保证 Excel 打开中文不乱码
export async function GET(request: Request) {
  const user = await requireApiUser();
  const url = new URL(request.url);
  const group = url.searchParams.get("group") ?? "all";
  const result = url.searchParams.get("result") ?? "";
  const active = AUDIT_GROUPS.find((item) => item.key === group) ?? AUDIT_GROUPS[0];

  const rows = await prisma.auditLog.findMany({
    where: {
      userId: user.id,
      ...(active.prefix ? { action: { startsWith: active.prefix } } : {}),
      ...(result ? { result } : {}),
    },
    orderBy: { createdAt: "desc" },
    take: 5000,
  });

  const lines = [["时间", "操作", "对象", "摘要", "结果", "来源 IP"].map(cell).join(",")];
  for (const row of rows) {
    lines.push(
      [
        formatDateTime(row.createdAt),
        AUDIT_ACTION_LABELS[row.action] ?? row.action,
        row.objectType ?? "",
        row.summary ?? "",
        row.result === "success" ? "成功" : "失败",
        row.ip ?? "",
      ]
        .map(cell)
        .join(","),
    );
  }

  const body = `\uFEFF${lines.join("\r\n")}\r\n`;
  const stamp = new Date().toISOString().slice(0, 10);
  return new Response(body, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="audit-${stamp}.csv"`,
      "Cache-Control": "no-store",
    },
  });
}
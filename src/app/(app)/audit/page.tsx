import { Fragment } from "react";
import Link from "next/link";
import { prisma } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { Badge, EmptyState } from "@/components/ui/feedback";
import { AUDIT_ACTION_LABELS } from "@/lib/constants";
import { AUDIT_GROUPS as GROUPS } from "@/lib/audit";
import { formatDateTime } from "@/lib/utils";
import { ChevronLeft, ChevronRight, Download, Shield } from "@/components/icons";

export const dynamic = "force-dynamic";

function pick(params: Record<string, string | string[] | undefined>, key: string) {
  const value = params[key];
  return Array.isArray(value) ? value[0] : value;
}

export default async function AuditPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const user = await requireUser();
  const params = await searchParams;
  const group = pick(params, "group") || "all";
  const result = pick(params, "result") || "";
  const page = Math.max(1, Number(pick(params, "page") || 1));
  const pageSize = 20;

  const activeGroup = GROUPS.find((item) => item.key === group) ?? GROUPS[0];
  const where = {
    userId: user.id,
    ...(activeGroup.prefix ? { action: { startsWith: activeGroup.prefix } } : {}),
    ...(result ? { result } : {}),
  };

  const startOfToday = new Date();
  startOfToday.setHours(0, 0, 0, 0);

  const [total, logs, successCount, failureCount, todayCount, topActions] = await Promise.all([
    prisma.auditLog.count({ where }),
    prisma.auditLog.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip: (page - 1) * pageSize,
      take: pageSize,
    }),
    prisma.auditLog.count({ where: { userId: user.id, result: "success" } }),
    prisma.auditLog.count({ where: { userId: user.id, result: "failure" } }),
    prisma.auditLog.count({ where: { userId: user.id, createdAt: { gte: startOfToday } } }),
    prisma.auditLog.groupBy({
      by: ["action"],
      where: { userId: user.id },
      _count: { _all: true },
      orderBy: { _count: { action: "desc" } },
      take: 5,
    }),
  ]);

  // 时间轴聚合：按本地日期分组（当前页内），避免一屏平铺看不出节奏
  const dayGroups: { key: string; label: string; items: typeof logs }[] = [];
  for (const log of logs) {
    const key = log.createdAt.toISOString().slice(0, 10);
    let group = dayGroups.find((item) => item.key === key);
    if (!group) {
      group = {
        key,
        label: new Intl.DateTimeFormat("zh-CN", {
          month: "2-digit",
          day: "2-digit",
          weekday: "short",
        }).format(log.createdAt),
        items: [],
      };
      dayGroups.push(group);
    }
    group.items.push(log);
  }

  const totalPages = Math.max(1, Math.ceil(total / pageSize));

  const buildHref = (patch: Record<string, string | null>) => {
    const next = new URLSearchParams();
    if (group !== "all") next.set("group", group);
    if (result) next.set("result", result);
    if (page > 1) next.set("page", String(page));
    for (const [key, value] of Object.entries(patch)) {
      if (!value) next.delete(key);
      else next.set(key, value);
    }
    if (!("page" in patch)) next.delete("page");
    return `/audit?${next.toString()}`;
  };

  return (
    <div className="space-y-4">
      <header className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-[21px] font-semibold tracking-tight text-[var(--text)]">审计中心</h1>
          <p className="mt-0.5 text-[12.5px] text-[var(--text-2)]">
            共 {total} 条记录 · 只读展示，普通用户无法修改历史记录
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Badge tone="neutral">
            <Shield size={12} /> 敏感信息已脱敏
          </Badge>
          {total > 0 ? (
            <a
              data-testid="audit-export"
              href={`/api/audit/export?${new URLSearchParams({
                ...(group !== "all" ? { group } : {}),
                ...(result ? { result } : {}),
              }).toString()}`}
              className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[var(--border)] px-2.5 text-[12px] text-[var(--text-2)] transition hover:border-[rgba(148,163,184,0.32)] hover:text-white"
            >
              <Download size={13} /> 导出 CSV
            </a>
          ) : (
            <span
              data-testid="audit-export-disabled"
              aria-disabled="true"
              title="当前筛选条件下没有记录，无可导出内容"
              className="inline-flex h-8 cursor-not-allowed items-center gap-1.5 rounded-lg border border-[var(--border)] px-2.5 text-[12px] text-[var(--text-3)] opacity-60"
            >
              <Download size={13} /> 导出 CSV（无数据）
            </span>
          )}
        </div>
      </header>

      <div data-testid="audit-stats" className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {[
          { label: "总记录", value: total, hint: "当前筛选前的全部记录" },
          { label: "成功", value: successCount, hint: "result=success" },
          { label: "失败", value: failureCount, hint: "result=failure" },
          { label: "今日", value: todayCount, hint: "本地时间 00:00 起" },
        ].map((item) => (
          <div key={item.label} className="panel p-3">
            <p className="text-[10.5px] uppercase tracking-wide text-[var(--text-3)]">{item.label}</p>
            <p className="mt-1 text-[20px] font-semibold text-[var(--text)]">{item.value}</p>
            <p className="text-[10px] text-[var(--text-3)]">{item.hint}</p>
          </div>
        ))}
      </div>

      {topActions.length > 0 ? (
        <div data-testid="audit-top" className="panel flex flex-wrap items-center gap-1.5 px-3 py-2.5">
          <span className="text-[10.5px] uppercase tracking-wide text-[var(--text-3)]">高频操作</span>
          {topActions.map((item) => (
            <span
              key={item.action}
              className="rounded-md bg-[rgba(148,163,184,0.08)] px-1.5 py-0.5 text-[10.5px] text-[var(--text-2)]"
            >
              {AUDIT_ACTION_LABELS[item.action] ?? item.action} · {item._count._all}
            </span>
          ))}
        </div>
      ) : null}

      <div className="panel flex flex-wrap items-center gap-1.5 p-2.5">
        {GROUPS.map((item) => (
          <Link
            key={item.key}
            href={buildHref({ group: item.key === "all" ? null : item.key })}
            className={`rounded-lg px-2.5 py-1 text-[11.5px] transition ${
              group === item.key
                ? "bg-[rgba(99,102,241,0.12)] text-[#C4B5FD]"
                : "text-[var(--text-2)] hover:bg-[rgba(148,163,184,0.06)] hover:text-white"
            }`}
          >
            {item.label}
          </Link>
        ))}
        <span className="mx-1 h-4 w-px bg-[rgba(148,163,184,0.16)]" />
        <Link
          href={buildHref({ result: result === "success" ? null : "success" })}
          className={`rounded-lg px-2.5 py-1 text-[11.5px] transition ${
            result === "success" ? "bg-[rgba(34,197,94,0.14)] text-[#86EFAC]" : "text-[var(--text-2)] hover:text-white"
          }`}
        >
          成功
        </Link>
        <Link
          href={buildHref({ result: result === "failure" ? null : "failure" })}
          className={`rounded-lg px-2.5 py-1 text-[11.5px] transition ${
            result === "failure" ? "bg-[rgba(239,68,68,0.14)] text-[#EF4444]" : "text-[var(--text-2)] hover:text-white"
          }`}
        >
          失败
        </Link>
      </div>

      {logs.length === 0 ? (
        <div className="panel" data-testid="audit-empty">
          <EmptyState
            icon={<Shield size={18} />}
            title="没有符合条件的审计记录"
            desc="当前分组与结果筛选下没有记录。可以切换分组，或清除结果筛选后再看。"
          />
        </div>
      ) : (
        <>
          <div className="panel hidden overflow-hidden md:block">
            <table data-testid="audit-table" className="w-full table-fixed text-left text-[12px]">
              <colgroup>
                <col className="w-[148px]" />
                <col className="w-[120px]" />
                <col className="w-[96px]" />
                <col />
                <col className="w-[76px]" />
                <col className="w-[132px]" />
              </colgroup>
              <thead className="border-b border-[var(--border)] text-[11px] uppercase tracking-wide text-[var(--text-3)]">
                <tr>
                  <th className="px-4 py-2.5 font-normal">时间</th>
                  <th className="px-4 py-2.5 font-normal">操作</th>
                  <th className="px-4 py-2.5 font-normal">对象</th>
                  <th className="px-4 py-2.5 font-normal">摘要</th>
                  <th className="px-4 py-2.5 font-normal">结果</th>
                  <th className="px-4 py-2.5 font-normal">来源 IP</th>
                </tr>
              </thead>
              <tbody>
                {dayGroups.map((group) => (
                  <Fragment key={group.key}>
                    <tr className="bg-[rgba(148,163,184,0.04)]">
                      <td colSpan={6} className="px-4 py-1.5 text-[10.5px] uppercase tracking-wide text-[var(--text-3)]">
                        {group.label} · {group.items.length} 条
                      </td>
                    </tr>
                    {group.items.map((log) => (
                      <tr key={log.id} className="border-b border-[rgba(148,163,184,0.07)] last:border-0">
                    <td className="whitespace-nowrap px-4 py-2.5 font-mono text-[11px] tabular-nums text-[var(--text-2)]">{formatDateTime(log.createdAt)}</td>
                    <td className="whitespace-nowrap px-4 py-2.5 text-[var(--text)]">
                      {AUDIT_ACTION_LABELS[log.action] ?? log.action}
                    </td>
                    <td className="whitespace-nowrap px-4 py-2.5 text-[var(--text-2)]">
                      {log.objectType || "—"}
                    </td>
                    <td className="truncate px-4 py-2.5 text-[var(--text-2)]">{log.summary || "—"}</td>
                    <td className="whitespace-nowrap px-4 py-2.5">
                      <Badge tone={log.result === "success" ? "aurora" : "danger"}>
                        {log.result === "success" ? "成功" : "失败"}
                      </Badge>
                    </td>
                    <td className="whitespace-nowrap px-4 py-2.5 text-[var(--text-3)]">{log.ip || "—"}</td>
                      </tr>
                    ))}
                  </Fragment>
                ))}
              </tbody>
            </table>
          </div>

          <div className="space-y-2 md:hidden">
            {dayGroups.map((group) => (
              <div key={group.key} className="space-y-2">
                <p className="px-1 text-[10.5px] uppercase tracking-wide text-[var(--text-3)]">
                  {group.label} · {group.items.length} 条
                </p>
                {group.items.map((log) => (
                  <div key={log.id} className="panel p-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[12.5px] text-[var(--text)]">
                    {AUDIT_ACTION_LABELS[log.action] ?? log.action}
                  </span>
                  <Badge tone={log.result === "success" ? "aurora" : "danger"}>
                    {log.result === "success" ? "成功" : "失败"}
                  </Badge>
                </div>
                <p className="mt-1 text-[11.5px] text-[var(--text-2)]">{log.summary || "—"}</p>
                <p className="mt-1 text-[10.5px] text-[var(--text-3)]">
                  {formatDateTime(log.createdAt)} · {log.objectType || "—"} · {log.ip || "—"}
                </p>
                  </div>
                ))}
              </div>
            ))}
          </div>
        </>
      )}

      {totalPages > 1 ? (
        <div className="flex items-center justify-center gap-2">
          {page > 1 ? (
            <Link
              href={buildHref({ page: String(page - 1) })}
              className="inline-flex h-8 items-center gap-1 rounded-lg px-2.5 text-[12px] text-[#9BAEC7] hover:bg-[rgba(148,163,184,0.08)]"
            >
              <ChevronLeft size={14} /> 上一页
            </Link>
          ) : null}
          <span className="text-[12px] text-[var(--text-2)]">
            {page} / {totalPages}
          </span>
          {page < totalPages ? (
            <Link
              href={buildHref({ page: String(page + 1) })}
              className="inline-flex h-8 items-center gap-1 rounded-lg px-2.5 text-[12px] text-[#9BAEC7] hover:bg-[rgba(148,163,184,0.08)]"
            >
              下一页 <ChevronRight size={14} />
            </Link>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Bell, Loader2 } from "@/components/icons";
import { apiFetch } from "@/lib/api-client";
import { cn } from "@/lib/utils";

type NotifyItem = {
  id: string;
  kind: string;
  title: string;
  body: string;
  href: string;
  read: boolean;
  createdAt: string;
};

type Payload = {
  items: NotifyItem[];
  unread: number;
  counts: Record<string, number>;
};

const KINDS: { value: string; label: string }[] = [
  { value: "all", label: "全部" },
  { value: "system", label: "系统" },
  { value: "ai", label: "AI 任务" },
  { value: "security", label: "安全" },
  { value: "data", label: "数据" },
];

const KIND_LABEL: Record<string, string> = {
  system: "系统",
  ai: "AI 任务",
  security: "安全",
  data: "数据",
};

function timeLabel(value: string) {
  const diff = Date.now() - new Date(value).getTime();
  const minutes = Math.floor(diff / 60000);
  if (minutes < 1) return "刚刚";
  if (minutes < 60) return `${minutes} 分钟前`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} 小时前`;
  return `${Math.floor(hours / 24)} 天前`;
}

/** 顶栏通知铃铛：未读计数 + 分类筛选 + 单条/全部已读；数据全部来自 /api/notifications 真实记录 */
export function NotificationBell() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [data, setData] = useState<Payload | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [kind, setKind] = useState("all");
  const wrapRef = useRef<HTMLDivElement>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const response = await apiFetch("/api/notifications");
      const payload = (await response.json()) as { ok: boolean; data?: Payload; error?: string };
      if (!payload.ok || !payload.data) throw new Error(payload.error || "通知加载失败");
      setData(payload.data);
    } catch (err) {
      setError((err as Error).message || "通知加载失败");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    if (!open) return;
    load();
    const onClick = (event: MouseEvent) => {
      if (!wrapRef.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onClick);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onClick);
      document.removeEventListener("keydown", onKey);
    };
  }, [open, load]);

  async function markAll() {
    const response = await apiFetch("/api/notifications", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ all: true }),
    });
    const payload = (await response.json()) as { ok: boolean; data?: { unread: number } };
    if (payload.ok) {
      setData((prev) =>
        prev ? { ...prev, unread: payload.data?.unread ?? 0, items: prev.items.map((item) => ({ ...item, read: true })) } : prev,
      );
    }
  }

  async function openItem(item: NotifyItem) {
    if (!item.read) {
      await apiFetch("/api/notifications", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: item.id }),
      }).catch(() => undefined);
      setData((prev) =>
        prev
          ? {
              ...prev,
              unread: Math.max(0, prev.unread - 1),
              items: prev.items.map((row) => (row.id === item.id ? { ...row, read: true } : row)),
            }
          : prev,
      );
    }
    setOpen(false);
    if (item.href) router.push(item.href);
  }

  const unread = data?.unread ?? 0;
  const items = (data?.items ?? []).filter((item) => kind === "all" || item.kind === kind);

  return (
    <div className="relative" ref={wrapRef}>
      <button
        type="button"
        data-testid="notify-bell"
        onClick={() => setOpen((value) => !value)}
        aria-expanded={open}
        aria-haspopup="dialog"
        aria-label={unread > 0 ? `通知，${unread} 条未读` : "通知，无未读"}
        className="relative rounded-[9px] p-2 text-[var(--text-3)] transition hover:bg-white/[0.06] hover:text-[var(--text)]"
      >
        <Bell size={17} />
        {unread > 0 ? (
          <span
            data-testid="notify-badge"
            className="absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-[#B91C1C] px-1 text-[9.5px] font-semibold leading-none text-white"
          >
            {unread > 99 ? "99+" : unread}
          </span>
        ) : null}
      </button>

      {open ? (
        <div
          role="dialog"
          aria-label="通知中心"
          data-testid="notify-panel"
          className="absolute right-0 top-11 z-30 w-[320px] animate-fadeUp overflow-hidden rounded-[12px] border border-[var(--border)] bg-[var(--card)] shadow-pop"
        >
          <div className="flex items-center justify-between border-b border-[var(--border)] px-3 py-2">
            <p className="text-[12.5px] font-medium text-[var(--text)]">
              通知
              {unread > 0 ? (
                <span className="ml-1.5 text-[11px] text-[var(--text-3)]">{unread} 条未读</span>
              ) : null}
            </p>
            <button
              type="button"
              data-testid="notify-mark-all"
              onClick={markAll}
              disabled={unread === 0}
              className="text-[11px] text-[#A5B4FC] transition enabled:hover:text-white disabled:text-[var(--text-3)]"
            >
              全部已读
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-1 border-b border-[rgba(148,163,184,0.08)] px-2 py-1.5">
            {KINDS.map((item) => {
              const count = item.value === "all" ? unread : data?.counts?.[item.value] ?? 0;
              return (
                <button
                  key={item.value}
                  type="button"
                  data-testid={`notify-kind-${item.value}`}
                  onClick={() => setKind(item.value)}
                  aria-pressed={kind === item.value}
                  className={cn(
                    "rounded-md px-2 py-0.5 text-[10.5px] transition",
                    kind === item.value
                      ? "bg-[rgba(99,102,241,0.16)] text-[#C7D2FE]"
                      : "text-[var(--text-3)] hover:text-[var(--text-2)]",
                  )}
                >
                  {item.label}
                  {count > 0 ? <span className="ml-1 text-[9.5px] text-[var(--text-3)]">{count}</span> : null}
                </button>
              );
            })}
          </div>

          <div className="max-h-[300px] overflow-y-auto">
            {loading && !data ? (
              <p className="flex items-center justify-center gap-2 px-3 py-8 text-[12px] text-[var(--text-3)]">
                <Loader2 size={14} className="animate-spin" /> 加载中
              </p>
            ) : error ? (
              <p className="px-3 py-8 text-center text-[12px] text-[var(--err)]">{error}</p>
            ) : items.length === 0 ? (
              <p data-testid="notify-empty" className="px-3 py-8 text-center text-[12px] text-[var(--text-3)]">
                暂无通知。备份完成、AI 任务结果与安全设置变更会在这里提醒。
              </p>
            ) : (
              items.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  data-testid={`notify-item-${item.id}`}
                  onClick={() => openItem(item)}
                  className="flex w-full items-start gap-2 border-b border-[rgba(148,163,184,0.06)] px-3 py-2 text-left transition hover:bg-[rgba(148,163,184,0.05)]"
                >
                  <span
                    className={cn(
                      "mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full",
                      item.read ? "bg-transparent" : "bg-[var(--accent-2)]",
                    )}
                    aria-hidden="true"
                  />
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-1.5">
                      <span className="truncate text-[12.5px] text-[var(--text)]">{item.title}</span>
                      <span className="shrink-0 rounded border border-[var(--border)] px-1 text-[9.5px] text-[var(--text-3)]">
                        {KIND_LABEL[item.kind] ?? item.kind}
                      </span>
                    </span>
                    {item.body ? (
                      <span className="mt-0.5 line-clamp-2 block text-[11px] leading-relaxed text-[var(--text-3)]">
                        {item.body}
                      </span>
                    ) : null}
                    <span className="mt-0.5 block text-[10px] text-[var(--text-3)]">{timeLabel(item.createdAt)}</span>
                  </span>
                </button>
              ))
            )}
          </div>

          <div className="flex items-center justify-between border-t border-[var(--border)] px-3 py-1.5 text-[10.5px] text-[var(--text-3)]">
            <span>只提示结果，操作明细见审计中心</span>
            <button type="button" onClick={() => { setOpen(false); router.push("/audit"); }} className="text-[#A5B4FC] hover:text-white">
              审计中心
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
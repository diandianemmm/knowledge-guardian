"use client";

import { useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Badge, EmptyState } from "@/components/ui/feedback";
import { useToast } from "@/components/ui/toast";
import { MEMORY_ORIGINS, MEMORY_STATUS } from "@/lib/constants";
import { cn, formatDateTime, relativeTime } from "@/lib/utils";
import { Brain, Check, Layers, Pencil, Plus, Search, Trash2 } from "@/components/icons";
import { apiFetch } from "@/lib/api-client";

type Item = {
  id: string;
  title: string;
  content: string;
  importance: number;
  status: string;
  origin: string;
  confirmedByUser: boolean;
  confidence: number;
  usageCount: number;
  source: string;
  updatedAt: string;
  createdAt: string;
  category: { id: string; name: string } | null;
  relatedKnowledge: number;
};

type Stats = {
  total: number;
  active: number;
  archived: number;
  pending: number;
  recent7: number;
  categoriesUsed: number;
};

const STATUS_TABS = [
  { key: "all", label: "全部" },
  { key: "active", label: "生效中" },
  { key: "archived", label: "已归档" },
  { key: "pending", label: "待确认" },
  { key: "rejected", label: "已拒绝" },
];

export function MemoryWorkspace({
  items,
  categories,
  initialQ,
  initialStatus,
  stats,
}: {
  items: Item[];
  categories: { id: string; name: string }[];
  initialQ: string;
  initialStatus: string;
  stats: Stats;
}) {
  const router = useRouter();
  const params = useSearchParams();
  const { toast } = useToast();
  const [keyword, setKeyword] = useState(initialQ);
  const [viewMode, setViewMode] = useState<"cards" | "timeline">("cards");

  useEffect(() => {
    const stored = window.localStorage.getItem("kg.memory.view");
    if (stored === "timeline" || stored === "cards") setViewMode(stored);
  }, []);

  function switchView(next: "cards" | "timeline") {
    setViewMode(next);
    window.localStorage.setItem("kg.memory.view", next);
  }
  const [dialogOpen, setDialogOpen] = useState(params.get("new") === "1");
  const [editing, setEditing] = useState<Item | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<Item | null>(null);
  const [pending, setPending] = useState(false);
  const [conflictFor, setConflictFor] = useState<Item | null>(null);
  const [conflicts, setConflicts] = useState<
    { id: string; title: string; score: number; reasons: string[] }[]
  >([]);
  const [conflictLoading, setConflictLoading] = useState(false);

  useEffect(() => {
    if (params.get("new") === "1") setDialogOpen(true);
  }, [params]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      if (keyword === initialQ) return;
      const next = new URLSearchParams(params.toString());
      next.delete("new");
      if (keyword) next.set("q", keyword);
      else next.delete("q");
      router.push(`/memories?${next.toString()}`);
    }, 380);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [keyword]);

  function switchStatus(status: string) {
    const next = new URLSearchParams(params.toString());
    next.delete("new");
    if (status === "all") next.delete("status");
    else next.set("status", status);
    router.push(`/memories?${next.toString()}`);
  }

  async function remove(item: Item) {
    setPending(true);
    try {
      const response = await apiFetch(`/api/memories/${item.id}`, { method: "DELETE" });
      const payload = (await response.json()) as { ok: boolean; error?: string };
      if (!payload.ok) {
        toast(payload.error || "删除失败", "error");
        return;
      }
      toast("记忆已删除", "success");
      setConfirmDelete(null);
      router.refresh();
    } finally {
      setPending(false);
    }
  }

  async function patch(item: Item, data: Record<string, unknown>, successText: string) {
    setPending(true);
    try {
      const response = await apiFetch(`/api/memories/${item.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data),
      });
      const payload = (await response.json()) as { ok: boolean; error?: string };
      if (!payload.ok) {
        toast(payload.error || "操作失败", "error");
        return;
      }
      toast(successText, "success");
      router.refresh();
    } finally {
      setPending(false);
    }
  }

  async function openConflicts(item: Item) {
    setConflictFor(item);
    setConflictLoading(true);
    setConflicts([]);
    try {
      const response = await apiFetch(`/api/memories/conflicts?id=${encodeURIComponent(item.id)}`);
      const payload = (await response.json()) as {
        ok: boolean;
        error?: string;
        data?: { items: { id: string; title: string; score: number; reasons: string[] }[] };
      };
      if (!payload.ok) {
        toast(payload.error || "冲突检测失败", "error");
        return;
      }
      setConflicts(payload.data?.items ?? []);
    } catch (error) {
      toast((error as Error).message, "error");
    } finally {
      setConflictLoading(false);
    }
  }

  async function mergeInto(item: Item, targetId: string) {
    setPending(true);
    try {
      const response = await apiFetch("/api/memories/merge", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sourceId: item.id, targetId }),
      });
      const payload = (await response.json()) as { ok: boolean; error?: string };
      if (!payload.ok) {
        toast(payload.error || "合并失败", "error");
        return;
      }
      toast("已合并到目标记忆，原记忆归档保留来源", "success");
      setConflictFor(null);
      router.refresh();
    } finally {
      setPending(false);
    }
  }

  async function expireStale() {
    setPending(true);
    try {
      const response = await apiFetch("/api/memories/expire", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ days: 180 }),
      });
      const payload = (await response.json()) as { ok: boolean; error?: string; data?: { archived: number } };
      if (!payload.ok) {
        toast(payload.error || "过期清理失败", "error");
        return;
      }
      const archived = payload.data?.archived ?? 0;
      toast(archived > 0 ? `已归档 ${archived} 条超过 180 天未核验的记忆` : "没有需要归档的过期记忆", "success");
      router.refresh();
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="space-y-5">
      <header className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="page-title">记忆中心</h1>
          <p className="mt-1 text-[13px] text-[var(--text-2)]">
            长期保留你的偏好、规则与项目背景；AI 辅助生成的记忆需要你确认后才生效。
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button data-testid="memory-expire" variant="ghost" onClick={expireStale} disabled={pending}>
            清理过期
          </Button>
          <Button data-testid="memory-new" variant="primary" onClick={() => setDialogOpen(true)}>
            <Plus size={15} /> 新建记忆
          </Button>
        </div>
      </header>

      <section className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        {[
          { label: "记忆总数", value: stats.total, hint: "全部记录" },
          { label: "生效中", value: stats.active, hint: "可被 AI 检索" },
          { label: "待确认", value: stats.pending, hint: "AI 辅助生成" },
          { label: "近 7 天新增", value: stats.recent7, hint: "持续积累" },
          { label: "已归档", value: stats.archived, hint: "暂不参与检索" },
        ].map((item) => (
          <div key={item.label} className="panel p-4">
            <p className="text-[12px] text-[var(--text-2)]">{item.label}</p>
            <p className="mt-1.5 text-[24px] font-semibold leading-none tracking-tight text-[var(--text)]">{item.value}</p>
            <p className="mt-1.5 truncate text-[10.5px] text-[var(--text-3)]">{item.hint}</p>
          </div>
        ))}
      </section>

      <div className="panel flex flex-col gap-3 p-3 sm:flex-row sm:items-center">
        <div className="flex flex-wrap items-center gap-1">
          {STATUS_TABS.map((tab) => (
            <button
              key={tab.key}
              type="button"
              onClick={() => switchStatus(tab.key)}
              className={cn(
                "rounded-[7px] px-2.5 py-1.5 text-[12px] transition",
                initialStatus === tab.key
                  ? "bg-[var(--accent-soft)] text-[#c7d2fe]"
                  : "text-[var(--text-2)] hover:bg-white/[0.05] hover:text-[var(--text)]",
              )}
            >
              {tab.label}
            </button>
          ))}
        </div>
        <div className="flex items-center gap-1">
          <button
            type="button"
            data-testid="memory-view-cards"
            aria-pressed={viewMode === "cards"}
            onClick={() => switchView("cards")}
            className={cn(
              "rounded-[7px] px-2 py-1 text-[11.5px] transition",
              viewMode === "cards" ? "bg-[var(--accent-soft)] text-[#c7d2fe]" : "text-[var(--text-2)] hover:bg-white/[0.05]",
            )}
          >
            卡片
          </button>
          <button
            type="button"
            data-testid="memory-view-timeline"
            aria-pressed={viewMode === "timeline"}
            onClick={() => switchView("timeline")}
            className={cn(
              "rounded-[7px] px-2 py-1 text-[11.5px] transition",
              viewMode === "timeline" ? "bg-[var(--accent-soft)] text-[#c7d2fe]" : "text-[var(--text-2)] hover:bg-white/[0.05]",
            )}
          >
            时间线
          </button>
        </div>
        <div className="relative min-w-0 flex-1 sm:ml-auto sm:max-w-[320px]">
          <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--text-3)]" />
          <input
            value={keyword}
            onChange={(event) => setKeyword(event.target.value)}
            placeholder="搜索记忆标题与内容"
            className="field h-9 pl-9"
            aria-label="搜索记忆"
          />
        </div>
      </div>

      {items.length === 0 ? (
        <div className="panel">
          <EmptyState
            icon={<Brain size={18} />}
            title={initialQ || initialStatus !== "all" ? "没有符合条件的记忆" : "记忆中心还是空的"}
            desc={
              initialQ || initialStatus !== "all"
                ? "换一个关键词或切换状态筛选再看看。"
                : "写下你的长期偏好、工作规则、项目背景，它们会成为 AI 回答你问题时的稳定上下文。"
            }
            action={
              <Button variant="primary" onClick={() => setDialogOpen(true)}>
                <Plus size={15} /> 新建记忆
              </Button>
            }
          />
        </div>
      ) : (
        <div className={cn(viewMode === "cards" ? "grid gap-3 md:grid-cols-2 xl:grid-cols-3" : "flex flex-col gap-2")}>
          {(viewMode === "timeline"
            ? [...items].sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
            : items
          ).map((item) => (
            <article key={item.id} className="panel panel-hover flex flex-col p-4">
              {viewMode === "timeline" ? (
                <div className="mb-2 flex items-center gap-1.5 text-[10.5px] text-[var(--text-3)]" data-testid="memory-timeline-date">
                  <span className="h-1.5 w-1.5 rounded-full bg-[var(--accent)]" />
                  {formatDateTime(item.createdAt)} · 创建
                </div>
              ) : null}
              <div className="flex items-start gap-2.5">
                <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-[9px] border border-[var(--border)] bg-[rgba(139,92,246,0.10)] text-[#c4b5fd]">
                  <Brain size={15} />
                </span>
                <div className="min-w-0 flex-1">
                  <h2 className="line-clamp-2 text-[14px] font-medium leading-snug text-[var(--text)]">{item.title}</h2>
                  <div className="mt-1.5 flex flex-wrap items-center gap-1">
                    <Badge tone={item.status === "active" ? "aurora" : "neutral"}>
                      {MEMORY_STATUS[item.status] ?? item.status}
                    </Badge>
                    <Badge tone={item.origin === "ai_assisted" ? "warning" : "neutral"}>
                      {MEMORY_ORIGINS[item.origin]?.label ?? item.origin}
                    </Badge>
                    {!item.confirmedByUser ? (
                      <Badge tone="warning">{item.origin === "ai_assisted" ? "AI 候选 · 待确认" : "待确认"}</Badge>
                    ) : null}
                  </div>
                </div>
              </div>

              <p className="mt-2.5 line-clamp-4 whitespace-pre-wrap text-[12px] leading-relaxed text-[var(--text-2)]">
                {item.content}
              </p>

              <div className="mt-3 flex items-center gap-2">
                <span className="text-[10.5px] text-[var(--text-3)]">重要度</span>
                <span role="img" className="flex items-center gap-1" aria-label={`重要度 ${item.importance} 级`}>
                  {[1, 2, 3, 4, 5].map((level) => (
                    <span
                      key={level}
                      className={cn(
                        "h-1.5 w-3.5 rounded-full",
                        level <= item.importance ? "bg-[#8b5cf6]" : "bg-[rgba(148,163,184,0.18)]",
                      )}
                    />
                  ))}
                </span>
                <span className="ml-auto text-[10.5px] text-[var(--text-3)]">{item.importance}/5</span>
              </div>

              <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[10.5px] text-[var(--text-3)]">
                {item.category ? (
                  <span className="inline-flex items-center gap-1 rounded-[6px] border border-[var(--border)] bg-white/[0.03] px-1.5 py-0.5">
                    <Layers size={10} /> {item.category.name}
                  </span>
                ) : null}
                {item.category && item.relatedKnowledge > 0 ? (
                  <span className="inline-flex items-center gap-1 rounded-[6px] border border-[var(--border)] bg-white/[0.03] px-1.5 py-0.5">
                    同分类知识 {item.relatedKnowledge} 条
                  </span>
                ) : null}
                <span title={formatDateTime(item.updatedAt)}>更新于 {relativeTime(item.updatedAt)}</span>
                <span className="inline-flex items-center gap-1" title="AI 自评置信度，未经核验">
                  <span className="h-1 w-10 overflow-hidden rounded-full bg-[rgba(148,163,184,0.18)]">
                    <span
                      className="block h-full rounded-full bg-[var(--accent)]"
                      style={{ width: `${Math.max(0, Math.min(100, item.confidence))}%` }}
                      data-testid="memory-confidence-bar"
                    />
                  </span>
                  置信 {item.confidence}%
                </span>
                <span>使用 {item.usageCount} 次</span>
              </div>

              <div className="mt-3 flex items-center gap-1 border-t border-[var(--border)] pt-2.5">
                {!item.confirmedByUser ? (
                  <button
                    type="button"
                    onClick={() => patch(item, { confirmedByUser: true }, "已确认为长期记忆")}
                    className="inline-flex items-center gap-1 rounded-[7px] px-1.5 py-1 text-[11px] text-[#86efac] transition hover:bg-[rgba(34,197,94,0.1)]"
                  >
                    <Check size={12} /> 确认保留
                  </button>
                ) : null}
                {!item.confirmedByUser ? (
                  <button
                    type="button"
                    onClick={() => patch(item, { status: "rejected" }, "已拒绝该记忆，后续不再参与检索")}
                    className="inline-flex items-center gap-1 rounded-[7px] px-1.5 py-1 text-[11px] text-[#fca5a5] transition hover:bg-[rgba(239,68,68,0.1)]"
                  >
                    <Trash2 size={12} /> 拒绝
                  </button>
                ) : null}
                {item.status === "active" ? (
                  <button
                    type="button"
                    data-testid="memory-conflict" onClick={() => openConflicts(item)}
                    className="rounded-[7px] px-1.5 py-1 text-[11px] text-[var(--text-2)] transition hover:bg-white/[0.05] hover:text-[var(--text)]"
                  >
                    查冲突
                  </button>
                ) : null}
                <button
                  type="button"
                  onClick={() =>
                    patch(
                      item,
                      { status: item.status === "active" ? "archived" : "active" },
                      item.status === "active" ? "已归档" : "已恢复生效",
                    )
                  }
                  className="rounded-[7px] px-1.5 py-1 text-[11px] text-[var(--text-2)] transition hover:bg-white/[0.05] hover:text-[var(--text)]"
                >
                  {item.status === "active" ? "归档" : "恢复"}
                </button>
                <button
                  type="button"
                  onClick={() => setEditing(item)}
                  className="rounded-[7px] p-1.5 text-[var(--text-3)] transition hover:bg-white/[0.05] hover:text-[var(--text)]"
                  title="编辑"
                >
                  <Pencil size={13} />
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmDelete(item)}
                  className="ml-auto rounded-[7px] p-1.5 text-[var(--text-3)] transition hover:bg-[rgba(239,68,68,0.08)] hover:text-[#fca5a5]"
                  title="删除"
                >
                  <Trash2 size={13} />
                </button>
              </div>
            </article>
          ))}
        </div>
      )}

      <div className="flex flex-col gap-2 rounded-[12px] border border-[var(--border)] bg-white/[0.02] px-4 py-3 text-[11.5px] leading-relaxed text-[var(--text-3)] sm:flex-row sm:items-center sm:justify-between">
        <p>
          共 {stats.total} 条记忆 · 使用 {stats.categoriesUsed} 个分类 · 归档记忆不会进入 AI 检索范围。
        </p>
        <span>AI 辅助生成的记忆默认待确认，确认前不作为长期事实引用。</span>
      </div>

      <MemoryDialog
        open={dialogOpen || Boolean(editing)}
        onClose={() => {
          setDialogOpen(false);
          setEditing(null);
          if (params.get("new") === "1") {
            const next = new URLSearchParams(params.toString());
            next.delete("new");
            router.replace(`/memories?${next.toString()}`);
          }
        }}
        categories={categories}
        editing={editing}
        onSaved={() => router.refresh()}
      />

      <Dialog
        open={Boolean(conflictFor)}
        onClose={() => setConflictFor(null)}
        title="冲突检测"
        desc="与现有生效记忆标题或正文高度相似时会列为候选；合并后原记忆转为已归档，正文并入目标。"
        footer={
          <Button variant="ghost" onClick={() => setConflictFor(null)}>
            关闭
          </Button>
        }
      >
        <p className="mb-2 truncate text-[12px] text-[var(--text-2)]">当前：{conflictFor?.title}</p>
        {conflictLoading ? (
          <p className="text-[12.5px] text-[var(--text-3)]">正在比对…</p>
        ) : conflicts.length === 0 ? (
          <p className="text-[12.5px] text-[var(--text-3)]">未发现相似记忆，无需合并。</p>
        ) : (
          <ul className="space-y-2">
            {conflicts.map((candidate) => (
              <li
                key={candidate.id}
                className="rounded-[9px] border border-[var(--border)] bg-white/[0.02] p-2.5"
              >
                <p className="truncate text-[12.5px] text-[var(--text)]">{candidate.title}</p>
                <p className="mt-0.5 text-[10.5px] text-[var(--text-3)]">
                  相似度 {candidate.score}% · {candidate.reasons.join("；")}
                </p>
                <Button
                  size="sm"
                  variant="secondary"
                  className="mt-1.5"
                  disabled={pending || !conflictFor}
                  onClick={() => conflictFor && mergeInto(conflictFor, candidate.id)}
                >
                  合并到这条
                </Button>
              </li>
            ))}
          </ul>
        )}
      </Dialog>

      <Dialog
        open={Boolean(confirmDelete)}
        onClose={() => setConfirmDelete(null)}
        title="删除这条记忆？"
        desc="长期记忆删除后不可恢复，且不会再被 AI 检索到。"
        footer={
          <>
            <Button variant="ghost" onClick={() => setConfirmDelete(null)}>
              取消
            </Button>
            <Button variant="danger" loading={pending} onClick={() => confirmDelete && remove(confirmDelete)}>
              确认删除
            </Button>
          </>
        }
      >
        <p className="text-[13px] text-[var(--text)]">{confirmDelete?.title}</p>
      </Dialog>
    </div>
  );
}

function MemoryDialog({
  open,
  onClose,
  categories,
  editing,
  onSaved,
}: {
  open: boolean;
  onClose: () => void;
  categories: { id: string; name: string }[];
  editing: Item | null;
  onSaved: () => void;
}) {
  const { toast } = useToast();
  const [title, setTitle] = useState("");
  const [content, setContent] = useState("");
  const [importance, setImportance] = useState(3);
  const [origin, setOrigin] = useState("manual");
  const [source, setSource] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!open) return;
    setError("");
    if (editing) {
      setTitle(editing.title);
      setContent(editing.content);
      setImportance(editing.importance);
      setOrigin(editing.origin);
      setSource(editing.source);
      setCategoryId(editing.category?.id ?? "");
    } else {
      setTitle("");
      setContent("");
      setImportance(3);
      setOrigin("manual");
      setSource("");
      setCategoryId("");
    }
  }, [open, editing]);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!title.trim() || !content.trim()) {
      setError("标题与内容都不能为空");
      return;
    }
    setLoading(true);
    setError("");
    try {
      const isEdit = Boolean(editing);
      const response = await apiFetch(isEdit ? `/api/memories/${editing!.id}` : "/api/memories", {
        method: isEdit ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title, content, importance, origin, source, categoryId: categoryId || null }),
      });
      const payload = (await response.json()) as { ok: boolean; error?: string };
      if (!payload.ok) {
        setError(payload.error || "保存失败");
        return;
      }
      toast(isEdit ? "记忆已更新" : "记忆已保存", "success");
      onClose();
      onSaved();
    } catch {
      setError("网络异常，请稍后重试");
    } finally {
      setLoading(false);
    }
  }

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={editing ? "编辑记忆" : "新建记忆"}
      desc="AI 辅助生成的记忆会标记为待确认，只有你确认后才视为长期记忆。"
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            取消
          </Button>
          <Button variant="primary" loading={loading} onClick={submit}>
            保存记忆
          </Button>
        </>
      }
    >
      <form onSubmit={submit} className="space-y-3">
        {error ? (
          <p className="rounded-[8px] border border-[rgba(239,68,68,0.28)] bg-[rgba(239,68,68,0.07)] px-3 py-2 text-[12px] text-[#fca5a5]">
            {error}
          </p>
        ) : null}
        <div>
          <label className="label" htmlFor="m-title">
            记忆标题
          </label>
          <input
            id="m-title"
            className="field"
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            placeholder="例如：写作偏好 / 项目背景 / 长期规则"
            maxLength={200}
            required
          />
        </div>
        <div>
          <label className="label" htmlFor="m-content">
            记忆内容
          </label>
          <textarea
            id="m-content"
            className="field min-h-[120px] resize-y text-[12.5px] leading-relaxed"
            value={content}
            onChange={(event) => setContent(event.target.value)}
            placeholder="用一句或一段话准确描述需要长期保留的事实、偏好或规则。"
            maxLength={5000}
            required
          />
        </div>
        <div className="grid gap-3 sm:grid-cols-3">
          <div>
            <label className="label" htmlFor="m-importance">
              重要程度
            </label>
            <select
              id="m-importance"
              className="field"
              value={importance}
              onChange={(event) => setImportance(Number(event.target.value))}
            >
              {[1, 2, 3, 4, 5].map((value) => (
                <option key={value} value={value}>
                  {value} 级
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="label" htmlFor="m-origin">
              来源类型
            </label>
            <select
              id="m-origin"
              className="field"
              value={origin}
              onChange={(event) => setOrigin(event.target.value)}
              disabled={Boolean(editing)}
            >
              {Object.entries(MEMORY_ORIGINS).map(([value, meta]) => (
                <option key={value} value={value}>
                  {meta.label}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="label" htmlFor="m-category">
              分类
            </label>
            <select
              id="m-category"
              className="field"
              value={categoryId}
              onChange={(event) => setCategoryId(event.target.value)}
            >
              <option value="">不归属分类</option>
              {categories.map((category) => (
                <option key={category.id} value={category.id}>
                  {category.name}
                </option>
              ))}
            </select>
          </div>
        </div>
        <div>
          <label className="label" htmlFor="m-source">
            来源说明（可选）
          </label>
          <input
            id="m-source"
            className="field"
            value={source}
            onChange={(event) => setSource(event.target.value)}
            placeholder="例如：来自某次会议 / 某篇知识提炼"
            maxLength={300}
          />
        </div>
        {origin === "ai_assisted" ? (
          <p className="rounded-[8px] border border-[rgba(245,158,11,0.25)] bg-[rgba(245,158,11,0.06)] px-3 py-2 text-[11px] leading-relaxed text-[#fcd34d]">
            AI 辅助记忆保存后会标记「待你确认」，确认前不会作为长期事实被优先引用。
          </p>
        ) : null}
      </form>
    </Dialog>
  );
}
"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Drawer } from "@/components/ui/drawer";
import { Badge, EmptyState } from "@/components/ui/feedback";
import { useToast } from "@/components/ui/toast";
import { emitBunnyEvent } from "@/components/bunny";
import { KNOWLEDGE_TYPES, KNOWLEDGE_TYPE_LABEL } from "@/lib/constants";
import { renderMarkdown } from "@/lib/markdown";
import { cn, formatDateTime } from "@/lib/utils";
import { apiFetch } from "@/lib/api-client";
import {
  Archive,
  ChevronLeft,
  ChevronRight,
  FileText,
  Filter,
Eye,
  ImageIcon,
  Layers,
  Link2,
  Pencil,
  Plus,
  Search,
  Star,
  Trash2,
  X,
} from "@/components/icons";

type Item = {
  id: string;
  title: string;
  type: string;
  customType: string;
  summary: string;
  content: string;
  wordCount: number;
  isFavorite: boolean;
  isArchived: boolean;
  deletedAt: string | null;
  updatedAt: string;
  createdAt: string;
  category: { id: string; name: string; color: string } | null;
  tags: { id: string; name: string; color: string }[];
};

type PurgeImpact = { files: number; chunks: number; embeddings: number; relations: number; versions: number };

type Initial = {
  total: number;
  page: number;
  pageSize: number;
  sort: string;
  q: string;
  type: string;
  categoryId: string;
  tagId: string;
  favorite: boolean;
  archived: boolean;
  trashed: boolean;
  nextCursor: string;
  hasMore: boolean;
};

const TYPE_ICON: Record<string, React.ComponentType<{ size?: number; className?: string }>> = {
  note: FileText,
  markdown: FileText,
  text: FileText,
  excerpt: FileText,
  link: Link2,
  image: ImageIcon,
  pdf: FileText,
  office: FileText,
  custom: Layers,
};

export function KnowledgeWorkspace({
  initial,
  items,
  categories,
  tags,
typeCounts,
  layout,
}: {
  initial: Initial;
  items: Item[];
  categories: { id: string; name: string; color: string }[];
  tags: { id: string; name: string; color: string }[];
  typeCounts: Record<string, number>;
  layout: "cards" | "list";
}) {
  const router = useRouter();
  const params = useSearchParams();
  const { toast } = useToast();

  const [keyword, setKeyword] = useState(initial.q);
  const [createOpen, setCreateOpen] = useState(params.get("new") === "1");
  const [pending, setPending] = useState(false);
  const [selected, setSelected] = useState<string[]>([]);
  const [confirmDelete, setConfirmDelete] = useState<Item | null>(null);
  const [purgeImpact, setPurgeImpact] = useState<PurgeImpact | null>(null);
  const [purgeBatch, setPurgeBatch] = useState(false);
  const [purging, setPurging] = useState(false);
  const [preview, setPreview] = useState<Item | null>(null);

  useEffect(() => {
    if (params.get("new") === "1") setCreateOpen(true);
  }, [params]);

  // 视图记忆：URL 没显式指定 layout 时，按上次选择恢复（localStorage），切换时写回
  useEffect(() => {
    if (params.get("layout")) return;
    const stored = window.localStorage.getItem("kg.knowledge.view");
    if (stored) document.cookie = `kg_view=${stored}; path=/; max-age=31536000; samesite=lax`;
    if (stored === "list" && layout !== "list") {
      const next = new URLSearchParams(params.toString());
      next.set("layout", "list");
      router.replace(`/knowledge?${next.toString()}`);
    } else if (stored === "cards" && layout === "list") {
      const next = new URLSearchParams(params.toString());
      next.delete("layout");
      router.replace(`/knowledge?${next.toString()}`);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const switchLayout = (value: "cards" | "list") => {
    window.localStorage.setItem("kg.knowledge.view", value);
    document.cookie = `kg_view=${value}; path=/; max-age=31536000; samesite=lax`;
    patchParams({ layout: value === "list" ? "list" : null });
  };

  const patchParams = (patch: Record<string, string | null>) => {
    const next = new URLSearchParams(params.toString());
    for (const [key, value] of Object.entries(patch)) {
      if (!value) next.delete(key);
      else next.set(key, value);
    }
    next.delete("new");
    if (!("page" in patch)) next.delete("page");
    if (!("cursor" in patch)) next.delete("cursor");
    router.push(`/knowledge?${next.toString()}`);
  };

  useEffect(() => {
    const timer = window.setTimeout(() => {
      if (keyword === initial.q) return;
      patchParams({ q: keyword || null, page: null });
    }, 350);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [keyword]);

  const totalPages = Math.max(1, Math.ceil(initial.total / initial.pageSize));

  async function bulk(action: string) {
    if (selected.length === 0) return;
    setPending(true);
    try {
      const response = await apiFetch("/api/knowledge/bulk", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ids: selected, action }),
      });
      const payload = (await response.json()) as { ok: boolean; error?: string };
      if (!payload.ok) {
        toast(payload.error || "批量操作失败", "error");
        return;
      }
      toast(`已处理 ${selected.length} 条知识`, "success");
      setSelected([]);
      router.refresh();
    } catch {
      toast("网络异常，批量操作未完成", "error");
    } finally {
      setPending(false);
    }
  }

  async function toggleFavorite(item: Item) {
    setPending(true);
    try {
      const response = await apiFetch(`/api/knowledge/${item.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ isFavorite: !item.isFavorite }),
      });
      const payload = (await response.json()) as { ok: boolean; error?: string };
      if (!payload.ok) {
        toast(payload.error || "操作失败", "error");
        return;
      }
      router.refresh();
    } finally {
      setPending(false);
    }
  }

  async function remove(item: Item) {
    setPending(true);
    try {
      const response = initial.trashed
        ? await apiFetch(`/api/knowledge/${item.id}/purge`, { method: "DELETE" })
        : await apiFetch(`/api/knowledge/${item.id}`, { method: "DELETE" });
      const payload = (await response.json()) as { ok: boolean; error?: string };
      if (!payload.ok) {
        toast(payload.error || "删除失败", "error");
        return;
      }
      toast(initial.trashed ? "已永久删除，无法恢复" : "已移入回收站，可在回收站恢复", "success");
      setConfirmDelete(null);
      setPurgeImpact(null);
      router.refresh();
    } finally {
      setPending(false);
    }
  }

  async function openPurge(item: Item) {
    setConfirmDelete(item);
    setPurgeImpact(null);
    if (!initial.trashed) return;
    try {
      const response = await apiFetch(`/api/knowledge/${item.id}/purge-impact`);
      const payload = (await response.json()) as { ok: boolean; data?: { impact: PurgeImpact } };
      if (payload.ok && payload.data?.impact) setPurgeImpact(payload.data.impact);
    } catch {
      /* 影响数字不可得时仍允许确认，界面显示「…」 */
    }
  }

  async function confirmPurgeBatch() {
    setPurging(true);
    try {
      const response = await apiFetch("/api/knowledge/purge", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ids: selected }),
      });
      const payload = (await response.json()) as { ok: boolean; error?: string; data?: { count?: number } };
      if (!payload.ok) {
        toast(payload.error || "永久删除失败", "error");
        return;
      }
      toast(`已永久删除 ${payload.data?.count ?? selected.length} 条，无法恢复`, "success");
      setPurgeBatch(false);
      setSelected([]);
      router.refresh();
    } catch {
      toast("网络异常，永久删除未完成", "error");
    } finally {
      setPurging(false);
    }
  }

  const hasFilters = Boolean(
    initial.q || initial.type || initial.categoryId || initial.tagId || initial.favorite || initial.archived || initial.trashed,
  );
  const clearFilters = () =>
    patchParams({
      q: null,
      type: null,
      categoryId: null,
      tagId: null,
      favorite: null,
      archived: null,
      view: null,
    });

  const filterChips = useMemo(() => {
    const chips: { key: string; label: string; onRemove: () => void }[] = [];
    if (initial.type)
      chips.push({
        key: "type",
        label: `类型：${KNOWLEDGE_TYPE_LABEL[initial.type] ?? initial.type}`,
        onRemove: () => patchParams({ type: null }),
      });
    if (initial.categoryId) {
      const category = categories.find((entry) => entry.id === initial.categoryId);
      chips.push({
        key: "category",
        label: `分类：${category?.name ?? "未知"}`,
        onRemove: () => patchParams({ categoryId: null }),
      });
    }
    if (initial.tagId) {
      const tag = tags.find((entry) => entry.id === initial.tagId);
      chips.push({
        key: "tag",
        label: `标签：#${tag?.name ?? "未知"}`,
        onRemove: () => patchParams({ tagId: null }),
      });
    }
    if (initial.favorite)
      chips.push({ key: "favorite", label: "仅收藏", onRemove: () => patchParams({ favorite: null }) });
    if (initial.archived)
      chips.push({ key: "archived", label: "仅归档", onRemove: () => patchParams({ archived: null }) });
    if (initial.trashed)
      chips.push({ key: "trash", label: "回收站", onRemove: () => patchParams({ view: null }) });
    return chips;
  }, [initial, categories, tags]);

  return (
    <div className="space-y-4">
      <header className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="page-title">知识库</h1>
          <p className="mt-0.5 text-[12.5px] text-[var(--text-2)]">
            {initial.total} 条
            {initial.trashed ? "回收站知识" : "知识"}
            {initial.q ? ` · 匹配「${initial.q}」` : ""}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button
            variant={initial.trashed ? "primary" : "secondary"}
            size="sm"
            onClick={() => patchParams({ view: initial.trashed ? null : "trash", favorite: null, archived: null })}
          >
            <Archive size={14} />
            {initial.trashed ? "返回知识库" : "回收站"}
          </Button>
          {!initial.trashed ? (
            <Button variant="primary" size="md" onClick={() => setCreateOpen(true)}>
              <Plus size={15} /> 新建知识
            </Button>
          ) : null}
        </div>
      </header>

      <div className="panel p-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative min-w-0 flex-1 sm:min-w-[220px]">
            <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--text-3)]" />
            <input
              value={keyword}
              onChange={(event) => setKeyword(event.target.value)}
              placeholder="搜索标题、正文或摘要"
              className="field h-9 pl-9"
              aria-label="搜索知识"
            />
          </div>
          <select
            className="field h-9 w-auto min-w-[110px] py-0"
            value={initial.type}
            onChange={(event) => patchParams({ type: event.target.value || null })}
            aria-label="按类型筛选"
          >
            <option value="">全部类型</option>
            {KNOWLEDGE_TYPES.map((type) => (
              <option key={type.value} value={type.value}>
                {type.label}
                {typeCounts[type.value] ? `（${typeCounts[type.value]}）` : ""}
              </option>
            ))}
          </select>
          <select
            className="field h-9 w-auto min-w-[110px] py-0"
            value={initial.categoryId}
            onChange={(event) => patchParams({ categoryId: event.target.value || null })}
            aria-label="按分类筛选"
          >
            <option value="">全部分类</option>
            {categories.map((category) => (
              <option key={category.id} value={category.id}>
                {category.name}
              </option>
            ))}
          </select>
          <select
            className="field h-9 w-auto min-w-[100px] py-0"
            value={initial.tagId}
            onChange={(event) => patchParams({ tagId: event.target.value || null })}
            aria-label="按标签筛选"
          >
            <option value="">全部标签</option>
            {tags.map((tag) => (
              <option key={tag.id} value={tag.id}>
                #{tag.name}
              </option>
            ))}
          </select>
          <select
            className="field h-9 w-auto min-w-[100px] py-0"
            value={initial.sort}
            onChange={(event) => patchParams({ sort: event.target.value })}
            aria-label="排序方式"
          >
            <option value="updated">最近更新</option>
            <option value="created">最近创建</option>
            <option value="title">标题排序</option>
          </select>
          <Button
            variant={initial.favorite ? "primary" : "ghost"}
            size="sm"
            onClick={() => patchParams({ favorite: initial.favorite ? null : "1" })}
          >
            <Star size={14} /> 收藏
          </Button>
          <Button
            variant={initial.archived ? "primary" : "ghost"}
            size="sm"
            onClick={() => patchParams({ archived: initial.archived ? null : "1", favorite: null })}
          >
<Filter size={14} /> 归档
          </Button>
          <div className="flex items-center rounded-[8px] border border-[var(--border)] p-0.5">
            <button
              type="button"
              data-testid="knowledge-view-card"
              onClick={() => switchLayout("cards")}
              aria-pressed={layout === "cards"}
              className={cn(
                "rounded-[6px] px-2 py-1 text-[11.5px] transition",
                layout === "cards"
                  ? "bg-[rgba(99,102,241,0.16)] text-[#C7D2FE]"
                  : "text-[var(--text-3)] hover:text-[var(--text-2)]",
              )}
            >
              卡片
            </button>
            <button
              type="button"
              data-testid="knowledge-view-list"
              onClick={() => switchLayout("list")}
              aria-pressed={layout === "list"}
              className={cn(
                "rounded-[6px] px-2 py-1 text-[11.5px] transition",
                layout === "list"
                  ? "bg-[rgba(99,102,241,0.16)] text-[#C7D2FE]"
                  : "text-[var(--text-3)] hover:text-[var(--text-2)]",
              )}
            >
              列表
            </button>
          </div>
        </div>

        {filterChips.length > 0 ? (
          <div className="mt-2 flex flex-wrap items-center gap-1.5">
            {filterChips.map((chip) => (
              <button
                key={chip.key}
                type="button"
                onClick={chip.onRemove}
                className="chip transition hover:border-[rgba(239,68,68,0.35)] hover:text-[#EF4444]"
              >
                {chip.label}
                <X size={11} />
              </button>
            ))}
          </div>
        ) : null}
      </div>

      {selected.length > 0 ? (
        <div className="flex flex-wrap items-center gap-2 rounded-xl border border-[rgba(99,102,241,0.28)] bg-[rgba(99,102,241,0.07)] px-3 py-2">
          <span className="text-[12px] text-[#A5B4FC]">已选择 {selected.length} 条</span>
          <div className="ml-auto flex flex-wrap gap-1.5">
            {initial.trashed ? (
              <>
                <Button size="sm" variant="secondary" loading={pending} onClick={() => bulk("restore")}>
                  恢复
                </Button>
                <Button
                  size="sm"
                  variant="danger"
                  data-testid="knowledge-purge-bulk"
                  onClick={() => setPurgeBatch(true)}
                >
                  永久删除
                </Button>
              </>
            ) : (
              <>
                <Button size="sm" variant="secondary" loading={pending} onClick={() => bulk("favorite")}>
                  收藏
                </Button>
                <Button size="sm" variant="secondary" loading={pending} onClick={() => bulk("archive")}>
                  归档
                </Button>
                <Button size="sm" variant="danger" loading={pending} onClick={() => bulk("delete")}>
                  删除
                </Button>
              </>
            )}
            <Button size="sm" variant="ghost" onClick={() => setSelected([])}>
              取消
            </Button>
          </div>
        </div>
      ) : null}

      {items.length === 0 ? (
        <div className="panel">
          <EmptyState
            icon={<FileText size={18} />}
            title={initial.trashed ? "回收站是空的" : initial.q ? "没有匹配的知识" : "知识库还是空的"}
            desc={
              initial.trashed
                ? "被删除的知识会先进入回收站，可在这里恢复。"
                : initial.q
                  ? "换一个关键词，或清空筛选条件再看看。"
                  : "从一条笔记、一份 Markdown 或一个链接开始，所有内容都会真实保存到数据库。"
            }
            action={
              initial.trashed ? null : hasFilters ? (
                <Button data-testid="knowledge-clear-filters" variant="secondary" onClick={clearFilters}>
                  <X size={14} /> 清除筛选
                </Button>
              ) : (
                <Button variant="primary" onClick={() => setCreateOpen(true)}>
                  <Plus size={15} /> 新建知识
                </Button>
              )
            }
          />
        </div>
) : layout === "list" ? (
        <div className="panel overflow-hidden">
          <div className="hidden items-center gap-3 border-b border-[var(--border)] bg-[var(--surface-2)] px-3.5 py-2 text-[10.5px] uppercase tracking-wide text-[var(--text-3)] md:flex">
            <span className="w-3.5 shrink-0" aria-hidden />
            <span className="min-w-0 flex-1">标题</span>
            <span className="hidden w-[84px] shrink-0 sm:block">分类</span>
            <span className="w-[64px] shrink-0 text-right">字数</span>
            <span className="hidden w-[86px] shrink-0 text-right lg:block">更新时间</span>
            <span className="w-[96px] shrink-0 text-right">操作</span>
          </div>
          <div className="divide-y divide-[var(--border)]">
          {items.map((item) => {
            const Icon = TYPE_ICON[item.type] ?? FileText;
            const checked = selected.includes(item.id);
            return (
              <div
                key={item.id}
                className={cn(
                  "flex flex-wrap items-center gap-3 px-3.5 py-2.5 transition-colors",
                  checked ? "bg-[rgba(99,102,241,0.06)]" : "hover:bg-[var(--card-hover)]",
                )}
              >
                <input
                  type="checkbox"
                  checked={checked}
                  onChange={(event) =>
                    setSelected((prev) =>
                      event.target.checked ? [...prev, item.id] : prev.filter((id) => id !== item.id),
                    )
                  }
                  aria-label={`选择 ${item.title}`}
                  className="h-3.5 w-3.5 shrink-0 accent-[#6366F1]"
                />
                <Icon size={14} className="shrink-0 text-[var(--text-3)]" />
                <Link
                  href={`/knowledge/${item.id}`}
                  className="min-w-0 flex-1 truncate text-[13px] font-medium text-[var(--text)] hover:text-white"
                >
                  {item.title}
                </Link>
                {item.isFavorite ? <Star size={12} className="shrink-0 text-[#F59E0B]" /> : null}
                {item.isArchived ? (
                  <span className="shrink-0 rounded-[5px] bg-[rgba(245,158,11,0.14)] px-1.5 py-0.5 text-[10.5px] text-[#F59E0B]">
                    已归档
                  </span>
                ) : null}
                {item.category ? (
                  <span
                    className="hidden w-[84px] shrink-0 items-center justify-center truncate rounded-[5px] px-1.5 py-0.5 text-[10.5px] sm:inline-flex"
                    style={{ backgroundColor: `${item.category.color}1f`, color: item.category.color }}
                  >
                    {item.category.name}
                  </span>
                ) : null}
                <span className="hidden w-[64px] shrink-0 text-right text-[11px] text-[var(--text-3)] md:inline">
                  {item.wordCount} 字
                </span>
                <span className="hidden w-[86px] shrink-0 text-right text-[11px] text-[var(--text-3)] lg:inline">
                  {formatDateTime(item.updatedAt)}
                </span>
                <div className="flex w-[96px] shrink-0 items-center justify-end gap-0.5">
                  <button
                    type="button"
                    title="快速预览" data-testid="knowledge-preview"
                    onClick={() => setPreview(item)}
                    className="rounded-md p-1.5 text-[var(--text-2)] hover:bg-[rgba(148,163,184,0.12)] hover:text-[var(--text)]"
                  >
                    <Eye size={14} />
                  </button>
                  {initial.trashed ? (
                    <>
                    <button
                      type="button"
                      title="恢复到知识库"
                      onClick={async () => {
                        setPending(true);
                        await apiFetch("/api/knowledge/bulk", {
                          method: "POST",
                          headers: { "Content-Type": "application/json" },
                          body: JSON.stringify({ ids: [item.id], action: "restore" }),
                        });
                        setPending(false);
                        toast("已恢复", "success");
                        router.refresh();
                      }}
                      className="rounded-md p-1.5 text-[var(--text-2)] hover:bg-[rgba(34,197,94,0.12)] hover:text-[#86EFAC]"
                    >
                      <ChevronRight size={14} />
                    </button>
                    <button
                      type="button"
                      title="永久删除"
                      data-testid="knowledge-purge"
                      onClick={() => openPurge(item)}
                      className="rounded-md p-1.5 text-[var(--text-2)] hover:bg-[rgba(239,68,68,0.12)] hover:text-[#EF4444]"
                    >
                      <Trash2 size={14} />
                    </button>
                    </>
                  ) : (
                    <>
                      <button
                        type="button"
                        title={item.isFavorite ? "取消收藏" : "收藏"}
                        onClick={() => toggleFavorite(item)}
                        className="rounded-md p-1.5 text-[var(--text-2)] hover:bg-[rgba(245,158,11,0.12)] hover:text-[#F59E0B]"
                      >
                        <Star size={14} className={item.isFavorite ? "fill-current" : ""} />
                      </button>
                      <Link
                        href={`/knowledge/${item.id}`}
                        title="编辑" data-testid="knowledge-edit"
                        className="rounded-md p-1.5 text-[var(--text-2)] hover:bg-[rgba(99,102,241,0.12)] hover:text-[#A5B4FC]"
                      >
                        <Pencil size={14} />
                      </Link>
                      <button
                        type="button"
                        title="删除" data-testid="knowledge-delete"
                        onClick={() => setConfirmDelete(item)}
                        className="rounded-md p-1.5 text-[var(--text-2)] hover:bg-[rgba(239,68,68,0.12)] hover:text-[#EF4444]"
                      >
                        <Trash2 size={14} />
                      </button>
                    </>
                  )}
                </div>
              </div>
            );
          })}
          </div>
        </div>
      ) : (
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {items.map((item) => {
            const Icon = TYPE_ICON[item.type] ?? FileText;
            const checked = selected.includes(item.id);
            return (
              <article
                key={item.id}
                className={cn(
                  "panel group flex flex-col p-4 transition",
                  checked ? "border-[rgba(99,102,241,0.45)]" : "hover:border-[rgba(148,163,184,0.28)]",
                )}
              >
                <div className="flex items-start gap-2">
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={(event) =>
                      setSelected((prev) =>
                        event.target.checked ? [...prev, item.id] : prev.filter((id) => id !== item.id),
                      )
                    }
                    aria-label={`选择 ${item.title}`}
                    className="mt-1 h-3.5 w-3.5 shrink-0 accent-[#6366F1]"
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <Icon size={13} className="shrink-0 text-[var(--text-3)]" />
                      <Badge tone="neutral">
                        {item.type === "custom" ? item.customType || "自定义" : KNOWLEDGE_TYPE_LABEL[item.type] ?? item.type}
                      </Badge>
                      {item.isFavorite ? <Star size={12} className="text-[#F59E0B]" /> : null}
{item.isArchived ? <Badge tone="warning">已归档</Badge> : null}
                      <button
                        type="button"
                        title="快速预览" data-testid="knowledge-preview"
                        onClick={() => setPreview(item)}
                        className="ml-auto rounded-md p-1 text-[var(--text-3)] transition hover:bg-[rgba(148,163,184,0.12)] hover:text-[var(--text)]"
                      >
                        <Eye size={13} />
                      </button>
                    </div>
                    <Link href={`/knowledge/${item.id}`} className="mt-1.5 block">
                      <h2 className="line-clamp-2 text-[14px] font-medium leading-snug text-[var(--text)] group-hover:text-white">
                        {item.title}
                      </h2>
                    </Link>
                    <p className="mt-1 line-clamp-2 text-[11.5px] leading-relaxed text-[var(--text-2)]">
                      {item.summary || item.content || "（无正文）"}
                    </p>
                  </div>
                </div>

                <div className="mt-2 flex flex-wrap items-center gap-1.5">
                  {item.category ? (
                    <span
                      className="category-chip inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[10.5px]"
                      style={{
                        backgroundColor: `${item.category.color}1f`,
                        color: item.category.color,
                      }}
                    >
                      <Layers size={10} /> {item.category.name}
                    </span>
                  ) : null}
                  {item.tags.slice(0, 3).map((tag) => (
                    <span key={tag.id} className="text-[10.5px] text-[var(--violet)]">
                      #{tag.name}
                    </span>
                  ))}
                </div>

                <div className="mt-3 flex items-center justify-between border-t border-[rgba(148,163,184,0.1)] pt-2.5">
                  <span className="text-[10.5px] text-[var(--text-3)]">
                    {item.wordCount} 字 · {formatDateTime(item.updatedAt)}
                  </span>
                  <div className="flex items-center gap-0.5 opacity-70 transition group-hover:opacity-100">
                    {initial.trashed ? (
                      <>
                      <button
                        type="button"
                        title="恢复到知识库"
                        onClick={async () => {
                          setPending(true);
                          await apiFetch("/api/knowledge/bulk", {
                            method: "POST",
                            headers: { "Content-Type": "application/json" },
                            body: JSON.stringify({ ids: [item.id], action: "restore" }),
                          });
                          setPending(false);
                          toast("已恢复", "success");
                          router.refresh();
                        }}
                        className="rounded-md p-1.5 text-[var(--text-2)] hover:bg-[rgba(34,197,94,0.12)] hover:text-[#86EFAC]"
                      >
                        <ChevronRight size={14} />
                      </button>
                      <button
                        type="button"
                        title="永久删除"
                        data-testid="knowledge-purge"
                        onClick={() => openPurge(item)}
                        className="rounded-md p-1.5 text-[var(--text-2)] hover:bg-[rgba(239,68,68,0.12)] hover:text-[#EF4444]"
                      >
                        <Trash2 size={14} />
                      </button>
                      </>
                    ) : (
                      <>
                        <button
                          type="button"
                          title={item.isFavorite ? "取消收藏" : "收藏"}
                          onClick={() => toggleFavorite(item)}
                          className="rounded-md p-1.5 text-[var(--text-2)] hover:bg-[rgba(245,158,11,0.12)] hover:text-[#F59E0B]"
                        >
                          <Star size={14} className={item.isFavorite ? "fill-current" : ""} />
                        </button>
                        <Link
                          href={`/knowledge/${item.id}`}
                          title="编辑" data-testid="knowledge-edit"
                          className="rounded-md p-1.5 text-[var(--text-2)] hover:bg-[rgba(99,102,241,0.12)] hover:text-[#A5B4FC]"
                        >
                          <Pencil size={14} />
                        </Link>
                        <button
                          type="button"
                          title="删除" data-testid="knowledge-delete"
                          onClick={() => setConfirmDelete(item)}
                          className="rounded-md p-1.5 text-[var(--text-2)] hover:bg-[rgba(239,68,68,0.12)] hover:text-[#EF4444]"
                        >
                          <Trash2 size={14} />
                        </button>
                      </>
                    )}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {totalPages > 1 ? (
        <div className="flex items-center justify-center gap-2 pt-2">
          <Button
            size="sm"
            variant="ghost"
            disabled={initial.page <= 1}
            onClick={() => patchParams({ page: String(initial.page - 1) })}
          >
            <ChevronLeft size={14} /> 上一页
          </Button>
          <span className="text-[12px] text-[var(--text-2)]">
            {initial.page} / {totalPages}
          </span>
            <Button
              variant="secondary"
              size="sm"
              disabled={!initial.hasMore && initial.page >= totalPages}
              onClick={() =>
                patchParams(
                  initial.nextCursor
                    ? { cursor: initial.nextCursor, page: String(initial.page + 1) }
                    : { page: String(initial.page + 1) },
                )
              }
            >
              下一页
              <ChevronRight size={13} />
            </Button>
        </div>
      ) : null}

      <Drawer
        open={Boolean(preview)}
        onClose={() => setPreview(null)}
        title={preview?.title ?? ""}
        desc={
          preview
            ? `${preview.type === "custom" ? preview.customType || "自定义" : KNOWLEDGE_TYPE_LABEL[preview.type] ?? preview.type} · ${preview.wordCount} 字 · 更新于 ${formatDateTime(preview.updatedAt)}`
            : ""
        }
        footer={
          preview ? (
            <div className="flex items-center justify-between gap-2">
              <span className="text-[10.5px] text-[var(--text-3)]">
                {preview.tags.length > 0 ? `标签：${preview.tags.map((tag) => tag.name).join("、")}` : "无标签"}
              </span>
              <Link href={`/knowledge/${preview.id}`} className="text-[11.5px] text-[#A5B4FC] hover:text-white">
                打开完整页面 →
              </Link>
            </div>
          ) : null
        }
      >
        {preview ? (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center gap-1.5">
              {preview.category ? <Badge tone="neutral">{preview.category.name}</Badge> : null}
              {preview.isFavorite ? <Badge tone="warning">已收藏</Badge> : null}
              {preview.isArchived ? <Badge tone="warning">已归档</Badge> : null}
            </div>
            <p className="whitespace-pre-wrap text-[12.5px] leading-relaxed text-[#CBD5E1]">
              {(preview.content || preview.summary || "（无正文）").slice(0, 4000)}
              {(preview.content?.length ?? 0) > 4000 ? "\n\n……（已截断，打开完整页面查看余下内容）" : ""}
            </p>
          </div>
        ) : null}
      </Drawer>

      <CreateKnowledgeDialog
        open={createOpen}
        onClose={() => {
          setCreateOpen(false);
          if (params.get("new") === "1") patchParams({ new: null });
        }}
        categories={categories}
        tags={tags}
      />

      <Dialog
        open={Boolean(confirmDelete)}
        onClose={() => setConfirmDelete(null)}
        title={initial.trashed ? "永久删除这条知识？" : "将知识移入回收站？"}
        desc={
          initial.trashed
            ? "此操作不可恢复，附件也会从记录中移除。"
            : "删除后可在回收站恢复，不会立即丢失数据。"
        }
        footer={
          <>
            <Button variant="ghost" onClick={() => setConfirmDelete(null)}>
              取消
            </Button>
            <Button
              variant="danger"
              loading={pending}
              onClick={() => confirmDelete && remove(confirmDelete)}
            >
              确认删除
            </Button>
          </>
        }
      >
        <p className="text-[13px] text-[var(--text)]">{confirmDelete?.title}</p>
        {initial.trashed ? (
          <p className="mt-2 text-[11.5px] leading-relaxed text-[var(--text-2)]">
            影响：附件 {purgeImpact?.files ?? "…"} 个 · 分块 {purgeImpact?.chunks ?? "…"} · 向量{" "}
            {purgeImpact?.embeddings ?? "…"} · 关系 {purgeImpact?.relations ?? "…"} · 版本{" "}
            {purgeImpact?.versions ?? "…"}
          </p>
        ) : null}
      </Dialog>

      <Dialog
        open={purgeBatch}
        onClose={() => setPurgeBatch(false)}
        title={`永久删除选中的 ${selected.length} 条知识？`}
        desc="永久删除不可撤销：正文、版本历史、附件与向量索引都会被清除。"
        footer={
          <>
            <Button variant="ghost" onClick={() => setPurgeBatch(false)}>
              取消
            </Button>
            <Button
              variant="danger"
              loading={purging}
              data-testid="purge-batch-confirm"
              onClick={confirmPurgeBatch}
            >
              确认永久删除
            </Button>
          </>
        }
      >
        <p className="text-[12.5px] leading-relaxed text-[var(--text-2)]">
          本次将清除 {selected.length} 条知识及其附件、分块与向量；操作完成后无法恢复。
        </p>
      </Dialog>
    </div>
  );
}

function CreateKnowledgeDialog({
  open,
  onClose,
  categories,
  tags,
}: {
  open: boolean;
  onClose: () => void;
  categories: { id: string; name: string }[];
  tags: { id: string; name: string }[];
}) {
  const router = useRouter();
  const { toast } = useToast();
  const [title, setTitle] = useState("");
  const [type, setType] = useState("note");
  const [content, setContent] = useState("");
  const [summary, setSummary] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const [tagInput, setTagInput] = useState("");
  const [preview, setPreview] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (open) {
      setTitle("");
      setType("note");
      setContent("");
      setSummary("");
      setCategoryId("");
      setTagInput("");
      setPreview(false);
      setError("");
    }
  }, [open]);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!title.trim()) {
      setError("请填写标题");
      return;
    }
    setLoading(true);
    setError("");
    try {
      const response = await apiFetch("/api/knowledge", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title,
          type,
          content,
          summary,
          categoryId: categoryId || null,
          tags: tagInput.split(/[,，、\s]+/).filter(Boolean),
        }),
      });
      const payload = (await response.json()) as { ok: boolean; error?: string; data?: { id: string } };
      if (!payload.ok) {
        setError(payload.error || "创建失败");
        return;
      }
      toast("知识已保存", "success");
      // 真实创建成功（服务端返回 ok）才通知桌宠
      emitBunnyEvent("knowledge-created", { id: payload.data?.id });
      onClose();
      if (payload.data?.id) router.push(`/knowledge/${payload.data.id}`);
      else router.refresh();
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
      title="新建知识"
      desc="九类知识统一存储，创建后可继续编辑、加标签与生成版本历史。"
      width="max-w-2xl"
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            取消
          </Button>
          <Button variant="primary" loading={loading} onClick={submit}>
            保存知识
          </Button>
        </>
      }
    >
      <form onSubmit={submit} className="space-y-3">
        {error ? (
          <p className="rounded-lg border border-[rgba(239,68,68,0.28)] bg-[rgba(239,68,68,0.07)] px-3 py-2 text-[12px] text-[#EF4444]">
            {error}
          </p>
        ) : null}
        <div>
          <label className="label" htmlFor="k-title">
            标题
          </label>
          <input
            id="k-title"
            className="field"
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            placeholder="例如：AI Agent 架构要点"
            maxLength={200}
            required
          />
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label className="label" htmlFor="k-type">
              知识类型
            </label>
            <select
              id="k-type"
              className="field"
              value={type}
              onChange={(event) => setType(event.target.value)}
            >
              {KNOWLEDGE_TYPES.map((item) => (
                <option key={item.value} value={item.value}>
                  {item.label}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="label" htmlFor="k-category">
              分类（可选）
            </label>
            <select
              id="k-category"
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
          <label className="label" htmlFor="k-tags">
            标签（逗号分隔，最多 8 个）
          </label>
          <input
            id="k-tags"
            className="field"
            value={tagInput}
            onChange={(event) => setTagInput(event.target.value)}
            placeholder="AI, 架构, 学习笔记"
            list="kg-tag-options"
          />
          <datalist id="kg-tag-options">
            {tags.map((tag) => (
              <option key={tag.id} value={tag.name} />
            ))}
          </datalist>
        </div>
        <div>
          <div className="mb-1.5 flex items-center justify-between">
            <label className="label mb-0" htmlFor="k-content">
              正文（支持 Markdown）
            </label>
            <button
              type="button"
              onClick={() => setPreview((value) => !value)}
              className="text-[11.5px] text-[#A5B4FC] hover:text-white"
            >
              {preview ? "返回编辑" : "预览"}
            </button>
          </div>
          {preview ? (
            <div
              className="markdown-body min-h-[160px] rounded-xl border border-[rgba(148,163,184,0.16)] bg-[#0E1521] px-3.5 py-3"
              dangerouslySetInnerHTML={{ __html: renderMarkdown(content || "*暂无内容*") }}
            />
          ) : (
            <textarea
              id="k-content"
              className="field min-h-[160px] resize-y font-mono text-[12.5px] leading-relaxed"
              value={content}
              onChange={(event) => setContent(event.target.value)}
              placeholder={"# 标题\n\n正文内容，支持 **粗体**、列表、代码块等。"}
            />
          )}
        </div>
        <div>
          <label className="label" htmlFor="k-summary">
            摘要（可选，用于列表与检索）
          </label>
          <input
            id="k-summary"
            className="field"
            value={summary}
            onChange={(event) => setSummary(event.target.value)}
            placeholder="一句话说明这条知识的价值"
            maxLength={500}
          />
        </div>
      </form>
    </Dialog>
  );
}
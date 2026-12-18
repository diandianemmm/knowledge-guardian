"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Badge, EmptyState } from "@/components/ui/feedback";
import { useToast } from "@/components/ui/toast";
import { cn, formatDateTime } from "@/lib/utils";
import {
  AlertCircle,
  ExternalLink,
  Filter,
  Link2,
  Pencil,
  Plus,
  Refresh,
  Search,
  Star,
  Trash2,
} from "@/components/icons";
import { apiFetch } from "@/lib/api-client";
import { emitBunnyEvent } from "@/components/bunny";

type Item = {
  id: string;
  url: string;
  title: string;
  description: string;
  domain: string;
  note: string;
  previewImage: string;
  isFavorite: boolean;
  fetchStatus: string;
  fetchError: string;
  createdAt: string;
  category: { id: string; name: string } | null;
};

export function LinksWorkspace({
  items,
  categories,
  total,
  favorites,
  initial,
}: {
  items: Item[];
  categories: { id: string; name: string }[];
  total: number;
  favorites: number;
  initial: { q: string; favorite: boolean };
}) {
  const router = useRouter();
  const params = useSearchParams();
  const { toast } = useToast();
  const [keyword, setKeyword] = useState(initial.q);
  const [addOpen, setAddOpen] = useState(params.get("new") === "1");
  const [editing, setEditing] = useState<Item | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<Item | null>(null);
  const [pending, setPending] = useState(false);

  useEffect(() => {
    if (params.get("new") === "1") setAddOpen(true);
  }, [params]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      if (keyword === initial.q) return;
      const next = new URLSearchParams(params.toString());
      next.delete("new");
      if (keyword) next.set("q", keyword);
      else next.delete("q");
      router.push(`/links?${next.toString()}`);
    }, 380);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [keyword]);

  async function toggleFavorite(item: Item) {
    setPending(true);
    try {
      const response = await apiFetch(`/api/links/${item.id}`, {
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
      const response = await apiFetch(`/api/links/${item.id}`, { method: "DELETE" });
      const payload = (await response.json()) as { ok: boolean; error?: string };
      if (!payload.ok) {
        toast(payload.error || "删除失败", "error");
        return;
      }
      toast("链接已删除", "success");
      setConfirmDelete(null);
      router.refresh();
    } finally {
      setPending(false);
    }
  }

  const [view, setView] = useState<"list" | "card">("list");

  return (
    <div className="space-y-4">
      <header className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-[21px] font-semibold tracking-tight text-[var(--text)]">链接收集</h1>
          <p className="mt-0.5 text-[12.5px] text-[var(--text-2)]">
            {total} 个链接 · {favorites} 个收藏{initial.q ? ` · 匹配「${initial.q}」` : ""}
          </p>
        </div>
        <Button variant="primary" onClick={() => setAddOpen(true)}>
          <Plus size={15} /> 保存链接
        </Button>
      </header>

      <div className="panel flex flex-wrap items-center gap-2 p-3">
        <div className="relative min-w-0 flex-1 sm:min-w-[240px]">
          <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--text-3)]" />
          <input
            value={keyword}
            onChange={(event) => setKeyword(event.target.value)}
            placeholder="搜索标题、描述、备注或网址"
            className="field h-9 pl-9"
            aria-label="搜索链接"
          />
        </div>
        <Button
          size="sm"
          variant={initial.favorite ? "primary" : "ghost"}
          onClick={() => {
            const next = new URLSearchParams(params.toString());
            next.delete("new");
            if (initial.favorite) next.delete("favorite");
            else next.set("favorite", "1");
            router.push(`/links?${next.toString()}`);
          }}
        >
          <Filter size={14} /> {initial.favorite ? "显示全部" : "只看收藏"}
        </Button>
        <div className="flex items-center rounded-lg border border-[rgba(148,163,184,0.16)] p-0.5">
          <button
            type="button"
            data-testid="links-view-list"
            onClick={() => setView("list")}
            aria-pressed={view === "list"}
            className={`rounded-md px-2 py-1 text-[11px] transition ${view === "list" ? "bg-[rgba(99,102,241,0.14)] text-[#C4B5FD]" : "text-[var(--text-2)] hover:text-white"}`}
          >
            列表
          </button>
          <button
            type="button"
            data-testid="links-view-card"
            onClick={() => setView("card")}
            aria-pressed={view === "card"}
            className={`rounded-md px-2 py-1 text-[11px] transition ${view === "card" ? "bg-[rgba(99,102,241,0.14)] text-[#C4B5FD]" : "text-[var(--text-2)] hover:text-white"}`}
          >
            卡片
          </button>
        </div>
      </div>

      {items.length === 0 ? (
        <div className="panel">
          <EmptyState
            icon={<Link2 size={18} />}
            title={initial.q ? "没有匹配的链接" : "还没有收藏链接"}
            desc={
              initial.q
                ? "换一个关键词再试试，或清空搜索条件。"
                : "粘贴一个公网网址，服务端会抓取标题与描述（内网地址会被拦截）。"
            }
            action={
              <Button variant="primary" onClick={() => setAddOpen(true)}>
                <Plus size={15} /> 保存第一个链接
              </Button>
            }
          />
        </div>
      ) : view === "list" ? (
        <div className="panel overflow-hidden">
          <div
            data-testid="links-list-header"
            className="hidden items-center gap-2.5 border-b border-[var(--border)] px-3.5 py-2 text-[10.5px] uppercase tracking-wide text-[var(--text-3)] md:flex"
          >
            <span className="h-6 w-6 shrink-0" />
            <span className="min-w-0 flex-1">标题</span>
            <span className="w-[96px] text-center">分类</span>
            <span className="w-[104px] text-right">更新时间</span>
            <span className="w-[112px] text-right">操作</span>
          </div>
          <div className="divide-y divide-[var(--border)]">
          {items.map((item) => (
            <div
              key={item.id}
              className="flex flex-wrap items-center gap-2.5 px-3.5 py-2.5 transition-colors hover:bg-[var(--card-hover)] md:flex-nowrap"
            >
              <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md border border-[rgba(148,163,184,0.16)] bg-[rgba(148,163,184,0.06)] text-[10px] font-medium text-[var(--text-2)]">
                {item.domain ? item.domain.slice(0, 1).toUpperCase() : "?"}
              </span>
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1">
                  <a
                    href={item.url}
                    target="_blank"
                    rel="noreferrer noopener"
                    className="min-w-0 flex-1 truncate text-[12.5px] font-medium text-[var(--text)] hover:text-white"
                  >
                    {item.title}
                  </a>
                  {item.isFavorite ? <Star size={12} className="shrink-0 fill-current text-[#F59E0B]" /> : null}
                </div>
                <p className="truncate text-[10.5px] text-[var(--text-3)]">
                  {item.fetchStatus === "failed" ? <span className="mr-1 text-[#FCD34D]">抓取失败 ·</span> : null}
                  {item.description || item.note || item.domain}
                </p>
              </div>
              {item.category ? (
                <span className="hidden shrink-0 rounded-[5px] bg-[rgba(148,163,184,0.1)] px-1.5 py-0.5 text-[10.5px] text-[var(--text-2)] md:inline-block md:w-[96px] md:truncate md:text-center">
                  {item.category.name}
                </span>
              ) : (
                <span className="hidden shrink-0 md:inline-block md:w-[96px]" />
              )}
              <span className="hidden shrink-0 text-right text-[10.5px] text-[var(--text-3)] md:inline-block md:w-[104px]">
                {formatDateTime(item.createdAt)}
              </span>
              <div className="flex shrink-0 items-center gap-0.5 md:w-[112px] md:justify-end">
                <a
                  href={item.url}
                  target="_blank"
                  rel="noreferrer noopener"
                  title="打开链接"
                  className="rounded-md p-1.5 text-[#A5B4FC] hover:bg-[rgba(99,102,241,0.1)]"
                >
                  <ExternalLink size={13} />
                </a>
                <button
                  type="button"
                  onClick={() => toggleFavorite(item)}
                  disabled={pending}
                  title="收藏"
                  className="rounded-md p-1.5 text-[var(--text-2)] hover:bg-[rgba(245,158,11,0.12)] hover:text-[#F59E0B]"
                >
                  <Star size={13} className={item.isFavorite ? "fill-current" : ""} />
                </button>
                <button
                  type="button"
                  onClick={() => setEditing(item)}
                  title="编辑" data-testid="links-edit"
                  className="rounded-md p-1.5 text-[var(--text-2)] hover:bg-[rgba(99,102,241,0.12)] hover:text-[#A5B4FC]"
                >
                  <Pencil size={13} />
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmDelete(item)}
                  title="删除" data-testid="links-delete"
                  className="rounded-md p-1.5 text-[var(--text-2)] hover:bg-[rgba(239,68,68,0.12)] hover:text-[#EF4444]"
                >
                  <Trash2 size={13} />
                </button>
              </div>
            </div>
          ))}
          </div>
        </div>
      ) : (
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {items.map((item) => (
            <article key={item.id} className="panel group flex flex-col p-4">
              <div className="flex items-start gap-2">
                <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-[rgba(148,163,184,0.16)] bg-[rgba(148,163,184,0.06)] text-[10.5px] font-medium text-[var(--text-2)]">
                  {item.domain ? item.domain.slice(0, 1).toUpperCase() : "?"}
                </span>
                <div className="min-w-0 flex-1">
                  <a
                    href={item.url}
                    target="_blank"
                    rel="noreferrer noopener"
                    className="line-clamp-2 text-[13.5px] font-medium leading-snug text-[var(--text)] hover:text-white"
                  >
                    {item.title}
                  </a>
                  <p className="mt-0.5 truncate text-[10.5px] text-[var(--text-3)]">{item.domain}</p>
                </div>
                {item.isFavorite ? <Star size={13} className="shrink-0 fill-current text-[#F59E0B]" /> : null}
              </div>

              <p className="mt-2 line-clamp-2 text-[11.5px] leading-relaxed text-[var(--text-2)]">
                {item.description || item.note || "（没有描述，可手动补充）"}
              </p>

              <div className="mt-2 flex flex-wrap items-center gap-1.5">
                {item.category ? <Badge tone="neutral">{item.category.name}</Badge> : null}
                {item.fetchStatus === "failed" ? (
                  <Badge tone="warning">
                    <AlertCircle size={10} /> 抓取失败
                  </Badge>
                ) : item.fetchStatus === "manual" ? (
                  <Badge tone="neutral">手动录入</Badge>
                ) : null}
                <span className="text-[10.5px] text-[var(--text-3)]">{formatDateTime(item.createdAt)}</span>
              </div>

              {item.fetchStatus === "failed" && item.fetchError ? (
                <p className="mt-1.5 line-clamp-2 rounded-lg border border-[rgba(245,158,11,0.2)] bg-[rgba(245,158,11,0.06)] px-2 py-1 text-[10.5px] text-[#F59E0B]">
                  {item.fetchError}
                </p>
              ) : null}

              <div className="mt-3 flex items-center gap-1 border-t border-[rgba(148,163,184,0.1)] pt-2.5 opacity-75 transition group-hover:opacity-100">
                <a
                  href={item.url}
                  target="_blank"
                  rel="noreferrer noopener"
                  className="inline-flex items-center gap-1 rounded-md px-1.5 py-1 text-[11px] text-[#A5B4FC] hover:bg-[rgba(99,102,241,0.1)]"
                >
                  <ExternalLink size={12} /> 打开
                </a>
                <button
                  type="button"
                  onClick={() => toggleFavorite(item)}
                  disabled={pending}
                  className="rounded-md p-1.5 text-[var(--text-2)] hover:bg-[rgba(245,158,11,0.12)] hover:text-[#F59E0B]"
                  title="收藏"
                >
                  <Star size={13} className={item.isFavorite ? "fill-current" : ""} />
                </button>
                <button
                  type="button"
                  onClick={() => setEditing(item)}
                  className="rounded-md p-1.5 text-[var(--text-2)] hover:bg-[rgba(99,102,241,0.12)] hover:text-[#A5B4FC]"
                  title="编辑" data-testid="links-edit"
                >
                  <Pencil size={13} />
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmDelete(item)}
                  className="ml-auto rounded-md p-1.5 text-[var(--text-2)] hover:bg-[rgba(239,68,68,0.12)] hover:text-[#EF4444]"
                  title="删除" data-testid="links-delete"
                >
                  <Trash2 size={13} />
                </button>
              </div>
            </article>
          ))}
        </div>
      )}

      <LinkFormDialog
        open={addOpen}
        onClose={() => {
          setAddOpen(false);
          if (params.get("new") === "1") {
            const next = new URLSearchParams(params.toString());
            next.delete("new");
            router.replace(`/links?${next.toString()}`);
          }
        }}
        categories={categories}
        onSaved={() => router.refresh()}
      />

      <LinkFormDialog
        open={Boolean(editing)}
        onClose={() => setEditing(null)}
        categories={categories}
        editing={editing}
        onSaved={() => router.refresh()}
      />

      <Dialog
        open={Boolean(confirmDelete)}
        onClose={() => setConfirmDelete(null)}
        title="删除这个链接？"
        desc="链接本身不会从网络上删除，只是从你的收藏中移除。"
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
        <p className="mt-1 break-all text-[11.5px] text-[var(--text-2)]">{confirmDelete?.url}</p>
      </Dialog>
    </div>
  );
}

function LinkFormDialog({
  open,
  onClose,
  categories,
  editing,
  onSaved,
}: {
  open: boolean;
  onClose: () => void;
  categories: { id: string; name: string }[];
  editing?: Item | null;
  onSaved: () => void;
}) {
  const { toast } = useToast();
  const [url, setUrl] = useState("");
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [note, setNote] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    if (!open) return;
    setError("");
    setMessage("");
    if (editing) {
      setUrl(editing.url);
      setTitle(editing.title);
      setDescription(editing.description);
      setNote(editing.note);
      setCategoryId(editing.category?.id ?? "");
    } else {
      setUrl("");
      setTitle("");
      setDescription("");
      setNote("");
      setCategoryId("");
    }
  }, [open, editing]);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setLoading(true);
    setError("");
    setMessage("");
    try {
      const isEdit = Boolean(editing);
      const response = await apiFetch(isEdit ? `/api/links/${editing!.id}` : "/api/links", {
        method: isEdit ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          url,
          title: title || undefined,
          description: description || undefined,
          note,
          categoryId: categoryId || null,
          autoFetch: !isEdit,
        }),
      });
      const payload = (await response.json()) as {
        ok: boolean;
        error?: string;
        data?: { fetchStatus?: string; fetchError?: string };
      };
      if (!payload.ok) {
        setError(payload.error || "保存失败");
        return;
      }
      if (payload.data?.fetchStatus === "failed") {
        setMessage(
          `${payload.data.fetchError || "自动抓取失败"}。请手动填写标题与描述后再保存一次。`,
        );
        setTitle((value) => value || url);
        // 真实抓取失败（服务端 fetchStatus=failed）才让桌宠安慰，网络异常走下面 catch
        emitBunnyEvent("error", { reason: payload.data.fetchError || "链接自动抓取失败" });
        return;
      }
      toast(isEdit ? "链接已更新" : "链接已保存", "success");
      onClose();
      onSaved();
    } catch {
      setError("网络异常，请稍后重试");
      emitBunnyEvent("error", { reason: "链接保存网络异常" });
    } finally {
      setLoading(false);
    }
  }

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={editing ? "编辑链接" : "保存链接"}
      desc={
        editing
          ? "修改标题、描述、备注或分类，URL 变更会做重复校验。"
          : "服务端会抓取网页标题与描述，抓取失败时可手动补充。"
      }
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            取消
          </Button>
          <Button variant="primary" loading={loading} onClick={submit}>
            {editing ? "保存修改" : "抓取并保存"}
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
        {message ? (
          <p className="rounded-lg border border-[rgba(245,158,11,0.28)] bg-[rgba(245,158,11,0.07)] px-3 py-2 text-[12px] text-[#F59E0B]">
            {message}
          </p>
        ) : null}
        <div>
          <label className="label" htmlFor="l-url">
            网址
          </label>
          <input
            id="l-url"
            className="field"
            value={url}
            onChange={(event) => setUrl(event.target.value)}
            placeholder="https://example.com/article"
            required
          />
        </div>
        <div>
          <label className="label" htmlFor="l-title">
            标题{editing ? "" : "（留空则自动抓取）"}
          </label>
          <input
            id="l-title"
            className="field"
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            placeholder="自动抓取的网页标题"
            maxLength={300}
          />
        </div>
        <div>
          <label className="label" htmlFor="l-desc">
            描述
          </label>
          <textarea
            id="l-desc"
            className="field min-h-[70px] resize-y"
            value={description}
            onChange={(event) => setDescription(event.target.value)}
            maxLength={1000}
          />
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label className="label" htmlFor="l-note">
              备注
            </label>
            <input
              id="l-note"
              className="field"
              value={note}
              onChange={(event) => setNote(event.target.value)}
              placeholder="为什么收藏它"
              maxLength={2000}
            />
          </div>
          <div>
            <label className="label" htmlFor="l-category">
              分类
            </label>
            <select
              id="l-category"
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
        {!editing ? (
          <p className="flex items-start gap-1.5 text-[11px] leading-relaxed text-[var(--text-3)]">
            <Refresh size={12} className="mt-0.5 shrink-0" />
            抓取在服务端完成，禁止访问 localhost、内网 IP 与内网域名，限制超时、体积与重定向次数。
          </p>
        ) : null}
      </form>
    </Dialog>
  );
}
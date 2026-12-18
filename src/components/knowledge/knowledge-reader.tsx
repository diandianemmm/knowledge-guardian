"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/feedback";
import { useToast } from "@/components/ui/toast";
import { emitBunnyEvent } from "@/components/bunny";
import { apiFetch } from "@/lib/api-client";
import { renderMarkdown } from "@/lib/markdown";
import { KNOWLEDGE_TYPE_LABEL } from "@/lib/constants";
import { cn, countWords, formatDateTime } from "@/lib/utils";
import { KnowledgeEditor } from "@/components/knowledge/knowledge-editor";
import {
  Archive,
  BookOpen,
  ChevronLeft,
  Download,
  FileText,
  Link2,
  Pencil,
  Refresh,
  Star,
  Trash2,
} from "@/components/icons";

type EditorKnowledge = React.ComponentProps<typeof KnowledgeEditor>["knowledge"];

type TocItem = { id: string; text: string; level: number };

export function KnowledgeReader({
  knowledge,
  tagItems,
  related,
  categories,
  models,
}: {
  knowledge: EditorKnowledge;
  tagItems: { id: string; name: string; color: string }[];
  related: { id: string; title: string }[];
  categories: { id: string; name: string }[];
  models: { id: string; name: string }[];
}) {
  const router = useRouter();
  const { toast } = useToast();
  const [editing, setEditing] = useState(false);
  const [pending, setPending] = useState<"" | "archive" | "delete" | "favorite">("");
  const [toc, setToc] = useState<TocItem[]>([]);
  const contentRef = useRef<HTMLDivElement>(null);

  const html = useMemo(() => renderMarkdown(knowledge.content || "（这篇知识还没有正文）"), [knowledge.content]);

  // 给正文标题分配稳定 id，并从真实标题生成目录（不是按字符猜出来的假目录）
  useEffect(() => {
    const root = contentRef.current;
    if (!root) return;
    const headings = Array.from(root.querySelectorAll<HTMLElement>("h1, h2, h3, h4"));
    const items: TocItem[] = headings.map((heading, index) => {
      const id = `kg-h-${index + 1}`;
      heading.id = id;
      return { id, text: heading.textContent ?? "", level: Number(heading.tagName.slice(1)) };
    });
    setToc(items);
  }, [html, editing]);

  async function patch(body: Record<string, unknown>, kind: "archive" | "favorite") {
    setPending(kind);
    try {
      const response = await apiFetch(`/api/knowledge/${knowledge.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const payload = (await response.json()) as { ok: boolean; error?: string };
      if (!payload.ok) {
        toast(payload.error || "操作失败", "error");
        return;
      }
      toast(kind === "archive" ? "归档状态已更新" : "收藏状态已更新", "success");
      // 真实收藏成功（PATCH 返回 ok 且目标为已收藏）才通知桌宠
      if (kind === "favorite" && body.isFavorite === true) emitBunnyEvent("knowledge-favorited", { id: knowledge.id });
      router.refresh();
    } catch {
      toast("网络异常，请稍后重试", "error");
    } finally {
      setPending("");
    }
  }

  async function remove() {
    if (!window.confirm("删除后进入回收站，可在回收站恢复。确定删除这篇知识？")) return;
    setPending("delete");
    try {
      const response = await apiFetch(`/api/knowledge/${knowledge.id}`, { method: "DELETE" });
      const payload = (await response.json()) as { ok: boolean; error?: string };
      if (!payload.ok) {
        toast(payload.error || "删除失败", "error");
        return;
      }
      toast("已移入回收站", "success");
      router.push("/knowledge");
    } catch {
      toast("网络异常，请稍后重试", "error");
    } finally {
      setPending("");
    }
  }

  if (editing) {
    return (
      <div className="space-y-3" data-testid="reader-editing">
        <div className="flex items-center justify-between rounded-[10px] border border-[var(--border)] bg-[var(--surface-1)] px-3 py-2">
          <span className="text-[12px] text-[var(--text-2)]">编辑模式 · 自动保存开启</span>
          <Button
            data-testid="reader-exit-edit"
            variant="ghost"
            size="sm"
            onClick={() => {
              setEditing(false);
              router.refresh();
            }}
          >
            <BookOpen size={14} /> 返回阅读
          </Button>
        </div>
        <KnowledgeEditor knowledge={knowledge} categories={categories} models={models} />
      </div>
    );
  }

  return (
    <div className="panel-lg panel overflow-hidden" data-testid="reader">
      <header className="border-b border-[var(--border)] px-4 py-3 sm:px-6">
        <div className="flex flex-wrap items-center gap-2">
          <Link
            href="/knowledge"
            className="inline-flex items-center gap-1 text-[11.5px] text-[var(--text-3)] transition hover:text-[var(--text)]"
          >
            <ChevronLeft size={13} /> 知识库
          </Link>
          <Badge tone="neutral">
            {knowledge.type === "custom" ? knowledge.customType || "自定义" : KNOWLEDGE_TYPE_LABEL[knowledge.type] ?? knowledge.type}
          </Badge>
          {knowledge.isArchived ? <Badge tone="warning">已归档</Badge> : null}
          <div className="ml-auto flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              data-testid="reader-favorite"
              onClick={() => patch({ isFavorite: !knowledge.isFavorite }, "favorite")}
              disabled={pending !== ""}
              aria-label={knowledge.isFavorite ? "取消收藏" : "收藏"}
              className={cn(
                "inline-flex h-8 items-center gap-1 rounded-[7px] border border-[var(--border)] px-2 text-[11.5px] transition hover:border-[var(--border-strong)]",
                knowledge.isFavorite ? "text-[#F59E0B]" : "text-[var(--text-2)]",
              )}
            >
              <Star size={13} className={knowledge.isFavorite ? "fill-current" : ""} />
              {knowledge.isFavorite ? "已收藏" : "收藏"}
            </button>
            <button
              type="button"
              data-testid="reader-edit"
              onClick={() => setEditing(true)}
              className="inline-flex h-8 items-center gap-1 rounded-[7px] border border-[var(--border)] px-2 text-[11.5px] text-[var(--text-2)] transition hover:border-[var(--border-strong)] hover:text-[var(--text)]"
            >
              <Pencil size={13} /> 编辑
            </button>
            <button
              type="button"
              data-testid="reader-archive"
              onClick={() => patch({ isArchived: !knowledge.isArchived }, "archive")}
              disabled={pending !== ""}
              className="inline-flex h-8 items-center gap-1 rounded-[7px] border border-[var(--border)] px-2 text-[11.5px] text-[var(--text-2)] transition hover:border-[var(--border-strong)] hover:text-[var(--text)]"
            >
              <Archive size={13} /> {knowledge.isArchived ? "取消归档" : "归档"}
            </button>
            <button
              type="button"
              data-testid="reader-delete"
              onClick={remove}
              disabled={pending !== ""}
              className="inline-flex h-8 items-center gap-1 rounded-[7px] border border-[rgba(239,68,68,0.32)] px-2 text-[11.5px] text-[var(--err)] transition hover:bg-[rgba(239,68,68,0.08)]"
            >
              <Trash2 size={13} /> 删除
            </button>
          </div>
        </div>

        <h1 className="mt-3 text-[24px] font-semibold leading-snug text-[var(--text)]" data-testid="reader-title">
          {knowledge.title}
        </h1>
        <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-[var(--text-3)]">
          <span>{countWords(knowledge.content || "")} 字</span>
          <span>更新于 {formatDateTime(knowledge.updatedAt)}</span>
          {knowledge.source ? (
            <span className="inline-flex items-center gap-1">
              <Link2 size={11} />
              {knowledge.sourceUrl ? (
                <a href={knowledge.sourceUrl} target="_blank" rel="noopener noreferrer nofollow" className="underline-offset-2 hover:underline">
                  {knowledge.source}
                </a>
              ) : (
                knowledge.source
              )}
            </span>
          ) : null}
          {tagItems.length > 0 ? (
            <span className="flex flex-wrap items-center gap-1">
              {tagItems.map((tag) => (
                <a
                  key={tag.id}
                  href={`/knowledge?tagId=${tag.id}`}
                  className="rounded-[5px] px-1.5 py-0.5 text-[10.5px]"
                  style={{ backgroundColor: `${tag.color}1f`, color: tag.color }}
                >
                  {tag.name}
                </a>
              ))}
            </span>
          ) : null}
        </div>
      </header>

      <div className="grid gap-6 px-4 py-5 sm:px-6 lg:grid-cols-[minmax(0,1fr)_208px] lg:px-8">
        <article className="min-w-0">
          <div
            ref={contentRef}
            data-testid="reader-content"
            className="md-body mx-auto w-full max-w-[720px]"
            style={{ fontSize: "15px", lineHeight: 1.75 }}
            dangerouslySetInnerHTML={{ __html: html }}
          />

          {knowledge.files.length > 0 ? (
            <section className="mx-auto mt-8 w-full max-w-[720px]" data-testid="reader-attachments">
              <h2 className="text-[13px] font-semibold text-[var(--text)]">附件（{knowledge.files.length}）</h2>
              <div className="mt-2 space-y-1.5">
                {knowledge.files.map((file) => (
                  <a
                    key={file.id}
                    href={`/api/files/${file.id}`}
                    className="flex items-center gap-2 rounded-[8px] border border-[var(--border)] bg-[var(--surface-2)] px-2.5 py-1.5 text-[11.5px] text-[var(--text-2)] transition hover:border-[var(--border-strong)] hover:text-[var(--text)]"
                  >
                    <FileText size={13} className="shrink-0" />
                    <span className="min-w-0 flex-1 truncate">{file.filename}</span>
                    <span className="shrink-0 text-[10.5px] text-[var(--text-3)]">{(file.size / 1024).toFixed(0)} KB</span>
                    <Download size={12} className="shrink-0" />
                  </a>
                ))}
              </div>
            </section>
          ) : null}

          {related.length > 0 ? (
            <section className="mx-auto mt-8 w-full max-w-[720px]" data-testid="reader-related">
              <h2 className="text-[13px] font-semibold text-[var(--text)]">关联知识（{related.length}）</h2>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {related.map((item) => (
                  <Link
                    key={item.id}
                    href={`/knowledge/${item.id}`}
                    className="max-w-full truncate rounded-[7px] border border-[var(--border)] bg-[var(--surface-2)] px-2 py-1 text-[11.5px] text-[#a5b4fc] transition hover:border-[var(--border-strong)] hover:text-[var(--text)]"
                  >
                    {item.title}
                  </Link>
                ))}
              </div>
            </section>
          ) : null}
        </article>

        <aside data-testid="reader-toc" className="hidden lg:block" aria-label="目录">
          <div className="sticky top-20">
            <p className="text-[10.5px] uppercase tracking-[0.14em] text-[var(--text-3)]">目录</p>
            {toc.length === 0 ? (
              <p className="mt-2 text-[11px] leading-relaxed text-[var(--text-3)]">正文没有标题，暂无可跳转目录。</p>
            ) : (
              <nav className="mt-2 space-y-0.5 border-l border-[var(--border)]">
                {toc.map((item) => (
                  <a
                    key={item.id}
                    data-testid="reader-toc-item"
                    href={`#${item.id}`}
                    onClick={(event) => {
                      event.preventDefault();
                      document.getElementById(item.id)?.scrollIntoView({ behavior: "smooth", block: "start" });
                      window.history.replaceState(null, "", `#${item.id}`);
                    }}
                    className={cn(
                      "block truncate border-l-2 border-transparent py-1 pl-2.5 text-[11.5px] text-[var(--text-3)] transition hover:border-[var(--accent)] hover:text-[var(--text)]",
                      item.level >= 3 && "pl-5",
                    )}
                    title={item.text}
                  >
                    {item.text}
                  </a>
                ))}
              </nav>
            )}
            <p className="mt-4 flex items-center gap-1 text-[10px] text-[var(--text-3)]">
              <Refresh size={10} /> 正文按 Markdown 渲染
            </p>
          </div>
        </aside>
      </div>
    </div>
  );
}
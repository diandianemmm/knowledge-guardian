"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/feedback";
import { Dialog } from "@/components/ui/dialog";
import { useToast } from "@/components/ui/toast";
import { emitBunnyEvent } from "@/components/bunny";
import { KNOWLEDGE_TYPES, KNOWLEDGE_TYPE_LABEL } from "@/lib/constants";
import { renderMarkdown } from "@/lib/markdown";
import { cn, formatDateTime, formatBytes } from "@/lib/utils";
import { apiFetch } from "@/lib/api-client";
import { diffLines } from "@/lib/text-diff";

const EXTRACT_MIMES = new Set([
  "application/pdf",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  "text/plain",
  "text/markdown",
]);
import {
  ArrowLeft,
  Archive,
  Check,
  Clock,
  Download,
  FileText,
  Sparkles,
  Star,
  Tag,
  Trash2,
  Upload,
  Wand,
} from "@/components/icons";

type AiKind = "summary" | "keywords" | "outline" | "translate" | "suggest-tags";

type Knowledge = {
  id: string;
  title: string;
  type: string;
  customType: string;
  content: string;
  summary: string;
  source: string;
  sourceUrl: string;
  categoryId: string | null;
  isFavorite: boolean;
  isArchived: boolean;
  deletedAt: string | null;
  updatedAt: string;
  createdAt: string;
  tags: string[];
  versions: {
    id: string;
    version: number;
    title: string;
    length: number;
    content: string;
    changeNote: string;
    createdAt: string;
  }[];
  files: { id: string; filename: string; mimeType: string; size: number }[];
};

type SaveState = "saved" | "dirty" | "saving" | "error";

export function KnowledgeEditor({
  knowledge,
  categories,
  models,
}: {
  knowledge: Knowledge;
  categories: { id: string; name: string }[];
  models: { id: string; name: string }[];
}) {
  const router = useRouter();
  const { toast } = useToast();
  const [title, setTitle] = useState(knowledge.title);
  const [content, setContent] = useState(knowledge.content);
  const [summary, setSummary] = useState(knowledge.summary);
  const [type, setType] = useState(knowledge.type);
  const [customType, setCustomType] = useState(knowledge.customType);
  const [categoryId, setCategoryId] = useState(knowledge.categoryId ?? "");
  const [tagInput, setTagInput] = useState(knowledge.tags.join(", "));
  const [tab, setTab] = useState<"edit" | "preview" | "versions">("edit");
  const [saveState, setSaveState] = useState<SaveState>("saved");
  const [error, setError] = useState("");
  const [aiLoading, setAiLoading] = useState<"" | AiKind>("");
  const [aiProposal, setAiProposal] = useState<{
    kind: "summary" | "keywords" | "outline" | "translate";
    value: string;
  } | null>(null);
  const [translateDirection, setTranslateDirection] = useState<"zh" | "en" | "">("");
  const [tagSuggestions, setTagSuggestions] = useState<
    { name: string; exists: boolean; checked: boolean }[] | null
  >(null);
  const [diffTarget, setDiffTarget] = useState<{
    version: number;
    title: string;
    content: string;
    changeNote: string;
  } | null>(null);
  const [restoring, setRestoring] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
const [uploading, setUploading] = useState(false);
  const [extracting, setExtracting] = useState("");
  const [files, setFiles] = useState(knowledge.files);
  const timerRef = useRef<number | null>(null);
  const lastSavedRef = useRef({ title: knowledge.title, content: knowledge.content });

  const save = useCallback(
    async (payload: Record<string, unknown>) => {
      setSaveState("saving");
      setError("");
      try {
        const response = await apiFetch(`/api/knowledge/${knowledge.id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        });
        const result = (await response.json()) as { ok: boolean; error?: string };
        if (!result.ok) {
          setSaveState("error");
          setError(result.error || "保存失败");
          return false;
        }
        setSaveState("saved");
        lastSavedRef.current = {
          title: (payload.title as string) ?? lastSavedRef.current.title,
          content: (payload.content as string) ?? lastSavedRef.current.content,
        };
        router.refresh();
        return true;
      } catch {
        setSaveState("error");
        setError("网络异常，保存未完成");
        return false;
      }
    },
    [knowledge.id, router],
  );

  useEffect(() => {
    if (knowledge.deletedAt) return;
    const changed = title !== lastSavedRef.current.title || content !== lastSavedRef.current.content;
    if (!changed) {
      setSaveState((state) => (state === "dirty" ? "saved" : state));
      return;
    }
    setSaveState("dirty");
    if (timerRef.current) window.clearTimeout(timerRef.current);
    timerRef.current = window.setTimeout(() => {
      save({ title, content });
    }, 1200);
    return () => {
      if (timerRef.current) window.clearTimeout(timerRef.current);
    };
  }, [title, content, save, knowledge.deletedAt]);

  async function saveAll() {
    const ok = await save({
      title,
      content,
      summary,
      type,
      customType,
      categoryId: categoryId || null,
      tags: tagInput.split(/[,，、\s]+/).filter(Boolean),
      changeNote: "手动保存",
    });
    if (ok) toast("已保存", "success");
  }

  async function toggle(field: "isFavorite" | "isArchived") {
    const value = field === "isFavorite" ? !knowledge.isFavorite : !knowledge.isArchived;
    const ok = await save({ [field]: value });
    if (ok) {
      toast(field === "isFavorite" ? (value ? "已收藏" : "已取消收藏") : value ? "已归档" : "已取消归档", "success");
      // 只在真实收藏成功时通知桌宠；取消收藏不触发，避免负向噪音
      if (field === "isFavorite" && value) emitBunnyEvent("knowledge-favorited", { id: knowledge.id });
    }
  }

  async function runAi(kind: AiKind) {
    if (models.length === 0) {
      toast("尚未连接可用的 AI 模型，请先到「AI 知识引擎」配置并测试连接", "error");
      return;
    }
    setAiLoading(kind);
    try {
      const response = await apiFetch("/api/ai/enrich", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ knowledgeId: knowledge.id, action: kind }),
      });
      const payload = (await response.json()) as {
        ok: boolean;
        error?: string;
        data?: {
          summary?: string;
          keywords?: string[];
          outline?: string;
          translation?: string;
          direction?: "zh" | "en";
          suggestions?: { name: string; exists: boolean }[];
        };
      };
      if (!payload.ok) {
        toast(payload.error || "AI 整理失败", "error");
        return;
      }
      const data = payload.data;
      if (kind === "summary" && data?.summary) {
        setAiProposal({ kind: "summary", value: data.summary });
      } else if (kind === "keywords" && data?.keywords) {
        setAiProposal({ kind: "keywords", value: data.keywords.join(", ") });
      } else if (kind === "outline" && data?.outline) {
        setAiProposal({ kind: "outline", value: data.outline });
      } else if (kind === "translate" && data?.translation) {
        setTranslateDirection(data.direction ?? "");
        setAiProposal({ kind: "translate", value: data.translation });
      } else if (kind === "suggest-tags" && data?.suggestions) {
        if (data.suggestions.length === 0) {
          toast("模型没有给出可用标签建议，可稍后重试", "error");
          return;
        }
        setTagSuggestions(data.suggestions.map((item) => ({ ...item, checked: !item.exists })));
      }
    } catch {
      toast("AI 请求失败，请检查模型服务状态", "error");
    } finally {
      setAiLoading("");
    }
  }

  function adoptTagSuggestions() {
    const picked = (tagSuggestions ?? []).filter((item) => item.checked && !item.exists).map((item) => item.name);
    if (picked.length === 0) {
      toast("请先勾选要采纳的标签", "error");
      return;
    }
    const merged = Array.from(
      new Set([...tagInput.split(/[,，、\s]+/).filter(Boolean), ...picked]),
    ).slice(0, 8);
    setTagInput(merged.join(", "));
    void save({ tags: merged }).then((ok) => {
      if (ok) toast(`已添加 ${picked.length} 个标签`, "success");
    });
    setTagSuggestions(null);
  }

  async function restoreVersion(version: number) {
    setRestoring(true);
    try {
      const response = await apiFetch(`/api/knowledge/${knowledge.id}/versions/${version}/restore`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
      });
      const payload = (await response.json()) as {
        ok: boolean;
        error?: string;
        data?: { version?: number; restoredFrom?: number };
      };
      if (!payload.ok) {
        toast(payload.error || "版本恢复失败", "error");
        return;
      }
      toast(`已回滚到 v${payload.data?.restoredFrom ?? version}（生成新版本 v${payload.data?.version ?? "?"}）`, "success");
      setDiffTarget(null);
      router.refresh();
    } catch {
      toast("网络异常，恢复未完成", "error");
    } finally {
      setRestoring(false);
    }
  }

  async function extractFile(fileId: string) {
    setExtracting(fileId);
    try {
      const response = await apiFetch(`/api/files/${fileId}/extract`, { method: "POST" });
      const payload = (await response.json()) as {
        ok: boolean;
        error?: string;
        data?: { status: string; chars?: number; chunks?: number; message?: string };
      };
      if (!payload.ok) {
        toast(payload.error || "文本提取失败", "error");
        return;
      }
      if (payload.data?.status === "skipped") {
        toast(payload.data.message || "未提取到文本（可能是扫描件）", "error");
        return;
      }
      toast(
        `已抽取 ${payload.data?.chars ?? 0} 字，分块 ${payload.data?.chunks ?? 0} 个，生成「附件文本」知识`,
        "success",
      );
      router.refresh();
    } catch {
      toast("文本提取请求失败，请重试", "error");
    } finally {
      setExtracting("");
    }
  }

  async function uploadFile(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;
    setUploading(true);
    try {
      const form = new FormData();
      form.append("file", file);
      form.append("knowledgeId", knowledge.id);
      const response = await apiFetch("/api/files", { method: "POST", body: form });
      const payload = (await response.json()) as {
        ok: boolean;
        error?: string;
        data?: { id: string; filename: string; mimeType: string; size: number };
      };
      if (!payload.ok || !payload.data) {
        toast(payload.error || "上传失败", "error");
        return;
      }
      setFiles((prev) => [...prev, payload.data!]);
      toast("文件已上传并关联到该知识", "success");
    } catch {
      toast("上传失败，请重试", "error");
    } finally {
      setUploading(false);
      event.target.value = "";
    }
  }

  async function remove() {
    const response = await apiFetch(`/api/knowledge/${knowledge.id}`, { method: "DELETE" });
    const payload = (await response.json()) as { ok: boolean; error?: string };
    if (!payload.ok) {
      toast(payload.error || "删除失败", "error");
      return;
    }
    toast("已移入回收站", "success");
    router.push("/knowledge");
  }

  const stateLabel: Record<SaveState, string> = {
    saved: "已保存",
    dirty: "有未保存修改",
    saving: "保存中…",
    error: "保存失败",
  };

  const proposalTitle = aiProposal
    ? {
        summary: "AI 生成的摘要",
        keywords: "AI 提取的关键词",
        outline: "AI 生成的大纲",
        translate: "AI 翻译结果",
      }[aiProposal.kind]
    : "";
  const proposalDesc =
    aiProposal?.kind === "outline"
      ? "大纲由模型一次性生成（非流式），确认后插入正文顶部；插入前请核对是否与正文一致。"
      : aiProposal?.kind === "translate"
        ? `翻译由模型一次性生成（非流式）${translateDirection ? `（${translateDirection === "en" ? "中译英" : "英译中"}）` : ""}，确认后替换正文并生成新版本，可在版本历史中找回旧版本。`
        : "AI 结果不会自动写入，只有你确认后才会保存到这条知识。";

  return (
    <div className="space-y-4">
      <header className="flex flex-wrap items-center gap-2">
        <Link
          href="/knowledge"
          className="inline-flex items-center gap-1.5 rounded-lg px-2 py-1.5 text-[12.5px] text-[#9BAEC7] transition hover:bg-[rgba(148,163,184,0.08)] hover:text-white"
        >
          <ArrowLeft size={15} /> 知识库
        </Link>
        <span className="text-[11.5px] text-[var(--text-3)]">
          {KNOWLEDGE_TYPE_LABEL[type] ?? type} · 创建于 {formatDateTime(knowledge.createdAt)}
        </span>
        <div className="ml-auto flex items-center gap-1.5">
          <span
            className={cn(
              "flex items-center gap-1 text-[11.5px]",
              saveState === "saved" && "text-[#86EFAC]",
              saveState === "dirty" && "text-[#F59E0B]",
              saveState === "saving" && "text-[#A5B4FC]",
              saveState === "error" && "text-[#EF4444]",
            )}
          >
            {saveState === "saved" ? <Check size={12} /> : <Clock size={12} />}
            {stateLabel[saveState]}
          </span>
          <Button size="sm" variant="ghost" onClick={() => toggle("isFavorite")}>
            <Star size={14} className={knowledge.isFavorite ? "fill-current text-[#F59E0B]" : ""} />
            {knowledge.isFavorite ? "已收藏" : "收藏"}
          </Button>
          <Button size="sm" variant="ghost" onClick={() => toggle("isArchived")}>
            <Archive size={14} /> {knowledge.isArchived ? "取消归档" : "归档"}
          </Button>
          <Button size="sm" variant="danger" onClick={() => setConfirmDelete(true)}>
            <Trash2 size={14} /> 删除
          </Button>
          <Button size="sm" variant="primary" onClick={saveAll}>
            保存
          </Button>
        </div>
      </header>

      {knowledge.deletedAt ? (
        <div className="rounded-xl border border-[rgba(245,158,11,0.3)] bg-[rgba(245,158,11,0.08)] px-3 py-2 text-[12px] text-[#F59E0B]">
          这条知识在回收站中，只读查看；可在知识库列表的回收站里恢复。
        </div>
      ) : null}

      {error ? (
        <div className="rounded-xl border border-[rgba(239,68,68,0.28)] bg-[rgba(239,68,68,0.07)] px-3 py-2 text-[12px] text-[#EF4444]">
          {error}
        </div>
      ) : null}

      <div className="grid gap-4 xl:grid-cols-[1fr_320px]">
        <div className="panel overflow-hidden">
          <div className="border-b border-[rgba(148,163,184,0.1)] p-4">
            <input
              value={title}
              onChange={(event) => setTitle(event.target.value)}
              className="w-full bg-transparent text-[19px] font-semibold tracking-tight text-[var(--text)] outline-none placeholder:text-[var(--text-3)]"
              placeholder="知识标题"
              maxLength={200}
              aria-label="知识标题"
            />
            <div className="mt-2 flex flex-wrap items-center gap-1.5">
              <select
                value={type}
                onChange={(event) => setType(event.target.value)}
                className="rounded-md border border-[rgba(148,163,184,0.18)] bg-[#0E1521] px-2 py-1 text-[11.5px] text-[var(--text-2)] outline-none"
                aria-label="知识类型"
              >
                {KNOWLEDGE_TYPES.map((item) => (
                  <option key={item.value} value={item.value}>
                    {item.label}
                  </option>
                ))}
              </select>
              {type === "custom" ? (
                <input
                  value={customType}
                  onChange={(event) => setCustomType(event.target.value)}
                  placeholder="自定义类型名称"
                  className="rounded-md border border-[rgba(148,163,184,0.18)] bg-[#0E1521] px-2 py-1 text-[11.5px] text-[var(--text-2)] outline-none"
                  maxLength={40}
                />
              ) : null}
              <select
                value={categoryId}
                onChange={(event) => setCategoryId(event.target.value)}
                className="rounded-md border border-[rgba(148,163,184,0.18)] bg-[#0E1521] px-2 py-1 text-[11.5px] text-[var(--text-2)] outline-none"
                aria-label="分类"
              >
                <option value="">不归属分类</option>
                {categories.map((category) => (
                  <option key={category.id} value={category.id}>
                    {category.name}
                  </option>
                ))}
              </select>
              <input
                value={tagInput}
                onChange={(event) => setTagInput(event.target.value)}
                placeholder="标签，逗号分隔"
                className="min-w-[140px] flex-1 rounded-md border border-[rgba(148,163,184,0.18)] bg-[#0E1521] px-2 py-1 text-[11.5px] text-[var(--text-2)] outline-none"
                aria-label="标签"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1 border-b border-[rgba(148,163,184,0.1)] px-2 py-1.5">
            {(
              [
                ["edit", "编辑"],
                ["preview", "预览"],
                ["versions", `版本历史（${knowledge.versions.length}）`],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setTab(key)}
                className={cn(
                  "rounded-lg px-2.5 py-1 text-[12px] transition",
                  tab === key
                    ? "bg-[rgba(99,102,241,0.12)] text-[#C4B5FD]"
                    : "text-[var(--text-2)] hover:bg-[rgba(148,163,184,0.06)] hover:text-white",
                )}
              >
                {label}
              </button>
            ))}
            <div className="ml-auto flex flex-wrap items-center gap-1.5 pr-1">
              <Button size="sm" variant="ghost" loading={aiLoading === "summary"} onClick={() => runAi("summary")}>
                <Sparkles size={13} /> 生成摘要
              </Button>
              <Button size="sm" variant="ghost" loading={aiLoading === "keywords"} onClick={() => runAi("keywords")}>
                <Wand size={13} /> 提取关键词
              </Button>
              <Button size="sm" variant="ghost" loading={aiLoading === "outline"} onClick={() => runAi("outline")}>
                AI 大纲
              </Button>
              <Button size="sm" variant="ghost" loading={aiLoading === "translate"} onClick={() => runAi("translate")}>
                翻译
              </Button>
              <Button size="sm" variant="ghost" loading={aiLoading === "suggest-tags"} onClick={() => runAi("suggest-tags")}>
                <Tag size={13} /> 标签建议
              </Button>
            </div>
          </div>

          {tab === "edit" ? (
            <textarea
              value={content}
              onChange={(event) => setContent(event.target.value)}
              disabled={Boolean(knowledge.deletedAt)}
              className="min-h-[420px] w-full resize-y bg-[#0A0F19] px-4 py-4 font-mono text-[13px] leading-[1.8] text-[#CBD5E1] outline-none placeholder:text-[var(--text-3)] disabled:opacity-60"
              placeholder="开始写作，支持 Markdown 语法：标题、列表、引用、代码块、链接…"
              aria-label="知识正文"
            />
          ) : tab === "preview" ? (
            <div
              className="markdown-body min-h-[420px] px-4 py-4"
              dangerouslySetInnerHTML={{ __html: renderMarkdown(content || "*暂无内容*") }}
            />
          ) : (
            <div className="min-h-[420px] space-y-2 p-4">
              {knowledge.versions.length === 0 ? (
                <p className="py-10 text-center text-[12.5px] text-[var(--text-3)]">还没有版本记录</p>
              ) : (
                knowledge.versions.map((version) => (
                  <div
                    key={version.id}
                    className="flex items-center gap-2 rounded-lg border border-[var(--border)] px-3 py-2"
                  >
                    <Badge tone="ice">v{version.version}</Badge>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[12.5px] text-[var(--text)]">{version.title}</p>
                      <p className="text-[10.5px] text-[var(--text-3)]">
                        {version.changeNote} · {formatDateTime(version.createdAt)} · {version.length} 字符
                      </p>
                    </div>
                    <Button
                      size="sm"
                      variant="ghost"
                      data-testid="version-diff"
                      onClick={() =>
                        setDiffTarget({
                          version: version.version,
                          title: version.title,
                          content: version.content,
                          changeNote: version.changeNote,
                        })
                      }
                    >
                      对比 / 恢复
                    </Button>
                  </div>
                ))
              )}
            </div>
          )}
        </div>

        <aside className="space-y-3">
          <div className="panel p-4">
            <h2 className="text-[13px] font-semibold text-[var(--text)]">摘要</h2>
            <textarea
              value={summary}
              onChange={(event) => setSummary(event.target.value)}
              placeholder="为这条知识写一句摘要，AI 结果需你确认后才保存"
              className="field mt-2 min-h-[80px] resize-y text-[12.5px]"
              maxLength={500}
              disabled={Boolean(knowledge.deletedAt)}
            />
            <Button size="sm" variant="secondary" className="mt-2 w-full" onClick={saveAll}>
              保存摘要与属性
            </Button>
          </div>

          <div className="panel p-4">
            <h2 className="flex items-center gap-1.5 text-[13px] font-semibold text-[var(--text)]">
              <Upload size={14} /> 附件
            </h2>
            <p className="mt-1 text-[11px] leading-relaxed text-[var(--text-2)]">
              支持 PDF / 图片 / MD / TXT / DOCX / XLSX / PPTX，单文件上限 10MB。
            </p>
            <label className="mt-2 flex cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-dashed border-[rgba(148,163,184,0.24)] px-3 py-2 text-[12px] text-[var(--text-2)] transition hover:border-[rgba(99,102,241,0.4)] hover:text-white">
              <Upload size={14} />
              {uploading ? "上传中…" : "选择文件上传"}
              <input
                type="file"
                className="hidden"
                onChange={uploadFile}
                accept=".pdf,.png,.jpg,.jpeg,.webp,.md,.txt,.docx,.xlsx,.pptx"
                disabled={uploading}
              />
            </label>
            <div className="mt-2 space-y-1.5">
              {files.length === 0 ? (
                <p className="text-[11px] text-[var(--text-3)]">暂无附件</p>
              ) : (
files.map((file) => (
                  <div key={file.id} className="flex items-center gap-1.5">
                    <a
                      href={`/api/files/${file.id}`}
                      target="_blank"
                      rel="noreferrer"
                      className="flex min-w-0 flex-1 items-center gap-1.5 rounded-lg border border-[var(--border)] px-2 py-1.5 text-[11.5px] text-[var(--text-2)] transition hover:border-[rgba(99,102,241,0.3)]"
                    >
                      <FileText size={13} className="shrink-0" />
                      <span className="min-w-0 flex-1 truncate">{file.filename}</span>
                      <span className="shrink-0 text-[10px] text-[var(--text-3)]">{formatBytes(file.size)}</span>
                      <Download size={12} className="shrink-0" />
                    </a>
                    {EXTRACT_MIMES.has(file.mimeType) ? (
                      <button
                        type="button"
                        onClick={() => extractFile(file.id)}
                        disabled={extracting === file.id}
                        className="shrink-0 rounded-md border border-[rgba(99,102,241,0.3)] px-1.5 py-1 text-[10.5px] text-[#A5B4FC] transition hover:bg-[rgba(99,102,241,0.1)] disabled:opacity-60"
                      >
                        {extracting === file.id ? "抽取中…" : "提取文本"}
                      </button>
                    ) : null}
                  </div>
                ))
              )}
            </div>
          </div>

          <div className="panel p-4 text-[11.5px] leading-relaxed text-[var(--text-2)]">
            <p className="text-[12.5px] font-medium text-[#CBD5E1]">版本历史说明</p>
            <p className="mt-1">
              每次保存标题或正文变化都会生成新版本，只记录已保存的内容，不记录输入过程中的草稿。
            </p>
          </div>
        </aside>
      </div>

      <Dialog
        open={Boolean(aiProposal)}
        onClose={() => setAiProposal(null)}
        title={proposalTitle}
        desc={proposalDesc}
        width={aiProposal?.kind === "outline" || aiProposal?.kind === "translate" ? "max-w-2xl" : "max-w-lg"}
        footer={
          <>
            <Button variant="ghost" onClick={() => setAiProposal(null)}>
              放弃
            </Button>
            <Button
              variant="primary"
              onClick={async () => {
                if (!aiProposal) return;
                if (aiProposal.kind === "summary") {
                  setSummary(aiProposal.value);
                  const ok = await save({ summary: aiProposal.value });
                  if (ok) toast("摘要已保存", "success");
                } else if (aiProposal.kind === "keywords") {
                  const merged = Array.from(
                    new Set([
                      ...tagInput.split(/[,，、\s]+/).filter(Boolean),
                      ...aiProposal.value.split(/[,，、\s]+/).filter(Boolean),
                    ]),
                  ).slice(0, 8);
                  setTagInput(merged.join(", "));
                  const ok = await save({ tags: merged });
                  if (ok) toast("关键词已作为标签保存", "success");
                } else if (aiProposal.kind === "outline") {
                  const next = `## 大纲\n\n${aiProposal.value}\n\n${content}`;
                  setContent(next);
                  const ok = await save({ content: next, changeNote: "AI 插入大纲" });
                  if (ok) toast("大纲已插入正文顶部", "success");
                } else if (aiProposal.kind === "translate") {
                  setContent(aiProposal.value);
                  const ok = await save({ content: aiProposal.value, changeNote: "AI 翻译替换" });
                  if (ok) toast("正文已替换为翻译结果", "success");
                }
                setAiProposal(null);
              }}
            >
              {aiProposal?.kind === "outline"
                ? "插入正文顶部"
                : aiProposal?.kind === "translate"
                  ? "替换正文"
                  : "采纳并保存"}
            </Button>
          </>
        }
      >
        {aiProposal?.kind === "outline" || aiProposal?.kind === "translate" ? (
          <div className="max-h-[46vh] overflow-auto rounded-lg border border-[var(--border)] bg-[#0A0F19] p-3">
            <div
              className="markdown-body"
              dangerouslySetInnerHTML={{ __html: renderMarkdown(aiProposal.value) }}
            />
          </div>
        ) : (
          <p className="whitespace-pre-wrap text-[13px] leading-relaxed text-[var(--text)]">{aiProposal?.value}</p>
        )}
      </Dialog>

      <Dialog
        open={Boolean(tagSuggestions)}
        onClose={() => setTagSuggestions(null)}
        title="AI 推荐的标签"
        desc="逐条勾选你要采纳的标签；未勾选或已在使用的标签不会被添加。"
        footer={
          <>
            <Button variant="ghost" onClick={() => setTagSuggestions(null)}>
              放弃
            </Button>
            <Button
              variant="primary"
              disabled={!(tagSuggestions ?? []).some((item) => item.checked && !item.exists)}
              onClick={adoptTagSuggestions}
            >
              添加所选标签
            </Button>
          </>
        }
      >
        <div className="space-y-1.5">
          {(tagSuggestions ?? []).map((item, index) => (
            <label
              key={item.name}
              className={cn(
                "flex items-center gap-2 rounded-lg border border-[var(--border)] px-2.5 py-2 text-[12.5px]",
                item.exists && "opacity-60",
              )}
            >
              <input
                type="checkbox"
                className="h-3.5 w-3.5 accent-[var(--accent)]"
                checked={item.checked}
                disabled={item.exists}
                onChange={() =>
                  setTagSuggestions((prev) =>
                    prev ? prev.map((entry, position) => (position === index ? { ...entry, checked: !entry.checked } : entry)) : prev,
                  )
                }
              />
              <span className="flex-1 text-[var(--text)]">{item.name}</span>
              {item.exists ? <span className="text-[11px] text-[var(--text-3)]">已在用</span> : null}
            </label>
          ))}
        </div>
      </Dialog>

      <Dialog
        open={Boolean(diffTarget)}
        onClose={() => setDiffTarget(null)}
        title={`版本对比 · v${diffTarget?.version ?? ""} → 当前`}
        desc="绿色为恢复后会出现的行，红色为恢复后会消失的行；恢复会生成一个新版本，历史版本不会被覆盖。"
        width="max-w-3xl"
        footer={
          <>
            <Button variant="ghost" onClick={() => setDiffTarget(null)}>
              取消
            </Button>
            <Button
              variant="primary"
              loading={restoring}
              data-testid="version-restore"
              onClick={() => diffTarget && restoreVersion(diffTarget.version)}
            >
              恢复到此版本
            </Button>
          </>
        }
      >
        <div className="max-h-[46vh] overflow-auto rounded-lg border border-[var(--border)] bg-[var(--bg)] p-2 font-mono text-[11.5px] leading-relaxed">
          {diffTarget ? (
            diffLines(content, diffTarget.content).map((line, index) => (
              <div
                key={index}
                className={cn(
                  "whitespace-pre-wrap px-1",
                  line.type === "add" && "bg-[rgba(34,197,94,0.12)] text-[var(--ok)]",
                  line.type === "remove" && "bg-[rgba(239,68,68,0.12)] text-[var(--err)]",
                  line.type === "same" && "text-[var(--text-3)]",
                )}
              >
                {line.type === "add" ? "+ " : line.type === "remove" ? "- " : "  "}
                {line.text || " "}
              </div>
            ))
          ) : null}
        </div>
      </Dialog>

      <Dialog
        open={confirmDelete}
        onClose={() => setConfirmDelete(false)}
        title="将这条知识移入回收站？"
        desc="移入回收站后可在知识库中恢复。"
        footer={
          <>
            <Button variant="ghost" onClick={() => setConfirmDelete(false)}>
              取消
            </Button>
            <Button variant="danger" onClick={remove}>
              确认删除
            </Button>
          </>
        }
      >
        <p className="text-[13px] text-[var(--text)]">{title}</p>
      </Dialog>
    </div>
  );
}
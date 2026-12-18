"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Badge } from "@/components/ui/feedback";
import { useToast } from "@/components/ui/toast";
import { apiFetch } from "@/lib/api-client";
import { emitBunnyEvent } from "@/components/bunny";
import { cn, relativeTime } from "@/lib/utils";
import { MarkdownView } from "@/components/ai/markdown-view";
import {
  AlertCircle,
  Brain,
  ChevronLeft,
  ChevronRight,
  Clock,
  FileText,
  Link2,
  Paperclip,
  PanelLeft,
  Refresh,
  Send,
  Sparkles,
  Square,
  X,
} from "@/components/icons";

export type ChatCitation = {
  index: number;
  sourceType: "knowledge" | "memory" | "link";
  id: string;
  title: string;
  snippet: string;
  score: number;
  href: string;
};

export type ChatMessageData = {
  id: string;
  role: string;
  content: string;
  citations: string;
  createdAt?: string;
};

export type ChatConversation = {
  id: string;
  title: string;
  updatedAt: string;
  messageCount: number;
  modelName: string;
};

type MessageMeta = {
  streaming?: boolean;
  degraded?: boolean;
  aborted?: boolean;
  notice?: string;
  modelName?: string;
  retrieval?: { mode: string; providerLabel: string } | null;
  failed?: boolean;
};

const TYPE_LABEL: Record<string, string> = { knowledge: "知识", memory: "记忆", link: "链接" };

function parseCitations(raw: string): ChatCitation[] {
  try {
    const list = JSON.parse(raw || "[]") as ChatCitation[];
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}

const MODE_LABEL: Record<string, string> = {
  hybrid: "关键词 + 向量混合",
  keyword: "关键词检索",
  vector: "向量检索",
  "like-fallback": "短词降级检索",
};

export function ChatCenter({
  models,
  conversations: initialConversations,
  initialConversationId,
  initialMessages,
  samples,
  defaultModelId,
}: {
  models: { id: string; name: string; status: string; isDefault: boolean }[];
  conversations: ChatConversation[];
  initialConversationId: string;
  initialMessages: ChatMessageData[];
  samples: string[];
  defaultModelId: string;
}) {
  const { toast } = useToast();
  const [conversations, setConversations] = useState(initialConversations);
  const [activeId, setActiveId] = useState(initialConversationId);
  const [messages, setMessages] = useState<ChatMessageData[]>(initialMessages);
  const [metas, setMetas] = useState<Record<string, MessageMeta>>({});
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const [sessionCollapsed, setSessionCollapsed] = useState(false);
  const [sessionDialog, setSessionDialog] = useState(false);
  const [sourceDialog, setSourceDialog] = useState(false);
  const [activeCitation, setActiveCitation] = useState<{ messageId: string; index: number } | null>(null);
  const [attachments, setAttachments] = useState<{ id: string; knowledgeId: string; name: string }[]>([]);
  const [uploading, setUploading] = useState(false);
  const [retryQuestion, setRetryQuestion] = useState("");
  const [selectedModel, setSelectedModel] = useState(
    models.find((model) => model.id === defaultModelId)?.id ?? models.find((model) => model.isDefault)?.id ?? "",
  );

  const abortRef = useRef<AbortController | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const cardRefs = useRef<Record<number, HTMLDivElement | null>>({});

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: "smooth" });
  }, [messages, sending]);

  // 输入框自适应高度，最高 200px
  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(200, Math.max(44, el.scrollHeight))}px`;
  }, [input]);

  const lastAssistant = [...messages].reverse().find((message) => message.role === "assistant");
  const activeMessage = messages.find((message) => message.id === activeCitation?.messageId) ?? lastAssistant ?? null;
  const activeCitations = activeMessage ? parseCitations(activeMessage.citations) : [];
  const activeRetrieval = activeMessage ? metas[activeMessage.id]?.retrieval ?? null : null;

  async function loadConversation(id: string) {
    if (sending) {
      toast("回答生成中，请先停止再切换会话", "error");
      return;
    }
    try {
      const response = await apiFetch(`/api/ai/conversations/${id}`);
      const payload = (await response.json()) as {
        ok: boolean;
        error?: string;
        data?: { id: string; messages: ChatMessageData[] };
      };
      if (!payload.ok || !payload.data) {
        toast(payload.error || "会话加载失败", "error");
        return;
      }
      setActiveId(payload.data.id);
      setMessages(payload.data.messages);
      setMetas({});
      setActiveCitation(null);
      setSessionDialog(false);
    } catch {
      toast("会话加载失败，请检查网络", "error");
    }
  }

  async function refreshConversations() {
    try {
      const response = await apiFetch("/api/ai/conversations");
      const payload = (await response.json()) as { ok: boolean; data?: { items: ChatConversation[] } };
      if (payload.ok && payload.data) setConversations(payload.data.items);
    } catch {
      /* 列表刷新失败不影响问答 */
    }
  }

  function newChat() {
    if (sending) {
      toast("回答生成中，请先停止再新建会话", "error");
      return;
    }
    setActiveId("");
    setMessages([]);
    setMetas({});
    setActiveCitation(null);
    setSessionDialog(false);
    textareaRef.current?.focus();
  }

  async function uploadFile(file: File) {
    setUploading(true);
    try {
      const form = new FormData();
      form.append("file", file);
      const uploaded = await apiFetch("/api/files", { method: "POST", body: form });
      const payload = (await uploaded.json()) as { ok: boolean; error?: string; data?: { id: string; filename: string } };
      if (!payload.ok || !payload.data) {
        toast(payload.error || "上传失败", "error");
        return;
      }
      const extracted = await apiFetch(`/api/files/${payload.data.id}/extract`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
      });
      const result = (await extracted.json()) as {
        ok: boolean;
        error?: string;
        data?: { knowledgeId?: string; status?: string };
      };
      if (!result.ok || !result.data?.knowledgeId) {
        toast(result.error || "该附件无法提取文本，未加入参考", "error");
        return;
      }
      setAttachments((prev) => [
        ...prev,
        { id: payload.data!.id, knowledgeId: result.data!.knowledgeId!, name: payload.data!.filename },
      ]);
      toast("附件已提取为参考知识，将随本次提问一起发送", "success");
    } catch {
      toast("附件上传失败，请稍后重试", "error");
    } finally {
      setUploading(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  }

  async function send(override?: string) {
    const text = (override ?? input).trim();
    if (!text || sending) return;
    setInput("");
    setSending(true);
    setRetryQuestion("");
    const stamp = Date.now();
    const userMessage: ChatMessageData = { id: `local-user-${stamp}`, role: "user", content: text, citations: "[]" };
    const draftId = `draft-${stamp}`;
    setMessages((prev) => [
      ...prev,
      userMessage,
      { id: draftId, role: "assistant", content: "", citations: "[]" },
    ]);
    setActiveCitation(null);

    const controller = new AbortController();
    abortRef.current = controller;
    let content = "";

    try {
      // 真实请求发出才让桌宠进入「思考」；不接受定时器伪造
      emitBunnyEvent("ai-start");
      const response = await apiFetch("/api/ai/chat/stream", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          question: text,
          conversationId: activeId || undefined,
          modelId: selectedModel || undefined,
          attachmentIds: attachments.map((item) => item.knowledgeId),
        }),
        signal: controller.signal,
      });
      if (!response.ok || !response.body) {
        const payload = (await response.json().catch(() => ({}))) as { error?: string };
        throw new Error(payload.error || `问答请求失败（${response.status}）`);
      }
      if (!(response.headers.get("content-type") || "").includes("text/event-stream")) {
        throw new Error("服务端未返回流式响应");
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";

      const handleBlock = (block: string) => {
        let event = "message";
        let data = "";
        for (const line of block.split("\n")) {
          if (line.startsWith("event:")) event = line.slice(6).trim();
          else if (line.startsWith("data:")) data += line.slice(5).trim();
        }
        if (!data) return;
        let payload: Record<string, unknown> = {};
        try {
          payload = JSON.parse(data) as Record<string, unknown>;
        } catch {
          return;
        }
        if (event === "meta") {
          const citations = JSON.stringify(payload.citations ?? []);
          setMessages((prev) =>
            prev.map((message) => (message.id === draftId ? { ...message, citations } : message)),
          );
          setMetas((prev) => ({
            ...prev,
            [draftId]: {
              streaming: payload.degraded ? false : true,
              degraded: Boolean(payload.degraded),
              modelName: (payload.model as { name?: string } | null)?.name ?? "",
              retrieval: (payload.retrieval as { mode: string; providerLabel: string } | null) ?? null,
            },
          }));
          if (payload.conversationId) setActiveId(String(payload.conversationId));
        } else if (event === "delta") {
          const text2 = String(payload.text ?? "");
          content += text2;
          setMessages((prev) =>
            prev.map((message) => (message.id === draftId ? { ...message, content } : message)),
          );
        } else if (event === "notice") {
          setMetas((prev) => ({
            ...prev,
            [draftId]: {
              ...(prev[draftId] ?? {}),
              streaming: false,
              notice: String(payload.reason ?? "本次为非流式回答"),
            },
          }));
        } else if (event === "done") {
          // 服务端明确发出 done 且未被用户中止，才算真实完成
          if (!payload.aborted) emitBunnyEvent("ai-done");
          setMessages((prev) =>
            prev.map((message) =>
              message.id === draftId
                ? {
                    ...message,
                    id: String(payload.messageId ?? draftId),
                    citations: JSON.stringify(payload.citations ?? message.citations),
                  }
                : message,
            ),
          );
          setActiveCitation((prev) =>
            prev && prev.messageId === draftId ? { ...prev, messageId: String(payload.messageId ?? draftId) } : prev,
          );
          setMetas((prev) => {
            const next = { ...prev };
            const previous = next[draftId] ?? {};
            delete next[draftId];
            next[String(payload.messageId ?? draftId)] = {
              ...previous,
              streaming: Boolean(payload.streaming),
              aborted: Boolean(payload.aborted),
              notice: payload.streaming ? previous.notice : previous.notice ?? "本次为非流式回答",
            };
            return next;
          });
        } else if (event === "error") {
          const message = String(payload.message ?? "问答失败");
          // 服务端流内失败是真实失败事件：桌宠据此安慰（文案库 error 类）
          emitBunnyEvent("error", { reason: message });
          setMessages((prev) =>
            prev.map((item) =>
              item.id === draftId
                ? { ...item, content: content || `${message}`, citations: item.citations }
                : item,
            ),
          );
          setMetas((prev) => ({ ...prev, [draftId]: { ...(prev[draftId] ?? {}), failed: true, notice: message } }));
          setRetryQuestion(text);
        }
      };

      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        let index = buffer.indexOf("\n\n");
        while (index !== -1) {
          const block = buffer.slice(0, index);
          buffer = buffer.slice(index + 2);
          handleBlock(block);
          index = buffer.indexOf("\n\n");
        }
      }
      if (buffer.trim()) handleBlock(buffer);

      setMetas((prev) => {
        const next = { ...prev };
        const entry = next[draftId];
        if (entry) {
          // 流结束但服务端没发 done：保持「非流式/未知」为未知，不伪造
          next[draftId] = { ...entry, streaming: entry.streaming ?? false };
        }
        return next;
      });
      setAttachments([]);
      void refreshConversations();
    } catch (error) {
      if (controller.signal.aborted) {
        setMessages((prev) =>
          prev.map((message) =>
            message.id === draftId
              ? { ...message, content: message.content || "（已停止生成）" }
              : message,
          ),
        );
        setMetas((prev) => ({ ...prev, [draftId]: { ...(prev[draftId] ?? {}), streaming: false, aborted: true } }));
      } else {
        const message = error instanceof Error ? error.message : "网络异常";
        // 真实网络/服务端失败：桌宠安慰（error 类文案，必带 reason）
        emitBunnyEvent("error", { reason: message });
        setMessages((prev) =>
          prev.map((item) => (item.id === draftId ? { ...item, content: message } : item)),
        );
        setMetas((prev) => ({ ...prev, [draftId]: { ...(prev[draftId] ?? {}), streaming: false, failed: true } }));
        setRetryQuestion(text);
      }
    } finally {
      abortRef.current = null;
      setSending(false);
    }
  }

  function stop() {
    abortRef.current?.abort();
  }

  function selectCitation(messageId: string, index: number) {
    // 高亮由 MarkdownView 在渲染时写入 HTML（见 markdown-view），这里只维护选中状态与滚动
    setActiveCitation({ messageId, index });
    const card = cardRefs.current[index];
    if (card) card.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }

  function onCite(messageId: string) {
    return (index: number) => {
      selectCitation(messageId, index);
      if (typeof window !== "undefined" && window.innerWidth < 1280) setSourceDialog(true);
    };
  }

  const sourcesBody = (
    <div className="space-y-1.5">
      {activeCitations.length === 0 ? (
        <p className="text-[11.5px] leading-relaxed text-[var(--text-3)]">这条回答没有命中任何来源。</p>
      ) : (
        activeCitations.map((citation) => {
          const active = activeCitation?.index === citation.index && activeCitation?.messageId === activeMessage?.id;
          const Icon = citation.sourceType === "memory" ? Brain : citation.sourceType === "link" ? Link2 : FileText;
          return (
            <div
              key={`${citation.sourceType}-${citation.id}`}
              ref={(node) => {
                cardRefs.current[citation.index] = node;
              }}
              data-testid="ai-source-card"
              data-index={citation.index}
              className={cn(
                "rounded-[9px] border px-2.5 py-2 transition",
                active
                  ? "border-[var(--accent)] bg-[rgba(91,94,224,0.1)]"
                  : "border-[var(--border)] bg-[var(--surface-2)] hover:border-[var(--border-strong)]",
              )}
            >
              <button
                type="button"
                onClick={() => selectCitation(activeMessage?.id ?? "", citation.index)}
                className="block w-full text-left"
              >
                <span className="flex items-center gap-1.5 text-[10.5px] text-[var(--text-3)]">
                  <span className="text-[#A5B4FC]">[{citation.index}]</span>
                  <span className="flex items-center gap-1">
                    <Icon size={11} /> {TYPE_LABEL[citation.sourceType] ?? citation.sourceType}
                  </span>
                  <span className="ml-auto tabular-nums">{citation.score}</span>
                </span>
                <span className="mt-0.5 block truncate text-[12px] text-[var(--text)]">{citation.title}</span>
                <span className="mt-0.5 line-clamp-3 block text-[10.5px] leading-relaxed text-[var(--text-3)]">
                  {citation.snippet}
                </span>
              </button>
              <Link
                href={citation.href}
                className="mt-1 inline-flex items-center gap-1 text-[10.5px] text-[var(--text-2)] transition hover:text-[var(--text)]"
              >
                打开来源 <ChevronRight size={11} />
              </Link>
            </div>
          );
        })
      )}
    </div>
  );

  const sessionsBody = (
    <div className="space-y-1">
      {conversations.length === 0 ? (
        <p className="px-2 py-1 text-[11px] leading-relaxed text-[var(--text-3)]">还没有会话记录。</p>
      ) : (
        conversations.map((conversation) => (
          <button
            key={conversation.id}
            type="button"
            data-testid="ai-session-item"
            onClick={() => void loadConversation(conversation.id)}
            className={cn(
              "w-full rounded-[8px] px-2 py-1.5 text-left transition",
              conversation.id === activeId
                ? "bg-[var(--accent-soft,rgba(91,94,224,0.12))] text-[var(--text)]"
                : "text-[var(--text-2)] hover:bg-[var(--surface-2)]",
            )}
          >
            <span className="block truncate text-[12px]">{conversation.title}</span>
            <span className="mt-0.5 flex items-center gap-1 text-[10px] text-[var(--text-3)]">
              {relativeTime(conversation.updatedAt)} · {conversation.messageCount} 条
            </span>
          </button>
        ))
      )}
    </div>
  );

  return (
    <div
      data-testid="ai-three-pane"
      className={cn(
        "grid gap-4 [&>*]:min-w-0",
        sessionCollapsed
          ? "lg:grid-cols-[56px_minmax(0,1fr)] xl:grid-cols-[56px_minmax(0,1fr)_296px]"
          : "lg:grid-cols-[236px_minmax(0,1fr)] xl:grid-cols-[236px_minmax(0,1fr)_296px]",
      )}
    >
      {/* 会话列表 */}
      <aside
        data-testid="ai-pane-sessions"
        className="panel hidden min-h-[520px] flex-col overflow-hidden lg:flex"
        aria-label="会话列表"
      >
        <div className="flex items-center gap-1 border-b border-[var(--border)] px-2 py-2">
          <button
            type="button"
            data-testid="ai-session-collapse"
            onClick={() => setSessionCollapsed((value) => !value)}
            aria-label={sessionCollapsed ? "展开会话列表" : "收起会话列表"}
            className="rounded-[7px] p-1.5 text-[var(--text-3)] transition hover:bg-[var(--surface-2)] hover:text-[var(--text)]"
          >
            {sessionCollapsed ? <ChevronRight size={14} /> : <PanelLeft size={14} />}
          </button>
          {!sessionCollapsed ? (
            <>
              <span className="text-[12px] font-medium text-[var(--text)]">会话</span>
              <button
                type="button"
                data-testid="ai-new-chat"
                onClick={newChat}
                className="ml-auto rounded-[6px] border border-[var(--border)] px-2 py-0.5 text-[10.5px] text-[var(--text-2)] transition hover:border-[var(--border-strong)] hover:text-[var(--text)]"
              >
                + 新会话
              </button>
            </>
          ) : null}
        </div>
        {!sessionCollapsed ? (
          <div className="flex-1 overflow-y-auto p-2">{sessionsBody}</div>
        ) : (
          <div className="flex flex-1 flex-col items-center gap-1.5 py-2">
            <button
              type="button"
              onClick={newChat}
              aria-label="新会话"
              className="rounded-[7px] p-1.5 text-[var(--text-3)] transition hover:bg-[var(--surface-2)] hover:text-[var(--text)]"
            >
              <Sparkles size={14} />
            </button>
            {conversations.slice(0, 6).map((conversation) => (
              <button
                key={conversation.id}
                type="button"
                title={conversation.title}
                aria-label={conversation.title}
                onClick={() => void loadConversation(conversation.id)}
                className={cn(
                  "h-7 w-7 truncate rounded-[7px] text-[10px]",
                  conversation.id === activeId
                    ? "bg-[rgba(91,94,224,0.16)] text-[var(--text)]"
                    : "text-[var(--text-3)] hover:bg-[var(--surface-2)]",
                )}
              >
                {conversation.title.slice(0, 1)}
              </button>
            ))}
          </div>
        )}
      </aside>

      {/* 消息流 */}
      <section className="panel flex min-h-[520px] flex-col overflow-hidden" aria-label="对话消息">
        <div className="flex flex-wrap items-center gap-2 border-b border-[var(--border)] px-3 py-2.5">
          <button
            type="button"
            data-testid="ai-sessions-toggle"
            onClick={() => setSessionDialog(true)}
            aria-label="打开会话列表"
            className="rounded-[7px] p-1.5 text-[var(--text-3)] transition hover:bg-[var(--surface-2)] hover:text-[var(--text)] lg:hidden"
          >
            <PanelLeft size={15} />
          </button>
          <span className="text-[13px] font-medium text-[var(--text)]">知识问答</span>
          {activeMessage && metas[activeMessage.id]?.modelName ? (
            <span className="hidden text-[10.5px] text-[var(--text-3)] sm:block">
              · {metas[activeMessage.id]?.modelName}
            </span>
          ) : null}
          <select
            value={selectedModel}
            onChange={(event) => setSelectedModel(event.target.value)}
            className="ml-auto max-w-[150px] rounded-md border border-[var(--border)] bg-[var(--surface-2)] px-2 py-1 text-[11.5px] text-[var(--text-2)] outline-none"
            aria-label="选择模型"
          >
            <option value="">自动（默认模型）</option>
            {models.map((model) => (
              <option key={model.id} value={model.id}>
                {model.name}
                {model.status === "connected" ? "" : "（未验证）"}
              </option>
            ))}
          </select>
          <button
            type="button"
            data-testid="ai-sources-toggle"
            onClick={() => setSourceDialog(true)}
            className="rounded-[7px] border border-[var(--border)] px-2 py-1 text-[10.5px] text-[var(--text-2)] transition hover:border-[var(--border-strong)] xl:hidden"
          >
            来源 {activeCitations.length}
          </button>
        </div>

        <div ref={scrollRef} className="flex-1 space-y-4 overflow-y-auto px-4 py-4" data-testid="ai-messages">
          {messages.length === 0 ? (
            <div className="flex h-full flex-col items-center justify-center gap-3 py-8 text-center" data-testid="ai-empty">
              <span className="flex h-10 w-10 items-center justify-center rounded-full border border-[var(--border)] bg-[var(--surface-2)] text-[#A5B4FC]">
                <Sparkles size={18} />
              </span>
              <p className="text-[13.5px] font-medium text-[var(--text)]">从你的知识库开始提问</p>
              <p className="max-w-sm text-[11.5px] leading-relaxed text-[var(--text-3)]">
                回答只依据你账户下的知识与记忆；检索不到时会明确说明。试试下面这些基于你内容的问题：
              </p>
              <div className="grid w-full max-w-md gap-2">
                {samples.map((sample) => (
                  <button
                    key={sample}
                    type="button"
                    data-testid="ai-sample"
                    onClick={() => {
                      setInput(sample);
                      textareaRef.current?.focus();
                    }}
                    className="rounded-[9px] border border-[var(--border)] bg-[var(--surface-2)] px-3 py-2 text-left text-[12px] text-[var(--text-2)] transition hover:border-[var(--border-strong)] hover:text-[var(--text)]"
                  >
                    {sample}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            messages.map((message) => {
              const isUser = message.role === "user";
              const citations = parseCitations(message.citations);
              const meta = metas[message.id];
              const showNonStream = meta && meta.streaming === false && !meta.failed;
              return (
                <div
                  key={message.id}
                  data-testid={isUser ? "ai-message-user" : "ai-message-assistant"}
                  className={cn("flex gap-2.5", isUser ? "justify-end" : "items-start")}
                >
                  {!isUser ? (
                    <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-[rgba(99,102,241,0.24)] bg-[rgba(99,102,241,0.08)] text-[#A5B4FC]">
                      <Sparkles size={13} />
                    </span>
                  ) : null}
                  <div className={cn("min-w-0", isUser ? "max-w-[82%]" : "flex-1")}>
                    {isUser ? (
                      <div className="rounded-[14px] border border-[var(--border)] bg-[var(--surface-2)] px-3.5 py-2.5 text-[12.8px] leading-relaxed text-[var(--text)]">
                        <p className="whitespace-pre-wrap">{message.content}</p>
                      </div>
                    ) : (
                      <div
                        className="space-y-1.5"
                        data-md-message={message.id}
                      >
                        <div className="flex flex-wrap items-center gap-1.5 text-[10.5px] text-[var(--text-3)]">
                          <span className="font-medium text-[var(--text-2)]">知识管家</span>
                          {showNonStream ? (
                            <Badge
                              tone="warning"
                              data-testid="ai-nonstream-badge"
                              className="!text-[10px]"
                            >
                              非流式回答
                            </Badge>
                          ) : null}
                          {meta?.aborted ? <Badge tone="neutral">已停止</Badge> : null}
                          {meta?.degraded ? <Badge tone="warning">未接入模型 · 检索原文</Badge> : null}
                        </div>
                        {message.content ? (
                          <MarkdownView
                            content={message.content}
                            citations={citations.length > 0}
                            activeCitation={
                              activeMessage?.id === message.id && activeCitation ? activeCitation.index : 0
                            }
                            onCite={onCite(message.id)}
                          />
                        ) : (
                          <p className="flex items-center gap-1.5 text-[11.5px] text-[var(--text-3)]">
                            <Clock size={12} className="animate-spin" /> 正在检索并生成…
                          </p>
                        )}
                        {meta?.failed ? (
                          <div className="flex flex-wrap items-center gap-2 rounded-[8px] border border-[rgba(239,68,68,0.28)] bg-[rgba(239,68,68,0.06)] px-2.5 py-1.5 text-[11px] text-[#EF4444]">
                            <AlertCircle size={12} />
                            <span className="min-w-0 flex-1 truncate">{meta.notice ?? "问答失败"}</span>
                            {retryQuestion ? (
                              <Button
                                data-testid="ai-retry"
                                size="sm"
                                variant="ghost"
                                onClick={() => void send(retryQuestion)}
                              >
                                <Refresh size={12} /> 重试
                              </Button>
                            ) : null}
                          </div>
                        ) : null}
                        {meta?.notice && !meta.failed ? (
                          <p className="text-[10px] text-[var(--text-3)]">{meta.notice}</p>
                        ) : null}
                      </div>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>

        <form
          className="border-t border-[var(--border)] p-3"
          onSubmit={(event) => {
            event.preventDefault();
            void send();
          }}
        >
          {attachments.length > 0 ? (
            <div className="mb-2 flex flex-wrap gap-1.5">
              {attachments.map((item) => (
                <span
                  key={item.knowledgeId}
                  data-testid="ai-attachment"
                  className="flex items-center gap-1 rounded-[6px] border border-[var(--border)] bg-[var(--surface-2)] px-1.5 py-0.5 text-[10.5px] text-[var(--text-2)]"
                >
                  <Paperclip size={10} /> {item.name}
                  <button
                    type="button"
                    aria-label={`移除附件 ${item.name}`}
                    onClick={() => setAttachments((prev) => prev.filter((row) => row.knowledgeId !== item.knowledgeId))}
                    className="text-[var(--text-3)] hover:text-[var(--text)]"
                  >
                    <X size={10} />
                  </button>
                </span>
              ))}
            </div>
          ) : null}
          <div className="flex items-end gap-2">
            <input
              ref={fileRef}
              type="file"
              className="hidden"
              accept=".pdf,.docx,.xlsx,.pptx,.txt,.md"
              onChange={(event) => {
                const file = event.target.files?.[0];
                if (file) void uploadFile(file);
              }}
            />
            <button
              type="button"
              data-testid="ai-attach"
              onClick={() => fileRef.current?.click()}
              disabled={uploading || sending}
              aria-label="添加附件（PDF / DOCX / XLSX / PPTX / TXT / MD）"
              title="添加附件：提取为参考知识后随提问发送"
              className="flex h-10 w-9 shrink-0 items-center justify-center rounded-[9px] border border-[var(--border)] text-[var(--text-3)] transition hover:border-[var(--border-strong)] hover:text-[var(--text)] disabled:opacity-50"
            >
              {uploading ? <Clock size={14} className="animate-spin" /> : <Paperclip size={14} />}
            </button>
            <textarea
              ref={textareaRef}
              data-testid="ai-input"
              value={input}
              onChange={(event) => setInput(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) {
                  event.preventDefault();
                  void send();
                }
              }}
              rows={1}
              placeholder="针对你的知识库提问，⌘/Ctrl + Enter 发送，Enter 换行"
              className="field max-h-[200px] min-h-[44px] flex-1 resize-none overflow-y-auto text-[12.5px]"
            />
            {sending ? (
              <Button data-testid="ai-stop" type="button" variant="secondary" onClick={stop}>
                <Square size={13} /> 停止
              </Button>
            ) : (
              <Button data-testid="ai-send" type="submit" variant="primary" disabled={!input.trim()}>
                <Send size={15} /> 发送
              </Button>
            )}
          </div>
        </form>
      </section>

      {/* 来源面板 */}
      <aside
        data-testid="ai-pane-sources"
        className="panel hidden min-h-[520px] flex-col overflow-hidden xl:flex"
        aria-label="来源面板"
      >
        <div className="flex items-center gap-2 border-b border-[var(--border)] px-3 py-2.5">
          <span className="text-[12px] font-medium text-[var(--text)]">来源</span>
          <span className="text-[10.5px] text-[var(--text-3)]">{activeCitations.length} 条</span>
          {activeRetrieval ? (
            <span className="ml-auto text-[10px] text-[var(--text-3)]">
              {MODE_LABEL[activeRetrieval.mode] ?? activeRetrieval.mode}
            </span>
          ) : null}
        </div>
        <div className="flex-1 overflow-y-auto p-2.5">{sourcesBody}</div>
        {activeRetrieval?.providerLabel ? (
          <p className="border-t border-[var(--border)] px-3 py-2 text-[10px] text-[var(--text-3)]">
            {activeRetrieval.providerLabel}
          </p>
        ) : null}
      </aside>

      <Dialog open={sessionDialog} onClose={() => setSessionDialog(false)} title="会话列表" width="max-w-md">
        <button
          type="button"
          onClick={newChat}
          className="mb-2 w-full rounded-[8px] border border-dashed border-[var(--border)] px-2 py-1.5 text-[11.5px] text-[var(--text-2)] hover:border-[var(--border-strong)]"
        >
          + 新会话
        </button>
        {sessionsBody}
      </Dialog>

      <Dialog open={sourceDialog} onClose={() => setSourceDialog(false)} title="来源" width="max-w-md">
        <div className="flex items-center justify-between pb-2 text-[10.5px] text-[var(--text-3)]">
          <span>共 {activeCitations.length} 条</span>
          {activeRetrieval ? <span>{MODE_LABEL[activeRetrieval.mode] ?? activeRetrieval.mode}</span> : null}
        </div>
        {sourcesBody}
      </Dialog>
    </div>
  );
}
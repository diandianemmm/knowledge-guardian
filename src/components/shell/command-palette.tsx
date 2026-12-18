"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Badge } from "@/components/ui/feedback";
import { Loader2, Search, X } from "@/components/icons";
import { cn } from "@/lib/utils";

type SearchResult = {
  type: "knowledge" | "link" | "memory" | "tag" | "category";
  id: string;
  title: string;
  snippet: string;
  href: string;
  meta?: string;
  sources?: string[];
};

type Suggestions = {
  recent: string[];
  titles: { id: string; title: string; type: string }[];
  tags: { id: string; name: string }[];
};

type SearchMeta = {
  mode: string;
  terms: string[];
  counts: { keyword: number; vector: number };
  providerLabel: string;
};

const TYPE_LABEL: Record<SearchResult["type"], string> = {
  knowledge: "知识",
  link: "链接",
  memory: "记忆",
  tag: "标签",
  category: "分类",
};

const FILTERS: { value: string; label: string }[] = [
  { value: "all", label: "全部" },
  { value: "knowledge", label: "知识" },
  { value: "link", label: "链接" },
  { value: "memory", label: "记忆" },
];

const RANGES: { value: string; label: string; days: number }[] = [
  { value: "0", label: "不限时间", days: 0 },
  { value: "7", label: "近 7 天", days: 7 },
  { value: "30", label: "近 30 天", days: 30 },
  { value: "90", label: "近 90 天", days: 90 },
];

const MODE_LABEL: Record<string, string> = {
  hybrid: "全文 + 向量混合",
  keyword: "全文检索",
  "like-fallback": "关键词子串（降级）",
  vector: "向量检索",
};

const HISTORY_KEY = "kg_search_history";

function escapeRegExp(value: string) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function Highlight({ text, terms }: { text: string; terms: string[] }) {
  const pattern = useMemo(() => {
    const valid = terms.filter((term) => term.length >= 2).map(escapeRegExp);
    return valid.length ? new RegExp(`(${valid.join("|")})`, "gi") : null;
  }, [terms]);
  if (!pattern) return <>{text}</>;
  const parts = text.split(pattern);
  return (
    <>
      {parts.map((part, index) =>
        terms.some((term) => part.toLowerCase() === term.toLowerCase()) ? (
          <mark key={index} className="rounded-[2px] bg-transparent font-medium text-[#C7D2FE]">
            {part}
          </mark>
        ) : (
          <span key={index}>{part}</span>
        ),
      )}
    </>
  );
}

export function CommandPalette({ open, onClose }: { open: boolean; onClose: () => void }) {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<SearchResult[]>([]);
  const [meta, setMeta] = useState<SearchMeta | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [active, setActive] = useState(0);
  const [filter, setFilter] = useState("all");
  const [range, setRange] = useState("0");
  const [suggestions, setSuggestions] = useState<Suggestions>({ recent: [], titles: [], tags: [] });
  const [history, setHistory] = useState<string[]>([]);
  const inputRef = useRef<HTMLInputElement>(null);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    if (!open) return;
    setQuery("");
    setResults([]);
    setMeta(null);
    setError("");
    setActive(0);
    setFilter("all");
    setRange("0");
    try {
      const saved = JSON.parse(localStorage.getItem(HISTORY_KEY) || "[]") as string[];
      setHistory(Array.isArray(saved) ? saved.slice(0, 6) : []);
    } catch {
      setHistory([]);
    }
    const controller = new AbortController();
    fetch("/api/search/suggest", { signal: controller.signal })
      .then((response) => response.json())
      .then((payload: { ok: boolean; data?: Suggestions }) => {
        if (payload.ok && payload.data) setSuggestions(payload.data);
      })
      .catch(() => {
        // 建议接口失败时保留本地历史，不影响搜索
      });
    const timer = window.setTimeout(() => inputRef.current?.focus(), 60);
    return () => {
      controller.abort();
      window.clearTimeout(timer);
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  const runSearch = useCallback(
    async (keyword: string, type = "all", rangeValue = "0") => {
      const trimmed = keyword.trim();
      if (!trimmed) {
        setResults([]);
        setMeta(null);
        setLoading(false);
        setError("");
        return;
      }
      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;
      setLoading(true);
      setError("");
      try {
        const params = new URLSearchParams({ q: trimmed, limit: "12" });
        if (type !== "all") params.set("type", type);
        if (rangeValue !== "0") params.set("range", rangeValue);
        const response = await fetch(`/api/search?${params.toString()}`, { signal: controller.signal });
        const payload = (await response.json()) as {
          ok: boolean;
          error?: string;
          data?: { results: SearchResult[]; mode: string; terms: string[]; counts: { keyword: number; vector: number }; providerLabel: string };
        };
        if (!payload.ok) {
          setError(payload.error || "搜索失败");
          setResults([]);
          setMeta(null);
          return;
        }
        setResults(payload.data?.results ?? []);
        setMeta(
          payload.data
            ? {
                mode: payload.data.mode,
                terms: payload.data.terms ?? [],
                counts: payload.data.counts ?? { keyword: 0, vector: 0 },
                providerLabel: payload.data.providerLabel ?? "",
              }
            : null,
        );
        setActive(0);
      } catch (err) {
        if ((err as Error).name !== "AbortError") {
          setError("搜索请求失败，请检查网络或服务状态");
        }
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    },
    [],
  );

  useEffect(() => {
    if (!open) return;
    const timer = window.setTimeout(() => runSearch(query, filter, range), 220);
    return () => window.clearTimeout(timer);
  }, [query, filter, range, open, runSearch]);

  const commit = useCallback((keyword: string) => {
    const trimmed = keyword.trim();
    if (!trimmed) return;
    try {
      const saved = JSON.parse(localStorage.getItem(HISTORY_KEY) || "[]") as string[];
      const next = [trimmed, ...saved.filter((item) => item !== trimmed)].slice(0, 6);
      localStorage.setItem(HISTORY_KEY, JSON.stringify(next));
    } catch {
      /* 忽略存储异常 */
    }
  }, []);

  function go(result: SearchResult) {
    commit(query);
    onClose();
    router.push(result.href);
  }

  /** 与知识库筛选参数互通：把当前关键词、类型与时间范围一并带到 /knowledge */
  function openInLibrary() {
    const trimmed = query.trim();
    if (!trimmed) return;
    const params = new URLSearchParams({ q: trimmed });
    if (filter !== "all") params.set("type", filter);
    if (range !== "0") params.set("range", range);
    commit(query);
    onClose();
    router.push(`/knowledge?${params.toString()}`);
  }

  function onKeyDown(event: React.KeyboardEvent<HTMLInputElement>) {
    if (event.key === "ArrowDown") {
      event.preventDefault();
      setActive((index) => Math.min(index + 1, Math.max(0, results.length - 1)));
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      setActive((index) => Math.max(0, index - 1));
    } else if (event.key === "Enter") {
      event.preventDefault();
      if (results[active]) go(results[active]);
      else if (query.trim()) {
        openInLibrary();
      }
    }
  }

  const grouped = useMemo(() => {
    const map = new Map<string, SearchResult[]>();
    for (const item of results) {
      const list = map.get(item.type) ?? [];
      list.push(item);
      map.set(item.type, list);
    }
    return map;
  }, [results]);

  const mergedHistory = useMemo(
    () => Array.from(new Set([...suggestions.recent, ...history])).slice(0, 6),
    [suggestions.recent, history],
  );

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-[60] flex items-start justify-center px-3 pt-[10vh] sm:px-6 sm:pt-[12vh]">
      <button
        type="button"
        aria-label="关闭搜索"
        className="absolute inset-0 bg-[rgba(5,8,14,0.75)] backdrop-blur-[3px]"
        onClick={onClose}
      />
      <div role="dialog" aria-modal="true" aria-label="全局搜索" className="relative z-10 w-full max-w-[620px] overflow-hidden rounded-[20px] border border-[var(--border-strong)] bg-[var(--surface-3)] shadow-[var(--e3)]">
        <div className="flex items-center gap-2.5 border-b border-[var(--border)] px-4 py-3">
          <Search size={17} className="shrink-0 text-[var(--text-3)]" />
          <input
            ref={inputRef}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={onKeyDown}
            placeholder="搜索知识、链接、记忆、标签…"
            className="h-10 flex-1 bg-transparent text-[14px] text-[var(--text)] outline-none placeholder:text-[var(--text-3)]"
            aria-label="全局搜索"
          />
          {loading ? <Loader2 size={15} className="animate-spin text-[#6366F1]" /> : null}
          <button
            type="button"
            onClick={onClose}
            aria-label="关闭"
            className="rounded-md p-1 text-[var(--text-3)] transition hover:bg-[rgba(148,163,184,0.1)] hover:text-white"
          >
            <X size={16} />
          </button>
        </div>

        <div className="flex items-center gap-1 border-b border-[rgba(148,163,184,0.08)] px-3 py-1.5">
          {FILTERS.map((item) => (
            <button
              key={item.value}
              type="button"
              data-testid={`search-filter-${item.value}`}
              onClick={() => setFilter(item.value)}
              aria-pressed={filter === item.value}
              className={cn(
                "rounded-md px-2 py-0.5 text-[10.5px] transition",
                filter === item.value
                  ? "bg-[rgba(99,102,241,0.16)] text-[#C7D2FE]"
                  : "text-[var(--text-3)] hover:text-[var(--text-2)]",
              )}
            >
              {item.label}
            </button>
          ))}
          <span className="mx-1 h-3 w-px bg-[rgba(148,163,184,0.16)]" aria-hidden="true" />
          {RANGES.map((item) => (
            <button
              key={item.value}
              type="button"
              data-testid={`search-range-${item.value}`}
              onClick={() => setRange(item.value)}
              aria-pressed={range === item.value}
              className={cn(
                "rounded-md px-2 py-0.5 text-[10.5px] transition",
                range === item.value
                  ? "bg-[rgba(34,211,238,0.14)] text-[#A5F3FC]"
                  : "text-[var(--text-3)] hover:text-[var(--text-2)]",
              )}
            >
              {item.label}
            </button>
          ))}
          {meta && query.trim() ? (
            <span className="ml-auto truncate text-[10px] text-[var(--text-3)]" title={meta.providerLabel}>
              {MODE_LABEL[meta.mode] ?? meta.mode} · 关键词 {meta.counts.keyword} / 向量 {meta.counts.vector}
              {meta.providerLabel ? ` · ${meta.providerLabel}` : ""}
            </span>
          ) : null}
        </div>

        <div className="max-h-[52vh] overflow-y-auto px-2 py-2">
          {error ? (
            <p className="px-3 py-6 text-center text-[12.5px] text-[#EF4444]">{error}</p>
          ) : !query.trim() ? (
            <div className="px-2 py-2">
              {mergedHistory.length > 0 ? (
                <>
                  <p className="px-2 pb-1 pt-1 text-[10.5px] uppercase tracking-[0.14em] text-[var(--text-3)]">
                    搜索历史（服务端真实记录 + 本机）
                  </p>
                  <div className="flex flex-wrap gap-1.5 px-2 py-1">
                    {mergedHistory.map((item) => (
                      <button
                        key={item}
                        type="button"
                        onClick={() => setQuery(item)}
                        className="chip transition hover:border-[rgba(99,102,241,0.35)] hover:text-white"
                      >
                        {item}
                      </button>
                    ))}
                  </div>
                </>
              ) : null}
              <div className="mt-2 border-t border-[rgba(148,163,184,0.1)] pt-2">
                <p className="px-2 pb-1 text-[10.5px] uppercase tracking-[0.14em] text-[var(--text-3)]">
                  {query.trim() ? "可能相关" : suggestions.titles.length > 0 ? "最近更新" : "快捷入口"}
                </p>
                {suggestions.titles.length > 0
                  ? suggestions.titles.map((item) => (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => {
                          onClose();
                          router.push(`/knowledge/${item.id}`);
                        }}
                        className="flex w-full items-center gap-2 rounded-lg px-2 py-2 text-left text-[13px] text-[var(--text-2)] transition hover:bg-[rgba(99,102,241,0.08)]"
                      >
                        <span className="truncate">{item.title}</span>
                      </button>
                    ))
                  : [
                      { label: "新建知识", href: "/knowledge?new=1" },
                      { label: "保存链接", href: "/links?new=1" },
                      { label: "AI 知识问答", href: "/ai" },
                      { label: "审计中心", href: "/audit" },
                    ].map((item) => (
                      <button
                        key={item.href}
                        type="button"
                        onClick={() => {
                          onClose();
                          router.push(item.href);
                        }}
                        className="flex w-full items-center gap-2 rounded-lg px-2 py-2 text-left text-[13px] text-[var(--text-2)] transition hover:bg-[rgba(99,102,241,0.08)]"
                      >
                        {item.label}
                      </button>
                    ))}
              </div>
            </div>
          ) : results.length === 0 && !loading ? (
            <p className="px-3 py-10 text-center text-[12.5px] text-[var(--text-3)]">
              没有匹配「{query.trim()}」的结果。可以换一个关键词，或确认内容是否已保存。
            </p>
          ) : (
            Array.from(grouped.entries()).map(([type, items]) => (
              <div key={type} className="mb-1">
                <p className="px-3 pb-1 pt-2 text-[10.5px] uppercase tracking-[0.14em] text-[var(--text-3)]">
                  {TYPE_LABEL[type as SearchResult["type"]]}
                </p>
                {items.map((item) => {
                  const index = results.indexOf(item);
                  return (
                    <button
                      key={`${item.type}-${item.id}`}
                      type="button"
                      onMouseEnter={() => setActive(index)}
                      onClick={() => go(item)}
                      className={cn(
                        "flex w-full items-start gap-2.5 rounded-lg px-3 py-2 text-left transition",
                        index === active ? "bg-[rgba(99,102,241,0.1)]" : "hover:bg-[rgba(148,163,184,0.06)]",
                      )}
                    >
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-[13px] text-[var(--text)]">
                          <Highlight text={item.title} terms={meta?.terms ?? []} />
                        </p>
                        {item.snippet ? (
                          <p className="mt-0.5 line-clamp-1 text-[11.5px] text-[var(--text-2)]">
                            <Highlight text={item.snippet} terms={meta?.terms ?? []} />
                          </p>
                        ) : null}
                      </div>
                      {item.type === "knowledge" && item.sources?.includes("vector") ? (
                        <Badge tone="violet">向量</Badge>
                      ) : null}
                      {item.meta ? <Badge tone="neutral">{item.meta}</Badge> : null}
                    </button>
                  );
                })}
              </div>
            ))
          )}
        </div>

        <div className="flex items-center justify-between gap-2 border-t border-[rgba(148,163,184,0.1)] px-4 py-2 text-[10.5px] text-[var(--text-3)]">
          <span>↑↓ 选择 · Enter 打开 · Esc 关闭</span>
          <div className="flex items-center gap-2">
            {query.trim() ? (
              <button
                type="button"
                onClick={openInLibrary}
                className="text-[#A5B4FC] transition hover:text-white"
              >
                查看全部结果
              </button>
            ) : null}
            <span>{results.length > 0 ? `${results.length} 条结果` : "实时搜索"}</span>
          </div>
        </div>
      </div>
    </div>
  );
}
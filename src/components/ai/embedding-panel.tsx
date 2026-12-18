"use client";

import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/feedback";
import { useToast } from "@/components/ui/toast";
import { apiFetch } from "@/lib/api-client";
import { formatDateTime } from "@/lib/utils";
import { Layers, Refresh } from "@/components/icons";

export type EmbeddingTask = {
  id: string;
  action: string;
  status: string;
  total: number;
  done: number;
  embedded: number;
  model: string;
  error: string;
  createdAt: string;
};

export type EmbeddingStatus = {
  knowledgeCount: number;
  chunkCount: number;
  embeddedCount: number;
  model: string;
  providerKind: string;
  indexVersion: string;
  stale: boolean;
  staleCount: number;
  dim: number;
  lastTask: EmbeddingTask | null;
};

const TASK_STATUS: Record<string, string> = {
  queued: "排队中",
  running: "处理中",
  done: "已完成",
  failed: "失败",
};

export function EmbeddingPanel({ initial }: { initial: EmbeddingStatus }) {
  const { toast } = useToast();
  const [status, setStatus] = useState<EmbeddingStatus>(initial);
  const [busy, setBusy] = useState(false);
  const [activeTaskId, setActiveTaskId] = useState("");
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);

  // 任务跟踪：只有入队后拿到真实 taskId 才轮询，停止条件按真实终态
  useEffect(() => {
    if (!activeTaskId) return;
    let alive = true;
    const tick = async () => {
      try {
        const response = await apiFetch("/api/ai/index");
        const payload = (await response.json()) as { ok: boolean; data?: EmbeddingStatus };
        if (!alive || !payload.ok || !payload.data) return;
        setStatus(payload.data);
        const task = payload.data.lastTask;
        if (task && task.id === activeTaskId && (task.status === "done" || task.status === "failed")) {
          setActiveTaskId("");
          if (task.status === "done") {
            toast(`索引任务完成：${task.done}/${task.total} 篇 · ${task.embedded} 个向量`, "success");
          } else {
            toast(task.error || "索引任务失败", "error");
          }
        }
      } catch {
        // 轮询失败不改状态，避免伪造进度
      }
    };
    timer.current = setInterval(tick, 2000);
    void tick();
    return () => {
      alive = false;
      if (timer.current) clearInterval(timer.current);
      timer.current = null;
    };
  }, [activeTaskId, toast]);

  async function rebuild() {
    setBusy(true);
    try {
      const response = await apiFetch("/api/ai/index", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "queue" }),
      });
      const payload = (await response.json()) as {
        ok: boolean;
        error?: string;
        data?: { taskId?: string; queueDepth?: number };
      };
      if (!payload.ok || !payload.data?.taskId) {
        toast(payload.error || "索引任务入队失败", "error");
        return;
      }
      setActiveTaskId(payload.data.taskId);
      toast(`索引任务已入队：${payload.data.taskId}（排队 ${payload.data.queueDepth ?? 0}）`, "success");
    } catch {
      toast("请求失败，请检查网络", "error");
    } finally {
      setBusy(false);
    }
  }

  const providerLabel =
    status.providerKind === "hash" ? "本地哈希（非语义）" : status.providerKind === "remote" ? "远程模型" : "未配置";
  const providerTone = status.providerKind === "hash" ? "warning" : status.providerKind === "remote" ? "ice" : "neutral";

  const cards: { label: string; value: string | number; tone?: "warning" | "ice" | "neutral" }[] = [
    { label: "提供方", value: providerLabel, tone: providerTone },
    { label: "模型", value: status.model || "—" },
    { label: "维度", value: status.dim ? `${status.dim}` : "—" },
    { label: "向量数", value: status.embeddedCount },
    { label: "覆盖文档", value: status.knowledgeCount },
    { label: "待重建", value: status.staleCount },
  ];

  const task = status.lastTask;
  const taskRunning = Boolean(task && (task.status === "running" || task.status === "queued"));

  return (
    <section data-testid="embedding-panel" className="panel space-y-3 p-4">
      <header className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <h2 className="flex items-center gap-1.5 text-[14px] font-semibold text-[var(--text)]">
            <Layers size={15} /> 检索索引（Embedding）
          </h2>
          <p className="mt-1 text-[11.5px] leading-relaxed text-[var(--text-3)]">
            {status.providerKind === "hash"
              ? "本地哈希向量只做确定性近似召回，不是语义模型；接入远程 Embedding 并重建后才会按语义检索。"
              : status.providerKind === "remote"
                ? `远程模型 ${status.model || "—"}（${status.dim || "?"} 维）；重建后按当前模型召回。`
                : "尚未配置 Embedding 提供方：当前检索仅走关键词与全文索引。"}
          </p>
        </div>
        <Button
          data-testid="embedding-rebuild"
          variant={status.stale ? "primary" : "secondary"}
          loading={busy}
          onClick={rebuild}
        >
          <Refresh size={14} /> {status.stale ? "重建索引（版本不一致）" : "重建索引"}
        </Button>
      </header>

      {status.stale ? (
        <p
          data-testid="embedding-stale"
          className="rounded-[8px] border border-[rgba(245,158,11,0.32)] bg-[rgba(245,158,11,0.08)] px-3 py-2 text-[11.5px] text-[#FCD34D]"
        >
          {status.staleCount} 个向量由旧模型生成（当前 {status.indexVersion || "未配置"}），重建后才会按新模型召回。
        </p>
      ) : null}

      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-6">
        {cards.map((card) => (
          <div key={card.label} className="rounded-[8px] border border-[var(--border)] bg-white/[0.02] px-2.5 py-2">
            <p className="text-[10.5px] uppercase tracking-wide text-[var(--text-3)]">{card.label}</p>
            {card.tone ? (
              <div className="mt-1">
                <Badge tone={card.tone}>{card.value}</Badge>
              </div>
            ) : (
              <p className="mt-0.5 truncate text-[13px] text-[var(--text)]">{card.value}</p>
            )}
          </div>
        ))}
      </div>

      {task ? (
        <div
          data-testid="embedding-task"
          className="rounded-[8px] border border-[var(--border)] bg-white/[0.02] px-3 py-2 text-[11.5px] leading-relaxed text-[var(--text-2)]"
        >
          <div className="flex flex-wrap items-center justify-between gap-1">
            <span>
              最近任务{" "}
              <code className="font-mono text-[10.5px] text-[var(--text-3)]">{task.id.slice(0, 10)}…</code> ·{" "}
              {TASK_STATUS[task.status] ?? task.status}
              {activeTaskId && task.id === activeTaskId ? " · 跟踪中" : ""}
            </span>
            <span className="text-[10.5px] text-[var(--text-3)]">{formatDateTime(task.createdAt)}</span>
          </div>
          {taskRunning ? (
            <p className="mt-1 text-[10.5px] text-[var(--text-3)]">后台单并发处理中；完成后这里会显示真实篇数与向量数。</p>
          ) : (
            <p className="mt-1 text-[10.5px] text-[var(--text-3)]">
              {task.status === "done"
                ? `完成 ${task.done}/${task.total} 篇 · ${task.embedded} 个向量${task.model ? ` · ${task.model}` : ""}`
                : task.error || "—"}
            </p>
          )}
        </div>
      ) : (
        <p className="text-[11.5px] text-[var(--text-3)]">还没有索引任务记录；重建后会在这里显示任务 ID 与真实结果。</p>
      )}
    </section>
  );
}
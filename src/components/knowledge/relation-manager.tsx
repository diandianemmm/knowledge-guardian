"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";
import { apiJson } from "@/lib/api-client";
import { cn } from "@/lib/utils";
import { RELATION_STATUS_LABEL, RELATION_ORIGIN_LABEL } from "@/lib/graph";
import { RELATION_TYPES } from "@/lib/constants";

export type RelationItem = {
  id: string;
  direction: "in" | "out";
  otherId: string;
  otherTitle: string;
  otherMissing: boolean;
  relationType: string;
  note: string;
  origin: string;
  status: string;
  confidence: number;
};

/** 知识详情页的关联管理：手动建立、确认/拒绝 AI 候选、删除 */
export function RelationManager({
  knowledgeId,
  items,
  candidates,
}: {
  knowledgeId: string;
  items: RelationItem[];
  candidates: { id: string; title: string }[];
}) {
  const router = useRouter();
  const { toast } = useToast();
  const [targetId, setTargetId] = useState("");
  const [relationType, setRelationType] = useState("related");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState("");

  const pending = items.filter((item) => item.status === "pending");

  async function createRelation(event: React.FormEvent) {
    event.preventDefault();
    if (!targetId) {
      toast("请选择要关联的知识", "error");
      return;
    }
    setBusy("create");
    try {
      await apiJson(`/api/knowledge/${knowledgeId}/relations`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ targetId, relationType, note }),
      });
      toast("关联已建立", "success");
      setTargetId("");
      setNote("");
      router.refresh();
    } catch (error) {
      toast((error as Error).message, "error");
    } finally {
      setBusy("");
    }
  }

  async function review(id: string, status: "confirmed" | "rejected") {
    setBusy(`review:${id}`);
    try {
      await apiJson(`/api/relations/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status }),
      });
      toast(status === "confirmed" ? "已确认关联" : "已拒绝关联", "success");
      router.refresh();
    } catch (error) {
      toast((error as Error).message, "error");
    } finally {
      setBusy("");
    }
  }

  async function remove(id: string) {
    setBusy(`delete:${id}`);
    try {
      await apiJson(`/api/relations/${id}`, { method: "DELETE" });
      toast("关联已删除", "success");
      router.refresh();
    } catch (error) {
      toast((error as Error).message, "error");
    } finally {
      setBusy("");
    }
  }

  return (
    <section className="panel mt-4 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-[14px] font-medium text-[var(--text)]">
          知识关联（{items.length}）
          {pending.length > 0 ? (
            <span className="ml-2 rounded bg-[rgba(245,158,11,0.14)] px-1.5 py-0.5 text-[10px] text-[#FCD34D]">
              待确认 {pending.length}
            </span>
          ) : null}
        </h2>
        <span className="text-[10.5px] text-[var(--text-3)]">已确认关联进入图谱实线与路径探索；AI 候选需你确认</span>
      </div>

      <form onSubmit={createRelation} className="mt-3 flex flex-wrap items-end gap-2">
        <label className="flex min-w-[180px] flex-1 flex-col gap-1 text-[10.5px] text-[var(--text-3)]">
          关联到
          <select
            value={targetId}
            onChange={(event) => setTargetId(event.target.value)}
            className="h-8 rounded-lg border border-[rgba(148,163,184,0.18)] bg-[var(--surface-2)] px-2 text-[11.5px] text-[var(--text)] outline-none"
            aria-label="选择目标知识"
          >
            <option value="">选择知识</option>
            {candidates.map((item) => (
              <option key={item.id} value={item.id}>
                {item.title.slice(0, 30)}
              </option>
            ))}
          </select>
        </label>
        <label className="flex w-[120px] flex-col gap-1 text-[10.5px] text-[var(--text-3)]">
          关系
          <select
            value={relationType}
            onChange={(event) => setRelationType(event.target.value)}
            className="h-8 rounded-lg border border-[rgba(148,163,184,0.18)] bg-[var(--surface-2)] px-2 text-[11.5px] text-[var(--text)] outline-none"
            aria-label="选择关系类型"
          >
            {Object.entries(RELATION_TYPES).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </label>
        <label className="flex min-w-[160px] flex-1 flex-col gap-1 text-[10.5px] text-[var(--text-3)]">
          说明（可选）
          <input
            value={note}
            onChange={(event) => setNote(event.target.value)}
            maxLength={200}
            placeholder="为什么相关"
            className="h-8 rounded-lg border border-[rgba(148,163,184,0.18)] bg-[var(--surface-2)] px-2 text-[11.5px] text-[var(--text)] outline-none placeholder:text-[var(--text-3)]"
          />
        </label>
        <Button data-testid="relation-create" size="sm" type="submit" disabled={busy === "create"}>
          {busy === "create" ? "建立中…" : "建立关联"}
        </Button>
      </form>

      {items.length === 0 ? (
        <p className="mt-3 text-[11.5px] text-[var(--text-3)]">
          还没有关联。可以手动建立，或在知识图谱页对某条知识点击「AI 候选关联」。
        </p>
      ) : (
        <ul className="mt-3 divide-y divide-[rgba(148,163,184,0.1)]">
          {items.map((item) => (
            <li key={item.id} className="flex flex-wrap items-center gap-2 py-2">
              <div className="min-w-0 flex-1">
                <p className="truncate text-[12px] text-[var(--text)]" title={item.otherTitle}>
                  {item.direction === "out" ? "→ " : "← "}
                  {item.otherMissing ? (
                    <span className="text-[var(--text-3)]">{item.otherTitle}</span>
                  ) : (
                    <Link href={`/knowledge/${item.otherId}`} className="hover:text-[#A5B4FC]">
                      {item.otherTitle}
                    </Link>
                  )}
                </p>
                <p className="text-[10px] text-[var(--text-3)]">
                  {RELATION_TYPES[item.relationType] ?? item.relationType} · {RELATION_ORIGIN_LABEL[item.origin] ?? item.origin} · 置信{" "}
                  {item.confidence}
                  {item.note ? ` · ${item.note}` : ""}
                </p>
              </div>
              <span
                className={cn(
                  "shrink-0 rounded px-1.5 py-0.5 text-[9.5px]",
                  item.status === "pending"
                    ? "bg-[rgba(245,158,11,0.14)] text-[#FCD34D]"
                    : "bg-[rgba(34,197,94,0.13)] text-[#86EFAC]",
                )}
              >
                {RELATION_STATUS_LABEL[item.status] ?? item.status}
              </span>
              {item.status === "pending" ? (
                <>
                  <Button size="sm" variant="secondary" disabled={busy === `review:${item.id}`} onClick={() => review(item.id, "confirmed")}>
                    确认
                  </Button>
                  <Button size="sm" variant="ghost" disabled={busy === `review:${item.id}`} onClick={() => review(item.id, "rejected")}>
                    拒绝
                  </Button>
                </>
              ) : null}
              <Button size="sm" variant="ghost" disabled={busy === `delete:${item.id}`} onClick={() => remove(item.id)}>
                删除
              </Button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
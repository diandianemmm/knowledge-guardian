"use client";

import { useCallback, useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/feedback";
import { useToast } from "@/components/ui/toast";
import { apiJson } from "@/lib/api-client";
import { emitBunnyEvent } from "@/components/bunny";

type BackupItem = {
  id: string;
  filename: string;
  size: number;
  sha256: string;
  status: string;
  note: string;
  createdAt: string;
  path: string;
  restoreCommand: string;
};

const STATUS_LABEL: Record<string, string> = {
  ready: "就绪",
  missing: "文件缺失",
  failed: "校验失败",
};

export function BackupPanel() {
  const { toast } = useToast();
  const [items, setItems] = useState<BackupItem[]>([]);
  const [keep, setKeep] = useState(5);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const data = await apiJson<{ items: BackupItem[]; keep: number }>("/api/backups");
      setItems(data.items);
      setKeep(data.keep);
    } catch (error) {
      toast((error as Error).message, "error");
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    void load();
  }, [load]);

  async function create() {
    setBusy("create");
    try {
      await apiJson("/api/backups", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ note: "界面创建" }),
      });
      toast("备份已创建并校验完整性", "success");
      await load();
    } catch (error) {
      toast((error as Error).message, "error");
      emitBunnyEvent("error", { reason: (error as Error).message || "备份创建失败" });
    } finally {
      setBusy("");
    }
  }

  async function review(id: string) {
    setBusy(`verify:${id}`);
    try {
      const result = await apiJson<{ status: string; shaMatches: boolean; integrity: string }>(
        `/api/backups/${id}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "verify" }),
        },
      );
      toast(
        result.status === "ready"
          ? "备份校验通过（哈希/完整性/行数一致）"
          : `备份校验未通过（${result.integrity}）`,
        result.status === "ready" ? "success" : "error",
      );
      if (result.status !== "ready") {
        // 校验未通过是真实失败（哈希/完整性/行数不一致），与网络异常分开报
        emitBunnyEvent("error", { reason: `备份校验未通过（${result.integrity}）` });
      }
      await load();
    } catch (error) {
      toast((error as Error).message, "error");
      emitBunnyEvent("error", { reason: (error as Error).message || "备份校验失败" });
    } finally {
      setBusy("");
    }
  }

  async function remove(id: string) {
    if (!window.confirm("删除这份备份？文件会一并删除，无法恢复。")) return;
    setBusy(`delete:${id}`);
    try {
      await apiJson(`/api/backups/${id}`, { method: "DELETE" });
      toast("备份已删除", "success");
      await load();
    } catch (error) {
      toast((error as Error).message, "error");
      emitBunnyEvent("error", { reason: (error as Error).message || "备份删除失败" });
    } finally {
      setBusy("");
    }
  }

  async function copy(command: string) {
    try {
      await navigator.clipboard.writeText(command);
      toast("恢复命令已复制（请先停止服务再执行）", "success");
    } catch {
      toast("复制失败，请手动选中命令复制", "error");
    }
  }

  return (
    <div className="mt-3 space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-[11px] text-[var(--text-2)]">
          完整数据库快照（VACUUM INTO）· 保留最近 {keep} 份 · 恢复需停止服务后执行命令
        </p>
        <Button data-testid="backup-create" size="sm" variant="secondary" disabled={busy === "create"} onClick={create}>
          {busy === "create" ? "备份中…" : "创建备份"}
        </Button>
      </div>
      {loading ? (
        <p className="text-[11.5px] text-[var(--text-2)]">加载备份列表…</p>
      ) : items.length === 0 ? (
        <p className="text-[11.5px] text-[var(--text-2)]">
          还没有备份。创建后会显示大小、SHA-256 与校验状态。
        </p>
      ) : (
        <ul className="divide-y divide-[rgba(148,163,184,0.12)]">
          {items.map((item) => (
            <li key={item.id} className="flex flex-wrap items-center gap-2 py-2">
              <div className="min-w-0 flex-1">
                <p className="truncate text-[11.5px] text-[var(--text)]" title={item.filename}>
                  {item.filename}
                </p>
                <p className="text-[10px] text-[var(--text-3)]">
                  {new Date(item.createdAt).toLocaleString("zh-CN")} ·{" "}
                  {(item.size / 1024 / 1024).toFixed(2)} MB · {item.sha256.slice(0, 12)}…
                </p>
                <code className="mt-1 block truncate text-[10px] text-[#A5B4FC]" title={item.restoreCommand}>
                  {item.restoreCommand}
                </code>
              </div>
              <Badge tone={item.status === "ready" ? "aurora" : "warning"}>
                {STATUS_LABEL[item.status] ?? item.status}
              </Badge>
              <Button
                data-testid="backup-verify"
                size="sm"
                variant="ghost"
                disabled={busy === `verify:${item.id}`}
                onClick={() => review(item.id)}
              >
                校验
              </Button>
              <Button
                data-testid="backup-delete"
                size="sm"
                variant="ghost"
                disabled={busy === `delete:${item.id}`}
                onClick={() => remove(item.id)}
              >
                删除
              </Button>
              <Button data-testid="backup-copy" size="sm" variant="ghost" onClick={() => copy(item.restoreCommand)}>
                复制恢复命令
              </Button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
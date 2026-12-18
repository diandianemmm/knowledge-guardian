"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Badge, EmptyState } from "@/components/ui/feedback";
import { useToast } from "@/components/ui/toast";
import { cn, formatDateTime } from "@/lib/utils";
import { apiFetch } from "@/lib/api-client";
import { emitBunnyEvent } from "@/components/bunny";
import { ChatCenter, type ChatConversation, type ChatMessageData } from "@/components/ai/chat-center";
import {
  AlertCircle,
  CheckCircle,
  ChevronDown,
  KeyRound,
  Plus,
  Refresh,
  Sparkles,
  Trash2,
  Bot,
} from "@/components/icons";

type Model = {
  id: string;
  name: string;
  modelId: string;
  purpose: string;
  isDefault: boolean;
  status: string;
  lastError: string;
  lastCheckedAt: string | null;
  temperature: number;
  maxTokens: number;
  providerName: string;
  baseUrl: string;
  keyTail: string;
};

export function AIWorkspace({
  models,
  conversations,
  initialConversationId,
  initialMessages,
  samples,
  defaultModelId,
  purposes,
}: {
  models: Model[];
  conversations: ChatConversation[];
  initialConversationId: string;
  initialMessages: ChatMessageData[];
  samples: string[];
  defaultModelId: string;
  purposes: string[];
}) {
  const router = useRouter();
  const { toast } = useToast();
  const [modelsOpen, setModelsOpen] = useState(models.length === 0);
  const [dialog, setDialog] = useState<{ open: boolean; editing: Model | null }>({ open: false, editing: null });
  const [confirmDelete, setConfirmDelete] = useState<Model | null>(null);
  const [testingId, setTestingId] = useState("");
  const [pending, setPending] = useState(false);
  const [indexInfo, setIndexInfo] = useState<{
    stale: boolean;
    staleCount: number;
    indexVersion: string;
    embeddedCount: number;
    providerKind: string;
  } | null>(null);
  const [indexBusy, setIndexBusy] = useState(false);

  useEffect(() => {
    let alive = true;
    void (async () => {
      try {
        const response = await apiFetch("/api/ai/index");
        const payload = (await response.json()) as { ok: boolean; data?: typeof indexInfo };
        if (alive && payload.ok && payload.data) setIndexInfo(payload.data);
      } catch {
        // 索引状态只做提示，失败不打扰对话
      }
    })();
    return () => {
      alive = false;
    };
  }, []);

  async function rebuildIndex() {
    setIndexBusy(true);
    try {
      const response = await apiFetch("/api/ai/index", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "rebuild", limit: 20 }),
      });
      const payload = (await response.json()) as {
        ok: boolean;
        error?: string;
        data?: { summary?: { embedded: number; docs: number } };
      };
      if (!payload.ok) {
        toast(payload.error || "重建索引失败", "error");
        // 索引重建真实失败（服务端 ok=false）才报错误气泡，不与普通提示混用
        emitBunnyEvent("error", { reason: payload.error || "重建索引失败" });
        return;
      }
      toast(`已重建 ${payload.data?.summary?.docs ?? 0} 篇 / ${payload.data?.summary?.embedded ?? 0} 个向量`, "success");
      const refreshed = await apiFetch("/api/ai/index");
      const next = (await refreshed.json()) as { ok: boolean; data?: typeof indexInfo };
      if (next.ok && next.data) setIndexInfo(next.data);
    } finally {
      setIndexBusy(false);
    }
  }

  async function testModel(model: Model) {
    setTestingId(model.id);
    try {
      const response = await apiFetch(`/api/models/${model.id}/test`, { method: "POST" });
      const payload = (await response.json()) as {
        ok: boolean;
        error?: string;
        data?: { latencyMs: number };
      };
      if (!payload.ok) {
        toast(payload.error || "连接失败", "error");
      } else {
        toast(`连接成功，延迟 ${payload.data?.latencyMs ?? 0}ms`, "success");
      }
      router.refresh();
    } catch {
      toast("测试请求失败，请检查网络", "error");
    } finally {
      setTestingId("");
    }
  }

  async function setDefault(model: Model) {
    setPending(true);
    try {
      const response = await apiFetch(`/api/models/${model.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ isDefault: true }),
      });
      const payload = (await response.json()) as { ok: boolean; error?: string };
      if (!payload.ok) {
        toast(payload.error || "设置失败", "error");
        return;
      }
      toast("已设为默认模型", "success");
      router.refresh();
    } finally {
      setPending(false);
    }
  }

  async function removeModel(model: Model) {
    setPending(true);
    try {
      const response = await apiFetch(`/api/models/${model.id}`, { method: "DELETE" });
      const payload = (await response.json()) as { ok: boolean; error?: string };
      if (!payload.ok) {
        toast(payload.error || "删除失败", "error");
        return;
      }
      toast("模型已删除", "success");
      setConfirmDelete(null);
      router.refresh();
    } finally {
      setPending(false);
    }
  }

  const connected = models.filter((model) => model.status === "connected").length;

  return (
    <div className="space-y-4">
      <header className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-[11px] uppercase tracking-[0.16em] text-[var(--text-3)]">AI 智能中心</p>
          <h1 className="page-title mt-1">AI 知识引擎</h1>
          <p className="mt-1.5 text-[12.5px] text-[var(--text-2)]">
            已配置 {models.length} 个模型，{connected} 个连接正常 · 回答基于你自己的知识库，并附来源引用
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button data-testid="ai-add-model" variant="secondary" onClick={() => setDialog({ open: true, editing: null })}>
            <Plus size={15} /> 添加模型
          </Button>
          <Button variant="ghost" onClick={() => router.refresh()}>
            <Refresh size={15} /> 刷新
          </Button>
        </div>
      </header>

      <section className="panel overflow-hidden">
        <button
          type="button"
          onClick={() => setModelsOpen((value) => !value)}
          aria-expanded={modelsOpen}
          className="flex w-full items-center gap-2 px-4 py-3 text-left"
        >
          <Sparkles size={15} className="text-[var(--violet)]" />
          <span className="text-[13.5px] font-medium text-[var(--text)]">模型配置</span>
          <span className="text-[11.5px] text-[var(--text-3)]">
            {models.length === 0 ? "尚未添加" : `${connected}/${models.length} 可用`}
          </span>
          <ChevronDown size={16} className={cn("ml-auto text-[var(--text-3)] transition", modelsOpen && "rotate-180")} />
        </button>

        {modelsOpen ? (
          <div className="border-t border-[var(--border)] p-3">
            {models.length === 0 ? (
              <EmptyState
                icon={<Bot size={18} />}
                title="还没有配置模型"
                desc="添加任意 OpenAI 兼容服务：填写 API 地址（如 https://api.openai.com/v1）、模型 ID 与 API Key，然后点击测试连接。"
                action={
                  <Button variant="primary" onClick={() => setDialog({ open: true, editing: null })}>
                    <Plus size={15} /> 添加第一个模型
                  </Button>
                }
              />
            ) : (
              <div className="grid gap-2.5 lg:grid-cols-2">
                {models.map((model) => (
                  <article key={model.id} className="rounded-[10px] border border-[var(--border)] bg-[var(--surface-2)] p-3">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <h3 className="truncate text-[13px] font-medium text-[var(--text)]">{model.name}</h3>
                      {model.isDefault ? <Badge tone="ice">默认</Badge> : null}
                      <Badge
                        tone={
                          model.status === "connected" ? "aurora" : model.status === "failed" ? "danger" : "warning"
                        }
                      >
                        {model.status === "connected" ? "连接正常" : model.status === "failed" ? "连接失败" : "未验证"}
                      </Badge>
                    </div>
                    <p className="mt-1 truncate text-[11px] text-[var(--text-2)]">
                      {model.modelId} · {model.providerName || "自定义服务商"} · {model.baseUrl}
                    </p>
                    <p className="mt-0.5 flex items-center gap-1 text-[10.5px] text-[var(--text-3)]">
                      <KeyRound size={10} /> 密钥末四位 {model.keyTail || "—"} · 温度 {model.temperature} · 上限{" "}
                      {model.maxTokens} tokens
                      {model.lastCheckedAt ? ` · 上次检测 ${formatDateTime(model.lastCheckedAt)}` : ""}
                    </p>
                    {model.status === "failed" && model.lastError ? (
                      <p className="mt-1.5 line-clamp-2 rounded-md border border-[rgba(239,68,68,0.24)] bg-[rgba(239,68,68,0.06)] px-2 py-1 text-[10.5px] text-[var(--err)]">
                        {model.lastError}
                      </p>
                    ) : null}
                    <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                      <Button size="sm" variant="secondary" loading={testingId === model.id} onClick={() => testModel(model)}>
                        <CheckCircle size={13} /> 测试连接
                      </Button>
                      <Button size="sm" variant="ghost" disabled={model.isDefault || pending} onClick={() => setDefault(model)}>
                        设为默认
                      </Button>
                      <Button size="sm" variant="ghost" onClick={() => setDialog({ open: true, editing: model })}>
                        编辑
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        className="ml-auto text-[var(--err)] hover:text-[var(--err)]"
                        onClick={() => setConfirmDelete(model)}
                        aria-label={`删除模型 ${model.name}`}
                      >
                        <Trash2 size={13} />
                      </Button>
                    </div>
                  </article>
                ))}
              </div>
            )}
          </div>
        ) : null}
      </section>

      {indexInfo?.stale ? (
        <div className="flex flex-wrap items-center gap-2 rounded-[9px] border border-[rgba(245,158,11,0.28)] bg-[rgba(245,158,11,0.07)] px-3 py-2 text-[11px] text-[var(--warn)]">
          <AlertCircle size={12} className="shrink-0" />
          <span className="flex-1">
            索引版本不一致：{indexInfo.staleCount} 个向量由旧模型生成（当前 {indexInfo.indexVersion || "未配置提供方"}），重建后才会按新模型召回。
          </span>
          <button
            type="button"
            onClick={rebuildIndex}
            disabled={indexBusy}
            className="rounded-[6px] border border-[rgba(245,158,11,0.4)] px-2 py-0.5 text-[10.5px] disabled:opacity-50"
          >
            {indexBusy ? "重建中…" : "重建索引"}
          </button>
        </div>
      ) : null}

      <ChatCenter
        models={models.map((model) => ({
          id: model.id,
          name: model.name,
          status: model.status,
          isDefault: model.isDefault,
        }))}
        conversations={conversations}
        initialConversationId={initialConversationId}
        initialMessages={initialMessages}
        samples={samples}
        defaultModelId={defaultModelId}
      />

      <ModelDialog
        open={dialog.open}
        editing={dialog.editing}
        purposes={purposes}
        onClose={() => setDialog({ open: false, editing: null })}
        onSaved={() => router.refresh()}
      />

      <Dialog
        open={Boolean(confirmDelete)}
        onClose={() => setConfirmDelete(null)}
        title="删除这个模型配置？"
        desc="删除后对应服务商配置若无人使用也会一并移除，历史问答记录保留。"
        footer={
          <>
            <Button variant="ghost" onClick={() => setConfirmDelete(null)}>
              取消
            </Button>
            <Button variant="danger" loading={pending} onClick={() => confirmDelete && removeModel(confirmDelete)}>
              确认删除
            </Button>
          </>
        }
      >
        <p className="text-[13px] text-[var(--text)]">
          {confirmDelete?.name} · {confirmDelete?.modelId}
        </p>
      </Dialog>
    </div>
  );
}

function ModelDialog({
  open,
  editing,
  purposes,
  onClose,
  onSaved,
}: {
  open: boolean;
  editing: Model | null;
  purposes: string[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const { toast } = useToast();
  const [name, setName] = useState("");
  const [service, setService] = useState("OpenAI");
  const [baseUrl, setBaseUrl] = useState("https://api.openai.com/v1");
  const [modelId, setModelId] = useState("gpt-4o-mini");
  const [apiKey, setApiKey] = useState("");
  const [purpose, setPurpose] = useState(purposes[0] ?? "通用问答");
  const [isDefault, setIsDefault] = useState(false);
  const [temperature, setTemperature] = useState(0.3);
  const [maxTokens, setMaxTokens] = useState(1200);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!open) return;
    setError("");
    if (editing) {
      setName(editing.name);
      setService(editing.providerName || "OpenAI");
      setBaseUrl(editing.baseUrl);
      setModelId(editing.modelId);
      setApiKey("");
      setPurpose(editing.purpose);
      setIsDefault(editing.isDefault);
      setTemperature(editing.temperature);
      setMaxTokens(editing.maxTokens);
    } else {
      setName("");
      setService("OpenAI");
      setBaseUrl("https://api.openai.com/v1");
      setModelId("gpt-4o-mini");
      setApiKey("");
      setPurpose(purposes[0] ?? "通用问答");
      setIsDefault(false);
      setTemperature(0.3);
      setMaxTokens(1200);
    }
  }, [open, editing, purposes]);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!editing && !apiKey.trim()) {
      setError("首次添加必须填写 API Key");
      return;
    }
    setLoading(true);
    setError("");
    try {
      const response = await apiFetch(editing ? `/api/models/${editing.id}` : "/api/models", {
        method: editing ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name,
          service,
          baseUrl,
          modelId,
          purpose,
          isDefault,
          temperature,
          maxTokens,
          ...(apiKey.trim() ? { apiKey: apiKey.trim() } : {}),
        }),
      });
      const payload = (await response.json()) as { ok: boolean; error?: string };
      if (!payload.ok) {
        setError(payload.error || "保存失败");
        return;
      }
      toast(editing ? "模型已更新，建议重新测试连接" : "模型已添加，请点击「测试连接」验证", "success");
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
      title={editing ? "编辑模型" : "添加模型"}
      desc="支持任意兼容 OpenAI Chat Completions 协议的服务；密钥仅服务端加密保存。"
      width="max-w-xl"
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            取消
          </Button>
          <Button data-testid="ai-save-model" variant="primary" loading={loading} onClick={submit}>
            保存模型
          </Button>
        </>
      }
    >
      <form onSubmit={submit} className="space-y-3">
        {error ? (
          <p className="rounded-lg border border-[rgba(239,68,68,0.28)] bg-[rgba(239,68,68,0.07)] px-3 py-2 text-[12px] text-[var(--err)]">
            {error}
          </p>
        ) : null}
        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label className="label" htmlFor="ai-name">
              显示名称
            </label>
            <input
              id="ai-name"
              className="field"
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder="例如：GPT-4o mini"
              maxLength={60}
              required
            />
          </div>
          <div>
            <label className="label" htmlFor="ai-service">
              服务商
            </label>
            <input
              id="ai-service"
              className="field"
              value={service}
              onChange={(event) => setService(event.target.value)}
              placeholder="OpenAI / DeepSeek / 自建网关"
              maxLength={40}
            />
          </div>
        </div>
        <div>
          <label className="label" htmlFor="ai-base">
            API 地址（需包含版本路径）
          </label>
          <input
            id="ai-base"
            className="field"
            value={baseUrl}
            onChange={(event) => setBaseUrl(event.target.value)}
            placeholder="https://api.openai.com/v1"
            required
          />
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label className="label" htmlFor="ai-model">
              模型 ID
            </label>
            <input
              id="ai-model"
              className="field"
              value={modelId}
              onChange={(event) => setModelId(event.target.value)}
              placeholder="gpt-4o-mini"
              required
            />
          </div>
          <div>
            <label className="label" htmlFor="ai-key">
              API Key {editing ? "（留空表示不修改）" : ""}
            </label>
            <input
              id="ai-key"
              type="password"
              className="field"
              value={apiKey}
              onChange={(event) => setApiKey(event.target.value)}
              placeholder={editing ? "不修改请留空" : "sk-..."}
              autoComplete="off"
            />
          </div>
        </div>
        <div className="grid gap-3 sm:grid-cols-3">
          <div>
            <label className="label" htmlFor="ai-purpose">
              用途
            </label>
            <select
              id="ai-purpose"
              className="field"
              value={purpose}
              onChange={(event) => setPurpose(event.target.value)}
            >
              {purposes.map((item) => (
                <option key={item} value={item}>
                  {item}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="label" htmlFor="ai-temp">
              温度 {temperature.toFixed(1)}
            </label>
            <input
              id="ai-temp"
              type="range"
              min={0}
              max={1.5}
              step={0.1}
              value={temperature}
              onChange={(event) => setTemperature(Number(event.target.value))}
              className="w-full accent-[#6366F1]"
            />
          </div>
          <div>
            <label className="label" htmlFor="ai-tokens">
              最大 tokens
            </label>
            <input
              id="ai-tokens"
              type="number"
              min={128}
              max={8000}
              step={64}
              className="field"
              value={maxTokens}
              onChange={(event) => setMaxTokens(Number(event.target.value))}
            />
          </div>
        </div>
        <label className="flex items-center gap-2 text-[12px] text-[var(--text-2)]">
          <input
            type="checkbox"
            checked={isDefault}
            onChange={(event) => setIsDefault(event.target.checked)}
            className="h-3.5 w-3.5 accent-[#6366F1]"
          />
          设为默认模型（问答未指定模型时优先使用）
        </label>
      </form>
    </Dialog>
  );
}
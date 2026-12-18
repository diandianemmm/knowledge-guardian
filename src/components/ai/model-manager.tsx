"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Badge, EmptyState } from "@/components/ui/feedback";
import { useToast } from "@/components/ui/toast";
import { AI_PURPOSES } from "@/lib/constants";
import { cn, formatDateTime } from "@/lib/utils";
import {
  AlertCircle,
  Bot,
  CheckCircle,
  KeyRound,
  Pencil,
  Plus,
  Refresh,
  Sparkles,
  Trash2,
} from "@/components/icons";
import { apiFetch } from "@/lib/api-client";

export type ModelRow = {
  id: string;
  name: string;
  modelId: string;
  providerName: string;
  baseUrl: string;
  keyTail: string;
  purpose: string;
  status: string;
  lastError: string;
  lastCheckedAt: string | null;
  isDefault: boolean;
  temperature: number;
  maxTokens: number;
};

export function ModelManager({
  models,
  defaultModelId,
}: {
  models: ModelRow[];
  defaultModelId: string;
}) {
  const router = useRouter();
  const { toast } = useToast();
  const [dialog, setDialog] = useState<{ open: boolean; editing: ModelRow | null }>({
    open: false,
    editing: null,
  });
  const [confirmDelete, setConfirmDelete] = useState<ModelRow | null>(null);
  const [testingId, setTestingId] = useState("");
  const [pending, setPending] = useState(false);
  const [testResults, setTestResults] = useState<
    Record<string, { state: "testing" | "ok" | "error"; latencyMs?: number; error?: string }>
  >({});
  const [impact, setImpact] = useState<{
    loading: boolean;
    conversations: number;
    usages: number;
    isDefault: boolean;
    error: string;
  } | null>(null);

  const connected = models.filter((model) => model.status === "connected").length;
  const effectiveDefault = useMemo(
    () => models.find((model) => model.id === defaultModelId) ?? models.find((model) => model.isDefault),
    [models, defaultModelId],
  );

  async function testModel(model: ModelRow) {
    setTestingId(model.id);
    setTestResults((prev) => ({ ...prev, [model.id]: { state: "testing" } }));
    try {
      const response = await apiFetch(`/api/models/${model.id}/test`, { method: "POST" });
      const payload = (await response.json()) as {
        ok: boolean;
        error?: string;
        data?: { latencyMs: number };
      };
      if (!payload.ok) {
        const message = payload.error || "连接失败，请检查地址与密钥";
        setTestResults((prev) => ({ ...prev, [model.id]: { state: "error", error: message } }));
        toast(message, "error");
      } else {
        const latencyMs = payload.data?.latencyMs ?? 0;
        setTestResults((prev) => ({ ...prev, [model.id]: { state: "ok", latencyMs } }));
        toast(`连接成功，延迟 ${latencyMs}ms`, "success");
      }
      router.refresh();
    } catch {
      setTestResults((prev) => ({ ...prev, [model.id]: { state: "error", error: "请求失败，请检查网络" } }));
      toast("测试请求失败，请检查网络", "error");
    } finally {
      setTestingId("");
    }
  }

  // 删除前先取真实影响范围：会话数 / 调用记录数 / 是否仍是默认模型
  async function openDelete(model: ModelRow) {
    setConfirmDelete(model);
    setImpact({ loading: true, conversations: 0, usages: 0, isDefault: false, error: "" });
    try {
      const response = await apiFetch(`/api/models/${model.id}/impact`);
      const payload = (await response.json()) as {
        ok: boolean;
        error?: string;
        data?: { conversations: number; usages: number; isDefault: boolean };
      };
      if (!payload.ok || !payload.data) {
        setImpact({ loading: false, conversations: 0, usages: 0, isDefault: false, error: payload.error || "影响范围查询失败" });
        return;
      }
      setImpact({ loading: false, conversations: payload.data.conversations, usages: payload.data.usages, isDefault: payload.data.isDefault, error: "" });
    } catch {
      setImpact({ loading: false, conversations: 0, usages: 0, isDefault: false, error: "网络异常，未能获取影响范围" });
    }
  }

  async function setDefault(model: ModelRow) {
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
      toast(`已将「${model.name}」设为默认模型`, "success");
      router.refresh();
    } finally {
      setPending(false);
    }
  }

  async function remove(model: ModelRow) {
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
      setImpact(null);
      router.refresh();
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="space-y-5">
      <header className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="page-title">模型管理</h1>
          <p className="mt-1 text-[13px] text-[var(--text-2)]">
            统一管理 OpenAI 兼容服务：密钥服务端加密、只显示末四位，连接状态由真实测试写回。
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="secondary" onClick={() => router.refresh()}>
            <Refresh size={14} /> 刷新
          </Button>
          <Button data-testid="ai-add-model" variant="primary" onClick={() => setDialog({ open: true, editing: null })}>
            <Plus size={15} /> 添加模型
          </Button>
        </div>
      </header>

      <section className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {[
          { label: "模型总数", value: models.length, hint: "已配置的服务" },
          { label: "已连接", value: connected, hint: "通过真实连接测试" },
          { label: "默认模型", value: effectiveDefault?.name ?? "未设置", hint: effectiveDefault ? effectiveDefault.modelId : "问答时自动选择" },
          { label: "待验证", value: models.filter((m) => m.status !== "connected").length, hint: "需测试后才能问答" },
        ].map((item) => (
          <div key={item.label} className="panel p-4">
            <p className="text-[12px] text-[var(--text-2)]">{item.label}</p>
            <p className="mt-1.5 truncate text-[19px] font-semibold leading-tight text-[var(--text)]">{item.value}</p>
            <p className="mt-1 truncate text-[10.5px] text-[var(--text-3)]">{item.hint}</p>
          </div>
        ))}
      </section>

      {models.length === 0 ? (
        <div className="panel">
          <EmptyState
            icon={<Bot size={18} />}
            title="还没有配置模型"
            desc="添加任意 OpenAI 兼容服务：API 地址（如 https://api.deepseek.com/v1）、模型 ID 与 API Key，保存后点击「测试连接」验证。"
            action={
              <Button variant="primary" onClick={() => setDialog({ open: true, editing: null })}>
                <Plus size={15} /> 添加第一个模型
              </Button>
            }
          />
        </div>
      ) : (
        <>
          {/* 桌面表格：列宽固定，行内测试显示真实延迟或错误 */}
          <div className="panel hidden overflow-hidden md:block">
            <table data-testid="ai-model-table" className="w-full table-fixed text-left text-[12px]">
              <colgroup>
                <col className="w-[19%]" />
                <col className="w-[12%]" />
                <col className="w-[18%]" />
                <col className="w-[9%]" />
                <col className="w-[10%]" />
                <col className="w-[10%]" />
                <col className="w-[22%]" />
              </colgroup>
              <thead className="border-b border-[var(--border)] text-[11px] uppercase tracking-wide text-[var(--text-3)]">
                <tr>
                  <th className="px-4 py-2.5 font-normal">名称</th>
                  <th className="px-4 py-2.5 font-normal">提供方</th>
                  <th className="px-4 py-2.5 font-normal">模型 ID</th>
                  <th className="px-4 py-2.5 font-normal">用途</th>
                  <th className="px-4 py-2.5 font-normal">状态</th>
                  <th className="px-4 py-2.5 font-normal">延迟</th>
                  <th className="px-4 py-2.5 text-right font-normal">操作</th>
                </tr>
              </thead>
              <tbody>
                {models.map((model) => {
                  const test = testResults[model.id];
                  return (
                    <tr key={model.id} className="border-b border-[rgba(148,163,184,0.07)] last:border-0">
                      <td className="px-4 py-2.5">
                        <div className="flex min-w-0 items-center gap-1.5">
                          <span className="truncate text-[12.5px] text-[var(--text)]">{model.name}</span>
                          {model.isDefault || model.id === defaultModelId ? <Badge tone="ice">默认</Badge> : null}
                        </div>
                        <p className="mt-0.5 truncate text-[10.5px] text-[var(--text-3)]">末四位 {model.keyTail || "—"}</p>
                      </td>
                      <td className="truncate px-4 py-2.5 text-[var(--text-2)]">{model.providerName || "自定义服务"}</td>
                      <td className="truncate px-4 py-2.5 font-mono text-[11px] text-[var(--text)]">{model.modelId}</td>
                      <td className="truncate px-4 py-2.5 text-[var(--text-2)]">{model.purpose}</td>
                      <td className="px-4 py-2.5">
                        <Badge tone={model.status === "connected" ? "aurora" : model.status === "failed" ? "danger" : "warning"}>
                          {model.status === "connected" ? "连接正常" : model.status === "failed" ? "连接失败" : "未验证"}
                        </Badge>
                      </td>
                      <td className="px-4 py-2.5 text-[11px]">
                        {test?.state === "testing" ? (
                          <span className="text-[var(--text-3)]">测试中…</span>
                        ) : test?.state === "ok" ? (
                          <span className="text-[#86EFAC]">{test.latencyMs}ms</span>
                        ) : test?.state === "error" ? (
                          <span className="line-clamp-2 text-[#fca5a5]" title={test.error}>
                            {test.error}
                          </span>
                        ) : model.lastCheckedAt ? (
                          <span className="text-[var(--text-3)]">{model.status === "connected" ? "已通过" : "需重测"}</span>
                        ) : (
                          <span className="text-[var(--text-3)]">未测试</span>
                        )}
                      </td>
                      <td className="px-4 py-2.5">
                        <div className="flex items-center justify-end gap-0.5">
                          <Button
                            size="sm"
                            variant="ghost"
                            aria-label="测试连接"
                            loading={testingId === model.id}
                            onClick={() => testModel(model)}
                          >
                            <CheckCircle size={13} />
                          </Button>
                          <Button
                            size="sm"
                            variant="ghost"
                            aria-label="编辑模型"
                            onClick={() => setDialog({ open: true, editing: model })}
                          >
                            <Pencil size={13} />
                          </Button>
                          <Button
                            size="sm"
                            variant="ghost"
                            aria-label="删除模型"
                            className="text-[var(--err)]"
                            onClick={() => openDelete(model)}
                          >
                            <Trash2 size={13} />
                          </Button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* 移动端卡片：md 以下保留完整操作 */}
          <section className="grid gap-3 md:hidden">
          {models.map((model) => (
            <article key={model.id} className="panel panel-hover p-4">
              <div className="flex items-start gap-3">
                <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-[9px] border border-[var(--border)] bg-[rgba(99,102,241,0.10)] text-[#a5b4fc]">
                  <Bot size={17} />
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <h2 className="truncate text-[14px] font-medium text-[var(--text)]">{model.name}</h2>
                    {model.isDefault || model.id === defaultModelId ? <Badge tone="ice">默认</Badge> : null}
                    <Badge
                      tone={model.status === "connected" ? "aurora" : model.status === "failed" ? "danger" : "warning"}
                    >
                      {model.status === "connected" ? "连接正常" : model.status === "failed" ? "连接失败" : "未验证"}
                    </Badge>
                  </div>
                  <p className="mt-1 truncate text-[11.5px] text-[var(--text-2)]">
                    {model.providerName || "自定义服务商"} · {model.modelId}
                  </p>
                  <p className="mt-0.5 truncate text-[10.5px] text-[var(--text-3)]">{model.baseUrl}</p>
                </div>
              </div>

              <div className="mt-3 grid grid-cols-2 gap-2 rounded-[9px] border border-[var(--border)] bg-white/[0.02] px-3 py-2 text-[10.5px] text-[var(--text-3)] sm:grid-cols-4">
                <span className="flex items-center gap-1">
                  <KeyRound size={11} /> 末四位 {model.keyTail || "—"}
                </span>
                <span>用途 {model.purpose}</span>
                <span>温度 {model.temperature}</span>
                <span>{model.lastCheckedAt ? formatDateTime(model.lastCheckedAt) : "未测试"}</span>
              </div>

              {model.status === "failed" && model.lastError ? (
                <p className="mt-2 flex items-start gap-1.5 rounded-[8px] border border-[rgba(239,68,68,0.24)] bg-[rgba(239,68,68,0.06)] px-2.5 py-1.5 text-[10.5px] leading-relaxed text-[#fca5a5]">
                  <AlertCircle size={12} className="mt-0.5 shrink-0" />
                  <span className="line-clamp-2">{model.lastError}</span>
                </p>
              ) : null}

              <div className="mt-3 flex flex-wrap items-center gap-1.5 border-t border-[var(--border)] pt-3">
                <Button size="sm" variant="secondary" loading={testingId === model.id} onClick={() => testModel(model)}>
                  <CheckCircle size={13} /> 测试连接
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  disabled={pending || model.isDefault}
                  onClick={() => setDefault(model)}
                >
                  设为默认
                </Button>
                <Button size="sm" variant="ghost" onClick={() => setDialog({ open: true, editing: model })}>
                  <Pencil size={13} /> 编辑
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  className="ml-auto text-[var(--err)] hover:text-[#fca5a5]"
                  onClick={() => openDelete(model)}
                >
                  <Trash2 size={13} /> 删除
                </Button>
              </div>
            </article>
          ))}
          </section>
        </>
      )}

      <div className="flex flex-col gap-2 rounded-[12px] border border-[var(--border)] bg-white/[0.02] px-4 py-3 text-[11.5px] leading-relaxed text-[var(--text-3)] sm:flex-row sm:items-center sm:justify-between">
        <p>模型配置只对当前账户生效；删除模型不会删除历史会话与问答记录，只是不再绑定该模型。</p>
        <Link href="/ai" className="inline-flex items-center gap-1 text-[#a5b4fc] hover:text-white">
          <Sparkles size={12} /> 前往 AI 助手
        </Link>
      </div>

      <ModelDialog
        open={dialog.open}
        editing={dialog.editing}
        onClose={() => setDialog({ open: false, editing: null })}
        onSaved={() => router.refresh()}
      />

      <Dialog
        open={Boolean(confirmDelete)}
        onClose={() => setConfirmDelete(null)}
        title="删除这个模型配置？"
        desc="删除只移除模型与服务商配置；历史会话与问答记录保留，但不再绑定该模型。"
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
        <p className="text-[13px] text-[var(--text)]">
          {confirmDelete?.name} · {confirmDelete?.modelId}
        </p>
        <div data-testid="model-delete-impact" className="mt-2 rounded-[8px] border border-[var(--border)] bg-white/[0.02] px-3 py-2.5 text-[12px] leading-relaxed text-[var(--text-2)]">
          {impact?.loading ? (
            <p className="text-[var(--text-3)]">正在统计影响范围…</p>
          ) : impact?.error ? (
            <p className="text-[#fca5a5]">{impact.error}（仍可删除，但不显示确切引用数）</p>
          ) : impact ? (
            <ul className="space-y-1">
              <li>引用会话：{impact.conversations} 个（保留，脱离模型绑定）</li>
              <li>调用记录：{impact.usages} 条（保留，用于审计）</li>
              <li>{impact.isDefault ? "该模型当前是默认模型，删除后需重新选择默认模型" : "该模型不是默认模型"}</li>
            </ul>
          ) : null}
        </div>
      </Dialog>
    </div>
  );
}

function ModelDialog({
  open,
  editing,
  onClose,
  onSaved,
}: {
  open: boolean;
  editing: ModelRow | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const { toast } = useToast();
  const [name, setName] = useState("");
  const [service, setService] = useState("OpenAI");
  const [baseUrl, setBaseUrl] = useState("https://api.openai.com/v1");
  const [modelId, setModelId] = useState("gpt-4o-mini");
  const [apiKey, setApiKey] = useState("");
  const [purpose, setPurpose] = useState(AI_PURPOSES[0] ?? "通用问答");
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
      setPurpose(AI_PURPOSES[0] ?? "通用问答");
      setIsDefault(false);
      setTemperature(0.3);
      setMaxTokens(1200);
    }
  }, [open, editing]);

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
          <p className="rounded-[8px] border border-[rgba(239,68,68,0.28)] bg-[rgba(239,68,68,0.07)] px-3 py-2 text-[12px] text-[#fca5a5]">
            {error}
          </p>
        ) : null}
        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label className="label" htmlFor="mm-name">
              显示名称
            </label>
            <input id="mm-name" className="field" value={name} onChange={(e) => setName(e.target.value)} maxLength={60} required />
          </div>
          <div>
            <label className="label" htmlFor="mm-service">
              服务商
            </label>
            <input id="mm-service" className="field" value={service} onChange={(e) => setService(e.target.value)} maxLength={40} />
          </div>
        </div>
        <div>
          <label className="label" htmlFor="mm-base">
            API 地址（含版本路径）
          </label>
          <input id="mm-base" className="field" value={baseUrl} onChange={(e) => setBaseUrl(e.target.value)} required />
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label className="label" htmlFor="mm-model">
              模型 ID
            </label>
            <input id="mm-model" className="field" value={modelId} onChange={(e) => setModelId(e.target.value)} required />
          </div>
          <div>
            <label className="label" htmlFor="mm-key">
              API Key {editing ? "（留空不修改）" : ""}
            </label>
            <input
              id="mm-key"
              type="password"
              className="field"
              value={apiKey}
              onChange={(e) => setApiKey(e.target.value)}
              autoComplete="off"
              placeholder={editing ? "不修改请留空" : "sk-..."}
            />
          </div>
        </div>
        <div className="grid gap-3 sm:grid-cols-3">
          <div>
            <label className="label" htmlFor="mm-purpose">
              用途
            </label>
            <select id="mm-purpose" className="field" value={purpose} onChange={(e) => setPurpose(e.target.value)}>
              {AI_PURPOSES.map((item) => (
                <option key={item} value={item}>
                  {item}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="label" htmlFor="mm-temp">
              温度 {temperature.toFixed(1)}
            </label>
            <input
              id="mm-temp"
              type="range"
              min={0}
              max={1.5}
              step={0.1}
              value={temperature}
              onChange={(e) => setTemperature(Number(e.target.value))}
              className="w-full accent-[var(--accent)]"
            />
          </div>
          <div>
            <label className="label" htmlFor="mm-tokens">
              最大 tokens
            </label>
            <input
              id="mm-tokens"
              type="number"
              min={128}
              max={8000}
              step={64}
              className="field"
              value={maxTokens}
              onChange={(e) => setMaxTokens(Number(e.target.value))}
            />
          </div>
        </div>
        <label className="flex items-center gap-2 text-[12px] text-[var(--text-2)]">
          <input
            type="checkbox"
            checked={isDefault}
            onChange={(e) => setIsDefault(e.target.checked)}
            className="h-3.5 w-3.5 accent-[var(--accent)]"
          />
          设为默认模型（问答未指定模型时优先使用）
        </label>
        <p className={cn("helper rounded-[8px] border border-[var(--border)] bg-white/[0.02] px-3 py-2")}>
          安全提示：API Key 仅加密存储在服务端，界面只显示末四位；测试连接会真实请求该地址。
        </p>
      </form>
    </Dialog>
  );
}
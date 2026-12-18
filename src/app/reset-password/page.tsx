"use client";

import { Suspense, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Button } from "@/components/ui/button";
import { AlertCircle, Lock } from "@/components/icons";
import { BrandMark } from "@/components/brand";

function ResetForm() {
  const params = useSearchParams();
  const [token, setToken] = useState(params.get("token") ?? "");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState("");

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setError("");
    if (password !== confirm) {
      setError("两次输入的密码不一致");
      return;
    }
    setBusy(true);
    try {
      const response = await fetch("/api/auth/password/reset", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token, password }),
      });
      const payload = (await response.json()) as { ok: boolean; error?: string };
      if (!response.ok || !payload.ok) {
        setError(payload.error || "重置失败，请检查令牌是否过期");
        return;
      }
      setDone(true);
    } catch {
      setError("网络异常，请稍后重试");
    } finally {
      setBusy(false);
    }
  }

  if (done) {
    return (
      <div className="space-y-3">
        <p className="rounded-xl border border-[rgba(34,197,94,0.28)] bg-[rgba(34,197,94,0.07)] px-3 py-2.5 text-[12.5px] leading-relaxed text-[var(--ok)]">
          密码已重置，所有旧的登录会话已失效，请用新密码重新登录。
        </p>
        <Link
          href="/login"
          className="inline-flex h-9 items-center justify-center rounded-xl bg-[var(--accent)] px-4 text-[13px] font-medium text-white transition hover:bg-[var(--accent-hover)]"
        >
          去登录
        </Link>
      </div>
    );
  }

  return (
    <form onSubmit={submit} className="space-y-4" noValidate>
      {error ? (
        <div className="flex items-start gap-2 rounded-xl border border-[rgba(239,68,68,0.28)] bg-[rgba(239,68,68,0.07)] px-3 py-2.5 text-[12.5px] text-[var(--err)]">
          <AlertCircle size={15} className="mt-0.5 shrink-0" />
          <span>{error}</span>
        </div>
      ) : null}
      <div>
        <label className="label" htmlFor="reset-token">
          重置令牌（15 分钟内有效，一次性）
        </label>
        <input
          id="reset-token"
          className="field font-mono text-[12px]"
          value={token}
          onChange={(event) => setToken(event.target.value)}
          placeholder="从服务端日志或通知中获取"
          required
        />
      </div>
      <div>
        <label className="label" htmlFor="reset-password">
          新密码（至少 8 位）
        </label>
        <div className="relative">
          <Lock size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[var(--text-3)]" />
          <input
            id="reset-password"
            type="password"
            className="field pl-9"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            autoComplete="new-password"
            minLength={8}
            required
          />
        </div>
      </div>
      <div>
        <label className="label" htmlFor="reset-confirm">
          确认新密码
        </label>
        <input
          id="reset-confirm"
          type="password"
          className="field"
          value={confirm}
          onChange={(event) => setConfirm(event.target.value)}
          autoComplete="new-password"
          required
        />
      </div>
      <Button type="submit" variant="primary" size="lg" className="w-full" loading={busy}>
        {busy ? "重置中…" : "重置密码"}
      </Button>
    </form>
  );
}

export default function ResetPasswordPage() {
  return (
    <main className="flex min-h-screen items-center justify-center px-4 py-10">
      <div className="w-full max-w-[420px]">
        <div className="mb-6">
          <BrandMark />
        </div>
        <div className="panel p-6 sm:p-7">
          <h1 className="text-[19px] font-semibold tracking-tight text-[var(--text)]">重置密码</h1>
          <p className="mt-1 text-[12.5px] leading-relaxed text-[var(--text-2)]">
            使用一次性令牌设置新密码；重置后该账户的所有登录会话立即失效。
          </p>
          <div className="mt-5">
            <Suspense fallback={<div className="h-64 skeleton" />}>
              <ResetForm />
            </Suspense>
          </div>
          <p className="mt-4 text-center text-[12px] text-[var(--text-2)]">
            <Link href="/login" className="underline decoration-[rgba(148,163,184,0.4)] underline-offset-4 hover:text-white">
              返回登录
            </Link>
          </p>
        </div>
      </div>
    </main>
  );
}
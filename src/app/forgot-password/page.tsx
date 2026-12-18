"use client";

import { useState } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { AlertCircle, Mail } from "@/components/icons";
import { BrandMark } from "@/components/brand";

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [hint, setHint] = useState("");
  const [error, setError] = useState("");

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/auth/password/forgot", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email }),
      });
      const payload = (await response.json()) as { ok: boolean; error?: string; data?: { hint?: string } };
      if (!response.ok || !payload.ok) {
        setError(payload.error || "提交失败，请稍后重试");
        return;
      }
      setDone(true);
      setHint(payload.data?.hint ?? "");
    } catch {
      setError("网络异常，请稍后重试");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="flex min-h-screen items-center justify-center px-4 py-10">
      <div className="w-full max-w-[420px]">
        <div className="mb-6">
          <BrandMark />
        </div>
        <div className="panel p-6 sm:p-7">
          <h1 className="text-[19px] font-semibold tracking-tight text-[var(--text)]">找回密码</h1>
          <p className="mt-1 text-[12.5px] leading-relaxed text-[var(--text-2)]">
            输入注册邮箱。为防枚举，无论邮箱是否存在，结果与提示都相同。
          </p>
          {done ? (
            <div className="mt-5 space-y-3">
              <p className="rounded-xl border border-[rgba(34,197,94,0.28)] bg-[rgba(34,197,94,0.07)] px-3 py-2.5 text-[12.5px] leading-relaxed text-[var(--ok)]">
                如果该邮箱已注册，重置令牌已生成（15 分钟内有效，一次性使用）。
              </p>
              {hint ? <p className="text-[11.5px] leading-relaxed text-[var(--text-3)]">{hint}</p> : null}
              <Link
                href="/reset-password"
                className="inline-flex h-9 items-center justify-center rounded-xl bg-[var(--accent)] px-4 text-[13px] font-medium text-white transition hover:bg-[var(--accent-hover)]"
              >
                我已有令牌，去重置密码
              </Link>
            </div>
          ) : (
            <form onSubmit={submit} className="mt-5 space-y-4" noValidate>
              {error ? (
                <div className="flex items-start gap-2 rounded-xl border border-[rgba(239,68,68,0.28)] bg-[rgba(239,68,68,0.07)] px-3 py-2.5 text-[12.5px] text-[var(--err)]">
                  <AlertCircle size={15} className="mt-0.5 shrink-0" />
                  <span>{error}</span>
                </div>
              ) : null}
              <div>
                <label className="label" htmlFor="forgot-email">
                  邮箱
                </label>
                <div className="relative">
                  <Mail size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[var(--text-3)]" />
                  <input
                    id="forgot-email"
                    type="email"
                    className="field pl-9"
                    placeholder="you@example.com"
                    value={email}
                    onChange={(event) => setEmail(event.target.value)}
                    autoComplete="email"
                    required
                  />
                </div>
              </div>
              <Button type="submit" variant="primary" size="lg" className="w-full" loading={busy}>
                {busy ? "提交中…" : "发送重置令牌"}
              </Button>
            </form>
          )}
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
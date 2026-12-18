"use client";

import { useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";
import { AlertCircle, Eye, EyeOff, Lock, Mail, UserIcon } from "@/components/icons";

type Mode = "login" | "register";

type AuthResponse = {
  ok: boolean;
  error?: string;
  data?: { twoFactorRequired?: boolean; challengeToken?: string; emailVerified?: boolean };
};

export function AuthForm({ mode }: { mode: Mode }) {
  const router = useRouter();
  const params = useSearchParams();
  const { toast } = useToast();
  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [challengeToken, setChallengeToken] = useState("");
  const [code, setCode] = useState("");

  const isRegister = mode === "register";
  const twoFactorStage = challengeToken !== "";

  function goNext(emailVerified?: boolean) {
    if (isRegister && emailVerified === false) {
      toast("账户已创建；邮箱待验证（开发模式：令牌写入服务端 storage/dev/tokens.log）", "success");
    } else {
      toast(isRegister ? "账户已创建，正在进入工作台" : "登录成功", "success");
    }
    const next = params.get("next");
    router.replace(next && next.startsWith("/") ? next : "/dashboard");
    router.refresh();
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setError("");

    // 第二步：两步验证码
    if (twoFactorStage) {
      const cleaned = code.trim();
      if (!/^(\d{6}|[0-9A-Fa-f]{5}-[0-9A-Fa-f]{5})$/.test(cleaned)) {
        setError("请输入验证器中的 6 位动态码，或一个恢复码");
        return;
      }
      setLoading(true);
      try {
        const response = await fetch("/api/auth/login/2fa", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ challengeToken, code: cleaned }),
        });
        const payload = (await response.json()) as AuthResponse;
        if (!response.ok || !payload.ok) {
          setError(payload.error || "两步验证失败");
          return;
        }
        toast("两步验证通过", "success");
        goNext();
      } catch {
        setError("网络异常，请检查服务是否正常运行");
      } finally {
        setLoading(false);
      }
      return;
    }

    if (isRegister && password !== confirm) {
      setError("两次输入的密码不一致");
      return;
    }
    setLoading(true);
    try {
      const response = await fetch(`/api/auth/${mode}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(isRegister ? { email, name, password } : { email, password }),
      });
      const payload = (await response.json()) as AuthResponse;
      if (!response.ok || !payload.ok) {
        setError(payload.error || "操作失败，请稍后重试");
        return;
      }
      if (!isRegister && payload.data?.twoFactorRequired && payload.data.challengeToken) {
        setChallengeToken(payload.data.challengeToken);
        setCode("");
        toast("需要两步验证：请输入验证器中的 6 位动态码", "success");
        return;
      }
      goNext(payload.data?.emailVerified);
    } catch {
      setError("网络异常，请检查服务是否正常运行");
    } finally {
      setLoading(false);
    }
  }

  return (
    <form onSubmit={submit} className="space-y-4" noValidate>
      {error ? (
        <div className="flex items-start gap-2 rounded-xl border border-[rgba(239,68,68,0.28)] bg-[rgba(239,68,68,0.07)] px-3 py-2.5 text-[12.5px] text-[var(--err)]">
          <AlertCircle size={15} className="mt-0.5 shrink-0" />
          <span>{error}</span>
        </div>
      ) : null}

      {twoFactorStage ? (
        <div className="space-y-3">
          <p className="rounded-xl border border-[rgba(99,102,241,0.28)] bg-[rgba(99,102,241,0.07)] px-3 py-2.5 text-[12.5px] leading-relaxed text-[#C4B5FD]">
            该账户已启用两步验证。请输入验证器 App 中的 6 位动态码（也可使用一个一次性恢复码）。
          </p>
          <div>
            <label className="label" htmlFor="totp-code">
              动态验证码
            </label>
            <div className="relative">
              <Lock size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[var(--text-3)]" />
              <input
                id="totp-code"
                className="field pl-9 font-mono tracking-[0.2em]"
                placeholder="123456 或 XXXXX-XXXXX"
                value={code}
                onChange={(event) => setCode(event.target.value)}
                autoComplete="one-time-code"
                maxLength={20}
                required
              />
            </div>
          </div>
          <Button type="submit" variant="primary" size="lg" className="w-full" loading={loading}>
            {loading ? "验证中…" : "验证并登录"}
          </Button>
          <button
            type="button"
            className="w-full text-center text-[12px] text-[var(--text-2)] underline decoration-[rgba(148,163,184,0.4)] underline-offset-4 hover:text-white"
            onClick={() => setChallengeToken("")}
          >
            返回重新登录
          </button>
        </div>
      ) : (
        <>
          {isRegister ? (
            <div>
              <label className="label" htmlFor="name">
                昵称
              </label>
              <div className="relative">
                <UserIcon size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[var(--text-3)]" />
                <input
                  id="name"
                  className="field pl-9"
                  placeholder="你希望被如何称呼"
                  value={name}
                  onChange={(event) => setName(event.target.value)}
                  autoComplete="nickname"
                  maxLength={40}
                  required
                />
              </div>
            </div>
          ) : null}

          <div>
            <label className="label" htmlFor="email">
              邮箱
            </label>
            <div className="relative">
              <Mail size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[var(--text-3)]" />
              <input
                id="email"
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

          <div>
            <label className="label" htmlFor="password">
              密码
            </label>
            <div className="relative">
              <Lock size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[var(--text-3)]" />
              <input
                id="password"
                type={showPassword ? "text" : "password"}
                className="field pl-9 pr-10"
                placeholder={isRegister ? "至少 8 位字符" : "输入登录密码"}
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                autoComplete={isRegister ? "new-password" : "current-password"}
                minLength={isRegister ? 8 : undefined}
                required
              />
              <button
                type="button"
                onClick={() => setShowPassword((value) => !value)}
                aria-label={showPassword ? "隐藏密码" : "显示密码"}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-md p-1 text-[var(--text-3)] transition hover:text-[#A9C2DD]"
              >
                {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
              </button>
            </div>
          </div>

          {isRegister ? (
            <div>
              <label className="label" htmlFor="confirm">
                确认密码
              </label>
              <div className="relative">
                <Lock size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[var(--text-3)]" />
                <input
                  id="confirm"
                  type={showPassword ? "text" : "password"}
                  className="field pl-9"
                  placeholder="再次输入密码"
                  value={confirm}
                  onChange={(event) => setConfirm(event.target.value)}
                  autoComplete="new-password"
                  required
                />
              </div>
            </div>
          ) : null}

          <Button type="submit" variant="primary" size="lg" className="w-full" loading={loading}>
            {loading ? "处理中…" : isRegister ? "创建账户" : "登录"}
          </Button>

          {!isRegister ? (
            <p className="text-right text-[12px]">
              <Link
                href="/forgot-password"
                className="text-[var(--text-2)] underline decoration-[rgba(148,163,184,0.4)] underline-offset-4 hover:text-white"
              >
                忘记密码？
              </Link>
            </p>
          ) : null}

          <p className="text-center text-[12.5px] text-[var(--text-2)]">
            {isRegister ? "已有账户？" : "还没有账户？"}
            <Link
              href={isRegister ? "/login" : "/register"}
              className="ml-1 text-[#A5B4FC] underline decoration-[rgba(99,102,241,0.4)] underline-offset-4 hover:text-white"
            >
              {isRegister ? "直接登录" : "立即注册"}
            </Link>
          </p>
        </>
      )}
    </form>
  );
}
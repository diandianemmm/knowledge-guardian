"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { BackupPanel } from "@/components/settings/backup-panel";
import { Badge } from "@/components/ui/feedback";
import { useToast } from "@/components/ui/toast";
import { applyTheme } from "@/components/shell/theme-bridge";
import { Dialog } from "@/components/ui/dialog";
import { cn, formatDate } from "@/lib/utils";
import { apiFetch } from "@/lib/api-client";
import { Download, KeyRound, Lock, Rabbit, Search, Shield, Upload, UserIcon } from "@/components/icons";

type Profile = {
  name: string;
  email: string;
  bio: string;
  avatarColor: string;
  emailVerified: boolean;
  twoFactorEnabled: boolean;
  createdAt: string;
};

type Settings = {
  theme: string;
  accent: string;
  density: string;
  bunnyEnabled: boolean;
  bunnyPaused: boolean;
  aiReadScope: string;
  defaultModelId: string;
};

const COLORS = ["#6366F1", "#22C55E", "#8B5CF6", "#F59E0B", "#EF4444", "#86EFAC"];

export function SettingsWorkspace({
  profile,
  settings,
  counts,
  models,
}: {
  profile: Profile;
  settings: Settings;
  counts: { knowledge: number; links: number; memories: number; sessions: number };
  models: { id: string; name: string; status: string }[];
}) {
  const router = useRouter();
  const { toast } = useToast();

  const [name, setName] = useState(profile.name);
  const [bio, setBio] = useState(profile.bio);
  const [avatarColor, setAvatarColor] = useState(profile.avatarColor);
  const [savingProfile, setSavingProfile] = useState(false);
  const [activeSection, setActiveSection] = useState("profile");
  // 点击锚点后的平滑滚动期间暂停滚动推算：两栏布局下靠后的分区（备份/危险区）
  // 受页面高度限制无法滚到顶栏判据线，若不暂停会被底部规则抢走 highlight。
  const anchorScrollRef = useRef(false);

  // 分区锚点滚动联动：已滚过顶栏（约 96px）的最后一个分区即当前分区；
  // 滚到底部时强制最后一块高亮，避免短区块永远轮不到。
  useEffect(() => {
    const ids = ["profile", "security", "appearance", "bunny", "data", "backup", "danger"];
    const elements = ids
      .map((id) => document.getElementById(id))
      .filter((el): el is HTMLElement => Boolean(el));
    if (elements.length === 0) return;
    const update = () => {
      if (anchorScrollRef.current) return;
      const atBottom =
        window.scrollY + window.innerHeight >= document.documentElement.scrollHeight - 8;
      if (atBottom) {
        setActiveSection(elements[elements.length - 1].id);
        return;
      }
      let current = elements[0].id;
      for (const element of elements) {
        if (element.getBoundingClientRect().top - 96 <= 0) current = element.id;
      }
      setActiveSection(current);
    };
    // 用户主动滚动（滚轮/触摸/按键）后恢复推算，锚点选择不长期锁死
    const release = () => {
      anchorScrollRef.current = false;
    };
    update();
    window.addEventListener("scroll", update, { passive: true });
    window.addEventListener("resize", update);
    window.addEventListener("wheel", release, { passive: true });
    window.addEventListener("touchstart", release, { passive: true });
    window.addEventListener("keydown", release);
    return () => {
      window.removeEventListener("scroll", update);
      window.removeEventListener("resize", update);
      window.removeEventListener("wheel", release);
      window.removeEventListener("touchstart", release);
      window.removeEventListener("keydown", release);
    };
  }, []);

  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [savingPassword, setSavingPassword] = useState(false);
  const [passwordError, setPasswordError] = useState("");

  const [verifyBusy, setVerifyBusy] = useState(false);
  const [verifyHint, setVerifyHint] = useState("");
  const [twoFaBusy, setTwoFaBusy] = useState(false);
  const [twoFaError, setTwoFaError] = useState("");
  const [twoFaPassword, setTwoFaPassword] = useState("");
  const [twoFaSecret, setTwoFaSecret] = useState("");
  const [twoFaUri, setTwoFaUri] = useState("");
  const [twoFaCode, setTwoFaCode] = useState("");
  const [twoFaCodes, setTwoFaCodes] = useState<string[]>([]);

  async function resendVerification() {
    setVerifyBusy(true);
    setVerifyHint("");
    try {
      const response = await apiFetch("/api/auth/email/verify-request", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
      });
      const payload = (await response.json()) as { ok: boolean; error?: string; data?: { hint?: string } };
      if (!payload.ok) {
        toast(payload.error || "发送失败", "error");
        return;
      }
      setVerifyHint(payload.data?.hint ?? "验证令牌已生成");
      toast("验证令牌已生成（开发模式）", "success");
    } catch {
      toast("网络异常，请稍后重试", "error");
    } finally {
      setVerifyBusy(false);
    }
  }

  async function setupTwoFa() {
    setTwoFaBusy(true);
    setTwoFaError("");
    try {
      const response = await apiFetch("/api/account/2fa/setup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password: twoFaPassword }),
      });
      const payload = (await response.json()) as {
        ok: boolean;
        error?: string;
        data?: { secret?: string; uri?: string };
      };
      if (!payload.ok || !payload.data?.secret) {
        setTwoFaError(payload.error || "生成密钥失败");
        return;
      }
      setTwoFaSecret(payload.data.secret);
      setTwoFaUri(payload.data.uri ?? "");
      setTwoFaCode("");
    } catch {
      setTwoFaError("网络异常，请稍后重试");
    } finally {
      setTwoFaBusy(false);
    }
  }

  async function enableTwoFa() {
    setTwoFaBusy(true);
    setTwoFaError("");
    try {
      const response = await apiFetch("/api/account/2fa/enable", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code: twoFaCode }),
      });
      const payload = (await response.json()) as {
        ok: boolean;
        error?: string;
        data?: { recoveryCodes?: string[] };
      };
      if (!payload.ok) {
        setTwoFaError(payload.error || "启用失败");
        return;
      }
      setTwoFaCodes(payload.data?.recoveryCodes ?? []);
      setTwoFaPassword("");
      setTwoFaCode("");
      setTwoFaSecret("");
      toast("两步验证已启用，请保存恢复码", "success");
      router.refresh();
    } catch {
      setTwoFaError("网络异常，请稍后重试");
    } finally {
      setTwoFaBusy(false);
    }
  }

  async function disableTwoFa() {
    setTwoFaBusy(true);
    setTwoFaError("");
    try {
      const response = await apiFetch("/api/account/2fa/disable", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password: twoFaPassword, code: twoFaCode }),
      });
      const payload = (await response.json()) as { ok: boolean; error?: string };
      if (!payload.ok) {
        setTwoFaError(payload.error || "关闭失败");
        return;
      }
      setTwoFaPassword("");
      setTwoFaCode("");
      toast("两步验证已关闭", "success");
      router.refresh();
    } catch {
      setTwoFaError("网络异常，请稍后重试");
    } finally {
      setTwoFaBusy(false);
    }
  }

  const [prefs, setPrefs] = useState(settings);
  const [savingPrefs, setSavingPrefs] = useState(false);

  const [importOpen, setImportOpen] = useState(false);
  const [importFormat, setImportFormat] = useState("json");
  const [importContent, setImportContent] = useState("");
  const [importStrategy, setImportStrategy] = useState("skip");
  const [preview, setPreview] = useState<{
    total: number;
    duplicates: number;
    items: { title: string; type: string; length: number; duplicate: boolean }[];
  } | null>(null);
  const [importing, setImporting] = useState(false);
  const [importError, setImportError] = useState("");

  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deletePassword, setDeletePassword] = useState("");
  const [deletePhrase, setDeletePhrase] = useState("");
  const [deleteAck, setDeleteAck] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState("");

  async function deleteAccount() {
    if (!deleteAck) {
      setDeleteError("请先勾选「我已导出完整数据包」");
      return;
    }
    setDeleting(true);
    setDeleteError("");
    try {
      const response = await apiFetch("/api/account", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          password: deletePassword,
          confirmPhrase: deletePhrase,
          acknowledgedExport: deleteAck,
        }),
      });
      const payload = (await response.json()) as { ok: boolean; error?: string };
      if (!payload.ok) {
        setDeleteError(payload.error || "注销失败");
        return;
      }
      window.location.href = "/login";
    } catch {
      setDeleteError("网络异常，注销未完成");
    } finally {
      setDeleting(false);
    }
  }

  async function savePreferences(patch: Partial<Settings>) {
    setSavingPrefs(true);
    try {
      const response = await apiFetch("/api/settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(patch),
      });
      const payload = (await response.json()) as { ok: boolean; error?: string };
      if (!payload.ok) {
        toast(payload.error || "设置保存失败", "error");
        return;
      }
      setPrefs((prev) => ({ ...prev, ...patch }));
      if (patch.theme) {
        applyTheme(patch.theme);
        try {
          window.localStorage.setItem("kg_theme", patch.theme);
        } catch {
          // 隐私模式下 localStorage 不可用，忽略即可
        }
      }
      toast("设置已保存", "success");
      router.refresh();
    } catch {
      toast("网络异常，设置未保存", "error");
    } finally {
      setSavingPrefs(false);
    }
  }

  async function saveProfile(event: React.FormEvent) {
    event.preventDefault();
    setSavingProfile(true);
    try {
      const response = await apiFetch("/api/account", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, bio, avatarColor }),
      });
      const payload = (await response.json()) as { ok: boolean; error?: string };
      if (!payload.ok) {
        toast(payload.error || "保存失败", "error");
        return;
      }
      toast("资料已更新", "success");
      router.refresh();
    } finally {
      setSavingProfile(false);
    }
  }

  async function changePassword(event: React.FormEvent) {
    event.preventDefault();
    setPasswordError("");
    if (newPassword !== confirmPassword) {
      setPasswordError("两次输入的新密码不一致");
      return;
    }
    setSavingPassword(true);
    try {
      const response = await apiFetch("/api/account/password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ currentPassword, newPassword }),
      });
      const payload = (await response.json()) as { ok: boolean; error?: string };
      if (!payload.ok) {
        setPasswordError(payload.error || "修改失败");
        return;
      }
      toast("密码已修改，其他设备已退出登录", "success");
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      router.refresh();
    } catch {
      setPasswordError("网络异常，请稍后重试");
    } finally {
      setSavingPassword(false);
    }
  }

  async function runPreview() {
    setImportError("");
    setPreview(null);
    if (!importContent.trim()) {
      setImportError("请粘贴内容或选择文件");
      return;
    }
    setImporting(true);
    try {
      const response = await apiFetch("/api/import", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ content: importContent, format: importFormat, preview: true }),
      });
      const payload = (await response.json()) as {
        ok: boolean;
        error?: string;
        data?: { total: number; duplicates: number; items: { title: string; type: string; length: number; duplicate: boolean }[] };
      };
      if (!payload.ok || !payload.data) {
        setImportError(payload.error || "解析失败");
        return;
      }
      setPreview(payload.data);
    } catch {
      setImportError("网络异常，未能解析文件");
    } finally {
      setImporting(false);
    }
  }

  async function commitImport() {
    setImporting(true);
    setImportError("");
    try {
      const response = await apiFetch("/api/import", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          content: importContent,
          format: importFormat,
          strategy: importStrategy,
          preview: false,
        }),
      });
      const payload = (await response.json()) as {
        ok: boolean;
        error?: string;
        data?: { created: number; updated: number; skipped: number };
      };
      if (!payload.ok || !payload.data) {
        setImportError(payload.error || "导入失败");
        return;
      }
      toast(
        `导入完成：新建 ${payload.data.created}、覆盖 ${payload.data.updated}、跳过 ${payload.data.skipped}`,
        "success",
      );
      setImportOpen(false);
      setImportContent("");
      setPreview(null);
      router.refresh();
    } catch {
      setImportError("网络异常，导入未完成");
    } finally {
      setImporting(false);
    }
  }

  async function readFile(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) {
      setImportError("文件超过 5MB，请拆分后再导入");
      return;
    }
    const text = await file.text();
    setImportContent(text);
    const ext = file.name.split(".").pop()?.toLowerCase() ?? "";
    if (["json", "md", "txt", "csv"].includes(ext)) setImportFormat(ext === "txt" ? "txt" : ext);
    setImportError("");
    event.target.value = "";
  }

  return (
    <div className="space-y-4">
      <header>
        <h1 className="text-[21px] font-semibold tracking-tight text-[var(--text)]">设置</h1>
        <p className="mt-0.5 text-[12.5px] text-[var(--text-2)]">
          账户、安全、外观、桌宠与数据管理 · 注册于 {formatDate(profile.createdAt)}
        </p>
      </header>

      <nav className="panel flex flex-wrap items-center gap-1.5 p-2.5" aria-label="设置分区导航">
        {[
          { id: "profile", label: "个人资料" },
          { id: "security", label: "账户安全" },
          { id: "appearance", label: "外观与偏好" },
          { id: "bunny", label: "Bunny 桌宠" },
          { id: "data", label: "数据管理" },
          { id: "backup", label: "备份与恢复" },
          { id: "danger", label: "危险区" },
        ].map((item) => (
          <a
            key={item.id}
            href={`#${item.id}`}
            data-testid={`settings-anchor-${item.id}`}
            aria-current={activeSection === item.id ? "true" : undefined}
            onClick={(event) => {
              event.preventDefault();
              anchorScrollRef.current = true;
              document.getElementById(item.id)?.scrollIntoView({ behavior: "smooth", block: "start" });
              // 保留可分享/可回退的 hash，同时不触发浏览器默认跳转
              window.history.replaceState(null, "", `#${item.id}`);
              setActiveSection(item.id);
            }}
            className={cn(
              "rounded-lg px-2.5 py-1 text-[11.5px] transition",
              activeSection === item.id
                ? "bg-[rgba(99,102,241,0.12)] text-[#C4B5FD]"
                : "text-[var(--text-2)] hover:bg-[rgba(148,163,184,0.06)] hover:text-white",
            )}
          >
            {item.label}
          </a>
        ))}
      </nav>

      <div className="grid gap-4 xl:grid-cols-2">
        <section className="panel scroll-mt-24 p-4" id="profile">
          <h2 className="flex items-center gap-1.5 text-[14px] font-semibold text-[var(--text)]">
            <UserIcon size={15} /> 个人资料
          </h2>
          <form onSubmit={saveProfile} className="mt-3 space-y-3">
            <div>
              <label className="label" htmlFor="s-name">
                昵称
              </label>
              <input
                id="s-name"
                className="field"
                value={name}
                onChange={(event) => setName(event.target.value)}
                maxLength={40}
                required
              />
            </div>
            <div>
              <label className="label" htmlFor="s-email">
                邮箱（唯一登录凭证，不可修改）
              </label>
              <input id="s-email" className="field opacity-60" value={profile.email} readOnly disabled />
            </div>
            <div>
              <label className="label" htmlFor="s-bio">
                简介
              </label>
              <textarea
                id="s-bio"
                className="field min-h-[70px] resize-y"
                value={bio}
                onChange={(event) => setBio(event.target.value)}
                maxLength={300}
                placeholder="例如：产品经理，关注 AI 与知识管理"
              />
            </div>
            <div>
              <span className="label">头像颜色</span>
              <div className="flex gap-2">
                {COLORS.map((color) => (
                  <button
                    key={color}
                    type="button"
                    onClick={() => setAvatarColor(color)}
                    aria-label={`选择头像颜色 ${color}`}
                    className={cn(
                      "h-7 w-7 rounded-full border-2 transition",
                      avatarColor === color ? "border-white" : "border-transparent",
                    )}
                    style={{ backgroundColor: color }}
                  />
                ))}
              </div>
            </div>
            <Button type="submit" variant="primary" size="sm" loading={savingProfile}>
              保存资料
            </Button>
          </form>
        </section>

        <section className="panel scroll-mt-24 p-4" id="security">
          <h2 className="flex items-center gap-1.5 text-[14px] font-semibold text-[var(--text)]">
            <Lock size={15} /> 修改密码
          </h2>
          <p className="mt-1 text-[11.5px] text-[var(--text-2)]">
            当前有 {counts.sessions} 个有效会话；修改密码后其他设备会被强制退出。
          </p>
          <form onSubmit={changePassword} className="mt-3 space-y-3">
            {passwordError ? (
              <p className="rounded-lg border border-[rgba(239,68,68,0.28)] bg-[rgba(239,68,68,0.07)] px-3 py-2 text-[12px] text-[#EF4444]">
                {passwordError}
              </p>
            ) : null}
            <div>
              <label className="label" htmlFor="s-current">
                当前密码
              </label>
              <input
                id="s-current"
                type="password"
                className="field"
                value={currentPassword}
                onChange={(event) => setCurrentPassword(event.target.value)}
                autoComplete="current-password"
                required
              />
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="label" htmlFor="s-new">
                  新密码（至少 8 位）
                </label>
                <input
                  id="s-new"
                  type="password"
                  className="field"
                  value={newPassword}
                  onChange={(event) => setNewPassword(event.target.value)}
                  autoComplete="new-password"
                  minLength={8}
                  required
                />
              </div>
              <div>
                <label className="label" htmlFor="s-confirm">
                  确认新密码
                </label>
                <input
                  id="s-confirm"
                  type="password"
                  className="field"
                  value={confirmPassword}
                  onChange={(event) => setConfirmPassword(event.target.value)}
                  autoComplete="new-password"
                  required
                />
              </div>
            </div>
            <Button type="submit" variant="secondary" size="sm" loading={savingPassword}>
              <KeyRound size={14} /> 修改密码
            </Button>
          </form>

          <div className="mt-4 space-y-4 border-t border-[rgba(148,163,184,0.12)] pt-4">
            <div>
              <p className="text-[12.5px] font-medium text-[var(--text)]">邮箱验证</p>
              <p className="mt-1 text-[11.5px] leading-relaxed text-[var(--text-2)]">
                {profile.email} ·{" "}
                <span className={profile.emailVerified ? "text-[var(--ok)]" : "text-[var(--warn)]"}>
                  {profile.emailVerified ? "已验证" : "未验证"}
                </span>
                {profile.emailVerified ? "" : "（未验证时无法导出数据或注销账户）"}
              </p>
              {!profile.emailVerified ? (
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  <Button
                    size="sm"
                    variant="secondary"
                    loading={verifyBusy}
                    data-testid="email-verify-resend"
                    onClick={resendVerification}
                  >
                    发送验证令牌
                  </Button>
                  {verifyHint ? (
                    <span className="text-[11px] leading-relaxed text-[var(--text-3)]" data-testid="email-verify-hint">
                      {verifyHint}
                    </span>
                  ) : null}
                </div>
              ) : null}
            </div>

            <div>
              <p className="text-[12.5px] font-medium text-[var(--text)]">两步验证（TOTP）</p>
              <p className="mt-1 text-[11.5px] leading-relaxed text-[var(--text-2)]">
                {profile.twoFactorEnabled
                  ? "已启用：登录时需要额外的 6 位动态码"
                  : "未启用：可使用任意 TOTP 验证器 App 增加一层保护"}
              </p>
              {twoFaError ? <p className="mt-1 text-[11.5px] text-[var(--err)]">{twoFaError}</p> : null}
              {!profile.twoFactorEnabled ? (
                <div className="mt-2 space-y-2">
                  {twoFaCodes.length > 0 ? (
                    <div className="rounded-lg border border-[rgba(34,197,94,0.28)] bg-[rgba(34,197,94,0.07)] px-3 py-2">
                      <p className="text-[11.5px] text-[var(--ok)]">
                        已启用。请立即保存这 10 个一次性恢复码（仅显示一次）：
                      </p>
                      <p className="mt-1 font-mono text-[11px] leading-relaxed text-[var(--text)]">
                        {twoFaCodes.join("  ")}
                      </p>
                    </div>
                  ) : twoFaSecret ? (
                    <>
                      <p className="text-[11.5px] text-[var(--text-2)]">
                        在验证器中手动添加密钥（也可使用下方 otpauth URI）：
                      </p>
                      <p className="break-all font-mono text-[11px] text-[var(--text)]" data-testid="totp-secret">
                        {twoFaSecret}
                      </p>
                      <p className="break-all font-mono text-[10px] text-[var(--text-3)]">{twoFaUri}</p>
                      <div className="flex flex-wrap items-center gap-2">
                        <input
                          className="field w-[190px]"
                          placeholder="输入验证器中的 6 位码"
                          value={twoFaCode}
                          onChange={(event) => setTwoFaCode(event.target.value)}
                          maxLength={6}
                          data-testid="totp-enable-code"
                        />
                        <Button
                          size="sm"
                          variant="primary"
                          loading={twoFaBusy}
                          data-testid="totp-enable"
                          onClick={enableTwoFa}
                        >
                          确认启用
                        </Button>
                      </div>
                    </>
                  ) : (
                    <div className="flex flex-wrap items-center gap-2">
                      <input
                        className="field w-[180px]"
                        type="password"
                        placeholder="登录密码"
                        value={twoFaPassword}
                        onChange={(event) => setTwoFaPassword(event.target.value)}
                        autoComplete="current-password"
                        data-testid="totp-setup-password"
                      />
                      <Button
                        size="sm"
                        variant="secondary"
                        loading={twoFaBusy}
                        data-testid="totp-setup"
                        onClick={setupTwoFa}
                      >
                        生成密钥
                      </Button>
                    </div>
                  )}
                </div>
              ) : (
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  <input
                    className="field w-[170px]"
                    type="password"
                    placeholder="登录密码"
                    value={twoFaPassword}
                    onChange={(event) => setTwoFaPassword(event.target.value)}
                    autoComplete="current-password"
                    data-testid="totp-disable-password"
                  />
                  <input
                    className="field w-[170px]"
                    placeholder="动态码或恢复码"
                    value={twoFaCode}
                    onChange={(event) => setTwoFaCode(event.target.value)}
                    data-testid="totp-disable-code"
                  />
                  <Button
                    size="sm"
                    variant="danger"
                    loading={twoFaBusy}
                    data-testid="totp-disable"
                    onClick={disableTwoFa}
                  >
                    关闭两步验证
                  </Button>
                </div>
              )}
            </div>
          </div>
        </section>

        <section className="panel scroll-mt-24 p-4" id="appearance">
          <h2 className="text-[14px] font-semibold text-[var(--text)]">外观与偏好</h2>
          <div className="mt-3 space-y-3">
            <div>
              <span className="label">界面主题</span>
              <div className="flex gap-1.5">
                {[
                  { value: "dark", label: "深空蓝黑（默认）" },
                  { value: "deep", label: "深邃夜蓝" },
                  { value: "light", label: "浅色" },
                ].map((item) => (
                  <button
                    key={item.value}
                    type="button"
                    onClick={() => savePreferences({ theme: item.value })}
                    className={cn(
                      "rounded-lg border px-2.5 py-1 text-[11.5px] transition",
                      prefs.theme === item.value
                        ? "border-[rgba(99,102,241,0.4)] bg-[rgba(99,102,241,0.1)] text-[#C4B5FD]"
                        : "border-[rgba(148,163,184,0.16)] text-[#9BAEC7] hover:text-white",
                    )}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            </div>
            <div>
              <span className="label">信息密度</span>
              <div className="flex gap-1.5">
                {[
                  { value: "comfortable", label: "舒适" },
                  { value: "compact", label: "紧凑" },
                ].map((item) => (
                  <button
                    key={item.value}
                    type="button"
                    onClick={() => savePreferences({ density: item.value })}
                    className={cn(
                      "rounded-lg border px-2.5 py-1 text-[11.5px] transition",
                      prefs.density === item.value
                        ? "border-[rgba(99,102,241,0.4)] bg-[rgba(99,102,241,0.1)] text-[#C4B5FD]"
                        : "border-[rgba(148,163,184,0.16)] text-[#9BAEC7] hover:text-white",
                    )}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            </div>
            <div>
              <label className="label" htmlFor="s-scope">
                AI 可读取的知识范围
              </label>
              <select
                id="s-scope"
                className="field"
                value={prefs.aiReadScope}
                onChange={(event) => savePreferences({ aiReadScope: event.target.value })}
              >
                <option value="all">全部知识（默认）</option>
                <option value="favorites">仅收藏知识</option>
              </select>
              <p className="mt-1 text-[10.5px] text-[var(--text-3)]">
                该范围直接作用于检索层；聊天记录会保留，但不会改变已生成的回答。
              </p>
            </div>
            <div>
              <label className="label" htmlFor="s-model">
                默认 AI 模型
              </label>
              <select
                id="s-model"
                className="field"
                value={prefs.defaultModelId}
                onChange={(event) => savePreferences({ defaultModelId: event.target.value })}
              >
                <option value="">自动选择已连接的模型</option>
                {models.map((model) => (
                  <option key={model.id} value={model.id}>
                    {model.name}
                    {model.status === "connected" ? "" : "（未验证）"}
                  </option>
                ))}
              </select>
            </div>
            {savingPrefs ? <p className="text-[11px] text-[#A5B4FC]">正在保存…</p> : null}
          </div>
        </section>

        <section className="panel scroll-mt-24 p-4" id="bunny">
          <h2 className="flex items-center gap-1.5 text-[14px] font-semibold text-[var(--text)]">
            <Rabbit size={15} /> Bunny 桌宠
          </h2>
          <p className="mt-1 text-[11.5px] leading-relaxed text-[var(--text-2)]">
            Bunny 是品牌陪伴角色，不是聊天助手：只会按固定文案做轻量反馈，不接收输入、不调用 AI。
          </p>
          <div className="mt-3 space-y-2">
            <label className="flex items-center justify-between gap-2 rounded-lg border border-[rgba(148,163,184,0.14)] px-3 py-2 text-[12px] text-[#CBD5E1]">
              显示桌宠
              <input
                type="checkbox"
                checked={prefs.bunnyEnabled}
                onChange={(event) => {
                  savePreferences({ bunnyEnabled: event.target.checked });
                  try {
                    localStorage.removeItem("kg_bunny_hidden");
                  } catch {
                    /* 忽略 */
                  }
                }}
                className="h-3.5 w-3.5 accent-[#6366F1]"
              />
            </label>
            <label className="flex items-center justify-between gap-2 rounded-lg border border-[rgba(148,163,184,0.14)] px-3 py-2 text-[12px] text-[#CBD5E1]">
              暂停动画（降低性能消耗）
              <input
                type="checkbox"
                checked={prefs.bunnyPaused}
                onChange={(event) => {
                  savePreferences({ bunnyPaused: event.target.checked });
                  try {
                    localStorage.setItem("kg_bunny_paused", event.target.checked ? "1" : "0");
                  } catch {
                    /* 忽略 */
                  }
                }}
                className="h-3.5 w-3.5 accent-[#6366F1]"
              />
            </label>
            <Button
              size="sm"
              variant="ghost"
              onClick={() => {
                try {
                  localStorage.removeItem("kg_bunny_position");
                  localStorage.removeItem("kg_bunny_hidden");
                } catch {
                  /* 忽略 */
                }
                toast("桌宠位置已重置，刷新后生效", "success");
                router.refresh();
              }}
            >
              重置桌宠位置
            </Button>
          </div>
        </section>

        <section className="panel p-4 xl:col-span-2" id="data">
          <h2 className="flex items-center gap-1.5 text-[14px] font-semibold text-[var(--text)]">
            <Shield size={15} /> 数据导入与导出
          </h2>
          <div className="mt-3 grid gap-4 lg:grid-cols-2">
            <div>
              <p className="text-[12px] text-[var(--text-2)]">
                当前数据：知识 {counts.knowledge} 条 · 链接 {counts.links} 个 · 记忆 {counts.memories} 条
              </p>
              <div className="mt-2 flex flex-wrap gap-2">
                <a
                  href="/api/export?format=json"
                  className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-[var(--border-strong)] px-3 text-[12px] text-[#CBD5E1] transition hover:border-[rgba(99,102,241,0.4)] hover:text-white"
                >
                  <Download size={14} /> 完整备份 JSON
                </a>
                <a
                  href="/api/export?format=md"
                  className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-[var(--border-strong)] px-3 text-[12px] text-[#CBD5E1] transition hover:border-[rgba(99,102,241,0.4)] hover:text-white"
                >
                  <Download size={14} /> Markdown
                </a>
                <a
                  href="/api/export?format=csv"
                  className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-[var(--border-strong)] px-3 text-[12px] text-[#CBD5E1] transition hover:border-[rgba(99,102,241,0.4)] hover:text-white"
                >
                  <Download size={14} /> 知识 CSV
                </a>
                <a
                  href="/api/export/bundle"
                  data-testid="export-bundle"
                  className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-[rgba(99,102,241,0.4)] bg-[rgba(99,102,241,0.08)] px-3 text-[12px] text-[#A5B4FC] transition hover:border-[rgba(99,102,241,0.6)] hover:text-white"
                >
                  <Download size={14} /> 完整数据包（含附件）
                </a>
              </div>
              <p className="mt-2 text-[10.5px] leading-relaxed text-[var(--text-3)]">
                前三种为轻量导出（不含 API Key 与会话信息）；「完整数据包」为 ZIP，包含 JSON / Markdown / CSV 与全部附件，manifest.json 记录每个文件的 SHA-256 与大小，支持断点续传。
              </p>
            </div>
            <div>
              <p className="text-[12px] text-[var(--text-2)]">
                导入支持 JSON / Markdown / TXT / CSV，先预览再写入，重复标题可选择跳过、覆盖或保留两份。
              </p>
              <Button variant="secondary" size="sm" className="mt-2" onClick={() => setImportOpen(true)}>
                <Upload size={14} /> 导入数据
              </Button>
            </div>
          </div>
        </section>
      </div>

      <section className="panel scroll-mt-24 p-4" id="backup">
        <h2 className="text-[14px] font-semibold text-[var(--text)]">备份与恢复</h2>
        <p className="mt-1 text-[11.5px] leading-relaxed text-[var(--text-2)]">
          备份为 SQLite 一致性快照（含全部用户数据与索引），文件保存在 storage/backups；校验会重算 SHA-256、integrity_check 与逐表行数。恢复必须停止服务后用命令执行，避免覆盖在线数据库。
        </p>
        <BackupPanel />
      </section>

      <section className="panel scroll-mt-24 border-[rgba(239,68,68,0.28)] p-4" id="danger">
        <h2 className="flex items-center gap-1.5 text-[14px] font-semibold text-[var(--err)]">
          <Lock size={15} /> 危险区
        </h2>
        <p className="mt-1 text-[11.5px] leading-relaxed text-[var(--text-2)]">
          注销账号会永久删除你的全部知识、附件、链接、记忆、AI 模型配置与登录会话，且无法恢复。注销前请先导出「完整数据包」。
        </p>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <a
            href="/api/export/bundle"
            className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-[var(--border-strong)] px-3 text-[12px] text-[#CBD5E1] transition hover:border-[rgba(99,102,241,0.4)] hover:text-white"
          >
            <Download size={14} /> 先导出完整数据包
          </a>
          <Button
            variant="danger"
            size="sm"
            data-testid="account-delete-open"
            onClick={() => {
              setDeleteOpen(true);
              setDeleteError("");
            }}
          >
            注销账号
          </Button>
        </div>
      </section>

      <Dialog
        open={deleteOpen}
        onClose={() => {
          setDeleteOpen(false);
          setDeleteError("");
        }}
        title="注销账号？"
        desc="此操作不可撤销：知识、附件、链接、记忆、模型配置与登录会话都会被删除，仅保留一条不含邮箱明文的注销记录。"
        footer={
          <>
            <Button
              variant="ghost"
              onClick={() => {
                setDeleteOpen(false);
                setDeleteError("");
              }}
            >
              取消
            </Button>
            <Button variant="danger" loading={deleting} data-testid="account-delete-confirm" onClick={deleteAccount}>
              确认注销
            </Button>
          </>
        }
      >
        <div className="space-y-3">
          {deleteError ? (
            <p className="rounded-lg border border-[rgba(239,68,68,0.28)] bg-[rgba(239,68,68,0.07)] px-3 py-2 text-[12px] text-[var(--err)]">
              {deleteError}
            </p>
          ) : null}
          <label className="flex items-center gap-2 text-[12.5px] text-[var(--text-2)]">
            <input
              type="checkbox"
              checked={deleteAck}
              onChange={(event) => setDeleteAck(event.target.checked)}
              className="h-3.5 w-3.5 accent-[var(--err)]"
            />
            我已导出完整数据包，了解注销后无法恢复
          </label>
          <div>
            <label className="label" htmlFor="d-password">
              登录密码
            </label>
            <input
              id="d-password"
              type="password"
              autoComplete="current-password"
              className="field"
              value={deletePassword}
              onChange={(event) => setDeletePassword(event.target.value)}
            />
          </div>
          <div>
            <label className="label" htmlFor="d-phrase">
              确认短语（输入「注销账号」）
            </label>
            <input
              id="d-phrase"
              className="field"
              value={deletePhrase}
              onChange={(event) => setDeletePhrase(event.target.value)}
              placeholder="注销账号"
            />
          </div>
        </div>
      </Dialog>

      <Dialog
        open={importOpen}
        onClose={() => {
          setImportOpen(false);
          setPreview(null);
          setImportError("");
        }}
        title="导入数据"
        desc="先解析预览，确认条数与重复情况后再写入；写入会生成审计记录。"
        width="max-w-2xl"
        footer={
          <>
            <Button
              variant="ghost"
              onClick={() => {
                setImportOpen(false);
                setPreview(null);
                setImportError("");
              }}
            >
              取消
            </Button>
            {preview ? (
              <Button variant="primary" loading={importing} onClick={commitImport}>
                确认导入 {preview.total} 条
              </Button>
            ) : (
              <Button variant="primary" loading={importing} onClick={runPreview}>
                <Search size={14} /> 解析预览
              </Button>
            )}
          </>
        }
      >
        <div className="space-y-3">
          {importError ? (
            <p className="rounded-lg border border-[rgba(239,68,68,0.28)] bg-[rgba(239,68,68,0.07)] px-3 py-2 text-[12px] text-[#EF4444]">
              {importError}
            </p>
          ) : null}
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="label" htmlFor="i-format">
                内容格式
              </label>
              <select
                id="i-format"
                className="field"
                value={importFormat}
                onChange={(event) => setImportFormat(event.target.value)}
              >
                <option value="json">JSON（知识管家备份或 knowledge 数组）</option>
                <option value="md">Markdown（多文档用 --- 分隔）</option>
                <option value="txt">TXT 纯文本</option>
                <option value="csv">CSV（含标题/正文列）</option>
              </select>
            </div>
            <div>
              <label className="label" htmlFor="i-file">
                选择本地文件
              </label>
              <input
                id="i-file"
                type="file"
                accept=".json,.md,.txt,.csv"
                onChange={readFile}
                className="field h-[42px] py-2 file:mr-2 file:rounded-md file:border-0 file:bg-[rgba(99,102,241,0.16)] file:px-2 file:py-1 file:text-[11.5px] file:text-[#A5B4FC]"
              />
            </div>
          </div>
          <div>
            <label className="label" htmlFor="i-content">
              内容
            </label>
            <textarea
              id="i-content"
              value={importContent}
              onChange={(event) => {
                setImportContent(event.target.value);
                setPreview(null);
              }}
              className="field min-h-[140px] resize-y font-mono text-[11.5px]"
              placeholder="粘贴 JSON / Markdown / CSV 内容，或在上方选择文件"
            />
          </div>
          {preview ? (
            <div className="space-y-2 rounded-xl border border-[rgba(148,163,184,0.16)] p-3">
              <div className="flex flex-wrap items-center gap-1.5">
                <Badge tone="ice">共 {preview.total} 条</Badge>
                {preview.duplicates > 0 ? (
                  <Badge tone="warning">{preview.duplicates} 条标题重复</Badge>
                ) : (
                  <Badge tone="aurora">无重复标题</Badge>
                )}
              </div>
              <div className="max-h-[180px] space-y-1 overflow-y-auto">
                {preview.items.map((item, index) => (
                  <div key={`${item.title}-${index}`} className="flex items-center gap-2 text-[11.5px]">
                    <span className="min-w-0 flex-1 truncate text-[#CBD5E1]">{item.title}</span>
                    <span className="shrink-0 text-[var(--text-3)]">{item.length} 字符</span>
                    {item.duplicate ? <Badge tone="warning">重复</Badge> : null}
                  </div>
                ))}
                {preview.total > preview.items.length ? (
                  <p className="text-[10.5px] text-[var(--text-3)]">仅展示前 {preview.items.length} 条…</p>
                ) : null}
              </div>
              <div>
                <label className="label" htmlFor="i-strategy">
                  重复标题处理
                </label>
                <select
                  id="i-strategy"
                  className="field"
                  value={importStrategy}
                  onChange={(event) => setImportStrategy(event.target.value)}
                >
                  <option value="skip">跳过重复（保留原有内容）</option>
                  <option value="overwrite">覆盖同标题知识的正文</option>
                  <option value="duplicate">两份都保留</option>
                </select>
              </div>
            </div>
          ) : null}
        </div>
      </Dialog>
    </div>
  );
}
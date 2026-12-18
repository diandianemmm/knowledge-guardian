"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { BrandMark } from "@/components/brand";
import { NAV_GROUPS, APP_VERSION, findNav } from "@/components/shell/nav-config";
import { CommandPalette } from "@/components/shell/command-palette";
import { NotificationBell } from "@/components/shell/notification-bell";
import { MobileTabbar } from "@/components/shell/mobile-tabbar";
import { Bunny } from "@/components/bunny";
import { useToast } from "@/components/ui/toast";
import { cn } from "@/lib/utils";
import { apiFetch } from "@/lib/api-client";
import {
  Bell,
  BookOpen,
  Brain,
  ChevronDown,
  ChevronRight,
  Command,
  Link2,
  LogOut,
  Menu,
  PanelLeft,
  Plus,
  Search,
  Settings,
  Sparkles,
  UserIcon,
  X,
} from "@/components/icons";

type ShellUser = { id: string; name: string; email: string; avatarColor: string };

const QUICK_CREATE = [
  { href: "/knowledge?new=1", label: "新建知识", icon: BookOpen },
  { href: "/links?new=1", label: "收藏链接", icon: Link2 },
  { href: "/memories?new=1", label: "新建记忆", icon: Brain },
  { href: "/ai/models", label: "管理模型", icon: Sparkles },
];

export function AppShell({
  user,
  bunny,
  aiStatus,
  children,
}: {
  user: ShellUser;
  bunny: { enabled: boolean; paused: boolean };
  aiStatus: { models: number; connected: number };
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const { toast } = useToast();
  const [collapsed, setCollapsed] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const [quickOpen, setQuickOpen] = useState(false);
  const userRef = useRef<HTMLDivElement>(null);
  const quickRef = useRef<HTMLDivElement>(null);
  const current = findNav(pathname);

  useEffect(() => {
    try {
      setCollapsed(localStorage.getItem("kg_sidebar_collapsed") === "1");
    } catch {
      /* ignore */
    }
  }, []);

  useEffect(() => {
    setDrawerOpen(false);
    setUserMenuOpen(false);
    setQuickOpen(false);
  }, [pathname]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setPaletteOpen(true);
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);

  useEffect(() => {
    const onClick = (event: MouseEvent) => {
      const target = event.target as Node;
      if (!userRef.current?.contains(target)) setUserMenuOpen(false);
      if (!quickRef.current?.contains(target)) setQuickOpen(false);
    };
    document.addEventListener("mousedown", onClick);
    return () => document.removeEventListener("mousedown", onClick);
  }, []);

  function toggleCollapsed() {
    setCollapsed((value) => {
      const next = !value;
      try {
        localStorage.setItem("kg_sidebar_collapsed", next ? "1" : "0");
      } catch {
        /* ignore */
      }
      return next;
    });
  }

  async function logout() {
    try {
      await apiFetch("/api/auth/logout", { method: "POST" });
      toast("已退出登录", "success");
      router.replace("/login");
      router.refresh();
    } catch {
      toast("退出失败，请重试", "error");
    }
  }

  const sidebar = (
    <div className="flex h-full flex-col" data-collapsed={collapsed ? "1" : "0"}>
      {/* 品牌区 */}
      <div className={cn("flex h-16 shrink-0 items-center gap-2 border-b border-[var(--border)] px-4", collapsed && "lg:justify-center lg:px-2")}>
        <Link href="/dashboard" className="min-w-0 flex-1 rounded-lg focus-visible:outline-none">
          <BrandMark subtitle={!collapsed} />
        </Link>
        {!collapsed ? (
          <span className="rounded-[6px] border border-[var(--border)] bg-white/[0.03] px-1.5 py-0.5 text-[10px] text-[var(--text-3)]">
            v{APP_VERSION}
          </span>
        ) : null}
      </div>

      {/* 导航 */}
      <nav aria-label="主导航" className="flex-1 space-y-5 overflow-y-auto px-3 py-4">
        {NAV_GROUPS.map((group) => (
          <div key={group.title}>
            {!collapsed ? <p className="nav-group-label">{group.title}</p> : <div className="mx-auto mb-2 h-px w-6 bg-[var(--border)]" />}
            <div className="space-y-0.5">
              {group.items.map((item) => {
                const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
                const Icon = item.icon;
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    title={collapsed ? item.label : item.desc}
                    aria-current={active ? "page" : undefined}
                    className={cn(
                      "nav-item",
                      active && "nav-item-active",
                      collapsed && "lg:justify-center lg:px-0",
                    )}
                  >
                    <Icon size={17} className={active ? "text-[#c7d2fe]" : "text-[var(--text-3)]"} />
                    <span className={cn("min-w-0 flex-1 truncate", collapsed && "lg:hidden")}>{item.label}</span>
                  </Link>
                );
              })}
            </div>
          </div>
        ))}
      </nav>

      {/* 底部：系统状态 + 用户 + 折叠 */}
      <div className="shrink-0 border-t border-[var(--border)] p-3">
        <div className={cn("mb-2 rounded-[9px] border border-[var(--border)] bg-white/[0.02] px-3 py-2", collapsed && "lg:hidden")}>
          <div className="flex items-center gap-2 text-[11.5px] text-[var(--text-2)]">
            <span
              className={cn(
                "h-1.5 w-1.5 rounded-full",
                aiStatus.connected > 0 ? "bg-[var(--ok)]" : aiStatus.models > 0 ? "bg-[var(--warn)]" : "bg-[var(--text-3)]",
              )}
            />
            <span>系统状态</span>
            <span className="ml-auto text-[var(--text-3)]">
              {aiStatus.connected > 0
                ? `AI ${aiStatus.connected}/${aiStatus.models}`
                : aiStatus.models > 0
                  ? "AI 待验证"
                  : "AI 未配置"}
            </span>
          </div>
          <p className="mt-1 text-[10.5px] leading-relaxed text-[var(--text-3)]">
            {aiStatus.connected > 0
              ? "模型已连接，问答与整理可用"
              : aiStatus.models > 0
                ? "模型未通过连接测试，问答不可用"
                : "添加模型后启用 AI 能力"}
          </p>
        </div>

        <div className="flex items-center gap-2 rounded-[9px] px-1.5 py-1">
          <span
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[12px] font-semibold text-white"
            style={{ backgroundColor: user.avatarColor }}
          >
            {user.name.slice(0, 1).toUpperCase()}
          </span>
          <div className={cn("min-w-0 flex-1", collapsed && "lg:hidden")}>
            <p className="truncate text-[12.5px] font-medium text-[var(--text)]">{user.name}</p>
            <p className="truncate text-[10.5px] text-[var(--text-3)]">{user.email}</p>
          </div>
          <button
            type="button"
            onClick={toggleCollapsed}
            className={cn(
              "hidden rounded-md p-1.5 text-[var(--text-3)] transition hover:bg-white/[0.06] hover:text-[var(--text)] lg:block",
              collapsed && "lg:mx-auto",
            )}
            aria-label={collapsed ? "展开导航栏" : "折叠导航栏"}
            title={collapsed ? "展开导航栏" : "折叠导航栏"}
          >
            <PanelLeft size={16} className={collapsed ? "rotate-180" : ""} />
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-[var(--bg)]">
      <aside
        className={cn(
          "fixed inset-y-0 left-0 z-30 hidden border-r border-[var(--border)] bg-[var(--sidebar)] transition-[width] duration-[220ms] ease-[cubic-bezier(.2,.8,.2,1)] lg:block",
          collapsed ? "w-[72px]" : "w-[248px]",
        )}
      >
        {sidebar}
      </aside>

      {drawerOpen ? (
        <div className="fixed inset-0 z-40 lg:hidden">
          <button
            type="button"
            aria-label="关闭导航"
            className="absolute inset-0 animate-fadeIn bg-[rgba(4,6,12,0.72)] backdrop-blur-sm"
            onClick={() => setDrawerOpen(false)}
          />
          <div className="relative h-full w-[268px] animate-slideIn border-r border-[var(--border)] bg-[var(--sidebar)]">
            <button
              type="button"
              onClick={() => setDrawerOpen(false)}
              aria-label="关闭"
              className="absolute right-3 top-4 z-10 rounded-md p-1.5 text-[var(--text-2)] hover:bg-white/[0.06]"
            >
              <X size={18} />
            </button>
            {sidebar}
          </div>
        </div>
      ) : null}

      <div className={cn("transition-[padding] duration-[220ms] ease-[cubic-bezier(.2,.8,.2,1)]", collapsed ? "lg:pl-[72px]" : "lg:pl-[248px]")}>
        <header className="sticky top-0 z-20 h-16 border-b border-[var(--border)] bg-[var(--bg)] backdrop-blur-xl">
          <div className="flex h-16 items-center gap-2 px-3 sm:px-5 lg:px-7">
            <button
              type="button"
              onClick={() => setDrawerOpen(true)}
              aria-label="打开导航"
              className="hidden rounded-md p-2 text-[var(--text-2)] transition hover:bg-white/[0.06] hover:text-[var(--text)] md:inline-flex lg:hidden"
            >
              <Menu size={19} />
            </button>

            <div className="hidden min-w-0 items-center gap-1.5 text-[12.5px] text-[var(--text-3)] md:flex">
              <span>知识管家</span>
              <ChevronRight size={13} />
              <span className="truncate font-medium text-[var(--text)]">{current?.label ?? "工作空间"}</span>
            </div>

            <button
              type="button"
              onClick={() => setPaletteOpen(true)}
              className="ml-auto flex h-9 min-w-0 flex-1 items-center gap-2 rounded-[9px] border border-[var(--border)] bg-white/[0.03] px-3 text-[12.5px] text-[var(--text-3)] transition hover:border-[var(--border-strong)] hover:text-[var(--text-2)] sm:max-w-[360px]"
            >
              <Search size={15} />
              <span className="truncate">搜索知识、记忆、链接…</span>
              <span className="kbd ml-auto hidden items-center gap-0.5 sm:flex">
                <Command size={10} />K
              </span>
            </button>

            <div className="relative" ref={quickRef}>
              <button
                type="button"
                onClick={() => setQuickOpen((value) => !value)}
                aria-expanded={quickOpen}
                aria-haspopup="menu"
                className="flex h-9 items-center gap-1.5 rounded-[9px] bg-[var(--accent)] px-3 text-[12.5px] font-medium text-white transition hover:bg-[#818cf8]"
              >
                <Plus size={15} />
                <span className="hidden sm:inline">新建</span>
              </button>
              {quickOpen ? (
                <div
                  role="menu"
                  className="absolute right-0 top-11 w-44 animate-fadeUp overflow-hidden rounded-[12px] border border-[var(--border)] bg-[var(--card)] py-1 shadow-pop"
                >
                  {QUICK_CREATE.map((item) => {
                    const Icon = item.icon;
                    return (
                      <Link
                        key={item.href}
                        href={item.href}
                        role="menuitem"
                        className="flex items-center gap-2 px-3 py-2 text-[12.5px] text-[var(--text-2)] transition hover:bg-white/[0.06] hover:text-[var(--text)]"
                      >
                        <Icon size={14} /> {item.label}
                      </Link>
                    );
                  })}
                </div>
              ) : null}
            </div>

            <Link
              href="/ai/models"
              data-testid="topbar-ai-status"
              title={
                aiStatus.connected > 0
                  ? `AI 可用：${aiStatus.connected}/${aiStatus.models} 个模型已连接`
                  : aiStatus.models > 0
                    ? "AI 待验证：模型未通过连接测试"
                    : "AI 未配置：尚未添加模型"
              }
              aria-label={
                // 可访问名必须包含可见文本，避免 label-content-name-mismatch
                aiStatus.connected > 0
                  ? `AI ${aiStatus.connected}/${aiStatus.models}，${aiStatus.connected} 个模型已连接`
                  : aiStatus.models > 0
                    ? "AI 待验证，模型未通过连接测试"
                    : "AI 未配置，尚未添加模型"
              }
              className="hidden h-9 items-center gap-1.5 rounded-[9px] border border-[var(--border)] px-2.5 text-[11.5px] text-[var(--text-2)] transition hover:border-[var(--border-strong)] hover:text-[var(--text)] lg:flex"
            >
              <span
                className={cn(
                  "h-1.5 w-1.5 shrink-0 rounded-full",
                  aiStatus.connected > 0 ? "bg-[var(--ok)]" : aiStatus.models > 0 ? "bg-[var(--warn)]" : "bg-[var(--text-3)]",
                )}
              />
              <span>
                {aiStatus.connected > 0
                  ? `AI ${aiStatus.connected}/${aiStatus.models}`
                  : aiStatus.models > 0
                    ? "AI 待验证"
                    : "AI 未配置"}
              </span>
            </Link>

            <NotificationBell />

            <Link
              href="/audit"
              title="查看操作与登录记录"
              className="hidden rounded-[9px] p-2 text-[var(--text-3)] transition hover:bg-white/[0.06] hover:text-[var(--text)] sm:block"
            >
              <Bell size={17} />
            </Link>

            <div className="relative" ref={userRef}>
              <button
                type="button"
                onClick={() => setUserMenuOpen((value) => !value)}
                aria-expanded={userMenuOpen}
                aria-haspopup="menu"
                className="flex h-9 items-center gap-2 rounded-full border border-[var(--border)] py-0.5 pl-0.5 pr-2 transition hover:border-[var(--border-strong)]"
              >
                <span
                  className="flex h-8 w-8 items-center justify-center rounded-full text-[12px] font-semibold text-white"
                  style={{ backgroundColor: user.avatarColor }}
                >
                  {user.name.slice(0, 1).toUpperCase()}
                </span>
                <span className="hidden max-w-[110px] truncate text-[12.5px] text-[var(--text)] sm:block">
                  {user.name}
                </span>
                <ChevronDown size={13} className="hidden text-[var(--text-3)] sm:block" />
              </button>

              {userMenuOpen ? (
                <div
                  role="menu"
                  className="absolute right-0 top-11 w-52 animate-fadeUp overflow-hidden rounded-[12px] border border-[var(--border)] bg-[var(--card)] py-1 shadow-pop"
                >
                  <div className="border-b border-[var(--border)] px-3 pb-2 pt-2.5">
                    <p className="truncate text-[12.5px] font-medium text-[var(--text)]">{user.name}</p>
                    <p className="truncate text-[11px] text-[var(--text-3)]">{user.email}</p>
                  </div>
                  <Link
                    href="/settings"
                    role="menuitem"
                    className="flex items-center gap-2 px-3 py-2 text-[12.5px] text-[var(--text-2)] transition hover:bg-white/[0.06] hover:text-[var(--text)]"
                  >
                    <Settings size={15} /> 系统设置
                  </Link>
                  <Link
                    href="/settings#security"
                    role="menuitem"
                    className="flex items-center gap-2 px-3 py-2 text-[12.5px] text-[var(--text-2)] transition hover:bg-white/[0.06] hover:text-[var(--text)]"
                  >
                    <UserIcon size={15} /> 修改密码
                  </Link>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={logout}
                    className="flex w-full items-center gap-2 px-3 py-2 text-[12.5px] text-[var(--err)] transition hover:bg-[rgba(239,68,68,0.08)]"
                  >
                    <LogOut size={15} /> 退出登录
                  </button>
                </div>
              ) : null}
            </div>
          </div>
        </header>

        <main key={pathname} className="page-enter mx-auto w-full max-w-[1520px] px-3 pb-28 pt-5 sm:px-5 sm:pt-6 md:pb-24 lg:px-7 lg:pb-10">
          {children}
        </main>
      </div>

      <MobileTabbar onMore={() => setDrawerOpen(true)} />
      <CommandPalette open={paletteOpen} onClose={() => setPaletteOpen(false)} />
      <Bunny enabled={bunny.enabled} paused={bunny.paused} />
    </div>
  );
}
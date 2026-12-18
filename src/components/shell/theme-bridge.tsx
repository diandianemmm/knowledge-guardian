"use client";

import { useEffect } from "react";

/**
 * 3.0 · 主题桥
 *
 * 服务端从 UserSetting.theme 读出主题，这里在挂载时写到 <html data-theme>，
 * 并同步 <meta name="theme-color">；切换主题时由设置页立即更新，避免整页刷新。
 */
export function ThemeBridge({ theme }: { theme: string }) {
  useEffect(() => {
    const root = document.documentElement;
    if (theme === "light") root.dataset.theme = "light";
    else if (theme === "deep") root.dataset.theme = "deep";
    else root.dataset.theme = "dark";

    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute("content", theme === "light" ? "#F6F8FB" : "#080B12");
    try {
      window.localStorage.setItem("kg_theme", theme);
    } catch {
      // 隐私模式下忽略
    }
  }, [theme]);

  return null;
}

/** 立即应用主题（设置页保存成功后调用，不必等刷新） */
export function applyTheme(theme: string) {
  const root = document.documentElement;
  root.dataset.theme = theme === "light" ? "light" : theme === "deep" ? "deep" : "dark";
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute("content", theme === "light" ? "#F6F8FB" : "#080B12");
  try {
    window.localStorage.setItem("kg_theme", theme);
  } catch {
    // 隐私模式下忽略
  }
}
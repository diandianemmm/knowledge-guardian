"use client";

import { useCallback, useEffect, useRef, useState } from "react";

/**
 * 输入框右键菜单：为全站 input / textarea 提供应用内右键操作。
 * 覆盖剪切、复制、粘贴、全选、清空；受控组件通过原生 value setter + input 事件同步到 React。
 */

type MenuState = {
  x: number;
  y: number;
  target: HTMLInputElement | HTMLTextAreaElement;
  canCut: boolean;
  canCopy: boolean;
  canPaste: boolean;
  canClear: boolean;
};

const MENU_WIDTH = 208;
const SKIP_INPUT_TYPES = new Set([
  "checkbox",
  "radio",
  "file",
  "submit",
  "button",
  "reset",
  "range",
  "color",
  "date",
  "time",
  "datetime-local",
  "month",
  "week",
]);

function isTextControl(el: Element | null): el is HTMLInputElement | HTMLTextAreaElement {
  if (!el) return false;
  if (el instanceof HTMLTextAreaElement) return true;
  if (el instanceof HTMLInputElement) return !SKIP_INPUT_TYPES.has(el.type);
  return false;
}

/** 受控组件写值：走原生 setter 再派发 input 事件，保证 React 状态同步 */
function setNativeValue(el: HTMLInputElement | HTMLTextAreaElement, value: string) {
  const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  const setter = Object.getOwnPropertyDescriptor(proto, "value")?.set;
  if (setter) setter.call(el, value);
  else el.value = value;
  el.dispatchEvent(new Event("input", { bubbles: true }));
}

function replaceSelection(el: HTMLInputElement | HTMLTextAreaElement, text: string) {
  const start = el.selectionStart ?? el.value.length;
  const end = el.selectionEnd ?? el.value.length;
  const next = `${el.value.slice(0, start)}${text}${el.value.slice(end)}`;
  setNativeValue(el, next);
  const caret = start + text.length;
  el.setSelectionRange(caret, caret);
  el.focus();
}

async function writeClipboard(text: string) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    try {
      const area = document.createElement("textarea");
      area.value = text;
      area.style.position = "fixed";
      area.style.opacity = "0";
      document.body.appendChild(area);
      area.select();
      const ok = document.execCommand("copy");
      document.body.removeChild(area);
      return ok;
    } catch {
      return false;
    }
  }
}

export function InputContextMenu() {
  const [menu, setMenu] = useState<MenuState | null>(null);
  const [hint, setHint] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);
  const menuRef = useRef<HTMLDivElement | null>(null);

  const close = useCallback(() => {
    setMenu(null);
    setHint("");
    setActiveIndex(0);
  }, []);

  useEffect(() => {
    const onContextMenu = (event: MouseEvent) => {
      const target = event.target instanceof Element ? event.target : null;
      const control = target?.closest("input, textarea") ?? null;
      if (!isTextControl(control) || control.disabled) return;

      const selected = (control.selectionEnd ?? 0) - (control.selectionStart ?? 0);
      const isPassword = control instanceof HTMLInputElement && control.type === "password";
      event.preventDefault();
      setHint("");
      setActiveIndex(0);
      setMenu({
        x: Math.min(event.clientX, window.innerWidth - MENU_WIDTH - 10),
        y: Math.min(event.clientY, window.innerHeight - 260),
        target: control,
        canCut: selected > 0 && !control.readOnly && !isPassword,
        canCopy: selected > 0 && !isPassword,
        canPaste: !control.readOnly,
        canClear: control.value.length > 0 && !control.readOnly,
      });
    };

    const onPointerDown = (event: MouseEvent) => {
      if (!menuRef.current) return;
      if (event.target instanceof Node && menuRef.current.contains(event.target)) return;
      close();
    };

    const onKeyDown = (event: KeyboardEvent) => {
      setMenu((current) => {
        if (!current) return current;
        if (event.key === "Escape") return null;
        return current;
      });
    };

    document.addEventListener("contextmenu", onContextMenu);
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKeyDown, true);
    window.addEventListener("scroll", close, true);
    window.addEventListener("resize", close);
    return () => {
      document.removeEventListener("contextmenu", onContextMenu);
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown, true);
      window.removeEventListener("scroll", close, true);
      window.removeEventListener("resize", close);
    };
  }, [close]);

  const items = menu
    ? [
        { key: "cut", label: "剪切", shortcut: "Ctrl+X", enabled: menu.canCut },
        { key: "copy", label: "复制", shortcut: "Ctrl+C", enabled: menu.canCopy },
        { key: "paste", label: "粘贴", shortcut: "Ctrl+V", enabled: menu.canPaste },
        { key: "selectAll", label: "全选", shortcut: "Ctrl+A", enabled: true },
        { key: "clear", label: "清空", shortcut: "", enabled: menu.canClear },
      ].filter((item) => item.enabled)
    : [];

  const run = async (key: string) => {
    if (!menu) return;
    const el = menu.target;
    if (key === "selectAll") {
      el.focus();
      if (el instanceof HTMLInputElement) el.select();
      else el.setSelectionRange(0, el.value.length);
      close();
      return;
    }
    if (key === "clear") {
      setNativeValue(el, "");
      el.focus();
      close();
      return;
    }
    if (key === "copy" || key === "cut") {
      const start = el.selectionStart ?? 0;
      const end = el.selectionEnd ?? 0;
      const text = el.value.slice(start, end);
      const ok = await writeClipboard(text);
      if (key === "cut") {
        const next = `${el.value.slice(0, start)}${el.value.slice(end)}`;
        setNativeValue(el, next);
        el.setSelectionRange(start, start);
        el.focus();
      }
      if (!ok) setHint("复制失败：浏览器拒绝了剪贴板写入");
      close();
      return;
    }
    if (key === "paste") {
      try {
        const text = await navigator.clipboard.readText();
        replaceSelection(el, text);
        close();
      } catch {
        setHint("浏览器未授权读取剪贴板，请按 Ctrl+V 粘贴");
        setActiveIndex(0);
      }
      return;
    }
  };

  useEffect(() => {
    if (!menu) return;
    const onKey = (event: KeyboardEvent) => {
      if (!items.length) return;
      if (event.key === "ArrowDown") {
        event.preventDefault();
        setActiveIndex((index) => (index + 1) % items.length);
      } else if (event.key === "ArrowUp") {
        event.preventDefault();
        setActiveIndex((index) => (index - 1 + items.length) % items.length);
      } else if (event.key === "Enter") {
        event.preventDefault();
        void run(items[activeIndex]?.key ?? "");
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  if (!menu) return null;

  return (
    <div
      ref={menuRef}
      role="menu"
      aria-label="输入框操作"
      data-input-context-menu="1"
      className="fixed z-[80] w-[208px] overflow-hidden rounded-[10px] border border-[var(--border)] bg-[#111927] py-1 shadow-[0_18px_40px_rgba(4,6,12,0.55)]"
      style={{ left: menu.x, top: menu.y }}
    >
      {items.map((item, index) => (
        <button
          key={item.key}
          type="button"
          role="menuitem"
          data-menu-item={item.key}
          onMouseEnter={() => setActiveIndex(index)}
          onClick={() => void run(item.key)}
          className={
            index === activeIndex
              ? "flex w-full items-center justify-between gap-3 bg-[rgba(99,102,241,0.14)] px-3 py-1.5 text-left text-[12.5px] text-[var(--text)]"
              : "flex w-full items-center justify-between gap-3 px-3 py-1.5 text-left text-[12.5px] text-[#CBD5E1] hover:bg-[rgba(148,163,184,0.08)]"
          }
        >
          <span>{item.label}</span>
          {item.shortcut ? <span className="text-[10.5px] text-[var(--text-3)]">{item.shortcut}</span> : null}
        </button>
      ))}
      {hint ? (
        <p className="mx-2 mt-1 border-t border-[var(--border)] pt-1.5 text-[10.5px] leading-relaxed text-[#F59E0B]">
          {hint}
        </p>
      ) : null}
    </div>
  );
}
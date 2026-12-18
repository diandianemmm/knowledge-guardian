"use client";

import { useEffect, useMemo, useRef } from "react";
import { renderMarkdown } from "@/lib/markdown";

/**
 * 安全的 Markdown 渲染（先转义再按白名单重建标签）。
 * 代码块在客户端补上语言标签与复制按钮；[n] 角标点击回调给父组件，用于与来源卡联动。
 */
export function MarkdownView({
  content,
  citations = false,
  activeCitation = 0,
  onCite,
}: {
  content: string;
  citations?: boolean;
  activeCitation?: number;
  onCite?: (index: number) => void;
}) {
  const rootRef = useRef<HTMLDivElement>(null);
  const html = useMemo(() => {
    const base = renderMarkdown(content, { citations });
    if (!citations || !activeCitation) return base;
    // 高亮直接写进 HTML：重绘后依然存在，不依赖点击后的 DOM 时序
    return base.replace(
      new RegExp(`class="md-cite" data-cite="${activeCitation}"`, "g"),
      `class="md-cite is-active" data-cite="${activeCitation}"`,
    );
  }, [content, citations, activeCitation]);

  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    // 代码块：外层包一层，带语言标签 + 复制按钮（只在客户端增强，不改变服务端 HTML）
    root.querySelectorAll("pre").forEach((pre) => {
      if (pre.parentElement?.classList.contains("md-code")) return;
      const code = pre.querySelector("code");
      if (!code) return;
      const lang = code.getAttribute("data-lang") || "文本";
      const wrap = document.createElement("div");
      wrap.className = "md-code";
      const head = document.createElement("div");
      head.className = "md-code-head";
      const label = document.createElement("span");
      label.textContent = lang;
      label.setAttribute("data-md-lang", "");
      const button = document.createElement("button");
      button.type = "button";
      button.textContent = "复制";
      button.setAttribute("data-md-copy", "");
      button.setAttribute("aria-label", `复制 ${lang} 代码`);
      head.append(label, button);
      // 先把容器插到 pre 之前，再把 pre 移进容器；
      // 反过来会「把包含参照节点的容器插入参照节点之前」，浏览器抛 HierarchyRequestError 整页崩掉
      pre.parentElement?.insertBefore(wrap, pre);
      wrap.append(head, pre);
    });

    const onClick = (event: MouseEvent) => {
      const target = event.target as HTMLElement | null;
      if (!target) return;
      const copy = target.closest<HTMLElement>("[data-md-copy]");
      if (copy) {
        const block = copy.closest(".md-code");
        const text = block?.querySelector("code")?.textContent ?? "";
        void navigator.clipboard
          ?.writeText(text)
          .then(() => {
            const previous = copy.textContent;
            copy.textContent = "已复制";
            window.setTimeout(() => {
              copy.textContent = previous || "复制";
            }, 1500);
          })
          .catch(() => {
            copy.textContent = "复制失败";
          });
        return;
      }
      const cite = target.closest<HTMLElement>("[data-cite]");
      if (cite) {
        const index = Number(cite.getAttribute("data-cite"));
        if (index > 0) onCite?.(index);
      }
    };
    root.addEventListener("click", onClick);
    return () => root.removeEventListener("click", onClick);
  }, [onCite]);

  useEffect(() => {
    const root = rootRef.current;
    if (!root || !activeCitation) return;
    root.querySelectorAll<HTMLElement>(".md-cite.is-active").forEach((el) => {
      el.setAttribute("aria-current", "true");
    });
  }, [activeCitation, html]);

  return (
    <div
      ref={rootRef}
      className="md-body"
      data-testid="md-body"
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
}
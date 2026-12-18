"use client";

import { useState } from "react";
import { BookOpen, Brain, Network, Search, Sparkles } from "@/components/icons";

/**
 * 首屏产品预览切换（3.2.1 MAX 第九部分 9.1）
 *
 * 截图全部来自本仓库的回归矩阵（真实界面），切换是客户端状态，不请求后端；
 * tab 支持键盘（button 原生语义 + aria-selected）。
 */
type Panel = {
  id: string;
  label: string;
  icon: typeof BookOpen;
  src: string;
  alt: string;
  caption: string;
};

const PANELS: Panel[] = [
  { id: "dashboard", label: "驾驶舱", icon: Sparkles, src: "/screens/dashboard.png", alt: "智能驾驶舱真实截图", caption: "驾驶舱：知识总量、最近编辑、索引状态" },
  { id: "knowledge", label: "知识库", icon: BookOpen, src: "/screens/knowledge.png", alt: "知识库真实截图", caption: "知识库：分类、标签、收藏与归档" },
  { id: "graph", label: "知识图谱", icon: Network, src: "/screens/graph.png", alt: "知识图谱真实截图", caption: "图谱：真实关联构成的簇结构" },
  { id: "memories", label: "记忆中心", icon: Brain, src: "/screens/memories.png", alt: "记忆中心真实截图", caption: "记忆：来源、状态与使用次数" },
  { id: "search", label: "检索", icon: Search, src: "/screens/knowledge.png", alt: "检索结果真实截图", caption: "检索：关键词与向量两路，标注命中来源" },
];

export function HeroPreview() {
  const [active, setActive] = useState(PANELS[0].id);
  const panel = PANELS.find((item) => item.id === active) ?? PANELS[0];

  return (
    <div data-hero-preview className="overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--surface-1)]">
      <div role="tablist" aria-label="产品界面预览" className="flex flex-wrap gap-1 border-b border-[var(--border)] p-2">
        {PANELS.map((item) => {
          const selected = item.id === active;
          return (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={selected}
              data-hero-tab={item.id}
              onClick={() => setActive(item.id)}
              className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-[12px] transition-colors ${
                selected ? "bg-[var(--surface-3)] text-[var(--text-1)]" : "text-[var(--text-3)] hover:text-[var(--text-2)]"
              }`}
            >
              <item.icon size={13} />
              {item.label}
            </button>
          );
        })}
      </div>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        key={panel.id}
        data-hero-image={panel.id}
        src={panel.src}
        alt={panel.alt}
        className="block w-full"
        width={1440}
        height={900}
      />
      <p data-hero-caption className="border-t border-[var(--border)] px-4 py-2.5 text-[12px] text-[var(--text-3)]">
        {panel.caption} · 演示数据
      </p>
    </div>
  );
}
import type { Metadata } from "next";
import Link from "next/link";
import { Check, ChevronRight } from "@/components/icons";
import { SITE_FEATURES, SITE_LIMITS } from "@/lib/site-content";
import { FeatureIcon } from "@/components/site/feature-icon";

export const metadata: Metadata = {
  title: "功能总览",
  description: "知识管家的七个核心模块：知识库、AI 助手、RAG 检索、知识图谱、长期记忆、通知与任务、数据安全。",
};

export default function FeaturesPage() {
  return (
    <div className="mx-auto max-w-6xl px-4 py-14">
      <header>
        <h1 className="text-2xl font-semibold">功能总览</h1>
        <p className="mt-3 max-w-3xl text-[14px] leading-7 text-[var(--text-2)]">
          七个模块覆盖「收集—组织—关联—理解—检索—积累」的完整闭环。每个模块都对应应用里的真实入口与真实行为，末尾如实列出当前边界。
        </p>
      </header>

      <div className="mt-10 grid gap-4 md:grid-cols-2">
        {SITE_FEATURES.map((feature) => (
          <article key={feature.slug} data-card className="flex flex-col rounded-xl border border-[var(--border)] bg-[var(--surface-1)] p-5">
            <div className="flex items-center gap-2">
              <FeatureIcon name={feature.icon} size={17} className="text-[var(--accent)]" />
              <h2 className="text-[15px] font-medium">{feature.name}</h2>
            </div>
            <p className="mt-2 text-[13px] leading-6 text-[var(--text-2)]">{feature.tagline}</p>
            <ul className="mt-3 space-y-1.5">
              {feature.capabilities.slice(0, 3).map((item) => (
                <li key={item} className="flex gap-2 text-[12.5px] leading-5 text-[var(--text-2)]">
                  <Check size={13} className="mt-0.5 shrink-0 text-[var(--accent)]" />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
            <Link
              href={`/features/${feature.slug}`}
              className="mt-4 inline-flex w-fit items-center gap-1 text-[13px] site-link"
            >
              查看详情 <ChevronRight size={13} />
            </Link>
          </article>
        ))}
      </div>

      <section className="mt-10 rounded-xl border border-[var(--border)] bg-[var(--surface-2)] p-6">
        <h2 className="text-[15px] font-medium">当前边界（如实）</h2>
        <ul className="mt-3 space-y-2">
          {SITE_LIMITS.map((item) => (
            <li key={item} className="text-[13px] leading-6 text-[var(--text-2)]">· {item}</li>
          ))}
        </ul>
      </section>
    </div>
  );
}
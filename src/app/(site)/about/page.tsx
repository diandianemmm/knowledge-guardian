import type { Metadata } from "next";
import Link from "next/link";
import { siteConfig, siteLinkState } from "@/lib/site-config";
import { SITE_LIMITS } from "@/lib/site-content";

export const metadata: Metadata = {
  title: "关于项目",
  description: "Knowledge Guardian 的定位、技术栈、版本与当前边界；许可证待发布方确认。",
};

const STACK = [
  "Next.js App Router + React + TypeScript",
  "Prisma + SQLite（可选 PostgreSQL）",
  "Tailwind CSS 设计令牌体系（深浅色三主题）",
  "FTS5 关键词检索 + 向量余弦（RRF 融合）",
  "Playwright 回归脚本 + axe / 自研无障碍检查",
] as const;

export default function AboutPage() {
  const repo = siteLinkState("githubRepoUrl");
  const license = siteLinkState("license");

  return (
    <div className="mx-auto max-w-4xl px-4 py-14">
      <h1 className="text-2xl font-semibold">关于 {siteConfig.englishName}</h1>
      <p className="mt-3 text-[14px] leading-7 text-[var(--text-2)]">
        {siteConfig.name}是一款 AI 原生的个人知识管理与智能记忆系统：本地优先、开源内核，数据默认只存在你自己的机器上。
        当前版本 v{siteConfig.version}。
      </p>

      <section className="mt-8 rounded-xl border border-[var(--border)] bg-[var(--surface-1)] p-5">
        <h2 className="text-[15px] font-medium">技术栈</h2>
        <ul className="mt-3 space-y-1.5">
          {STACK.map((item) => (
            <li key={item} className="text-[13px] leading-6 text-[var(--text-2)]">· {item}</li>
          ))}
        </ul>
      </section>

      <section className="mt-6 rounded-xl border border-[var(--border)] bg-[var(--surface-1)] p-5">
        <h2 className="text-[15px] font-medium">开源与许可</h2>
        <p className="mt-2 text-[13px] leading-6 text-[var(--text-2)]">
          {repo.configured ? (
            <>
              源码仓库：
              <a href={repo.url} target="_blank" rel="noreferrer" className="ml-1 site-link">{repo.url}</a>
            </>
          ) : (
            <>仓库地址尚未配置（{repo.env}）；配置后全站入口会统一生效，不在页面里硬编码地址。</>
          )}
        </p>
        <p className="mt-2 text-[13px] leading-6 text-[var(--text-2)]">
          {license.configured ? (
            <>许可证：{license.url}</>
          ) : (
            <>许可证尚未确定（未配置 {license.env}）。开源许可证需由发布方确认，本项目不擅自选择。</>
          )}
        </p>
      </section>

      <section className="mt-6 rounded-xl border border-[var(--border)] bg-[var(--surface-2)] p-5">
        <h2 className="text-[15px] font-medium">当前边界（如实）</h2>
        <ul className="mt-3 space-y-2">
          {SITE_LIMITS.map((item) => (
            <li key={item} className="text-[13px] leading-6 text-[var(--text-2)]">· {item}</li>
          ))}
        </ul>
        <p className="mt-3 text-[12.5px] text-[var(--text-3)]">
          完整的实测记录见 <Link href="/docs" className="site-link">文档中心</Link> 与工程内 `docs/TEST-REPORT-3.2.1.md`。
        </p>
      </section>
    </div>
  );
}
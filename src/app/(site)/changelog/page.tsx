import type { Metadata } from "next";
import Link from "next/link";
import { siteConfig } from "@/lib/site-config";
import { SITE_RELEASES } from "@/lib/site-content";

export const metadata: Metadata = {
  title: "更新日志",
  description: "Knowledge Guardian 各版本变更摘要，每条对应仓库内的测试报告。",
};

export default function ChangelogPage() {
  return (
    <div className="mx-auto max-w-4xl px-4 py-14">
      <h1 className="text-2xl font-semibold">更新日志</h1>
      <p className="mt-3 text-[14px] leading-7 text-[var(--text-2)]">
        当前版本 v{siteConfig.version}。每条都对应仓库内的提交与测试报告；未实测的能力不会写进「已支持」。
      </p>

      <ol className="mt-8 space-y-6">
        {SITE_RELEASES.map((release) => (
          <li key={release.version} className="rounded-xl border border-[var(--border)] bg-[var(--surface-1)] p-6">
            <div className="flex flex-wrap items-baseline gap-3">
              <h2 className="text-[16px] font-semibold">v{release.version}</h2>
              <span className="text-[12.5px] text-[var(--text-3)]">{release.date}</span>
              <span className="rounded border border-[var(--border)] px-1.5 py-0.5 text-[11px] text-[var(--text-2)]">{release.title}</span>
            </div>
            <ul className="mt-4 space-y-2">
              {release.highlights.map((item) => (
                <li key={item} className="text-[13px] leading-6 text-[var(--text-2)]">· {item}</li>
              ))}
            </ul>
          </li>
        ))}
      </ol>

      <p className="mt-8 text-[12.5px] text-[var(--text-3)]">
        版本号在 `package.json` 与 `nav-config.ts` 的 `APP_VERSION` 双写维护；打包脚本会校验一致性。下载入口见
        <Link href="/downloads" className="ml-1 site-link">下载中心</Link>。
      </p>
    </div>
  );
}
import type { Metadata } from "next";
import { siteConfig, siteLinkState } from "@/lib/site-config";
import { SITE_FAQ } from "@/lib/site-content";

export const metadata: Metadata = {
  title: "常见问题",
  description: "数据存放、AI 配置、PostgreSQL、备份恢复、下载与在线体验等常见问题，只写能被验证的答案。",
};

export default function FaqPage() {
  const license = siteLinkState("license");
  return (
    <div className="mx-auto max-w-4xl px-4 py-14">
      <h1 className="text-2xl font-semibold">常见问题</h1>
      <p className="mt-3 text-[14px] leading-7 text-[var(--text-2)]">
        只写能被验证的答案；涉及未实测的部分会直接说明，不做模糊承诺。
      </p>

      <div className="mt-8 divide-y divide-[var(--border)] rounded-xl border border-[var(--border)] bg-[var(--surface-1)]">
        {SITE_FAQ.map((item) => (
          <details key={item.q} data-faq className="group px-5 py-4">
            <summary className="cursor-pointer list-none text-[14px] font-medium marker:hidden">
              <span className="mr-2 text-[var(--text-3)]">Q</span>
              {item.q}
            </summary>
            <p className="mt-3 text-[13px] leading-6 text-[var(--text-2)]">{item.a}</p>
          </details>
        ))}
      </div>

      <section className="mt-8 rounded-xl border border-[var(--border)] p-5 text-[13px] leading-6 text-[var(--text-2)]">
        <h2 className="text-[14px] font-medium text-[var(--text-1)]">许可与版本</h2>
        <p className="mt-2">
          当前版本 v{siteConfig.version}。
          {license.configured ? (
            <>许可证：<span className="text-[var(--text-1)]">{license.url}</span></>
          ) : (
            <>许可证尚未确定（未配置 {license.env}），需发布方在正式分发前确认，不擅自选择许可证。</>
          )}
        </p>
      </section>
    </div>
  );
}
import type { Metadata } from "next";
import Link from "next/link";
import { ExternalLink, FileText } from "@/components/icons";
import { siteConfig, siteLinkState } from "@/lib/site-config";
import { DOC_SECTIONS } from "@/lib/site-content";
import { CopyCommand } from "@/components/site/copy-command";

export const metadata: Metadata = {
  title: "文档中心",
  description: "快速开始、本地安装、Docker、环境变量、备份恢复与故障排查；命令与工程脚本一致。",
};

export default function DocsPage() {
  const docs = siteLinkState("docsUrl");
  return (
    <div className="mx-auto max-w-5xl px-4 py-14">
      <h1 className="text-2xl font-semibold">文档中心</h1>
      <p className="mt-3 max-w-3xl text-[14px] leading-7 text-[var(--text-2)]">
        这里的命令与仓库里的脚本一致（`package.json` / `scripts/`）。完整文档随工程分发，位于 `docs/` 目录。
      </p>

      <div className="mt-5 rounded-xl border border-[var(--border)] bg-[var(--surface-1)] p-5 text-[13px]">
        <p className="flex flex-wrap items-center gap-2 text-[var(--text-2)]">
          <span className="rounded border border-[var(--border)] px-1.5 py-0.5 text-[11px] text-[var(--text-3)]">在线文档站</span>
          {docs.configured ? (
            <a href={docs.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-[var(--accent)]">
              打开 <ExternalLink size={12} />
            </a>
          ) : (
            <span className="text-[var(--text-3)]">未配置（{docs.env}）· 当前请直接查看工程内 `docs/`</span>
          )}
        </p>
      </div>

      <nav aria-label="文档目录" className="mt-6 flex flex-wrap gap-2 text-[12.5px]">
        {DOC_SECTIONS.map((section) => (
          <a key={section.id} href={`#${section.id}`} className="rounded-md border border-[var(--border)] px-2.5 py-1.5 text-[var(--text-2)] hover:bg-[var(--surface-2)]">
            {section.title}
          </a>
        ))}
      </nav>

      <div className="mt-8 space-y-6">
        {DOC_SECTIONS.map((section) => (
          <section key={section.id} id={section.id} className="scroll-mt-20 rounded-xl border border-[var(--border)] bg-[var(--surface-1)] p-5">
            <h2 className="text-[16px] font-medium">{section.title}</h2>
            <p className="mt-2 text-[13px] leading-6 text-[var(--text-2)]">{section.intro}</p>
            {section.commands.length > 0 ? (
              <div className="mt-3 space-y-2">
                {section.commands.map((cmd) => (
                  <CopyCommand key={cmd} value={cmd} />
                ))}
              </div>
            ) : null}
            <ul className="mt-3 space-y-1.5">
              {section.notes.map((note) => (
                <li key={note} className="text-[12.5px] leading-6 text-[var(--text-3)]">· {note}</li>
              ))}
            </ul>
          </section>
        ))}
      </div>

      <section className="mt-8 rounded-xl border border-[var(--border)] p-5">
        <h2 className="flex items-center gap-2 text-[14px] font-medium"><FileText size={15} className="text-[var(--accent)]" /> 工程内文档</h2>
        <ul className="mt-3 grid gap-1.5 text-[12.5px] text-[var(--text-2)] sm:grid-cols-2">
          <li>· AGENTS 协作与仓库约定</li>
          <li>· 部署教程与反向代理</li>
          <li>· PG-3.2.1（PostgreSQL 建库与验证边界）</li>
          <li>· TEST-REPORT-3.2.1（实测记录与未覆盖项）</li>
          <li>· BUILD-3.2.1 / A3 视觉与矩阵</li>
          <li>· 已知限制</li>
        </ul>
        <p className="mt-3 text-[12px] text-[var(--text-3)]">
          版本 v{siteConfig.version}；版本号在 `package.json` 与 `nav-config.ts` 的 `APP_VERSION` 同步维护。
          数据库变更只走 `prisma migrate deploy`；变更前先 <Link href="/docs#backup" className="site-link">备份</Link>。
        </p>
      </section>
    </div>
  );
}
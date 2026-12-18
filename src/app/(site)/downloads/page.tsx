import type { Metadata } from "next";
import Link from "next/link";
import { Download, ExternalLink, FileText, Shield } from "@/components/icons";
import { siteConfig, siteLinkState } from "@/lib/site-config";
import { SITE_RELEASES } from "@/lib/site-content";
import { CopyCommand } from "@/components/site/copy-command";

export const metadata: Metadata = {
  title: "下载中心",
  description: "获取网页版入口、完整源码与历史版本；未配置的入口会如实标注，不生成无效链接。",
};

const STEPS = [
  { cmd: "npm install", desc: "安装依赖（Node 20+ / npm 10+）" },
  { cmd: "cp .env.example .env", desc: "复制环境变量模板（可留空默认值）" },
  { cmd: "npm run db:migrate", desc: "用迁移建库（prisma migrate deploy）" },
  { cmd: "npm run build && npm run start -- -p 3100", desc: "生产构建并启动" },
];

export default function DownloadsPage() {
  const webApp = siteLinkState("webAppUrl");
  const repo = siteLinkState("githubRepoUrl");
  const releases = siteLinkState("githubReleasesUrl");
  const releaseFile = (process.env.NEXT_PUBLIC_RELEASE_FILE ?? "").trim();
  const releaseSha = (process.env.NEXT_PUBLIC_RELEASE_SHA256 ?? "").trim();

  return (
    <div className="mx-auto max-w-6xl px-4 py-14">
      <h1 className="text-2xl font-semibold">下载中心</h1>
      <p className="mt-3 max-w-3xl text-[14px] leading-7 text-[var(--text-2)]">
        当前版本 v{siteConfig.version}。网页版是「已部署好的服务」，完整源码是「自己部署的工程」，两者不是同一个下载，请按需要选择。
      </p>

      <div className="mt-10 grid gap-4 md:grid-cols-3">
        <article className="flex flex-col rounded-xl border border-[var(--border)] bg-[var(--surface-1)] p-5">
          <h2 className="text-[15px] font-medium">网页版 · 在线体验</h2>
          <p className="mt-2 flex-1 text-[13px] leading-6 text-[var(--text-2)]">
            通过浏览器访问已部署的 Knowledge Guardian，无需下载源码。地址由部署方配置。
          </p>
          {webApp.configured ? (
            <a
              href={webApp.url}
              target="_blank"
              rel="noreferrer"
              className="mt-4 inline-flex w-fit items-center gap-1.5 rounded-md bg-[var(--accent)] px-3 py-2 text-[13px] font-medium text-white hover:bg-[var(--accent-hover)]"
            >
              <ExternalLink size={14} /> 立即使用网页版
            </a>
          ) : (
            <div className="mt-4 rounded-md border border-[var(--border)] px-3 py-2 text-[12.5px] text-[var(--text-3)]">
              尚未配置在线体验 · 需设置 <code className="text-[12px]">{webApp.env}</code>
              <span className="mt-1 block">本机可直接 <Link href="/login" className="site-link">登录使用</Link></span>
            </div>
          )}
        </article>

        <article className="flex flex-col rounded-xl border border-[var(--border)] bg-[var(--surface-1)] p-5">
          <h2 className="text-[15px] font-medium">完整项目源码</h2>
          <p className="mt-2 flex-1 text-[13px] leading-6 text-[var(--text-2)]">
            用于本地安装、开发、部署与二次开发。优先从发布页拿打包好的版本，其次从仓库克隆。
          </p>
          <div className="mt-4 space-y-2">
            {releases.configured ? (
              <a href={releases.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 rounded-md bg-[var(--accent)] px-3 py-2 text-[13px] font-medium text-white hover:bg-[var(--accent-hover)]">
                <Download size={14} /> 下载完整项目 <ExternalLink size={12} />
              </a>
            ) : (
              <p className="rounded-md border border-[var(--border)] px-3 py-2 text-[12.5px] text-[var(--text-3)]">
                发布页未配置（{releases.env}）· 正式发布包尚未发布
              </p>
            )}
            {repo.configured ? (
              <a href={repo.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 rounded-md border border-[var(--border-strong)] px-3 py-2 text-[13px] hover:bg-[var(--surface-2)]">
                打开源码仓库 <ExternalLink size={12} />
              </a>
            ) : (
              <p className="rounded-md border border-[var(--border)] px-3 py-2 text-[12.5px] text-[var(--text-3)]">
                仓库未配置（{repo.env}）· 这是源码入口，不是已验证的发布包
              </p>
            )}
          </div>
        </article>

        <article className="flex flex-col rounded-xl border border-[var(--border)] bg-[var(--surface-1)] p-5">
          <h2 className="text-[15px] font-medium">本机直接体验</h2>
          <p className="mt-2 flex-1 text-[13px] leading-6 text-[var(--text-2)]">
            如果这台机器已经在跑服务，直接登录即可；演示账号见 README 与测试报告。
          </p>
          <Link href="/login" className="mt-4 inline-flex w-fit items-center gap-1.5 rounded-md border border-[var(--border-strong)] px-3 py-2 text-[13px] hover:bg-[var(--surface-2)]">
            打开登录页
          </Link>
        </article>
      </div>

      <section className="mt-10">
        <h2 className="text-xl font-semibold">版本</h2>
        <p className="mt-2 text-[13px] text-[var(--text-2)]">
          文件大小与 SHA-256 只在发布方提供真实数据后显示；没有数据时不填占位值。
        </p>
        <div className="mt-5 space-y-4">
          {SITE_RELEASES.map((release) => (
            <article key={release.version} className="rounded-xl border border-[var(--border)] bg-[var(--surface-1)] p-5">
              <div className="flex flex-wrap items-baseline gap-3">
                <h3 className="text-[16px] font-semibold">v{release.version}</h3>
                <span className="text-[12.5px] text-[var(--text-3)]">{release.date}</span>
                <span className="rounded border border-[var(--border)] px-1.5 py-0.5 text-[11px] text-[var(--text-2)]">{release.title}</span>
                {release.version === siteConfig.version ? (
                  <span className="rounded bg-[var(--accent)] px-1.5 py-0.5 text-[11px] font-medium text-white">最新</span>
                ) : null}
              </div>
              <ul className="mt-3 space-y-1.5">
                {release.highlights.map((item) => (
                  <li key={item} className="text-[13px] leading-6 text-[var(--text-2)]">· {item}</li>
                ))}
              </ul>
              <dl className="mt-3 grid gap-1 text-[12.5px] text-[var(--text-3)] sm:grid-cols-3">
                <div>
                  <dt className="inline">文件名：</dt>
                  <dd className="inline text-[var(--text-2)]">{releaseFile || "未提供"}</dd>
                </div>
                <div>
                  <dt className="inline">大小：</dt>
                  <dd className="inline text-[var(--text-2)]">未提供</dd>
                </div>
                <div>
                  <dt className="inline">SHA-256：</dt>
                  <dd className="inline font-mono text-[11.5px] text-[var(--text-2)]">{releaseSha || "未提供"}</dd>
                </div>
              </dl>
            </article>
          ))}
        </div>
      </section>

      <section className="mt-10 rounded-xl border border-[var(--border)] bg-[var(--surface-1)] p-6">
        <h2 className="flex items-center gap-2 text-[15px] font-medium">
          <FileText size={16} className="text-[var(--accent)]" /> 从源码运行
        </h2>
        <ol className="mt-4 space-y-3">
          {STEPS.map((step, index) => (
            <li key={step.cmd} className="flex flex-wrap items-center gap-3">
              <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded border border-[var(--border)] text-[11px] text-[var(--text-3)]">
                {index + 1}
              </span>
              <div className="min-w-0 flex-1">
                <CopyCommand value={step.cmd} />
                <p className="mt-1 text-[12px] text-[var(--text-3)]">{step.desc}</p>
              </div>
            </li>
          ))}
        </ol>
        <p className="mt-4 text-[12.5px] leading-6 text-[var(--text-3)]">
          更多步骤见 <Link href="/docs" className="site-link">文档中心</Link>；环境变量说明见工程内 `.env.example`。
        </p>
      </section>

      <section className="mt-6 grid gap-4 md:grid-cols-2">
        <div className="rounded-xl border border-[var(--border)] p-5">
          <h2 className="flex items-center gap-2 text-[14px] font-medium"><Shield size={15} className="text-[var(--accent)]" /> 下载与数据安全</h2>
          <ul className="mt-3 space-y-2 text-[13px] leading-6 text-[var(--text-2)]">
            <li>· 发布包不含 `prisma/dev.db`、`.env`、`storage`、`test-results`，打包脚本会回读校验。</li>
            <li>· 不要从第三方镜像下载；如提供 SHA-256，请自行核对后再运行。</li>
            <li>· 首次运行需迁移建库；需要沿用既有数据时先备份再覆盖。</li>
          </ul>
        </div>
        <div className="rounded-xl border border-[var(--border)] p-5">
          <h2 className="text-[14px] font-medium">系统要求</h2>
          <ul className="mt-3 space-y-2 text-[13px] leading-6 text-[var(--text-2)]">
            <li>· Node.js 20+，npm 10+。</li>
            <li>· 默认 SQLite，无需单独安装数据库；PostgreSQL 需按 docs/PG-3.2.1.md 建库。</li>
            <li>· 浏览器：Chrome / Edge / Firefox 近期版本；Safari 真机未测。</li>
          </ul>
        </div>
      </section>
    </div>
  );
}
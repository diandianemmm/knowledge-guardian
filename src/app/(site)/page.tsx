import Link from "next/link";
import { BookOpen, Brain, Download, ExternalLink, Network, Search, Shield, Sparkles } from "@/components/icons";
import { siteConfig, siteLinkState } from "@/lib/site-config";
import { SITE_CAPABILITIES, SITE_LIMITS } from "@/lib/site-content";
import { FeatureIcon } from "@/components/site/feature-icon";
import { HeroPreview } from "@/components/site/hero-preview";
import { RagDemo } from "@/components/site/rag-demo";

export default function HomePage() {
  const webApp = siteLinkState("webAppUrl");
  const repo = siteLinkState("githubRepoUrl");
  const releases = siteLinkState("githubReleasesUrl");

  return (
    <div className="mx-auto max-w-6xl px-4">
      <section className="grid gap-10 py-14 md:grid-cols-[1.05fr_0.95fr] md:items-center md:py-20">
        <div>
          <p className="inline-flex items-center gap-2 rounded-full border border-[var(--border)] px-3 py-1 text-[12px] text-[var(--text-2)]">
            本地优先 · 开源内核 · v{siteConfig.version}
          </p>
          <h1 className="mt-5 text-3xl font-semibold leading-tight tracking-tight md:text-[42px]">
            {siteConfig.tagline}
          </h1>
          <p className="mt-4 max-w-xl text-[14.5px] leading-7 text-[var(--text-2)]">{siteConfig.description}</p>
          <div className="mt-8 flex flex-wrap items-center gap-3">
            <Link
              href="/register"
              className="rounded-md bg-[var(--accent)] px-4 py-2.5 text-[13.5px] font-medium text-white transition-colors hover:bg-[var(--accent-hover)]"
            >
              开始使用
            </Link>
            <Link
              href="/features"
              className="rounded-md border border-[var(--border-strong)] px-4 py-2.5 text-[13.5px] transition-colors hover:bg-[var(--surface-2)]"
            >
              探索产品功能
            </Link>
            <Link href="/docs" className="text-[13px] text-[var(--text-2)] underline-offset-4 hover:underline">
              查看项目文档
            </Link>
          </div>
          <dl className="mt-10 grid grid-cols-2 gap-4 text-[12.5px] text-[var(--text-3)] sm:grid-cols-4">
            <div><dt>知识类型</dt><dd className="mt-1 text-lg font-semibold text-[var(--text-1)]">9 类</dd></div>
            <div><dt>检索方式</dt><dd className="mt-1 text-lg font-semibold text-[var(--text-1)]">FTS5 + 向量</dd></div>
            <div><dt>部署形态</dt><dd className="mt-1 text-lg font-semibold text-[var(--text-1)]">SQLite / PG</dd></div>
            <div><dt>桌宠动作</dt><dd className="mt-1 text-lg font-semibold text-[var(--text-1)]">14 种</dd></div>
          </dl>
        </div>
        <HeroPreview />
      </section>

      <section className="border-t border-[var(--border)] py-14">
        <h2 className="text-xl font-semibold">三个核心价值</h2>
        <div className="mt-8 grid gap-4 md:grid-cols-3">
          {[
            { icon: BookOpen, title: "知识资产化", desc: "把分散在各处的信息收进同一套模型：分类、标签、版本、回收站，能长期积累而不是一次性消费。" },
            { icon: Sparkles, title: "AI 智能化", desc: "用你自己的模型做检索与问答：关键词与向量两路召回、引用可回溯，未接入时明确标注规则兜底。" },
            { icon: Brain, title: "长期记忆化", desc: "重要信息可以沉淀为记忆条目，带来源与置信度；提炼、合并、遗忘都由你确认。" },
          ].map((item) => (
            <article key={item.title} data-card className="rounded-lg border border-[var(--border)] bg-[var(--surface-1)] p-5">
              <item.icon size={18} className="text-[var(--accent)]" />
              <h3 className="mt-3 text-[14.5px] font-medium">{item.title}</h3>
              <p className="mt-2 text-[13px] leading-6 text-[var(--text-2)]">{item.desc}</p>
            </article>
          ))}
        </div>
      </section>

      <section className="border-t border-[var(--border)] py-14">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="text-xl font-semibold">核心能力</h2>
            <p className="mt-2 text-[13.5px] text-[var(--text-2)]">每一条都能在应用里点到对应入口，不是宣传页上的功能名。</p>
          </div>
          <Link href="/features" className="text-[13px] text-[var(--text-2)] underline-offset-4 hover:underline">
            查看功能细节
          </Link>
        </div>
        <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {SITE_CAPABILITIES.map((item) => (
            <article key={item.title} data-card className="rounded-lg border border-[var(--border)] bg-[var(--surface-1)] p-5">
              <FeatureIcon name={item.icon} size={18} className="text-[var(--accent)]" />
              <h3 className="mt-3 text-[14.5px] font-medium">{item.title}</h3>
              <p className="mt-2 text-[13px] leading-6 text-[var(--text-2)]">{item.desc}</p>
            </article>
          ))}
        </div>
      </section>

      <section className="border-t border-[var(--border)] py-14">
        <h2 className="text-xl font-semibold">AI 是怎么工作的</h2>
        <p className="mt-2 max-w-3xl text-[13.5px] leading-6 text-[var(--text-2)]">
          检索在前、生成在后。下面按真实链路说明每一步，演示不冒充一次真实推理。
        </p>
        <div className="mt-8 grid gap-5 md:grid-cols-[1.1fr_0.9fr]">
          <RagDemo />
          <div className="rounded-xl border border-[var(--border)] bg-[var(--surface-1)] p-5">
            <h3 className="text-[14.5px] font-medium">检索与图谱</h3>
            <ul className="mt-3 space-y-2 text-[13px] leading-6 text-[var(--text-2)]">
              <li>· 关键词路用 FTS5，中文子串可命中；不足 3 字时如实降级为 LIKE。</li>
              <li>· 向量路按分块余弦，需配置 Embedding 模型，未配置即跳过。</li>
              <li>· 图谱节点来自真实知识与标签，不做装饰性连线。</li>
            </ul>
            <div className="mt-4 grid grid-cols-2 gap-2">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/screens/graph.png" alt="知识图谱真实截图" width={720} height={450} loading="lazy" className="rounded-md border border-[var(--border)]" />
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/screens/knowledge.png" alt="知识库真实截图" width={720} height={450} loading="lazy" className="rounded-md border border-[var(--border)]" />
            </div>
          </div>
        </div>
      </section>

      <section className="border-t border-[var(--border)] py-14">
        <div className="grid gap-6 rounded-xl border border-[var(--border)] bg-[var(--surface-1)] p-6 md:grid-cols-2 md:items-center">
          <div>
            <h2 className="text-lg font-semibold">在线体验与下载</h2>
            <p className="mt-2 text-[13px] leading-6 text-[var(--text-2)]">
              在线体验需要部署方配置公开地址；下载包由发布方提供。没有配置时这里如实说明，不会给出打不开的链接。
            </p>
            <div className="mt-4 space-y-2 text-[12.5px] text-[var(--text-2)]">
              <p>
                在线体验：
                {webApp.configured ? (
                  <a href={webApp.url} target="_blank" rel="noreferrer" className="ml-1 inline-flex items-center gap-1 text-[var(--accent)]">
                    打开 <ExternalLink size={12} />
                  </a>
                ) : (
                  <span className="ml-1 text-[var(--text-3)]">未配置（{webApp.env}）· 本机可直接登录</span>
                )}
              </p>
              <p>
                发布页：
                {releases.configured ? (
                  <a href={releases.url} target="_blank" rel="noreferrer" className="ml-1 inline-flex items-center gap-1 text-[var(--accent)]">
                    前往 <ExternalLink size={12} />
                  </a>
                ) : (
                  <span className="ml-1 text-[var(--text-3)]">未配置（{releases.env}）</span>
                )}
              </p>
              <p>
                源码仓库：
                {repo.configured ? (
                  <a href={repo.url} target="_blank" rel="noreferrer" className="ml-1 inline-flex items-center gap-1 text-[var(--accent)]">
                    打开 <ExternalLink size={12} />
                  </a>
                ) : (
                  <span className="ml-1 text-[var(--text-3)]">未配置（{repo.env}）</span>
                )}
              </p>
            </div>
          </div>
          <div className="flex flex-wrap gap-3 md:justify-end">
            <Link href="/downloads" className="inline-flex items-center gap-2 rounded-md bg-[var(--accent)] px-4 py-2.5 text-[13px] font-medium text-white hover:bg-[var(--accent-hover)]">
              <Download size={15} /> 前往下载中心
            </Link>
            <Link href="/docs" className="inline-flex items-center gap-2 rounded-md border border-[var(--border-strong)] px-4 py-2.5 text-[13px] hover:bg-[var(--surface-2)]">
              <Network size={15} /> 部署文档
            </Link>
          </div>
        </div>
      </section>

      <section className="border-t border-[var(--border)] py-12">
        <h2 className="flex items-center gap-2 text-[15px] font-medium">
          <Shield size={16} className="text-[var(--accent)]" /> 当前边界（如实）
        </h2>
        <ul className="mt-3 space-y-2">
          {SITE_LIMITS.map((item) => (
            <li key={item} className="text-[13px] leading-6 text-[var(--text-2)]">· {item}</li>
          ))}
        </ul>
      </section>
    </div>
  );
}
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Check } from "@/components/icons";
import { SITE_FEATURES } from "@/lib/site-content";
import { FeatureIcon } from "@/components/site/feature-icon";

type Params = { slug: string };

export function generateStaticParams(): Params[] {
  return SITE_FEATURES.map((feature) => ({ slug: feature.slug }));
}

export async function generateMetadata({ params }: { params: Promise<Params> }): Promise<Metadata> {
  const { slug } = await params;
  const feature = SITE_FEATURES.find((item) => item.slug === slug);
  if (!feature) return { title: "功能" };
  return { title: feature.name, description: feature.value };
}

export default async function FeatureDetailPage({ params }: { params: Promise<Params> }) {
  const { slug } = await params;
  const feature = SITE_FEATURES.find((item) => item.slug === slug);
  if (!feature) notFound();
  const related = SITE_FEATURES.filter((item) => feature.related.includes(item.slug));

  return (
    <div className="mx-auto max-w-5xl px-4 py-14">
      <nav aria-label="面包屑" className="text-[12.5px] text-[var(--text-3)]">
        <Link href="/features" className="hover:text-[var(--text-1)]">功能总览</Link>
        <span className="mx-1.5">/</span>
        <span className="text-[var(--text-2)]">{feature.name}</span>
      </nav>

      <header className="mt-6">
        <div className="flex items-center gap-2">
          <FeatureIcon name={feature.icon} size={20} className="text-[var(--accent)]" />
          <h1 className="text-2xl font-semibold">{feature.name}</h1>
        </div>
        <p className="mt-3 max-w-3xl text-[14px] leading-7 text-[var(--text-2)]">{feature.value}</p>
      </header>

      <section className="mt-8 grid gap-5 md:grid-cols-[1fr_0.9fr] md:items-start">
        <div className="space-y-5">
          <div className="rounded-xl border border-[var(--border)] bg-[var(--surface-1)] p-5">
            <h2 className="text-[14.5px] font-medium">解决什么问题</h2>
            <ul className="mt-3 space-y-2">
              {feature.problems.map((item) => (
                <li key={item} className="text-[13px] leading-6 text-[var(--text-2)]">· {item}</li>
              ))}
            </ul>
          </div>
          <div className="rounded-xl border border-[var(--border)] bg-[var(--surface-1)] p-5">
            <h2 className="text-[14.5px] font-medium">使用场景</h2>
            <ul className="mt-3 space-y-2">
              {feature.scenarios.map((item) => (
                <li key={item} className="text-[13px] leading-6 text-[var(--text-2)]">· {item}</li>
              ))}
            </ul>
          </div>
          <div className="rounded-xl border border-[var(--border)] bg-[var(--surface-1)] p-5">
            <h2 className="text-[14.5px] font-medium">核心能力</h2>
            <ul className="mt-3 space-y-2">
              {feature.capabilities.map((item) => (
                <li key={item} className="flex gap-2 text-[13px] leading-6 text-[var(--text-2)]">
                  <Check size={14} className="mt-1 shrink-0 text-[var(--accent)]" />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>

        <div className="space-y-5">
          {feature.shot ? (
            <figure className="overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--surface-1)]">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={feature.shot.src} alt={feature.shot.alt} width={1440} height={900} className="block w-full" />
              <figcaption className="border-t border-[var(--border)] px-3 py-2 text-[12px] text-[var(--text-3)]">
                {feature.shot.alt} · 演示数据
              </figcaption>
            </figure>
          ) : null}

          <div className="rounded-xl border border-[var(--border)] bg-[var(--surface-1)] p-5">
            <h2 className="text-[14.5px] font-medium">在应用里使用</h2>
            <p className="mt-2 text-[12.5px] leading-6 text-[var(--text-3)]">
              入口指向真实页面；未登录会先到登录页。
            </p>
            <Link
              href={feature.appHref}
              className="mt-3 inline-flex items-center rounded-md bg-[var(--accent)] px-3 py-2 text-[12.5px] font-medium text-white hover:bg-[var(--accent-hover)]"
            >
              {feature.appHrefLabel}
            </Link>
          </div>

          {related.length > 0 ? (
            <div className="rounded-xl border border-[var(--border)] p-5">
              <h2 className="text-[14.5px] font-medium">相关功能</h2>
              <ul className="mt-2 space-y-1.5">
                {related.map((item) => (
                  <li key={item.slug}>
                    <Link href={`/features/${item.slug}`} className="text-[13px] site-link">
                      {item.name}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </div>
      </section>
    </div>
  );
}
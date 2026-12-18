import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { getDashboardStats, normalizeRange, DASHBOARD_RANGES } from "@/lib/dashboard";
import { Badge } from "@/components/ui/feedback";
import { ContextPanel, ContextSection, ContextStat } from "@/components/shell/context-panel";
import { KNOWLEDGE_TYPE_LABEL, AUDIT_ACTION_LABELS } from "@/lib/constants";
import { formatDateTime, relativeTime } from "@/lib/utils";
import {
  ArrowLeft,
  BookOpen,
  Brain,
  Clock,
  Link2,
  Plus,
  Refresh,
  Search,
  Sparkles,
  Star,
  Tag,
  Zap,
} from "@/components/icons";

export const dynamic = "force-dynamic";

const AI_OPERATION_LABEL: Record<string, string> = {
  chat: "知识问答",
  summary: "生成摘要",
  keywords: "提取关键词",
  tags: "生成标签",
  test: "连接测试",
};

const MODEL_STATUS: Record<string, { label: string; dot: string; badge: "ice" | "warning" | "danger" }> = {
  connected: { label: "已连接", dot: "bg-[var(--ok)]", badge: "ice" },
  unverified: { label: "待验证", dot: "bg-[var(--warn)]", badge: "warning" },
  failed: { label: "连接失败", dot: "bg-[var(--err)]", badge: "danger" },
};

const SEARCH_MODE_LABEL: Record<string, string> = {
  hybrid: "关键词 + 向量混合",
  keyword: "关键词检索",
  vector: "向量检索",
  "like-fallback": "短词降级检索",
};

const RECENT_KIND: Record<string, { label: string; icon: typeof BookOpen; tone: string }> = {
  knowledge: { label: "知识", icon: BookOpen, tone: "text-[var(--text-3)]" },
  memory: { label: "记忆", icon: Brain, tone: "text-[var(--violet)]" },
  link: { label: "链接", icon: Link2, tone: "text-[var(--text-3)]" },
};

const stateDot: Record<string, string> = {
  ok: "bg-[var(--ok)]",
  warn: "bg-[var(--warn)]",
  err: "bg-[var(--err)]",
  idle: "bg-[var(--text-3)]",
};

function Sparkline({ values, label }: { values: number[]; label: string }) {
  const width = 120;
  const height = 32;
  if (values.length < 2) return <div className="h-8" aria-hidden />;
  const max = Math.max(1, ...values);
  const stepX = width / (values.length - 1);
  const points = values.map(
    (value, index) => `${(index * stepX).toFixed(1)},${(height - 4 - (value / max) * (height - 8)).toFixed(1)}`,
  );
  const lastY = height - 4 - (values[values.length - 1] / max) * (height - 8);
  return (
    <svg viewBox={`0 0 ${width} ${height}`} className="h-8 w-full" role="img" aria-label={label}>
      <polyline
        points={points.join(" ")}
        fill="none"
        stroke="var(--accent)"
        strokeWidth="1.5"
        strokeLinejoin="round"
        strokeLinecap="round"
        opacity="0.85"
      />
      <circle cx={width} cy={lastY} r="2" fill="var(--accent)" />
    </svg>
  );
}

function DeltaNote({ delta }: { delta: { current: number; previous: number; percent: number | null } }) {
  if (delta.previous === 0) {
    return (
      <span className="text-[10.5px] text-[var(--text-3)]">
        上期 0 → 本期 {delta.current}
      </span>
    );
  }
  const up = delta.current >= delta.previous;
  return (
    <span className={`text-[10.5px] ${up ? "text-[var(--ok)]" : "text-[var(--text-3)]"}`}>
      较上期 {up ? "+" : ""}
      {delta.percent ?? 0}% · {delta.current}/{delta.previous}
    </span>
  );
}

export default async function DashboardPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const user = await requireUser();
  const params = await searchParams;
  const range = normalizeRange(params.range);
  const stats = await getDashboardStats(user.id, range);
  const { growth, ai, recommendations: reco } = stats;

  const growthPoints = growth.series;
  const chartW = 720;
  const chartH = 210;
  const plotTop = 14;
  const plotBottom = 172;
  const growthMax = Math.max(1, ...growthPoints.map((point) => point.total));
  const growthMin = Math.min(...growthPoints.map((point) => point.total));
  const spanY = Math.max(1, growthMax - growthMin);
  const stepX = chartW / Math.max(1, growthPoints.length - 1);
  const coords = growthPoints.map((point, index) => ({
    x: index * stepX,
    y: plotBottom - ((point.total - growthMin) / spanY) * (plotBottom - plotTop),
    ...point,
  }));
  const linePath = coords.map((point, index) => `${index === 0 ? "M" : "L"}${point.x.toFixed(1)},${point.y.toFixed(1)}`).join(" ");
  const areaPath = `${linePath} L${chartW},${plotBottom} L0,${plotBottom} Z`;
  const xTicks = [0, Math.floor((growthPoints.length - 1) / 2), growthPoints.length - 1];
  const yTicks = [growthMin, Math.round((growthMin + growthMax) / 2), growthMax];
  const lastPoint = coords[coords.length - 1];

  const defaultModel = ai.models.find((model) => model.isDefault) ?? ai.models[0] ?? null;
  const hasKnowledge = growth.total > 0;

  return (
    <div className="flex items-start gap-4">
      <div className="min-w-0 flex-1 space-y-4">
        {/* 标题 + 时间范围 */}
        <section data-testid="dash-header" className="flex flex-col gap-3 md:flex-row md:items-end md:justify-between">
          <div className="min-w-0">
            <p className="text-[11px] uppercase tracking-[0.16em] text-[var(--text-3)]">工作空间总览</p>
            <h1 className="page-title mt-1 truncate">欢迎回来，{user.name}</h1>
            <p data-testid="dash-subtitle" className="mt-1.5 text-[12.5px] leading-relaxed text-[var(--text-2)]">
              统计窗口 {range} 天 · 数据生成于 {formatDateTime(stats.generatedAt)} · 全部指标来自当前账户真实查询
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div role="group" aria-label="统计时间范围" className="flex rounded-[9px] border border-[var(--border)] bg-[var(--surface-2)] p-0.5">
              {DASHBOARD_RANGES.map((item) => {
                const active = item === range;
                return (
                  // 统计窗口切换用原生链接：同一路由仅换查询参数时，客户端路由偶发不提交，
                  // 原生导航保证每次都真正重新取数（服务端渲染，数据来自真实查询）。
                  <a
                    key={item}
                    href={`/dashboard?range=${item}`}
                    data-testid={`dash-range-${item}`}
                    aria-current={active ? "true" : undefined}
                    className={`inline-flex h-7 items-center rounded-[7px] px-2.5 text-[12px] transition ${
                      active
                        ? "bg-[var(--surface-3)] font-medium text-[var(--text)] shadow-[var(--e1)]"
                        : "text-[var(--text-3)] hover:text-[var(--text-2)]"
                    }`}
                  >
                    {item} 天
                  </a>
                );
              })}
            </div>
            <Link
              href="/knowledge?new=1"
              className="inline-flex h-9 items-center gap-1.5 rounded-[9px] bg-[var(--accent)] px-3.5 text-[12.5px] font-medium text-white transition hover:bg-[var(--accent-hover)]"
            >
              <Plus size={15} /> 新建知识
            </Link>
            <Link
              href="/memories?new=1"
              className="hidden h-9 items-center gap-1.5 rounded-[9px] border border-[var(--border)] bg-[var(--surface-2)] px-3 text-[12.5px] text-[var(--text-2)] transition hover:border-[var(--border-strong)] hover:text-[var(--text)] sm:inline-flex"
            >
              <Brain size={14} /> 新增记忆
            </Link>
            <Link
              href="/links?new=1"
              className="hidden h-9 items-center gap-1.5 rounded-[9px] border border-[var(--border)] bg-[var(--surface-2)] px-3 text-[12.5px] text-[var(--text-2)] transition hover:border-[var(--border-strong)] hover:text-[var(--text)] lg:inline-flex"
            >
              <Link2 size={14} /> 收藏链接
            </Link>
          </div>
        </section>

        {/* 指标卡 */}
        <section data-testid="dash-kpis" className="grid grid-cols-2 gap-3 xl:grid-cols-4 [&>*]:min-w-0">
          {stats.kpis.map((kpi) => {
            const Icon =
              kpi.key === "knowledge" ? BookOpen : kpi.key === "links" ? Star : kpi.key === "memories" ? Brain : Tag;
            return (
              <Link
                key={kpi.key}
                href={kpi.href}
                data-testid={`dash-kpi-${kpi.key}`}
                data-value={kpi.value}
                className="panel panel-hover group flex flex-col p-4"
              >
                <div className="flex items-center justify-between">
                  <span className="text-[12px] text-[var(--text-2)]">{kpi.label}</span>
                  <Icon size={15} className="text-[var(--text-3)] transition group-hover:text-[var(--text-2)]" />
                </div>
                <p className="mt-2 text-[26px] font-semibold leading-none tracking-tight text-[var(--text)] tabular-nums">
                  {kpi.value}
                  <span className="ml-1 text-[11px] font-normal text-[var(--text-3)]">{kpi.unit}</span>
                </p>
                <div className="mt-1.5">
                  <DeltaNote delta={kpi.delta} />
                </div>
                <div className="mt-2">
                  <Sparkline values={kpi.series} label={`${kpi.label}近 ${range} 天每日新增趋势`} />
                </div>
                <p className="mt-1.5 truncate text-[10.5px] text-[var(--text-3)]" title={kpi.hint}>
                  {kpi.hint}
                </p>
              </Link>
            );
          })}
        </section>

        {/* 增长图 + AI 工作状态 */}
        <section className="grid gap-4 xl:grid-cols-[1.45fr_1fr] [&>*]:min-w-0">
          <div className="panel p-5" data-testid="dash-growth">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <h2 className="card-title">知识增长</h2>
                <p className="mt-1 text-[12px] text-[var(--text-3)]">
                  近 {range} 天累计总量 · 新增 {growth.added} 条 · 窗口起点 {growth.base} 条
                </p>
              </div>
              <Badge tone="neutral">
                <span className="h-1.5 w-1.5 rounded-full bg-[var(--accent)]" /> 真实统计
              </Badge>
            </div>

            <div className="mt-4">
              {hasKnowledge ? (
                <svg
                  viewBox={`0 0 ${chartW} ${chartH}`}
                  className="h-[210px] w-full"
                  role="img"
                  aria-label={`近 ${range} 天知识累计总量，当前共 ${growth.total} 条`}
                  data-testid="dash-growth-chart"
                  data-total={growth.total}
                >
                  <defs>
                    <linearGradient id="dash-growth-fill" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="var(--accent)" stopOpacity="0.12" />
                      <stop offset="100%" stopColor="var(--accent)" stopOpacity="0" />
                    </linearGradient>
                  </defs>
                  {yTicks.map((tick, index) => {
                    const y = plotBottom - ((tick - growthMin) / spanY) * (plotBottom - plotTop);
                    return (
                      <g key={`y-${index}`}>
                        <line
                          x1="0"
                          x2={chartW}
                          y1={y}
                          y2={y}
                          stroke="rgba(148,163,184,0.16)"
                          strokeWidth="1"
                          strokeDasharray="3 5"
                        />
                        <text x="0" y={y - 4} fill="var(--text-3)" fontSize="9">
                          {tick}
                        </text>
                      </g>
                    );
                  })}
                  <path d={areaPath} fill="url(#dash-growth-fill)" />
                  <path d={linePath} fill="none" stroke="var(--accent)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
                  {lastPoint ? (
                    <g>
                      <circle cx={lastPoint.x} cy={lastPoint.y} r="3" fill="var(--accent)" />
                      <circle cx={lastPoint.x} cy={lastPoint.y} r="6" fill="var(--accent)" opacity="0.18" />
                    </g>
                  ) : null}
                  {xTicks.map((tick, index) => {
                    const point = coords[tick];
                    if (!point) return null;
                    return (
                      <text
                        key={`x-${index}`}
                        x={point.x}
                        y={chartH - 12}
                        textAnchor={index === 0 ? "start" : index === xTicks.length - 1 ? "end" : "middle"}
                        fill="var(--text-3)"
                        fontSize="9"
                      >
                        {point.label}
                      </text>
                    );
                  })}
                </svg>
              ) : (
                <div
                  data-testid="dash-growth-empty"
                  className="flex h-[210px] flex-col items-center justify-center rounded-[10px] border border-dashed border-[var(--border)] px-6 text-center"
                >
                  <BookOpen size={20} className="text-[var(--text-3)]" />
                  <p className="mt-2 text-[13px] font-medium text-[var(--text)]">还没有知识，趋势图暂时为空</p>
                  <p className="mt-1 max-w-xs text-[11.5px] leading-relaxed text-[var(--text-3)]">
                    创建第一条知识后，这里会按真实创建时间绘制累计曲线，不做零值填充。
                  </p>
                  <Link
                    href="/knowledge?new=1"
                    className="mt-3 inline-flex h-8 items-center gap-1.5 rounded-[8px] bg-[var(--accent)] px-3 text-[12px] font-medium text-white transition hover:bg-[var(--accent-hover)]"
                  >
                    <Plus size={13} /> 新建知识
                  </Link>
                </div>
              )}
            </div>
          </div>

          <div className="panel p-5" data-testid="dash-ai">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h2 className="card-title">AI 工作状态</h2>
                <p className="mt-1 text-[12px] text-[var(--text-3)]">
                  {ai.total === 0 ? "尚未配置模型" : `${ai.connected}/${ai.total} 个模型可用`}
                </p>
              </div>
              <Link href="/ai/models" className="text-[11.5px] text-[var(--text-2)] transition hover:text-[var(--text)]">
                管理模型
              </Link>
            </div>

            {ai.total === 0 ? (
              <div className="mt-3 rounded-[9px] border border-dashed border-[var(--border)] px-3 py-3 text-[11.5px] leading-relaxed text-[var(--text-3)]">
                添加一个 OpenAI 兼容模型后，这里会显示真实可用性、最近调用与索引状态。
                <Link href="/ai/models?new=1" className="ml-1 text-[var(--text-2)] underline-offset-2 hover:text-[var(--text)] hover:underline">
                  去添加
                </Link>
              </div>
            ) : (
              <div className="mt-3 space-y-1.5">
                {ai.models.slice(0, 3).map((model) => {
                  const meta = MODEL_STATUS[model.status] ?? MODEL_STATUS.unverified;
                  return (
                    <div key={model.id} className="flex items-center gap-2 rounded-[9px] border border-[var(--border)] bg-[var(--surface-2)] px-3 py-2">
                      <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${meta.dot}`} />
                      <span className="min-w-0 flex-1 truncate text-[12px] text-[var(--text)]" title={model.name}>
                        {model.name}
                        {model.isDefault ? <span className="ml-1 text-[10px] text-[var(--text-3)]">默认</span> : null}
                      </span>
                      <span className="hidden max-w-[120px] truncate text-[10.5px] text-[var(--text-3)] sm:block" title={model.modelId}>
                        {model.modelId}
                      </span>
                      <Badge tone={meta.badge}>{meta.label}</Badge>
                    </div>
                  );
                })}
              </div>
            )}

            <div className="mt-3 rounded-[9px] border border-[var(--border)] bg-[var(--surface-2)] px-3 py-2">
              <div className="flex items-center gap-2 text-[11.5px] text-[var(--text-3)]">
                <Zap size={13} />
                <span>最近调用</span>
                <span className="ml-auto min-w-0 truncate text-right" data-testid="dash-ai-lastcall">
                  {ai.lastCall
                    ? `${AI_OPERATION_LABEL[ai.lastCall.operation] ?? ai.lastCall.operation} · ${ai.lastCall.modelName} · ${ai.lastCall.latencyMs}ms · ${ai.lastCall.success ? "成功" : "失败"}`
                    : "尚无调用记录"}
                </span>
              </div>
              {ai.lastCall ? <p className="mt-1 text-[10.5px] text-[var(--text-3)]">{relativeTime(ai.lastCall.at)}</p> : null}
            </div>

            <div className="mt-2 rounded-[9px] border border-[var(--border)] bg-[var(--surface-2)] px-3 py-2" data-testid="dash-ai-index">
              <div className="flex items-center gap-2 text-[11.5px] text-[var(--text-3)]">
                <Search size={13} />
                <span>检索索引</span>
                <span className="ml-auto text-[var(--text-2)]">
                  {ai.index.chunkCount} 分块 · {ai.index.embeddedCount} 向量
                </span>
              </div>
              <p className="mt-1 text-[10.5px] leading-relaxed text-[var(--text-3)]">
                {ai.index.providerKind === "none"
                  ? "无可用 Embedding：问答自动降级为关键词检索。"
                  : ai.index.providerKind === "hash"
                    ? "hash 向量仅用于链路验证，不代表语义模型。"
                    : `向量提供方 ${ai.index.model}（${ai.index.providerKind}）。`}
              </p>
              {ai.index.stale ? (
                <div
                  data-testid="dash-index-stale"
                  className="mt-2 flex items-center gap-2 rounded-[7px] border border-[rgba(245,158,11,0.35)] bg-[rgba(245,158,11,0.08)] px-2 py-1.5 text-[10.5px] text-[var(--warn)]"
                >
                  <Refresh size={12} />
                  <span className="min-w-0 flex-1">{ai.index.staleCount} 条向量与当前模型不一致</span>
                  <Link href="/ai" className="shrink-0 underline-offset-2 hover:underline">
                    去重建
                  </Link>
                </div>
              ) : null}
            </div>

            <div className="mt-3 space-y-1.5">
              {stats.status.map((row) => (
                <div key={row.label} className="flex items-center gap-2.5 text-[11.5px]">
                  <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${stateDot[row.state]}`} />
                  <span className="w-[72px] shrink-0 text-[var(--text-3)]">{row.label}</span>
                  <span className="min-w-0 flex-1 truncate text-[var(--text-2)]">{row.value}</span>
                </div>
              ))}
            </div>

            <div className="mt-3 flex items-center justify-between border-t border-[var(--border)] pt-2.5 text-[10.5px] text-[var(--text-3)]">
              <span className="truncate">{defaultModel ? `默认模型 ${defaultModel.name}` : "未设置默认模型"}</span>
              <Link href="/ai" className="ml-2 shrink-0 text-[var(--text-2)] transition hover:text-[var(--text)]">
                AI 工作台
              </Link>
            </div>
          </div>
        </section>

        {/* 最近访问 + 智能推荐 */}
        <section className="grid gap-4 lg:grid-cols-2 [&>*]:min-w-0">
          <div className="panel flex flex-col p-5" data-testid="dash-recent">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h2 className="card-title">最近访问</h2>
                <p className="mt-1 text-[12px] text-[var(--text-3)]">知识 / 记忆 / 链接按最近更新时间排序</p>
              </div>
              <Link href="/knowledge" className="text-[11.5px] text-[var(--text-2)] transition hover:text-[var(--text)]">
                知识库
              </Link>
            </div>
            <div className="mt-3 flex-1">
              {stats.recent.length === 0 ? (
                <div
                  data-testid="dash-recent-empty"
                  className="flex h-full min-h-[180px] flex-col items-center justify-center rounded-[10px] border border-dashed border-[var(--border)] px-6 text-center"
                >
                  <Clock size={18} className="text-[var(--text-3)]" />
                  <p className="mt-2 text-[12.5px] font-medium text-[var(--text)]">还没有可展示的内容</p>
                  <p className="mt-1 max-w-xs text-[11px] leading-relaxed text-[var(--text-3)]">
                    创建知识、记录记忆或收藏链接后，这里会显示真实的最近条目。
                  </p>
                </div>
              ) : (
                <ul className="space-y-0.5">
                  {stats.recent.map((item) => {
                    const meta = RECENT_KIND[item.kind];
                    const Icon = meta.icon;
                    return (
                      <li key={`${item.kind}-${item.id}`}>
                        <Link
                          href={item.href}
                          data-testid="dash-recent-item"
                          className="flex items-center gap-2.5 rounded-[8px] px-2 py-2 transition hover:bg-[var(--surface-2)]"
                        >
                          <Icon size={14} className={`shrink-0 ${meta.tone}`} />
                          <span className="min-w-0 flex-1 truncate text-[12.5px] text-[var(--text)]">{item.title}</span>
                          <span className="hidden shrink-0 text-[10.5px] text-[var(--text-3)] sm:block">{item.meta}</span>
                          <span className="shrink-0 text-[10.5px] text-[var(--text-3)]">{relativeTime(item.time)}</span>
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          </div>

          <div className="panel flex flex-col p-5" data-testid="dash-reco">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <h2 className="card-title">智能推荐</h2>
                <p className="mt-1 truncate text-[12px] text-[var(--text-3)]">
                  {reco.seed ? `基于最近更新的《${reco.seed.title}》真实检索` : "创建知识后基于最近内容生成推荐"}
                </p>
              </div>
              {reco.items.length > 0 ? (
                <Badge tone="neutral" className="shrink-0">
                  {SEARCH_MODE_LABEL[reco.mode] ?? reco.mode}
                </Badge>
              ) : null}
            </div>

            <div className="mt-3 flex-1">
              {!reco.seed ? (
                <div
                  data-testid="dash-reco-empty"
                  className="flex h-full min-h-[180px] flex-col items-center justify-center rounded-[10px] border border-dashed border-[var(--border)] px-6 text-center"
                >
                  <Sparkles size={18} className="text-[var(--text-3)]" />
                  <p className="mt-2 text-[12.5px] font-medium text-[var(--text)]">暂无推荐依据</p>
                  <p className="mt-1 max-w-xs text-[11px] leading-relaxed text-[var(--text-3)]">
                    推荐来自你的真实内容检索，创建第一条知识后即可看到结果。
                  </p>
                </div>
              ) : reco.items.length === 0 ? (
                <p className="rounded-[9px] border border-dashed border-[var(--border)] px-3 py-4 text-[11.5px] leading-relaxed text-[var(--text-3)]">
                  用「{reco.query}」检索到 {reco.counts.keyword} 条关键词命中、{reco.counts.vector} 条向量命中，暂未找到其它相关内容。
                </p>
              ) : (
                <ul className="space-y-1">
                  {reco.items.map((item) => (
                    <li key={item.id}>
                      <Link
                        href={`/knowledge/${item.id}`}
                        data-testid="dash-reco-item"
                        className="block rounded-[9px] border border-transparent px-2 py-2 transition hover:border-[var(--border)] hover:bg-[var(--surface-2)]"
                      >
                        <div className="flex items-center gap-2">
                          <span className="min-w-0 flex-1 truncate text-[12.5px] text-[var(--text)]">{item.title}</span>
                          <Badge tone="neutral" className="shrink-0">
                            {KNOWLEDGE_TYPE_LABEL[item.type] ?? item.type}
                          </Badge>
                          <span className="shrink-0 text-[10px] text-[var(--text-3)] tabular-nums">{item.score}</span>
                        </div>
                        <p className="mt-0.5 line-clamp-2 text-[11px] leading-relaxed text-[var(--text-3)]">{item.snippet}</p>
                        <div className="mt-1 flex items-center gap-1.5 text-[10px] text-[var(--text-3)]">
                          <span>来源</span>
                          {item.sources.includes("keyword") ? (
                            <span className="rounded-[4px] bg-[var(--surface-3)] px-1.5 py-0.5">关键词</span>
                          ) : null}
                          {item.sources.includes("vector") ? (
                            <span className="rounded-[4px] bg-[var(--surface-3)] px-1.5 py-0.5">向量</span>
                          ) : null}
                        </div>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            {reco.seed ? (
              <div className="mt-3 flex items-center justify-between border-t border-[var(--border)] pt-2.5 text-[10.5px] text-[var(--text-3)]">
                <span className="truncate">
                  查询「{reco.query}」· 关键词 {reco.counts.keyword} / 向量 {reco.counts.vector}
                  {reco.providerLabel ? ` · ${reco.providerLabel}` : ""}
                </span>
                <Link href="/ai" className="ml-2 shrink-0 text-[var(--text-2)] transition hover:text-[var(--text)]">
                  去问答
                </Link>
              </div>
            ) : null}
          </div>
        </section>

        {/* 底部说明 */}
        <section className="flex flex-col gap-2 rounded-[12px] border border-[var(--border)] bg-[var(--surface-1)] px-4 py-3 text-[11.5px] leading-relaxed text-[var(--text-3)] sm:flex-row sm:items-center sm:justify-between">
          <p>
            趋势与状态全部来自真实查询：知识 {growth.total} 条 · 向量 {ai.index.embeddedCount} 条 · 待确认记忆{" "}
            {ai.pendingMemories} 条 · 近 {range} 天新增 {growth.added} 条知识。
          </p>
          <Link href="/settings" className="inline-flex items-center gap-1 text-[var(--text-2)] transition hover:text-[var(--text)]">
            前往系统设置 <ArrowLeft size={12} className="rotate-180" />
          </Link>
        </section>
      </div>

      <ContextPanel title="工作上下文">
        <ContextSection title="待确认记忆" href="/memories?status=pending" hrefLabel="去确认">
          <ContextStat label="待确认" value={ai.pendingMemories} />
          <p className="text-[10.5px] leading-relaxed text-[var(--text-3)]">
            来自 AI 提炼的记忆在确认前不会进入问答检索。
          </p>
        </ContextSection>

        <ContextSection title="检索索引" href="/ai" hrefLabel="AI 工作台">
          <ContextStat label="知识分块" value={ai.index.chunkCount} />
          <ContextStat label="已生成向量" value={ai.index.embeddedCount} />
          <p className="text-[10.5px] leading-relaxed text-[var(--text-3)]">
            {ai.index.stale
              ? `有 ${ai.index.staleCount} 条向量与当前模型不一致，可在 AI 工作台重建。`
              : ai.index.embeddedCount > 0
                ? ai.index.providerKind === "hash"
                  ? "向量由本地 hash 提供方生成，仅用于链路验证。"
                  : "向量已就绪：问答走关键词 + 向量混合检索。"
                : "尚无向量：未配置 Embedding 时自动降级为关键词检索。"}
          </p>
        </ContextSection>

        <ContextSection title="最近活动" href="/audit" hrefLabel="审计">
          {stats.recentAudits.slice(0, 5).map((item) => (
            <div key={item.id} className="flex items-baseline justify-between gap-2">
              <span className="truncate">{AUDIT_ACTION_LABELS[item.action] ?? item.action}</span>
              <span className="shrink-0 text-[10px] text-[var(--text-3)]">{relativeTime(item.createdAt)}</span>
            </div>
          ))}
          {stats.recentAudits.length === 0 ? <span className="text-[var(--text-3)]">暂无活动</span> : null}
        </ContextSection>

        <ContextSection title="快捷入口">
          <div className="flex flex-col gap-1">
            <Link href="/knowledge?new=1" className="text-[var(--text-2)] hover:text-[var(--text)]">新建知识</Link>
            <Link href="/memories?new=1" className="text-[var(--text-2)] hover:text-[var(--text)]">记录记忆</Link>
            <Link href="/ai" className="text-[var(--text-2)] hover:text-[var(--text)]">问知识库</Link>
            <Link href="/graph" className="text-[var(--text-2)] hover:text-[var(--text)]">知识图谱</Link>
          </div>
        </ContextSection>
      </ContextPanel>
    </div>
  );
}
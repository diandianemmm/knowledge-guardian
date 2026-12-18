"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { EmptyState } from "@/components/ui/feedback";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";
import { apiJson } from "@/lib/api-client";
import { cn } from "@/lib/utils";
import { RELATION_STATUS_LABEL, RELATION_ORIGIN_LABEL, shortestPath } from "@/lib/graph";
import { RELATION_TYPES } from "@/lib/constants";
import { Brain, FileText, Layers, Search, Tag, ZoomIn, ZoomOut } from "@/components/icons";

type NodeType = "knowledge" | "tag" | "category" | "memory";

type GraphNode = {
  id: string;
  label: string;
  type: NodeType;
  detail: string;
  href: string;
  index: number;
};

type GraphEdge = { id: string; source: string; target: string; kind: string };

type RelationEdge = {
  id: string;
  source: string;
  target: string;
  kind: "relation";
  relationType: string;
  status: string;
  origin: string;
  confidence: number;
};

const TYPE_COLOR: Record<NodeType, string> = {
  knowledge: "#6366F1",
  tag: "#8B5CF6",
  category: "#22C55E",
  memory: "#F59E0B",
};

const TYPE_LABEL: Record<NodeType, string> = {
  knowledge: "知识",
  tag: "标签",
  category: "分类",
  memory: "记忆",
};

const RADIUS: Record<NodeType, number> = {
  category: 120,
  memory: 200,
  tag: 260,
  knowledge: 330,
};

export type GraphCluster = {
  id: string;
  categoryId: string;
  label: string;
  color: string;
  count: number;
  memberIds: string[];
};

export function GraphCanvas({
  nodes,
  edges,
  relationEdges,
  orphans,
  viewKnowledge,
  stats,
  clusters = [],
}: {
  nodes: GraphNode[];
  edges: GraphEdge[];
  relationEdges: RelationEdge[];
  orphans: { id: string; title: string }[];
  viewKnowledge: { id: string; title: string }[];
  stats: {
    knowledge: number;
    tags: number;
    categories: number;
    memories: number;
    relations: number;
    pendingRelations: number;
  };
  clusters?: GraphCluster[];
}) {
  const router = useRouter();
  const { toast } = useToast();
  const [scale, setScale] = useState(1);
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const [active, setActive] = useState<GraphNode | null>(null);
  const [keyword, setKeyword] = useState("");
  const [showPending, setShowPending] = useState(true);
  const [onlyOrphans, setOnlyOrphans] = useState(false);
  const [hoverEdge, setHoverEdge] = useState<string | null>(null);
  const [nodeOffsets, setNodeOffsets] = useState<Record<string, { dx: number; dy: number }>>({});
  const [visibleTypes, setVisibleTypes] = useState<Record<NodeType, boolean>>({
    knowledge: true,
    tag: true,
    category: true,
    memory: true,
  });
  const [pathFrom, setPathFrom] = useState("");
  const [pathTo, setPathTo] = useState("");
  const [pathPending, setPathPending] = useState(false);
  const [pathResult, setPathResult] = useState<{ nodes: string[]; edges: string[] } | null>(null);
  const [pathMessage, setPathMessage] = useState("");
  const [busy, setBusy] = useState<string>("");
  const dragRef = useRef<{ x: number; y: number; ox: number; oy: number } | null>(null);
  const nodeDragRef = useRef<{ id: string; x: number; y: number; dx: number; dy: number } | null>(null);
  const shellRef = useRef<HTMLDivElement>(null);
  const [fullscreen, setFullscreen] = useState(false);
  // 增量渲染：首帧只画 120 个节点，随后每帧追加 240，避免大图一次性布局卡顿
  const [renderBudget, setRenderBudget] = useState(120);
  const [expandedClusters, setExpandedClusters] = useState<Set<string>>(new Set());

  useEffect(() => {
    setRenderBudget(120);
    setExpandedClusters(new Set());
    let raf = 0;
    const step = () => {
      setRenderBudget((value) => {
        if (value >= nodes.length) return value;
        raf = requestAnimationFrame(step);
        return Math.min(nodes.length, value + 240);
      });
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [nodes.length]);

  // 滚轮缩放：原生非被动监听，避免 React 被动 wheel 监听无法阻止页面滚动
  useEffect(() => {
    const element = shellRef.current;
    if (!element) return;
    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      setScale((value) => {
        const next = value + (event.deltaY > 0 ? -0.1 : 0.1);
        return Math.min(2.6, Math.max(0.45, Number(next.toFixed(2))));
      });
    };
    element.addEventListener("wheel", onWheel, { passive: false });
    return () => element.removeEventListener("wheel", onWheel);
  }, [nodes.length]);

  useEffect(() => {
    const handler = () => setFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener("fullscreenchange", handler);
    return () => document.removeEventListener("fullscreenchange", handler);
  }, []);

  async function toggleFullscreen() {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await shellRef.current?.requestFullscreen();
    } catch {
      // 浏览器拒绝全屏时保持当前视图，不伪造"已全屏"
    }
  }

  const visibleRelationEdges = useMemo(
    () => relationEdges.filter((edge) => edge.status === "confirmed" || showPending),
    [relationEdges, showPending],
  );

  const positions = useMemo(() => {
    const map = new Map<string, { x: number; y: number }>();
    const groups = new Map<NodeType, GraphNode[]>();
    for (const node of nodes) {
      const list = groups.get(node.type) ?? [];
      list.push(node);
      groups.set(node.type, list);
    }
    for (const [type, list] of groups) {
      const radius = RADIUS[type];
      const total = list.length;
      list.forEach((node, index) => {
        const angle = (index / Math.max(1, total)) * Math.PI * 2 + (type === "knowledge" ? 0.4 : 0);
        const jitter = type === "knowledge" ? (index % 3) * 18 : 0;
        map.set(node.id, {
          x: 450 + Math.cos(angle) * (radius + jitter),
          y: 350 + Math.sin(angle) * (radius + jitter) * 0.82,
        });
      });
    }
    // 分类簇沿用该分类节点的坐标，保证折叠态可见且位置稳定
    for (const cluster of clusters) {
      const anchor = map.get(`category:${cluster.categoryId}`);
      if (anchor) map.set(cluster.id, anchor);
    }
    return map;
  }, [nodes, clusters]);
  // 节点半径随度数缩放（8–28px）；≥300 节点时降级隐藏标签以保帧率
  const degreeMap = useMemo(() => {
    const map = new Map<string, number>();
    const bump = (id: string) => map.set(id, (map.get(id) ?? 0) + 1);
    for (const edge of edges) {
      bump(edge.source);
      bump(edge.target);
    }
    for (const edge of relationEdges) {
      bump(edge.source);
      bump(edge.target);
    }
    return map;
  }, [edges, relationEdges]);
  // 节点索引：连线渲染按 id 直接取节点，避免每条边线性扫描全部节点（大图下 O(E×N) 卡顿）
  const nodeById = useMemo(() => new Map(nodes.map((node) => [node.id, node])), [nodes]);
  const degraded = nodes.length > 300;
  // ≥300 节点时按分类折叠为簇：未展开的簇替代其成员知识节点，可一键展开/折叠
  const collapsed = degraded && clusters.length > 0;
  const clusterOf = useMemo(() => {
    const map = new Map<string, string>();
    for (const cluster of clusters) {
      for (const memberId of cluster.memberIds) map.set(`knowledge:${memberId}`, cluster.id);
    }
    return map;
  }, [clusters]);
  const displayNodes = useMemo(() => {
    if (!collapsed) return nodes;
    const clusterNodes: GraphNode[] = clusters
      .filter((cluster) => !expandedClusters.has(cluster.id))
      .map((cluster) => ({
        id: cluster.id,
        label: `${cluster.label} · ${cluster.count} 条`,
        type: "category" as const,
        detail: `分类簇：包含 ${cluster.count} 条知识，展开后逐条显示`,
        href: `/knowledge?categoryId=${cluster.categoryId}`,
        index: 0,
      }));
    const kept = nodes.filter((node) => {
      if (node.type === "category") return false;
      if (node.type !== "knowledge") return true;
      const clusterId = clusterOf.get(node.id);
      return clusterId ? expandedClusters.has(clusterId) : true;
    });
    return [...kept, ...clusterNodes];
  }, [collapsed, nodes, clusters, expandedClusters, clusterOf]);
  const orphanSet = useMemo(() => new Set(orphans.map((item) => `knowledge:${item.id}`)), [orphans]);


  const matched = useMemo(() => {
    const trimmed = keyword.trim().toLowerCase();
    if (!trimmed) return null;
    return new Set(
      nodes.filter((node) => node.label.toLowerCase().includes(trimmed)).map((node) => node.id),
    );
  }, [keyword, nodes]);

  // 折叠态把成员知识的结构连线聚合到簇上（去重），避免簇成为孤点
  const renderEdges = useMemo(() => {
    if (!collapsed) return edges;
    const remap = (id: string) => {
      const clusterId = clusterOf.get(id);
      return clusterId && !expandedClusters.has(clusterId) ? clusterId : id;
    };
    const seen = new Set<string>();
    const out: GraphEdge[] = [];
    for (const edge of edges) {
      const source = remap(edge.source);
      const target = remap(edge.target);
      if (source === target) continue;
      const key = `${source}|${target}|${edge.kind}`;
      if (seen.has(key)) continue;
      seen.add(key);
      out.push({ ...edge, id: key, source, target });
    }
    return out;
  }, [collapsed, edges, clusterOf, expandedClusters]);

  function isShown(node: GraphNode) {
    if (onlyOrphans && !orphanSet.has(node.id)) return false;
    if (!visibleTypes[node.type]) return false;
    if (matched && !matched.has(node.id)) return false;
    if (collapsed && node.type === "category" && !node.id.startsWith("cluster:")) return false;
    return true;
  }

  function zoom(delta: number) {
    setScale((value) => Math.min(2.6, Math.max(0.45, Number((value + delta).toFixed(2)))));
  }

  const activeRelations = useMemo(
    () => (active ? relationEdges.filter((edge) => edge.source === active.id || edge.target === active.id) : []),
    [active, relationEdges],
  );

  function nodeTitle(nodeId: string) {
    return nodes.find((node) => node.id === nodeId)?.label ?? nodeId.replace(/^knowledge:/, "");
  }

  async function reviewRelation(id: string, status: "confirmed" | "rejected") {
    setBusy(`review:${id}`);
    try {
      await apiJson(`/api/relations/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status }),
      });
      toast(status === "confirmed" ? "已确认该关联，画布中将显示实线" : "已拒绝该关联，不再展示", "success");
      router.refresh();
    } catch (error) {
      toast((error as Error).message, "error");
    } finally {
      setBusy("");
    }
  }

  async function removeRelation(id: string) {
    setBusy(`delete:${id}`);
    try {
      await apiJson(`/api/relations/${id}`, { method: "DELETE" });
      toast("关联已删除", "success");
      router.refresh();
    } catch (error) {
      toast((error as Error).message, "error");
    } finally {
      setBusy("");
    }
  }

  async function suggestRelations() {
    if (!active || active.type !== "knowledge") return;
    setBusy("suggest");
    try {
      const result = await apiJson<{ model: string; created: number }>("/api/graph/suggest", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ knowledgeId: active.id.replace(/^knowledge:/, "") }),
      });
      toast(
        result.created > 0
          ? `${result.model} 生成 ${result.created} 条候选关联，待你确认后生效`
          : `${result.model} 未发现新的候选关联`,
        result.created > 0 ? "success" : "info",
      );
      router.refresh();
    } catch (error) {
      toast((error as Error).message, "error");
    } finally {
      setBusy("");
    }
  }

  function findPath() {
    setPathMessage("");
    setPathResult(null);
    if (!pathFrom || !pathTo) {
      setPathMessage("请先选择起点与终点");
      return;
    }
    if (pathFrom === pathTo) {
      setPathMessage("起点与终点不能相同");
      return;
    }
    const usable = relationEdges.filter((edge) => (pathPending ? edge.status !== "rejected" : edge.status === "confirmed"));
    const result = shortestPath(`knowledge:${pathFrom}`, `knowledge:${pathTo}`, usable);
    if (!result) {
      setPathMessage(pathPending ? "没有找到可用关联路径" : "没有找到已确认的关联路径（可勾选包含待确认）");
      return;
    }
    setPathResult(result);
  }

  const pathEdgeIds = useMemo(() => new Set(pathResult?.edges ?? []), [pathResult]);
  const pathNodeIds = useMemo(() => new Set(pathResult?.nodes ?? []), [pathResult]);

  return (
    <div className="space-y-4">
      <header className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <h1 className="text-[21px] font-semibold tracking-tight text-[var(--text)]">知识图谱</h1>
          <p className="mt-0.5 text-[12.5px] text-[var(--text-3)]">
            节点与连线全部来自真实数据：{stats.knowledge} 条知识 · {stats.tags} 个标签 · {stats.categories} 个分类 ·{" "}
            {stats.memories} 条记忆 · {stats.relations} 条知识关联（待确认 {stats.pendingRelations}）
          </p>
        </div>
        <div className="flex items-center gap-1.5">
          <Button size="sm" variant="ghost" onClick={() => zoom(-0.2)} aria-label="缩小">
            <ZoomOut size={15} />
          </Button>
          <span data-testid="graph-zoom-level" className="w-12 text-center text-[11.5px] text-[var(--text-3)]">{Math.round(scale * 100)}%</span>
          <Button size="sm" variant="ghost" onClick={() => zoom(0.2)} aria-label="放大">
            <ZoomIn size={15} />
          </Button>
          <Button
            size="sm"
            variant="secondary"
            onClick={() => {
              setScale(1);
              setOffset({ x: 0, y: 0 });
              setPathResult(null);
              setPathMessage("");
            }}
          >
            重置视图
          </Button>
          <Button data-testid="graph-fullscreen" size="sm" variant="ghost" onClick={toggleFullscreen} aria-label={fullscreen ? "退出全屏" : "全屏画布"}>
            {fullscreen ? "退出全屏" : "全屏画布"}
          </Button>
        </div>
      </header>

      {nodes.length === 0 ? (
        <div className="panel">
          <EmptyState
            icon={<Layers size={18} />}
            title="还没有足够的关联数据"
            desc="知识图谱只展示真实的标签、分类、记忆与知识关联。先去创建知识、添加标签或分类，这里会自动生成网络。"
            action={
              <Link
                href="/knowledge?new=1"
                className="inline-flex h-9 items-center rounded-xl bg-[var(--accent)] px-3.5 text-[12.5px] font-medium text-white"
              >
                添加知识
              </Link>
            }
          />
        </div>
      ) : (
        <div className="grid gap-3 xl:grid-cols-[minmax(0,1fr)_320px]">
          <div
            ref={shellRef}
            className={cn(
              "panel relative overflow-hidden",
              fullscreen && "flex h-screen w-screen flex-col justify-center rounded-none bg-[#0A0F19]",
            )}
          >
            <div className="absolute left-3 top-3 z-10 flex flex-wrap items-center gap-1.5">
              <div className="relative">
                <Search size={13} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-[var(--text-3)]" />
                <input
                  value={keyword}
                  onChange={(event) => setKeyword(event.target.value)}
                  placeholder="搜索节点"
                  className="h-8 w-40 rounded-lg border border-[rgba(148,163,184,0.18)] bg-[var(--surface-2)] pl-7 pr-2 text-[11.5px] text-[var(--text)] outline-none placeholder:text-[var(--text-3)]"
                  aria-label="搜索节点"
                />
              </div>
              {(Object.keys(TYPE_LABEL) as NodeType[]).map((type) => (
                <button
                  key={type}
                  type="button"
                  onClick={() => setVisibleTypes((prev) => ({ ...prev, [type]: !prev[type] }))}
                  className={cn(
                    "flex items-center gap-1 rounded-md border px-2 py-1 text-[10.5px] transition",
                    visibleTypes[type]
                      ? "border-[rgba(148,163,184,0.22)] bg-[rgba(148,163,184,0.07)] text-[var(--text)]"
                      : "border-transparent bg-transparent text-[var(--text-3)]",
                  )}
                >
                  <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: TYPE_COLOR[type] }} />
                  {TYPE_LABEL[type]}
                </button>
              ))}
              <button
                type="button"
                onClick={() => setShowPending((value) => !value)}
                className={cn(
                  "flex items-center gap-1 rounded-md border px-2 py-1 text-[10.5px] transition",
                  showPending
                    ? "border-[rgba(245,158,11,0.35)] bg-[rgba(245,158,11,0.1)] text-[#FCD34D]"
                    : "border-transparent text-[var(--text-3)]",
                )}
                aria-pressed={showPending}
              >
                <span className="h-px w-3 border-t border-dashed border-[#F59E0B]" />
                待确认
              </button>
              <button
                type="button"
                data-testid="graph-orphans-only"
                onClick={() => setOnlyOrphans((value) => !value)}
                aria-pressed={onlyOrphans}
                className={cn(
                  "flex items-center gap-1 rounded-md border px-2 py-1 text-[10.5px] transition",
                  onlyOrphans
                    ? "border-[rgba(34,211,238,0.35)] bg-[rgba(34,211,238,0.1)] text-[#67E8F9]"
                    : "border-transparent text-[var(--text-3)]",
                )}
              >
                仅孤立
              </button>
              {degraded ? (
                <span
                  data-testid="graph-degrade"
                  className="rounded-md border border-[rgba(245,158,11,0.35)] bg-[rgba(245,158,11,0.12)] px-2 py-1 text-[10.5px] text-[#FCD34D]"
                >
                  节点 {nodes.length} 个（≥300），已降级：隐藏节点标签
                  {collapsed ? `，按分类折叠为 ${clusters.length} 个簇` : ""}
                </span>
              ) : null}
              {collapsed ? (
                <button
                  type="button"
                  data-testid="graph-cluster-toggle"
                  onClick={() =>
                    setExpandedClusters((prev) =>
                      prev.size > 0 ? new Set() : new Set(clusters.map((cluster) => cluster.id)),
                    )
                  }
                  className="rounded-md border border-[var(--border-strong)] px-2 py-1 text-[10.5px] text-[var(--text-2)] transition hover:bg-[var(--surface-2)]"
                >
                  {expandedClusters.size > 0 ? "折叠为分类簇" : `展开全部分类簇（${clusters.length}）`}
                </button>
              ) : null}
            </div>

            <svg
              data-testid="graph-canvas"
              viewBox="0 0 900 700"
              className={cn(
                "w-full cursor-grab active:cursor-grabbing",
                fullscreen ? "h-[calc(100vh-40px)]" : "h-[440px] sm:h-[560px]",
              )}
              role="img"
              aria-label="知识关联网络图"
              onPointerDown={(event) => {
                dragRef.current = { x: event.clientX, y: event.clientY, ox: offset.x, oy: offset.y };
                (event.currentTarget as SVGSVGElement).setPointerCapture(event.pointerId);
              }}
              onPointerMove={(event) => {
                if (nodeDragRef.current) {
                  const ref = nodeDragRef.current;
                  setNodeOffsets((prev) => ({
                    ...prev,
                    [ref.id]: { dx: ref.dx + (event.clientX - ref.x), dy: ref.dy + (event.clientY - ref.y) },
                  }));
                  return;
                }
                if (!dragRef.current) return;
                setOffset({
                  x: dragRef.current.ox + (event.clientX - dragRef.current.x),
                  y: dragRef.current.oy + (event.clientY - dragRef.current.y),
                });
              }}
              onPointerUp={() => {
                dragRef.current = null;
                    nodeDragRef.current = null;
              }}
            >
              <defs>
                <pattern id="kg-dots" width="22" height="22" patternUnits="userSpaceOnUse">
                  <circle cx="1" cy="1" r="1" fill="rgba(148,163,184,0.04)" />
                </pattern>
              </defs>
              <rect width="900" height="700" fill="url(#kg-dots)" data-testid="graph-dots" />
              <g transform={`translate(${offset.x} ${offset.y}) scale(${scale})`}>
                {renderEdges.map((edge) => {
                  const source = positions.get(edge.source);
                  const target = positions.get(edge.target);
                  if (!source || !target) return null;
                  const sourceNode = nodeById.get(edge.source);
                  const targetNode = nodeById.get(edge.target);
                  if (!sourceNode || !targetNode || !isShown(sourceNode) || !isShown(targetNode)) return null;
                  const emphasized = active && (active.id === edge.source || active.id === edge.target);
                  return (
                    <line
                      key={edge.id}
                      x1={source.x}
                      y1={source.y}
                      x2={target.x}
                      y2={target.y}
                      stroke={emphasized ? "rgba(99,102,241,0.6)" : "rgba(148,163,184,0.16)"}
                      strokeWidth={emphasized ? 1.6 : 1}
                    />
                  );
                })}

                {visibleRelationEdges.map((edge) => {
                  const source = positions.get(edge.source);
                  const target = positions.get(edge.target);
                  if (!source || !target) return null;
                  const sourceNode = nodeById.get(edge.source);
                  const targetNode = nodeById.get(edge.target);
                  if (!sourceNode || !targetNode || !isShown(sourceNode) || !isShown(targetNode)) return null;
                  const onPath = pathEdgeIds.has(edge.id);
                  const emphasized = onPath || (active && (active.id === edge.source || active.id === edge.target));
                  const pending = edge.status === "pending";
                  return (
                    <line
                      key={edge.id}
                      x1={source.x}
                      y1={source.y}
                      x2={target.x}
                      y2={target.y}
                      stroke={
                        onPath
                          ? "rgba(34,211,238,0.9)"
                          : pending
                            ? "rgba(245,158,11,0.55)"
                            : emphasized
                              ? "rgba(99,102,241,0.75)"
                              : "rgba(99,102,241,0.32)"
                      }
                      strokeWidth={onPath ? 2.4 : emphasized ? 1.8 : 1.3}
                      strokeDasharray={pending ? "5 4" : onPath ? "6 4" : undefined}
                      className={onPath ? "kg-path-flow" : undefined}
                      onMouseEnter={() => setHoverEdge(edge.id)}
                      onMouseLeave={() => setHoverEdge(null)}
                      data-relation-status={edge.status}
                      data-relation-type={edge.relationType}
                    />
                  );
                })}

                {hoverEdge
                  ? (() => {
                      const edge = visibleRelationEdges.find((item) => item.id === hoverEdge);
                      if (!edge) return null;
                      const from = positions.get(edge.source);
                      const to = positions.get(edge.target);
                      if (!from || !to) return null;
                      const label = RELATION_TYPES[edge.relationType] ?? edge.relationType;
                      return (
                        <g pointerEvents="none" data-testid="graph-edge-label">
                          <rect
                            x={(from.x + to.x) / 2 - 34}
                            y={(from.y + to.y) / 2 - 9}
                            width={68}
                            height={16}
                            rx={4}
                            fill="rgba(10,15,25,0.92)"
                            stroke="rgba(148,163,184,0.25)"
                          />
                          <text
                            x={(from.x + to.x) / 2}
                            y={(from.y + to.y) / 2 + 2}
                            textAnchor="middle"
                            fontSize={8}
                            fill="#CBD5E1"
                          >
                            {label}
                          </text>
                        </g>
                      );
                    })()
                  : null}

                {displayNodes.slice(0, renderBudget).map((node) => {
                  if (!isShown(node)) return null;
                  const position = positions.get(node.id);
                  if (!position) return null;
                  const radius = Math.min(28, 8 + (degreeMap.get(node.id) ?? 0) * 1.6);
                  const color = TYPE_COLOR[node.type];
                  const isActive = active?.id === node.id;
                  const onPath = pathNodeIds.has(node.id);
                  return (
                    <g
                      key={node.id}
                      transform={`translate(${position.x + (nodeOffsets[node.id]?.dx ?? 0)} ${position.y + (nodeOffsets[node.id]?.dy ?? 0)})`}
                      onPointerDown={(event) => {
                        event.stopPropagation();
                        nodeDragRef.current = {
                          id: node.id,
                          x: event.clientX,
                          y: event.clientY,
                          dx: nodeOffsets[node.id]?.dx ?? 0,
                          dy: nodeOffsets[node.id]?.dy ?? 0,
                        };
                      }}
                      onClick={(event) => {
                        event.stopPropagation();
                        setActive(node);
                        setPathMessage("");
                        if (node.type === "knowledge" && !pathFrom) setPathFrom(node.id.replace(/^knowledge:/, ""));
                      }}
                      className="cursor-pointer"
                    >
                      {onPath ? <circle r={radius + 9} fill="none" stroke="#22D3EE" strokeWidth={1.4} /> : null}
                      <circle r={radius + 6} fill={color} opacity={isActive ? 0.22 : 0.1} />
                      <circle r={radius} fill={color} opacity={isActive ? 1 : 0.85} stroke="#0A0F19" strokeWidth={1} />
                      {degraded ? null : (
                      <text
                        y={radius + 13}
                        textAnchor="middle"
                        fill={isActive ? "#FFFFFF" : "#94A3B8"}
                        fontSize={node.type === "knowledge" ? 8.5 : 9}
                      >
                        {node.label.length > 12 ? `${node.label.slice(0, 12)}…` : node.label}
                      </text>
                      )}
                    </g>
                  );
                })}
              </g>
            </svg>

            <p className="border-t border-[rgba(148,163,184,0.1)] px-3 py-2 text-[10.5px] text-[var(--text-3)]">
              滚轮缩放 · 拖动平移 · 点击节点查看详情；实线＝已确认关联，虚线＝AI/待确认关联
            </p>
          </div>

          <aside className="panel space-y-3 p-4">
            {active ? (
              <div className="space-y-2.5">
                <div className="flex items-center gap-1.5">
                  <span className="h-2 w-2 rounded-full" style={{ backgroundColor: TYPE_COLOR[active.type] }} />
                  <span className="text-[11px] text-[var(--text-3)]">{TYPE_LABEL[active.type]}</span>
                </div>
                <h2 className="break-words text-[14px] font-medium leading-snug text-[var(--text)]">{active.label}</h2>
                <p className="text-[11.5px] text-[var(--text-3)]">{active.detail}</p>
                <p className="text-[11.5px] text-[var(--text-3)]">
                  结构连线：
                  {edges.filter((edge) => edge.source === active.id || edge.target === active.id).length + activeRelations.length} 条
                </p>
                <div className="flex flex-wrap gap-1.5">
                  <Link
                    href={active.href}
                    className="inline-flex h-8 items-center rounded-lg border border-[rgba(99,102,241,0.3)] px-2.5 text-[11.5px] text-[#A5B4FC] transition hover:bg-[rgba(99,102,241,0.1)]"
                  >
                    打开对应内容
                  </Link>
                  {active.type === "knowledge" ? (
                    <Button size="sm" variant="secondary" disabled={busy === "suggest"} onClick={suggestRelations}>
                      {busy === "suggest" ? "生成中…" : "AI 候选关联"}
                    </Button>
                  ) : null}
                </div>

                {active.type === "knowledge" ? (
                  <div className="space-y-1.5 border-t border-[var(--border)] pt-2.5">
                    <p className="text-[11px] font-medium text-[#CBD5E1]">
                      知识关联（{activeRelations.length}）
                    </p>
                    {activeRelations.length === 0 ? (
                      <p className="text-[11px] text-[var(--text-3)]">暂无关联，可点击「AI 候选关联」或到知识详情手动建立。</p>
                    ) : (
                      activeRelations.map((edge) => {
                        const otherId = edge.source === active.id ? edge.target : edge.source;
                        const pending = edge.status === "pending";
                        return (
                          <div
                            key={edge.id}
                            className="rounded-lg border border-[rgba(148,163,184,0.14)] bg-[rgba(148,163,184,0.04)] px-2 py-1.5"
                          >
                            <div className="flex items-start justify-between gap-1.5">
                              <div className="min-w-0">
                                <p className="truncate text-[11.5px] text-[var(--text)]" title={nodeTitle(otherId)}>
                                  {nodeTitle(otherId)}
                                </p>
                                <p className="text-[10px] text-[var(--text-3)]">
                                  {RELATION_TYPES[edge.relationType] ?? edge.relationType} · {RELATION_ORIGIN_LABEL[edge.origin] ?? edge.origin} ·{" "}
                                  置信 {edge.confidence}
                                </p>
                              </div>
                              <span
                                className={cn(
                                  "shrink-0 rounded px-1.5 py-0.5 text-[9.5px]",
                                  pending
                                    ? "bg-[rgba(245,158,11,0.14)] text-[#FCD34D]"
                                    : "bg-[rgba(34,197,94,0.13)] text-[#86EFAC]",
                                )}
                              >
                                {RELATION_STATUS_LABEL[edge.status] ?? edge.status}
                              </span>
                            </div>
                            <div className="mt-1 flex flex-wrap gap-1">
                              {pending ? (
                                <>
                                  <Button
                                    size="sm"
                                    variant="secondary"
                                    disabled={busy === `review:${edge.id}`}
                                    onClick={() => reviewRelation(edge.id, "confirmed")}
                                  >
                                    确认
                                  </Button>
                                  <Button
                                    size="sm"
                                    variant="ghost"
                                    disabled={busy === `review:${edge.id}`}
                                    onClick={() => reviewRelation(edge.id, "rejected")}
                                  >
                                    拒绝
                                  </Button>
                                </>
                              ) : null}
                              <Button
                                size="sm"
                                variant="ghost"
                                disabled={busy === `delete:${edge.id}`}
                                onClick={() => removeRelation(edge.id)}
                              >
                                删除
                              </Button>
                            </div>
                          </div>
                        );
                      })
                    )}
                  </div>
                ) : null}
              </div>
            ) : (
              <div className="space-y-2 text-[11.5px] leading-relaxed text-[var(--text-3)]">
                <p className="text-[12.5px] font-medium text-[#CBD5E1]">图例</p>
                {(Object.keys(TYPE_LABEL) as NodeType[]).map((type) => (
                  <div key={type} className="flex items-center gap-1.5">
                    <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: TYPE_COLOR[type] }} />
                    {TYPE_LABEL[type]}
                    {type === "knowledge" ? <FileText size={11} /> : null}
                    {type === "tag" ? <Tag size={11} /> : null}
                    {type === "category" ? <Layers size={11} /> : null}
                    {type === "memory" ? <Brain size={11} /> : null}
                  </div>
                ))}
                <div className="flex items-center gap-1.5 pt-1">
                  <span className="w-6 border-t border-[rgba(99,102,241,0.7)]" />
                  已确认关联
                </div>
                <div className="flex items-center gap-1.5">
                  <span className="w-6 border-t border-dashed border-[#F59E0B]" />
                  待确认 / AI 候选
                </div>
                <p className="pt-1">
                  节点位置由类型与序号确定性计算，不使用随机力导向，因此每次打开图结构稳定；没有真实关联时不会生成虚线或伪造关系。
                </p>
              </div>
            )}

            <div className="space-y-2 border-t border-[var(--border)] pt-3">
              <p className="text-[11px] font-medium text-[#CBD5E1]">路径探索</p>
              <div className="grid grid-cols-1 gap-1.5">
                <select
                  value={pathFrom}
                  onChange={(event) => setPathFrom(event.target.value)}
                  className="h-8 rounded-lg border border-[rgba(148,163,184,0.18)] bg-[var(--surface-2)] px-2 text-[11.5px] text-[var(--text)] outline-none"
                  aria-label="路径起点"
                >
                  <option value="">选择起点知识</option>
                  {viewKnowledge.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.title.slice(0, 24)}
                    </option>
                  ))}
                </select>
                <select
                  value={pathTo}
                  onChange={(event) => setPathTo(event.target.value)}
                  className="h-8 rounded-lg border border-[rgba(148,163,184,0.18)] bg-[var(--surface-2)] px-2 text-[11.5px] text-[var(--text)] outline-none"
                  aria-label="路径终点"
                >
                  <option value="">选择终点知识</option>
                  {viewKnowledge.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.title.slice(0, 24)}
                    </option>
                  ))}
                </select>
                <label className="flex items-center gap-1.5 text-[10.5px] text-[var(--text-3)]">
                  <input
                    type="checkbox"
                    checked={pathPending}
                    onChange={(event) => setPathPending(event.target.checked)}
                    className="h-3 w-3 accent-[#6366F1]"
                  />
                  包含待确认关联
                </label>
                <Button data-testid="graph-shortest" size="sm" variant="secondary" onClick={findPath}>探索最短路
                </Button>
              </div>
              {pathMessage ? <p className="text-[10.5px] text-[#FCA5A5]">{pathMessage}</p> : null}
              {pathResult ? (
                <div className="rounded-lg border border-[rgba(34,211,238,0.28)] bg-[rgba(34,211,238,0.06)] px-2 py-1.5 text-[10.5px] text-[#A5F3FC]">
                  <p className="font-medium">找到 {pathResult.edges.length} 跳路径</p>
                  <p className="mt-1 leading-relaxed">
                    {pathResult.nodes.map((nodeId) => nodeTitle(nodeId)).join(" → ")}
                  </p>
                </div>
              ) : null}
            </div>

            <div className="space-y-1.5 border-t border-[var(--border)] pt-3">
              <p className="text-[11px] font-medium text-[#CBD5E1]">孤立知识（无标签/分类/关联）</p>
              {orphans.length === 0 ? (
                <p className="text-[10.5px] text-[var(--text-3)]">没有孤立知识，结构完整。</p>
              ) : (
                <ul className="space-y-1">
                  {orphans.map((item) => (
                    <li key={item.id} className="truncate text-[10.5px] text-[var(--text-3)]">
                      <Link href={`/knowledge/${item.id}`} className="hover:text-[#A5B4FC]">
                        {item.title}
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </aside>
        </div>
      )}
    </div>
  );
}
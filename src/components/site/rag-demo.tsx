"use client";

import { useEffect, useRef, useState } from "react";
import { Play, Refresh } from "@/components/icons";

/**
 * RAG 流程演示（3.2.1 MAX 第九部分 9.4）
 *
 * 明确标注「演示流程」：它按固定步骤说明真实检索是怎么工作的，
 * 但不是一次真实推理——页面文案里写清楚，避免把演示当成 AI 运行状态。
 */
const STEPS = [
  { key: "ask", title: "提出一个问题", detail: "「我的知识库里关于检索的设计是怎么写的？」" },
  { key: "recall", title: "两路召回", detail: "FTS5 关键词路命中 3 条；向量路（需配置 Embedding）命中 4 条" },
  { key: "filter", title: "筛选候选", detail: "按时间范围与类型过滤，去掉回收站与归档内容" },
  { key: "context", title: "构建上下文", detail: "按 RRF 融合排序，取前 N 个分块拼进上下文窗口" },
  { key: "answer", title: "生成回答并标注来源", detail: "回答逐段带引用编号，点击可回到原文；未接入模型时显示规则兜底" },
];

export function RagDemo() {
  const [step, setStep] = useState(-1);
  const [running, setRunning] = useState(false);
  const timer = useRef<number | null>(null);

  useEffect(() => () => {
    if (timer.current) window.clearInterval(timer.current);
  }, []);

  const start = () => {
    if (timer.current) window.clearInterval(timer.current);
    setRunning(true);
    setStep(0);
    let current = 0;
    timer.current = window.setInterval(() => {
      current += 1;
      if (current >= STEPS.length) {
        if (timer.current) window.clearInterval(timer.current);
        setRunning(false);
        return;
      }
      setStep(current);
    }, 900);
  };

  return (
    <div className="rounded-xl border border-[var(--border)] bg-[var(--surface-1)] p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-[14.5px] font-medium">RAG 工作流程演示</h3>
          <p className="mt-1 text-[12.5px] text-[var(--text-3)]">演示流程，用于说明检索链路；不是一次真实的 AI 推理过程。</p>
        </div>
        <button
          type="button"
          data-rag-play
          onClick={start}
          className="inline-flex items-center gap-1.5 rounded-md border border-[var(--border-strong)] px-3 py-1.5 text-[12.5px] hover:bg-[var(--surface-2)]"
        >
          {step >= 0 ? <Refresh size={13} /> : <Play size={13} />}
          {running ? "演示中…" : step >= 0 ? "重新演示" : "开始演示"}
        </button>
      </div>

      <ol className="mt-4 space-y-2">
        {STEPS.map((item, index) => {
          const active = index === step;
          const done = index < step;
          return (
            <li
              key={item.key}
              data-rag-step={item.key}
              data-rag-state={active ? "active" : done ? "done" : "idle"}
              className={`flex gap-3 rounded-lg border px-3 py-2.5 transition-colors ${
                active ? "border-[var(--accent)] bg-[var(--surface-2)]" : "border-[var(--border)]"
              }`}
            >
              <span
                className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border text-[11px] ${
                  active || done ? "border-[var(--accent)] text-[var(--accent)]" : "border-[var(--border)] text-[var(--text-3)]"
                }`}
              >
                {index + 1}
              </span>
              <div>
                <p className={`text-[13px] ${active ? "text-[var(--text-1)]" : "text-[var(--text-2)]"}`}>{item.title}</p>
                <p className="mt-0.5 text-[12px] leading-5 text-[var(--text-3)]">{item.detail}</p>
              </div>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
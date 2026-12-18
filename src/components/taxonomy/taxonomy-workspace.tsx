"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Badge, EmptyState } from "@/components/ui/feedback";
import { useToast } from "@/components/ui/toast";
import { formatDate } from "@/lib/utils";
import { Layers, Pencil, Plus, Tag, Trash2 } from "@/components/icons";
import { apiFetch } from "@/lib/api-client";

type Category = {
  id: string;
  name: string;
  color: string;
  parentId: string | null;
  counts: { knowledge: number; links: number; memories: number };
};

type TagItem = { id: string; name: string; color: string; usage: number };

const COLORS = ["#6366F1", "#22C55E", "#8B5CF6", "#F59E0B", "#EF4444", "#86EFAC"];

export function TaxonomyWorkspace({
  categories,
  tags,
}: {
  categories: Category[];
  tags: TagItem[];
}) {
  const router = useRouter();
  const { toast } = useToast();
  const [categoryDialog, setCategoryDialog] = useState<{ open: boolean; editing: Category | null }>({
    open: false,
    editing: null,
  });
  const [tagDialog, setTagDialog] = useState<{ open: boolean; editing: TagItem | null }>({
    open: false,
    editing: null,
  });
  const [confirm, setConfirm] = useState<
    { kind: "category" | "tag"; id: string; name: string; extra: string } | null
  >(null);
  const [pending, setPending] = useState(false);

  async function remove() {
    if (!confirm) return;
    setPending(true);
    try {
      const url = confirm.kind === "category" ? `/api/categories/${confirm.id}` : `/api/tags/${confirm.id}`;
      const response = await apiFetch(url, { method: "DELETE" });
      const payload = (await response.json()) as { ok: boolean; error?: string };
      if (!payload.ok) {
        toast(payload.error || "删除失败", "error");
        return;
      }
      toast(confirm.kind === "category" ? "分类已删除，内容保留" : "标签已删除", "success");
      setConfirm(null);
      router.refresh();
    } finally {
      setPending(false);
    }
  }

  const roots = categories.filter((category) => !category.parentId);

  return (
    <div className="space-y-4">
      <header className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-[21px] font-semibold tracking-tight text-[var(--text)]">分类与标签</h1>
          <p className="mt-0.5 text-[12.5px] text-[var(--text-2)]">
            分类是唯一的层级归属（最多两级），标签是多对多的横向维度。
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button data-testid="taxonomy-new-category" variant="secondary" onClick={() => setCategoryDialog({ open: true, editing: null })}>
            <Layers size={15} /> 新建分类
          </Button>
          <Button data-testid="taxonomy-new-tag" variant="primary" onClick={() => setTagDialog({ open: true, editing: null })}>
            <Tag size={15} /> 新建标签
          </Button>
        </div>
      </header>

      <div className="grid gap-4 xl:grid-cols-[1.1fr_1fr]">
        <section className="panel p-4">
          <div className="flex items-center justify-between">
            <h2 className="text-[14px] font-semibold text-[var(--text)]">分类</h2>
            <span className="text-[11.5px] text-[var(--text-3)]">{categories.length} 个</span>
          </div>
          {categories.length === 0 ? (
            <EmptyState
              icon={<Layers size={18} />}
              title="还没有分类"
              desc="建议先建立 3-5 个一级分类，例如「技术」「产品」「生活」。"
              action={
                <Button variant="primary" size="sm" onClick={() => setCategoryDialog({ open: true, editing: null })}>
                  新建分类
                </Button>
              }
            />
          ) : (
            <div className="mt-3">
              <div data-testid="taxonomy-category-header" className="hidden items-center gap-2 px-3 text-[10.5px] uppercase tracking-wide text-[var(--text-3)] md:flex">
                <span className="h-2 w-2 shrink-0" />
                <span className="min-w-0 flex-1">分类</span>
                <span className="w-[62px] text-center">知识</span>
                <span className="w-[62px] text-center">链接</span>
                <span className="w-[62px] text-center">记忆</span>
                <span className="w-[56px] text-right">操作</span>
              </div>
              <div className="mt-1.5 space-y-1.5">
              {roots.map((root) => (
                <div key={root.id}>
                  <CategoryRow
                    category={root}
                    onEdit={() => setCategoryDialog({ open: true, editing: root })}
                    onDelete={() =>
                      setConfirm({
                        kind: "category",
                        id: root.id,
                        name: root.name,
                        extra: `关联 ${root.counts.knowledge} 条知识、${root.counts.links} 个链接、${root.counts.memories} 条记忆，删除后内容保留但不再归属该分类。`,
                      })
                    }
                  />
                  {categories
                    .filter((child) => child.parentId === root.id)
                    .map((child) => (
                      <div key={child.id} className="mt-1">
                        <CategoryRow
                          category={child}
                          child
                          onEdit={() => setCategoryDialog({ open: true, editing: child })}
                          onDelete={() =>
                            setConfirm({
                              kind: "category",
                              id: child.id,
                              name: child.name,
                              extra: `关联 ${child.counts.knowledge} 条知识，删除后内容保留。`,
                            })
                          }
                        />
                      </div>
                    ))}
                </div>
              ))}
              </div>
            </div>
          )}
        </section>

        <section className="panel p-4">
          <div className="flex items-center justify-between">
            <h2 className="text-[14px] font-semibold text-[var(--text)]">标签</h2>
            <span className="text-[11.5px] text-[var(--text-3)]">{tags.length} 个</span>
          </div>
          {tags.length === 0 ? (
            <EmptyState
              icon={<Tag size={18} />}
              title="还没有标签"
              desc="标签可以跨分类标记同一主题，例如「待复习」「客户访谈」。"
              action={
                <Button variant="primary" size="sm" onClick={() => setTagDialog({ open: true, editing: null })}>
                  新建标签
                </Button>
              }
            />
          ) : (
            <div className="mt-3 flex flex-wrap gap-2">
              {tags.map((tag) => (
                <div
                  key={tag.id}
                  className="group flex items-center gap-1.5 rounded-full border border-[rgba(148,163,184,0.16)] bg-[rgba(148,163,184,0.05)] py-1 pl-2.5 pr-1"
                >
                  <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: tag.color }} />
                  <Link
                    href={`/knowledge?tagId=${tag.id}`}
                    className="text-[12px] text-[var(--text)] hover:text-white"
                  >
                    #{tag.name}
                  </Link>
                  <span className="text-[10.5px] text-[var(--text-3)]">{tag.usage}</span>
                  <button
                    type="button"
                    onClick={() => setTagDialog({ open: true, editing: tag })}
                    className="rounded-full p-1 text-[var(--text-3)] opacity-0 transition group-hover:opacity-100 hover:text-white"
                    aria-label={`编辑标签 ${tag.name}`}
                  >
                    <Pencil size={11} />
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setConfirm({
                        kind: "tag",
                        id: tag.id,
                        name: tag.name,
                        extra: `该标签被 ${tag.usage} 条知识使用，删除后仅解除关联，知识本身保留。`,
                      })
                    }
                    className="rounded-full p-1 text-[var(--text-3)] opacity-0 transition group-hover:opacity-100 hover:text-[#EF4444]"
                    aria-label={`删除标签 ${tag.name}`}
                  >
                    <Trash2 size={11} />
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      <CategoryDialog
        open={categoryDialog.open}
        editing={categoryDialog.editing}
        categories={categories}
        onClose={() => setCategoryDialog({ open: false, editing: null })}
        onSaved={() => router.refresh()}
      />

      <TagDialog
        open={tagDialog.open}
        editing={tagDialog.editing}
        onClose={() => setTagDialog({ open: false, editing: null })}
        onSaved={() => router.refresh()}
      />

      <Dialog
        open={Boolean(confirm)}
        onClose={() => setConfirm(null)}
        title={confirm?.kind === "category" ? "删除分类？" : "删除标签？"}
        desc={confirm?.extra}
        footer={
          <>
            <Button variant="ghost" onClick={() => setConfirm(null)}>
              取消
            </Button>
            <Button variant="danger" loading={pending} onClick={remove}>
              确认删除
            </Button>
          </>
        }
      >
        <p className="text-[13px] text-[var(--text)]">
          {confirm?.kind === "category" ? "分类" : "标签"}：{confirm?.name}
        </p>
      </Dialog>
    </div>
  );
}

function CategoryRow({
  category,
  child,
  onEdit,
  onDelete,
}: {
  category: Category;
  child?: boolean;
  onEdit: () => void;
  onDelete: () => void;
}) {
  return (
    <div className="group flex items-center gap-2 rounded-xl border border-[var(--border)] px-3 py-2">
      <span className="h-2 w-2 shrink-0 rounded-full" style={{ backgroundColor: category.color }} />
      <Link
        href={`/knowledge?categoryId=${category.id}`}
        className={`min-w-0 flex-1 truncate text-[13px] text-[var(--text)] hover:text-white ${child ? "pl-4" : ""}`}
      >
        {category.name}
      </Link>
      {/* 移动端只显示知识数；md 起三列固定宽度对齐表头 */}
      <Badge tone="neutral" className="md:hidden">知识 {category.counts.knowledge}</Badge>
      <span className="hidden w-[62px] shrink-0 justify-center md:flex">
        <Badge tone="neutral">知识 {category.counts.knowledge}</Badge>
      </span>
      <span className="hidden w-[62px] shrink-0 justify-center md:flex">
        <Badge tone="neutral">链接 {category.counts.links}</Badge>
      </span>
      <span className="hidden w-[62px] shrink-0 justify-center md:flex">
        <Badge tone="neutral">记忆 {category.counts.memories}</Badge>
      </span>
      <span className="ml-auto flex w-[56px] shrink-0 items-center justify-end">
        <button
          type="button"
          onClick={onEdit}
          className="rounded-md p-1 text-[var(--text-3)] transition hover:text-white"
          aria-label="编辑分类"
        >
          <Pencil size={12} />
        </button>
        <button
          type="button"
          onClick={onDelete}
          className="rounded-md p-1 text-[var(--text-3)] transition hover:text-[#EF4444]"
          aria-label="删除分类"
        >
          <Trash2 size={12} />
        </button>
      </span>
    </div>
  );
}

function CategoryDialog({
  open,
  onClose,
  categories,
  editing,
  onSaved,
}: {
  open: boolean;
  onClose: () => void;
  categories: Category[];
  editing: Category | null;
  onSaved: () => void;
}) {
  const { toast } = useToast();
  const [name, setName] = useState("");
  const [color, setColor] = useState(COLORS[0]);
  const [parentId, setParentId] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const key = `${open}-${editing?.id ?? "new"}`;
  const [lastKey, setLastKey] = useState("");

  if (open && key !== lastKey) {
    setLastKey(key);
    setName(editing?.name ?? "");
    setColor(editing?.color ?? COLORS[0]);
    setParentId(editing?.parentId ?? "");
    setError("");
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setLoading(true);
    setError("");
    try {
      const response = await apiFetch(editing ? `/api/categories/${editing.id}` : "/api/categories", {
        method: editing ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name,
          color,
          ...(editing ? {} : { parentId: parentId || null }),
        }),
      });
      const payload = (await response.json()) as { ok: boolean; error?: string };
      if (!payload.ok) {
        setError(payload.error || "保存失败");
        return;
      }
      toast(editing ? "分类已更新" : "分类已创建", "success");
      onClose();
      onSaved();
    } catch {
      setError("网络异常，请稍后重试");
    } finally {
      setLoading(false);
    }
  }

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={editing ? "编辑分类" : "新建分类"}
      desc="分类用于唯一归属，最多两级；颜色会用于知识卡片标识。"
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            取消
          </Button>
          <Button variant="primary" loading={loading} onClick={submit}>
            保存
          </Button>
        </>
      }
    >
      <form onSubmit={submit} className="space-y-3">
        {error ? (
          <p className="rounded-lg border border-[rgba(239,68,68,0.28)] bg-[rgba(239,68,68,0.07)] px-3 py-2 text-[12px] text-[#EF4444]">
            {error}
          </p>
        ) : null}
        <div>
          <label className="label" htmlFor="c-name">
            分类名称
          </label>
          <input
            id="c-name"
            className="field"
            value={name}
            onChange={(event) => setName(event.target.value)}
            maxLength={24}
            required
            placeholder="例如：技术研究"
          />
        </div>
        {!editing ? (
          <div>
            <label className="label" htmlFor="c-parent">
              上级分类（可选）
            </label>
            <select
              id="c-parent"
              className="field"
              value={parentId}
              onChange={(event) => setParentId(event.target.value)}
            >
              <option value="">作为一级分类</option>
              {categories
                .filter((category) => !category.parentId)
                .map((category) => (
                  <option key={category.id} value={category.id}>
                    {category.name}
                  </option>
                ))}
            </select>
          </div>
        ) : null}
        <div>
          <span className="label">颜色</span>
          <div className="flex gap-2">
            {COLORS.map((item) => (
              <button
                key={item}
                type="button"
                onClick={() => setColor(item)}
                aria-label={`选择颜色 ${item}`}
                className={`h-7 w-7 rounded-full border-2 transition ${
                  color === item ? "border-white" : "border-transparent"
                }`}
                style={{ backgroundColor: item }}
              />
            ))}
          </div>
        </div>
      </form>
    </Dialog>
  );
}

function TagDialog({
  open,
  onClose,
  editing,
  onSaved,
}: {
  open: boolean;
  onClose: () => void;
  editing: TagItem | null;
  onSaved: () => void;
}) {
  const { toast } = useToast();
  const [name, setName] = useState("");
  const [color, setColor] = useState(COLORS[2]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const key = `${open}-${editing?.id ?? "new"}`;
  const [lastKey, setLastKey] = useState("");

  if (open && key !== lastKey) {
    setLastKey(key);
    setName(editing?.name ?? "");
    setColor(editing?.color ?? COLORS[2]);
    setError("");
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setLoading(true);
    setError("");
    try {
      const response = await apiFetch(editing ? `/api/tags/${editing.id}` : "/api/tags", {
        method: editing ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, color }),
      });
      const payload = (await response.json()) as { ok: boolean; error?: string };
      if (!payload.ok) {
        setError(payload.error || "保存失败");
        return;
      }
      toast(editing ? "标签已更新" : "标签已创建", "success");
      onClose();
      onSaved();
    } catch {
      setError("网络异常，请稍后重试");
    } finally {
      setLoading(false);
    }
  }

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={editing ? "编辑标签" : "新建标签"}
      desc="标签名称在同一账户内唯一，可跨分类复用。"
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            取消
          </Button>
          <Button variant="primary" loading={loading} onClick={submit}>
            保存
          </Button>
        </>
      }
    >
      <form onSubmit={submit} className="space-y-3">
        {error ? (
          <p className="rounded-lg border border-[rgba(239,68,68,0.28)] bg-[rgba(239,68,68,0.07)] px-3 py-2 text-[12px] text-[#EF4444]">
            {error}
          </p>
        ) : null}
        <div>
          <label className="label" htmlFor="t-name">
            标签名称
          </label>
          <input
            id="t-name"
            className="field"
            value={name}
            onChange={(event) => setName(event.target.value)}
            maxLength={24}
            required
            placeholder="例如：待复习"
          />
        </div>
        <div>
          <span className="label">颜色</span>
          <div className="flex gap-2">
            {COLORS.map((item) => (
              <button
                key={item}
                type="button"
                onClick={() => setColor(item)}
                aria-label={`选择颜色 ${item}`}
                className={`h-7 w-7 rounded-full border-2 transition ${
                  color === item ? "border-white" : "border-transparent"
                }`}
                style={{ backgroundColor: item }}
              />
            ))}
          </div>
        </div>
      </form>
    </Dialog>
  );
}
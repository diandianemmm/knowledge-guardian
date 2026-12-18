import { api, ok, readJson, str, bool, int, ApiError } from "@/lib/http";
import { prisma } from "@/lib/db";
import { requireApiUser } from "@/lib/auth";
import { recordAudit } from "@/lib/audit";
import { assertPublicUrl, fetchPageMeta } from "@/lib/ssrf";
import { hashUrl } from "@/lib/crypto";

function normalizeUrl(raw: string) {
  let url: URL;
  try {
    url = new URL(raw.trim());
  } catch {
    throw new ApiError(400, "URL 格式不正确，请包含 http:// 或 https://");
  }
  url.hash = "";
  return url.toString();
}

export async function GET(request: Request) {
  return api(async () => {
    const user = await requireApiUser();
    const url = new URL(request.url);
    const query = (url.searchParams.get("q") || "").trim();
    const favorite = url.searchParams.get("favorite") === "1";
    const categoryId = url.searchParams.get("categoryId") || "";
    const page = int(url.searchParams.get("page"), 1, 1, 10_000);
    const pageSize = int(url.searchParams.get("pageSize"), 12, 1, 50);

    const where = {
      userId: user.id,
      isArchived: false,
      ...(favorite ? { isFavorite: true } : {}),
      ...(categoryId ? { categoryId } : {}),
      ...(query
        ? {
            OR: [
              { title: { contains: query } },
              { description: { contains: query } },
              { note: { contains: query } },
              { url: { contains: query } },
            ],
          }
        : {}),
    };

    const [total, items] = await Promise.all([
      prisma.link.count({ where }),
      prisma.link.findMany({
        where,
        orderBy: { createdAt: "desc" },
        skip: (page - 1) * pageSize,
        take: pageSize,
        include: { category: true },
      }),
    ]);

    return ok({ total, page, pageSize, items });
  });
}

export async function POST(request: Request) {
  return api(async () => {
    const user = await requireApiUser();
    const body = await readJson<{
      url?: string;
      title?: string;
      description?: string;
      note?: string;
      categoryId?: string | null;
      isFavorite?: boolean;
      autoFetch?: boolean;
      previewImage?: string;
    }>(request);

    const normalized = normalizeUrl(str(body.url, "URL", { required: true, max: 1500 }));
    const urlHash = hashUrl(normalized);
    const existing = await prisma.link.findUnique({
      where: { userId_urlHash: { userId: user.id, urlHash } },
    });
    if (existing) {
      throw new ApiError(409, `该链接已收藏过：「${existing.title}」`);
    }

    let categoryId: string | null = null;
    if (body.categoryId) {
      const category = await prisma.knowledgeCategory.findFirst({
        where: { id: body.categoryId, userId: user.id },
      });
      if (!category) throw new ApiError(400, "分类不存在或无权使用");
      categoryId = category.id;
    }

    const manualTitle = str(body.title, "标题", { max: 300 });
    const manualDesc = str(body.description, "描述", { max: 1000 });
    const autoFetch = body.autoFetch !== false && !manualTitle;

    let title = manualTitle;
    let description = manualDesc;
    let domain = "";
    let previewImage = str(body.previewImage, "预览图", { max: 1000 });
    let fetchStatus: "success" | "failed" | "manual" = manualTitle ? "manual" : "success";
    let fetchError = "";

    try {
      domain = new URL(normalized).hostname.replace(/^www\./, "");
    } catch {
      domain = "";
    }

    if (autoFetch) {
      // 安全策略：指向本机/内网的目标直接拒绝，不落库也不发起请求
      await assertPublicUrl(normalized);
      try {
        const meta = await fetchPageMeta(normalized);
        title = title || meta.title;
        description = description || meta.description;
        domain = meta.domain || domain;
        previewImage = previewImage || meta.image;
        fetchStatus = "success";
      } catch (error) {
        fetchStatus = "failed";
        fetchError = error instanceof Error ? error.message : "抓取失败";
        title = title || domain || normalized;
      }
    }

    if (!title) title = domain || normalized;

    const link = await prisma.link.create({
      data: {
        userId: user.id,
        url: normalized,
        urlHash,
        title: title.slice(0, 300),
        description: description.slice(0, 1000),
        domain,
        previewImage,
        note: str(body.note, "备注", { max: 2000 }),
        categoryId,
        isFavorite: bool(body.isFavorite, false),
        fetchStatus,
        fetchError,
      },
    });

    await recordAudit({
      userId: user.id,
      action: "link.create",
      objectType: "link",
      objectId: link.id,
      summary: `收藏链接 ${normalized}（抓取状态：${fetchStatus}）`,
      result: fetchStatus === "failed" ? "failure" : "success",
    });

    return ok({
      link,
      fetchStatus,
      fetchError,
      hint:
        fetchStatus === "failed"
          ? "自动抓取未成功，你可以手动补充标题、描述后保存。"
          : undefined,
    });
  });
}
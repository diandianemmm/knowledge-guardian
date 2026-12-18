import { api, ok } from "@/lib/http";
import { requireApiUser } from "@/lib/auth";
import { searchSuggestions } from "@/lib/search";

/** 搜索建议：真实搜索历史 + 标题前缀 + 标签，不生成假热度 */
export async function GET(request: Request) {
  return api(async () => {
    const user = await requireApiUser();
    const url = new URL(request.url);
    const q = (url.searchParams.get("q") || "").trim();
    const suggestions = await searchSuggestions(user.id, q);
    return ok(suggestions);
  });
}
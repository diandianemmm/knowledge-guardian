import { promises as fs } from "node:fs";
import path from "node:path";

export function storageRoot() {
  return path.join(process.cwd(), process.env.STORAGE_DIR || "storage/uploads");
}

/** 删除 storage 下的附件文件；越界路径一律拒绝，文件不存在视为已删除 */
export async function removeStoredFile(storageKey: string): Promise<boolean> {
  if (!storageKey) return false;
  const root = path.resolve(storageRoot());
  const target = path.resolve(root, storageKey);
  if (target !== root && !target.startsWith(`${root}${path.sep}`)) return false;
  try {
    await fs.unlink(target);
    return true;
  } catch {
    return false;
  }
}
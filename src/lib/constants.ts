export type KnowledgeType =
  | "text"
  | "markdown"
  | "link"
  | "pdf"
  | "image"
  | "office"
  | "note"
  | "excerpt"
  | "custom";

export const KNOWLEDGE_TYPES: { value: KnowledgeType; label: string; hint: string }[] = [
  { value: "note", label: "笔记", hint: "随手记录的思考片段" },
  { value: "markdown", label: "Markdown 文档", hint: "结构化长文，支持语法高亮" },
  { value: "text", label: "普通文本", hint: "纯文本内容" },
  { value: "link", label: "网页链接", hint: "以链接为主体的知识条目" },
  { value: "pdf", label: "PDF 文件", hint: "PDF 文档及其说明" },
  { value: "image", label: "图片", hint: "图像素材与说明" },
  { value: "office", label: "Office 文档", hint: "Word / Excel / PPT" },
  { value: "excerpt", label: "摘录", hint: "从外部内容摘取的片段" },
  { value: "custom", label: "自定义类型", hint: "自定义知识类型" },
];

export const KNOWLEDGE_TYPE_LABEL: Record<string, string> = Object.fromEntries(
  KNOWLEDGE_TYPES.map((type) => [type.value, type.label]),
);

export const MEMORY_ORIGINS: Record<string, { label: string; hint: string }> = {
  manual: { label: "手动创建", hint: "用户自己写入" },
  distilled: { label: "知识提炼", hint: "从已有知识整理" },
  ai_assisted: { label: "AI 辅助", hint: "需用户确认后才计入长期记忆" },
};

export const MEMORY_STATUS: Record<string, string> = {
  pending: "待确认",
  active: "生效中",
  archived: "已归档",
  rejected: "已拒绝",
};

export const RELATION_TYPES: Record<string, string> = {
  related: "相关",
  derived_from: "衍生自",
  contrast: "对比",
  reference: "引用",
};

export const AUDIT_ACTION_LABELS: Record<string, string> = {
  "auth.register": "注册账户",
  "auth.login": "登录",
  "auth.login_failed": "登录失败",
  "auth.logout": "退出登录",
  "auth.password": "修改密码",
  "profile.update": "更新资料",
  "knowledge.create": "创建知识",
  "knowledge.update": "编辑知识",
  "knowledge.delete": "删除知识",
  "knowledge.restore": "恢复知识",
  "knowledge.bulk": "批量操作知识",
  "link.create": "添加链接",
  "link.update": "编辑链接",
  "link.delete": "删除链接",
  "memory.create": "创建记忆",
  "memory.update": "编辑记忆",
  "memory.delete": "删除记忆",
  "category.create": "创建分类",
  "category.update": "编辑分类",
  "category.delete": "删除分类",
  "tag.create": "创建标签",
  "tag.update": "编辑标签",
  "tag.delete": "删除标签",
  "model.create": "添加 AI 模型",
  "model.update": "修改 AI 模型",
  "model.delete": "删除 AI 模型",
  "model.test": "测试模型连接",
  "ai.chat": "AI 知识问答",
  "ai.summary": "AI 生成摘要",
  "ai.keywords": "AI 提取关键词",
  "file.upload": "上传文件",
  "data.import": "导入数据",
  "data.export": "导出数据",
  "settings.update": "更新系统设置",
};

export const ACCENT_OPTIONS = [
  { value: "ice", label: "冰川蓝", color: "#6366F1" },
  { value: "aurora", label: "极光青", color: "#22C55E" },
  { value: "violet", label: "科技紫", color: "#8B5CF6" },
];

export const AI_PURPOSES = ["通用问答", "长文总结", "知识整理", "翻译", "代码"];

export const FILE_ACCEPT = {
  "application/pdf": [".pdf"],
  "image/png": [".png"],
  "image/jpeg": [".jpg", ".jpeg"],
  "image/webp": [".webp"],
  "text/markdown": [".md"],
  "text/plain": [".txt"],
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": [".docx"],
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": [".xlsx"],
  "application/vnd.openxmlformats-officedocument.presentationml.presentation": [".pptx"],
} as const;

export const ALLOWED_MIME = Object.keys(FILE_ACCEPT);
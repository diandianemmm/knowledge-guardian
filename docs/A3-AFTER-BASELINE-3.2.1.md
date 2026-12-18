# Knowledge Guardian 3.1 · 基线固化报告（自动生成）

生成时间：2026-12-18T12:40:44.473Z　脚本：`scripts/p0-baseline.mjs`　服务：http://127.0.0.1:3100

## 一、总览

- 页面 16 个 × 宽度 5 档 = **80** 组截图，实拍 **80** 张
- 横向溢出：**0** 处（判定 scrollWidth > innerWidth + 1）
- 页面加载失败：**0** 个

## 二、溢出矩阵（0 = 正常）

| 页面 | 1920 | 1440 | 1024 | 768 | 390 |
| --- | --- | --- | --- | --- | --- |
| dashboard | 0 | 0 | 0 | 0 | 0 |
| knowledge | 0 | 0 | 0 | 0 | 0 |
| knowledge-detail | 0 | 0 | 0 | 0 | 0 |
| ai | 0 | 0 | 0 | 0 | 0 |
| ai-models | 0 | 0 | 0 | 0 | 0 |
| graph | 0 | 0 | 0 | 0 | 0 |
| memories | 0 | 0 | 0 | 0 | 0 |
| links | 0 | 0 | 0 | 0 | 0 |
| taxonomy | 0 | 0 | 0 | 0 | 0 |
| audit | 0 | 0 | 0 | 0 | 0 |
| settings | 0 | 0 | 0 | 0 | 0 |
| login | 0 | 0 | 0 | 0 | 0 |
| register | 0 | 0 | 0 | 0 | 0 |
| root | 0 | 0 | 0 | 0 | 0 |
| site | 0 | 0 | 0 | 0 | 0 |
| site-downloads | 0 | 0 | 0 | 0 | 0 |

## 三、DOM 基线（1440 档）

| 页面 | 实际路径 | h1 | 标题数 | button | link | nav | main | 内容高 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| dashboard | /dashboard | 欢迎回来，演示账户 | 9 | 11 | 52 | 主导航/移动端底部导航 | 有 | 1602 |
| knowledge | /knowledge | 知识库 | 13 | 54 | 42 | 主导航/移动端底部导航 | 有 | 1092 |
| knowledge-detail | /knowledge/cmxnf91uk003lvpsonvn8pen0 | AI Agent 架构设计要点 | 9 | 16 | 27 | 主导航//移动端底部导航 | 有 | 900 |
| ai | /ai | AI 知识引擎 | 6 | 81 | 22 | 主导航/移动端底部导航 | 有 | 2475 |
| ai-models | /ai/models | 模型管理 | 5 | 34 | 19 | 主导航/移动端底部导航 | 有 | 900 |
| graph | /graph | 知识图谱 | 1 | 21 | 27 | 主导航/移动端底部导航 | 有 | 900 |
| memories | /memories | 记忆中心 | 4 | 31 | 18 | 主导航/移动端底部导航 | 有 | 900 |
| links | /links | 链接收集 | 1 | 23 | 24 | 主导航/移动端底部导航 | 有 | 900 |
| taxonomy | /taxonomy | 分类与标签 | 3 | 30 | 27 | 主导航/移动端底部导航 | 有 | 900 |
| audit | /audit | 审计中心 | 1 | 10 | 32 | 主导航/移动端底部导航 | 有 | 1410 |
| settings | /settings | 设置 | 8 | 28 | 30 | 主导航/设置分区导航/移动端底部导航 | 有 | 1612 |
| login | /login | 让信息变成知识让知识成为你的长期资产 | 2 | 2 | 2 |  | 有 | 900 |
| register | /register | 创建你的知识管家 | 1 | 2 | 1 |  | 有 | 900 |
| root | /dashboard | 欢迎回来，演示账户 | 9 | 11 | 52 | 主导航/移动端底部导航 | 有 | 1602 |
| site | /site | 把散落的知识，变成可检索、可关联、可积累的个人知识操作系统 | 10 | 0 | 20 | / | 有 | 1965 |
| site-downloads | /site/downloads | 下载与部署 | 7 | 0 | 16 | / | 有 | 1069 |

## 四、缺陷与说明（如实）

- 本轮 70 组加载全部成功，横向溢出 0 处；可作为 3.1 视觉改造的对照基线。
- `/` 为入口重定向（最终落在 /dashboard），保留用于确认跳转链路。
- `/login`、`/register` 使用未登录上下文拍摄；其余页面使用演示账户。
- 截图目录：`test-results/a3-after/shots/<slug>-<width>.png`；DOM 快照：`test-results/a3-after/dom/<slug>-<width>.json`。

## 五、用途

本报告是 3.1 Visual MAX 改造的「改造前」证据：P1 起每阶段结束后按同一矩阵重拍，与本文逐项对照，确认无回退、无新增溢出。

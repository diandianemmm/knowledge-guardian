# Bunny 逐帧图集生成规范（v1.0）

> 适用范围：为 5 个角色（whale / autumn / dragon / fan / moon）补齐动作帧图集，产出物按本规范交付后，可直接登记进桌宠渲染层（`src/components/bunny.tsx`）。
> 已接入成品可作参照：`public/pets/moon-interact-sheet.png`（Moon 16 帧）、`public/pets/whale-interact-sheet.png`（Whale 20 帧），均由无标签透明帧格裁切、锚点对齐立绘底边得到。

## 0. 一页速查（直接照着做）

1. 造型与现有立绘完全一致，只改姿势/表情。
2. 帧格 480×460，4 列网格，行数 = ceil(帧数/4)，格间 8px 全透明间隙。
3. RGBA 全透明底，无白底、无棋盘格、无落地阴影、无文字/标签/网格线/边框/水印。
4. 每帧角色底边对齐同一 y（画布底），水平居中；整体高度波动 ≤6%，底边/中心漂移 ≤4px。
5. 文件名 `{style}-{action}-sheet.png`，一角色一动作一个文件。
6. 交付前自查：帧数正确、无空格错位、放大 4 帧看姿势连贯。

## 1. 造型基准（硬性）

- 唯一基准是现有 5 张立绘：`public/pets/{style}.png`（Q 版、约 2.5 头身、正面）。
- 脸型、发色与发型、服装、配饰（鲸汐的鲸鱼挂件、白鳞的龙角、扇月的团扇、秋橙的花饰、银月的新月发饰）、配色、身形比例必须一致。
- 禁止：换装、换发型、改配色、混入兔耳 Q 版或其他造型、逐帧比例变化、写实阴影、落地投影、背景、文字、标签、网格线、水印、边框。
- 特效类动作（special）允许光点/星星/圆环等特效帧，但角色本体造型不变，特效应留在帧格内部、不溢出到相邻格。

## 2. 画布与排版

| 项 | 规格 |
| --- | --- |
| 帧格尺寸 | 480×460 px（宽留挥手/舞蹈手臂空间，高与立绘内容等高） |
| 角色位置 | 底边贴画布底边（y=460），水平居中 |
| 排列 | 4 列网格，行数 = ceil(N/4)，从左到右、从上到下按帧序 |
| 格间距 | 8 px 全透明间隙；不足的空格留全透明 |
| 背景 | RGBA 全透明；透明像素占比 ≥25% |
| 整图 | 宽 ≤4096 px（4×480+间隙≈1 936 px），高 ≤4096 px |
| 格式 | PNG，24 位 + alpha |

说明：网格仅用于生成与切片，最终由渲染管线裁成横向条带；网格间隙是切片定位依据，必须保留。

## 3. 帧数与播放语义

单帧时长按 0.12 s 计算；循环动作首帧与末帧需可无缝衔接（末帧≈首帧前一拍，而不是复制首帧）。

| action | 中文 | 帧数 | 时长 | 播放方式 | 建议姿势要点 |
| --- | --- | --- | --- | --- | --- |
| blink | 眨眼 | 3 | 0.36 s | 单次，空闲随机间隔 | 睁眼→半闭→闭眼 |
| float | 悬浮 | 8 | 0.96 s | 循环 | 整体上浮 8–12 px 再回落，裙摆/发梢滞后 |
| happy | 开心 | 8 | 0.96 s | 单次（正反馈） | 双手举起/小跳，笑脸 |
| sleep | 睡觉 | 8 | 0.96 s | 循环（长时间无操作） | 闭眼低头、Zzz 气泡在格内 |
| drag | 拖拽 | 4 | 0.48 s | 拖拽过程中循环 | 身体轻摆、手臂跟随 |
| wave | 挥手 | 8 | 0.96 s | 单次（问候） | 抬手左右摆动 |
| dance | 舞蹈 | 16 | 1.92 s | 循环 | 左右踏步 + 手臂动作 |
| shy | 害羞 | 6 | 0.72 s | 单次 | 双手捧脸、脸红 |
| surprise | 惊讶 | 6 | 0.72 s | 单次 | 眼睛放大、身体后仰、符号在格内 |
| special | 特效 | 8 | 0.96 s | 单次 | 环身特效，角色可静止或轻转 |
| interact | 互动 | 8–16 | 0.96–1.92 s | 单次（点击） | 综合表情与手势（已有 Moon 16 / Whale 20） |

## 4. 命名与交付

- 文件名：`{style}-{action}-sheet.png`
  - style ∈ `whale` `autumn` `dragon` `fan` `moon`
  - action ∈ 上表 11 个动作
- 一角色一动作一个文件；整批以 zip 投递（放到 `.dumate/inbox/`），可附 `manifest.json`：

```json
{ "style": "moon", "action": "wave", "frames": 8, "loop": false, "fps": 8.33, "canvas": [480, 460], "cols": 4 }
```

- 可附一张带角色/动作说明的预览图便于沟通，但预览图不得替代正式图集，也不得用于切片。

## 5. 生成提示词模板

通用开头（每次替换 {style} 引用对应立绘）：

```text
Use the provided reference portrait of the {style} character exactly as-is:
same face, hair style, outfit, accessories, palette and chibi proportions.
Create a sprite sheet of {N} sequential animation frames for the action "{action}".
Animation beats: {beats}.
Layout: {cols} columns x {rows} rows grid on a fully transparent background,
each cell exactly 480x460 px, with a solid 8 px transparent gutter between cells,
frames ordered left-to-right, top-to-bottom.
Consistency: identical character scale in every frame (height may vary at most 6%
to express the action), same horizontal center, same bottom anchor (the lowest point
of the character touches the same baseline), same lighting; only pose and expression
change. No outfit, hairstyle, palette or prop changes between frames.
Do not add: text, labels, grid lines, borders, watermark, background color, checkerboard,
ground shadow, drop shadow, glow bleeding into neighboring cells.
Output a single PNG with alpha transparency.
```

动作要点（替换 {beats}）：

- blink: `eyes open -> half closed -> closed`
- float: `hover up -> peak -> settle down`, body rises 8–12 px with skirt/hair lagging
- happy: `anticipation -> arms up -> small hop -> land -> settle`
- sleep: `eyes closed, head tilts down, Zzz bubble grows, gentle breathing`
- drag: `body sways left-right, arms trail behind movement`
- wave: `raise hand -> wave left -> wave right -> lower hand`
- dance: `step left -> step right -> arms swing, repeat with variation`
- shy: `hands cover cheeks -> look away -> peek back`
- surprise: `eyes widen -> lean back -> star/exclamation symbol inside the cell`
- special: `sparkle ring expands -> orbit -> fade`, character may stay still
- interact: `per-character mixed expressions and gestures`

## 6. 验收标准（逐项实测，不通过即退回重生成）

| # | 检查 | 通过条件 |
| --- | --- | --- |
| 1 | 透明通道 | 四角 alpha=0，透明像素占比 ≥25% |
| 2 | 帧格定位 | 按透明间隙投影恰好切出 N 格，无空帧、无跨格内容 |
| 3 | 锚点一致 | 每帧内容底边与基线偏差 ≤4 px，水平中心偏差 ≤4 px |
| 4 | 比例一致 | 帧内容高度波动 ≤6%（special 的特效帧除外） |
| 5 | 内容合规 | 无文字/标签/网格线/白底/棋盘格/相邻格串内容/水印 |
| 6 | 语义可读 | 放大 4 帧预览 + 整图缩放预览，动作可辨识、帧序连贯 |
| 7 | 命名与帧数 | 符合 §3/§4，`manifest.json`（如有）与实际一致 |
| 8 | 运行验证 | 接入后 `verify-bunny-frames` 扩展断言通过（steps(N) 真实步进、结束回落、暂停/reduced 行为、390 无溢出） |

不合格最常见的原因：整图当作成品直接交（带标签/底）、帧格大小不一、角色比例逐帧漂移、角色底边不在同一基线、动作帧之间跳跃、混入另一套 Q 版造型。

## 7. 接入登记（素材到位后由渲染层完成）

- 元数据登记：`{ frames, ratio }`，`ratio = 单帧宽 / 460`（裁切后自动计算，无需手工提供）。
- 播放规则：
  - 循环动作（float / dance / sleep）：`animation: bunnyIdleSlide … infinite` 风格的常驻类；
  - 单次动作（blink / happy / wave / shy / surprise / special / interact / drag 中单次段落）：`bunnyActionSlide … steps(N) 1 forwards` + `animationend` 回落 idle；
  - 关键帧名必须与 idle 不同（同名会被浏览器视为同一动画仅更新参数，已运行超时立即触发 animationend，本项目实测踩过）。
- 触发方式（已实现，2026-12-18）：点击=interact、双击=wave、拖拽中=drag、8–15s 随机 blink、30s 无操作 sleep（任何操作唤醒）；float/happy/dance/shy/surprise/special 由右键菜单「动作」手动演示，未接业务事件（不做假事件）。

## 8. 接入结果（2026-12-18 第二版）

75 张（5 角色 × 14 动作，另含 5 角色 idle 各 1 张）按 README 切片公式 `(i%4)*488, floor(i/4)*468` 裁 480×460、横向拼成条带（单帧宽 480、ratio 1.0435）后全部接入，`verify-bunny-frames` **46/46**（新增「思考 / 难过 / 兴奋」三项断言与菜单 15 项计数）。第一版 55 张的结论保留：4 张特效/张臂帧（鲸汐 special/interact、扇月 special、银月 float）包围盒中心偏差 13–45px 属正常，底边漂移 0、已目视确认。
- 已接入帧数：blink 3、float 8、happy 8、sleep 8、drag 4、wave 8、dance 16、shy 6、surprise 6、special 8、interact 16、thinking 8、sad 8、excited 8；循环动作 float / dance / sleep / idle / excited，其余单次播放回 idle。
- thinking / sad / excited 目前只有右键菜单手动演示，未接业务事件（不做假事件）；原 55 张按新包重切以保持同一批素材与基线一致。

## 9. 参考：已接入成品的实际参数

| 文件 | 来源 | 帧数 | 单帧 | ratio | 播放 |
| --- | --- | --- | --- | --- | --- |
| `moon-interact-sheet.png` | `Moon_16帧图集.png`（4×4 无标签透明） | 16 | 453×460 | 0.9848 | steps(16) 1.92 s 单次 |
| `whale-interact-sheet.png` | 补充图集 4×5 无标签透明 | 20 | 472×460 | 1.0261 | steps(20) 2.40 s 单次 |

裁切流程（脚本化，可复用）：透明间隙投影定位帧格 → 逐格取 alpha 包围盒 → 按立绘内容高度等比缩放 → 底边对齐立绘基线 → 横向拼接。新素材按 §2 规格生成后走同一流程即可，无需改渲染层。
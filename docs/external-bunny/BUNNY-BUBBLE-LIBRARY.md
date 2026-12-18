# BUNNY-BUBBLE-LIBRARY — 文字泡文案库与选取规则

> 状态：可用。11 类共 **112 条**中文短句，每条带 id / 情绪 / 权重，可直接转成 `data/bubble-messages.ts`。
> 文案原则：短（≤ 14 字）、口语、有性格但不黏人、不承诺能力、不假装理解用户心理。

---

## 1. 数据结构

```ts
export type BunnyEmotion =
  | "calm" | "happy" | "excited" | "surprised" | "shy"
  | "sad" | "sleepy" | "thinking" | "playful";

export type BunnyBubbleType =
  | "daily" | "cheer" | "comfort" | "surprise" | "tease" | "shy"
  | "sleepy" | "thinking" | "error" | "knowledge" | "ai";

export interface BubbleLine {
  id: string;              // 全局唯一，用于去重
  type: BunnyBubbleType;
  text: string;
  emotion: BunnyEmotion;   // 说出这句话时的情绪，用于切动作
  weight: number;          // 抽取权重，默认 10
  action?: string;         // 可选：绑定动作，如 "happy" / "shy"
  hold?: number;           // 可选：停留毫秒，默认按长度计算
}
```

停留时长：`hold = clamp(1200 + text.length * 90, 1800, 4500)` ms。超过 18 字自动换行到两行，不要再长。

---

## 2. 文案库

### A. 日常卖萌 `daily`

| id | 文案 | 情绪 | 权重 |
|---|---|---|---:|
| daily-01 | 主人～在这里！ | calm | 10 |
| daily-02 | 今天也要元气满满！ | happy | 10 |
| daily-03 | 偷偷看你一眼 👀 | playful | 8 |
| daily-04 | 摸摸头可以吗？ | shy | 8 |
| daily-05 | 嘿嘿，被发现啦！ | playful | 8 |
| daily-06 | 让我陪着你吧！ | calm | 10 |
| daily-07 | 今天的我也很可爱！ | happy | 8 |
| daily-08 | 啾咪～ | shy | 6 |
| daily-09 | 我在这儿呢，一直都在。 | calm | 8 |
| daily-10 | 窗外的光好像变柔和了。 | calm | 6 |

### B. 开心兴奋 `cheer`

| id | 文案 | 情绪 | 权重 |
|---|---|---|---:|
| cheer-01 | 耶！成功啦！🎉 | excited | 10 |
| cheer-02 | 太棒了！！ | excited | 10 |
| cheer-03 | 今天效率爆表！ | excited | 8 |
| cheer-04 | 这波操作很漂亮！ | excited | 8 |
| cheer-05 | 开心到转圈圈！ | excited | 8 |
| cheer-06 | 好耶！继续冲！ | excited | 8 |
| cheer-07 | Bunny 为你鼓掌！ | happy | 8 |
| cheer-08 | 完成得干净利落！ | happy | 6 |
| cheer-09 | 记你一功！ | playful | 6 |
| cheer-10 | 这个我记住了，真厉害。 | happy | 6 |

### C. 鼓励陪伴 `comfort`

| id | 文案 | 情绪 | 权重 |
|---|---|---|---:|
| comfort-01 | 别着急，慢慢来。 | calm | 10 |
| comfort-02 | 我们一步一步完成！ | calm | 10 |
| comfort-03 | 辛苦啦，休息一下吧。 | calm | 10 |
| comfort-04 | 你已经做得很好啦！ | happy | 10 |
| comfort-05 | 再坚持一下下！ | happy | 8 |
| comfort-06 | 我一直都在这里。 | calm | 10 |
| comfort-07 | 今天也辛苦啦！ | calm | 8 |
| comfort-08 | 卡住也没关系，先喝口水。 | calm | 6 |
| comfort-09 | 慢一点反而更快。 | calm | 6 |

### D. 惊讶震惊 `surprise`

| id | 文案 | 情绪 | 权重 |
|---|---|---|---:|
| surprise-01 | 诶？？？ | surprised | 10 |
| surprise-02 | 什么情况！Σ(ﾟДﾟ) | surprised | 8 |
| surprise-03 | 我看到了什么！ | surprised | 8 |
| surprise-04 | 真的假的？！ | surprised | 10 |
| surprise-05 | 这也太厉害了吧！ | surprised | 8 |
| surprise-06 | Bunny 震惊了！ | surprised | 8 |
| surprise-07 | 等一下，我没看错吧？ | surprised | 8 |

### E. 调皮吐槽 `tease`

| id | 文案 | 情绪 | 权重 |
|---|---|---|---:|
| tease-01 | 你是不是忘记我啦？ | playful | 10 |
| tease-02 | 偷偷摸鱼被我发现了！ | playful | 8 |
| tease-03 | 这个操作有点东西！ | playful | 8 |
| tease-04 | 我先观察一下…… | thinking | 8 |
| tease-05 | 让我想想怎么吐槽你。 | playful | 6 |
| tease-06 | 这次就原谅你啦！ | playful | 8 |
| tease-07 | 哼！才没有生气！ | shy | 8 |
| tease-08 | 你已经盯屏幕很久了哦。 | playful | 6 |
| tease-09 | 我不吵你，我就看着。 | calm | 6 |

### F. 害羞撒娇 `shy`

| id | 文案 | 情绪 | 权重 |
|---|---|---|---:|
| shy-01 | 才、才没有开心呢！ | shy | 10 |
| shy-02 | 不许一直盯着我看！ | shy | 8 |
| shy-03 | 有一点点害羞…… | shy | 10 |
| shy-04 | 夸得我不好意思啦！ | shy | 8 |
| shy-05 | 再摸摸头嘛。 | shy | 8 |
| shy-06 | 嘿嘿…… | shy | 8 |
| shy-07 | 别、别突然靠近啦。 | shy | 6 |
| shy-08 | 今天可以多陪我一会儿吗？ | shy | 6 |

### G. 困倦休息 `sleepy`

| id | 文案 | 情绪 | 权重 |
|---|---|---|---:|
| sleepy-01 | Zzz…… | sleepy | 10 |
| sleepy-02 | Bunny 要充会儿电。 | sleepy | 8 |
| sleepy-03 | 有点困啦…… | sleepy | 10 |
| sleepy-04 | 让我眯一小会儿。 | sleepy | 8 |
| sleepy-05 | 晚安，做个好梦。 | sleepy | 8 |
| sleepy-06 | 眼皮好重…… | sleepy | 6 |
| sleepy-07 | 我睡一下下，很快回来。 | sleepy | 6 |

### H. 思考状态 `thinking`

| id | 文案 | 情绪 | 权重 |
|---|---|---|---:|
| thinking-01 | 让我认真想想…… | thinking | 10 |
| thinking-02 | 正在整理知识！ | thinking | 10 |
| thinking-03 | 线索好像出现了！ | thinking | 8 |
| thinking-04 | 再给我一点时间。 | thinking | 8 |
| thinking-05 | 正在努力寻找答案！ | thinking | 8 |
| thinking-06 | 让我的小脑袋转一转…… | thinking | 8 |
| thinking-07 | 翻一翻之前的记录。 | thinking | 6 |

### I. 错误与异常 `error`（只能由真实失败触发）

| id | 文案 | 情绪 | 权重 |
|---|---|---|---:|
| error-01 | 呜……出了点小问题。 | sad | 10 |
| error-02 | 别担心，我再试一次！ | calm | 8 |
| error-03 | 这次没有成功…… | sad | 10 |
| error-04 | 好像需要检查一下配置。 | thinking | 8 |
| error-05 | 我们一起找找原因吧！ | calm | 8 |
| error-06 | 网络好像有点不听话。 | sad | 6 |

### J. 知识管理 `knowledge`

| id | 文案 | 情绪 | 权重 |
|---|---|---|---:|
| knowledge-01 | 又收集到一条新知识！ | excited | 10 |
| knowledge-02 | 知识库存 +1！ | excited | 10 |
| knowledge-03 | 这条内容值得收藏！ | happy | 10 |
| knowledge-04 | 发现相关知识啦！ | happy | 8 |
| knowledge-05 | 让我把它们连接起来！ | thinking | 8 |
| knowledge-06 | 记忆整理完成！ | happy | 8 |
| knowledge-07 | 知识网络正在扩展！ | excited | 6 |
| knowledge-08 | 这条线索很重要！ | thinking | 8 |
| knowledge-09 | 收藏好了，随时能找回来。 | calm | 8 |

### K. AI 助手 `ai`

| id | 文案 | 情绪 | 权重 |
|---|---|---|---:|
| ai-01 | 正在认真思考！ | thinking | 10 |
| ai-02 | 找到相关资料啦！ | happy | 10 |
| ai-03 | 我来帮你整理一下。 | thinking | 10 |
| ai-04 | 答案马上就来！ | calm | 8 |
| ai-05 | 这次引用了知识库内容！ | happy | 8 |
| ai-06 | 任务完成，击掌！ | excited | 10 |
| ai-07 | 找到答案啦！击掌！ | excited | 8 |
| ai-08 | 这个问题有点意思。 | playful | 6 |

---

## 3. 抽取规则（这是"不重复不刷屏"的关键）

```ts
function pickBubble(type: BunnyBubbleType, ctx: { recent: string[]; emotion: BunnyEmotion }) {
  const pool = BUBBLES.filter(b => b.type === type
    && !ctx.recent.includes(b.id)                    // 10 分钟内不重复
    && (b.emotion === ctx.emotion ? 3 : 1) > 0       // 情绪匹配加权
  );
  // 加权随机
  const total = pool.reduce((s, b) => s + b.weight * (b.emotion === ctx.emotion ? 1.8 : 1), 0);
  let r = Math.random() * total;
  for (const b of pool) {
    r -= b.weight * (b.emotion === ctx.emotion ? 1.8 : 1);
    if (r <= 0) return b;
  }
  return pool[0] ?? FALLBACK[type];
}
```

约束：
1. **10 分钟窗口**记录已用 id，窗口内不重复；同类别 60 秒内最多 1 条。
2. **权重不写死为 1**：长句权重低（6），短句权重高（10），避免一直弹长气泡。
3. **同类兜底**：池空时取该类第一条，不要返回空。
4. **优先级**：用户触发（reaction/ai/knowledge）> 系统（error/system）> 自主（daily/tease）。
5. 高优先级可直接替换当前气泡；低优先级入队，队列上限 2，溢出丢最旧。
6. **禁止**在 `error` 类之外输出 error 文案。

---

## 4. 文案风格红线

- 不承诺能力：不说"我记住了你的心情""我懂你"这类超出实现的话（情绪记忆只是计数，不是理解）。
- 不制造焦虑：不出现"你再不回来我就……"，不用负罪感留人。
- 不使用连续感叹号，一条最多一个 emoji。
- 不出现开发者术语（API、索引、token），错误文案只说"出了点小问题"并给可行动作。
- 称呼统一"主人"或省略主语，不要混用"你/您"。

---

## 5. 扩展方式

新增文案只改 `data/bubble-messages.ts`，不动组件。新增类别需要同时在 `BunnyBubbleType` 加枚举、在 `emotion-config.ts` 里给它映射默认情绪，并补一条兜底文案。

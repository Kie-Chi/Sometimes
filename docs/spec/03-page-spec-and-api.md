# 03 · Page Spec v2、组件目录与 API

## 1. Page Spec v2

Page Spec 是一份不可变、自包含的版面描述。客户端只依赖它和它所引用的资源来渲染当期页面。

```json
{
  "specVersion": "2.0",
  "edition": { "space": "public", "date": "2026-11-27", "no": 331, "revision": 1, "state": "published" },
  "almanac": {
    "weekday": 5,
    "lunar": { "yearGanzhi": "丙午", "zodiac": "马", "month": "十月", "day": "十九" },
    "jieqi": { "current": "小雪", "dayIndex": 6 },
    "sun": { "rise": "2026-11-27T07:12:00+08:00", "set": "2026-11-27T16:51:00+08:00", "place": "北京" }
  },
  "canvas": { "w": 900, "h": 1500 },
  "theme": {
    "preset": "paper",
    "paper": "#f3efe6",
    "ink": "#1b1b1b",
    "accent": "#c8402a",
    "muted": "#6b655c",
    "fonts": { "serif": "fonts/serif.woff2", "kai": "fonts/kai.woff2" }
  },
  "background": {
    "generator": "inkflow@1",
    "params": { "tint": "#3a4a5c", "density": 0.62, "flow": 30, "inkFrom": "困" }
  },
  "collected": {
    "headline": {
      "pieces": [
        { "text": "下班路上看见月亮", "src": "frg_A1" },
        { "text": "风很冷", "src": "frg_B7" },
        { "text": "但有人等我回家", "src": "frg_C3" }
      ]
    },
    "inks": [{ "char": "困", "count": 37, "strokes": "inks/56F0.json" }]
  },
  "layers": [
    { "id": "mark", "type": "mark", "box": [36, 36, 828, 36], "props": { "style": "rule" } },
    { "id": "date", "type": "date", "box": [36, 96, 430, 300], "props": { "style": "giant" } },
    { "id": "alm", "type": "almanac", "box": [800, 96, 64, 560], "props": { "direction": "v" } },
    {
      "id": "head",
      "type": "headline",
      "box": [560, 430, 220, 560],
      "props": { "direction": "v", "font": "kai", "size": "fit", "layout": "stack" }
    },
    {
      "id": "field",
      "type": "field",
      "box": [36, 430, 500, 760],
      "props": { "variant": "mixed", "mask": "blob", "irregularity": 0.45, "edge": "soft" },
      "data": "field/field.json"
    },
    { "id": "moon", "type": "custom", "box": [640, 1030, 160, 160], "src": "custom/moon.webp" },
    {
      "id": "yi",
      "type": "text",
      "box": [560, 1220, 300, 44],
      "props": { "text": "早一站下车", "role": "yi", "rotate": -3 }
    },
    {
      "id": "q",
      "type": "question",
      "box": [36, 1370, 828, 90],
      "props": { "text": "明天想听你说：今年最想撤回的一句话？" }
    }
  ],
  "excerpt": { "char": "困", "headline": "下班路上看见月亮" },
  "stats": { "fragments": 1284, "contributors": 611, "sites": 17 },
  "links": {
    "self": "https://cdn.example.cn/editions/2026-11-27/r1/spec.json",
    "png": { "story": "story.png", "og": "og.png", "readme": "readme.png" },
    "prev": "2026-11-26",
    "next": null
  }
}
```

字段规则：

- `box` 的格式为 `[x, y, w, h]`，单位是画布的逻辑像素。图层按数组顺序依次叠放。
- `size: "fit"` 只出现在编排阶段；组装 Spec 时由渲染器换算成实际字号写回，客户端不再计算。
- 所有相对路径都以 `links.self` 所在的目录为基准。
- `specVersion` 的次版本号只增加可选字段。客户端遇到未知的组件类型时跳过该图层；遇到更高的主版本号时改用 PNG。
- Spec 中**不包含**任何「AI 生成」标注字段。生成过程只记录在服务端的 `compositions` 和 `binding_runs` 中。

### 1.1 碎片场数据 `field.json`

```json
{
  "box": [500, 760],
  "seed": "a3f9…",
  "items": [
    {
      "k": "word",
      "t": "困",
      "x": 210,
      "y": 300,
      "size": 120,
      "rot": 0,
      "op": 0.9,
      "ink": "inks/56F0.json",
      "n": 38
    },
    {
      "k": "word",
      "t": "蘸水笔",
      "x": 80,
      "y": 520,
      "size": 22,
      "rot": 90,
      "op": 0.5,
      "font": "serif",
      "weight": 400,
      "src": ["frg_1xZ9"]
    },
    { "k": "glyph", "x": 330, "y": 140, "size": 34, "strokes": "strokes/frg_Hd3/0.json", "src": ["frg_Hd3"] },
    {
      "k": "micro",
      "d": "M12 40 C 80 10, 160 70, 240 30",
      "t": "下班路上看见月亮，忽然原谅了今天。",
      "src": ["frg_A1"]
    }
  ]
}
```

- 遮罩已经在服务端栅格化并参与排布，`field.json` 只记录结果坐标，客户端不需要知道遮罩形状。
- `word` 带有 `ink` 时表示有人手写过它，渲染为强调色的印刷字；`rot` 是旋转角度，`font`/`weight` 是该词实际使用的字体和字重。碎片数量较多的词只记录计数 `n`；每条碎片在页面上的位置写入 `placements` 表，供回执查询使用。
- `micro` 是沿路径排布的微缩文字，客户端用 SVG `<textPath>` 渲染。
- `dust` 是碎片场开启 `dust` 时的淡墨点：`p` 为扁平坐标 `[x, y, …]`，`src[i]` 是第 i 个点承载的碎片 id（空格分隔；超过 1500 个点时一个点承载多片）。每个点都可点开来源、可被「找到它」定位。

### 1.2 笔画格式 `strokes@1`

每个格子的逻辑尺寸为 256×256。每一笔是一个扁平的整数数组：第一个点用绝对值 `x, y, t, p` 表示，后续各点都是相对前一点的差值。`t` 是毫秒，`p` 是压力（0–255；设备不支持压力时取 128）。叠写文件 `inks/<码位>.json` 由多份经过归一化的笔画组成：`{ char, count, items: [strokes@1 …] }`。

## 2. 组件目录 v1

编排的自由度来自三层：**组件选择与摆放**（box 任意）、**每个组件的 style 和参数**、**所有图层共有的通用样式**。所有选项都写在 zod schema 里，`list_components()` 原样返回给编辑部。组件小样见 `mockups/page-anatomy.html` 第 ② 节。

### 2.1 通用样式（所有图层）

| prop      | 取值                                                                                        | 约束                                                                      |
| --------- | ------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------- |
| `size`    | token（`xs` 20 / `s` 28 / `m` 40 / `l` 64 / `xl` 120 / `giant` 320）、数字 20–360，或 `fit` | `fit`：渲染器从大往小试，取能放进 box 的最大字号；缩到 20 仍放不下时报 L4 |
| `font`    | `serif`（思源宋体）/ `kai`（霞鹜文楷）/ `sans`（系统黑体）                                  | —                                                                         |
| `color`   | `ink` / `accent` / `muted` / `paper`                                                        | 只能用主题色，不能写任意颜色                                              |
| `rotate`  | 角度                                                                                        | 文字类组件 ±8° 以内（L4）；图形不限                                       |
| `opacity` | 0.2–1                                                                                       | —                                                                         |
| `blend`   | `normal` / `multiply` / `screen`                                                            | 只对图形类组件生效                                                        |

### 2.2 主题与背景

- **主题（theme）**：两种方式任选其一。
  - **预设**：`preset: paper`（宣纸）/ `kraft`（牛皮）/ `celadon`（青瓷）/ `night`（夜），可以再微调 `accent` 的色相。预设清单以 `packages/spec/src/themes.ts` 为准，新增主题只加一项。
  - **编辑部生成**：只给 1–2 个基色（`base`，可选 `accent`），其余的 `paper`、`ink`、`muted` 由 culori 在 OKLCH 空间派生，并校验 `ink`/`paper` 与 `muted`/`paper` 的对比度不低于 4.5；不达标时沿明度方向自动修正，仍不达标则退回最接近的预设。
  - 无论哪种方式，Spec 里都写最终的 4 个颜色值，客户端不做派生。
- **背景（background）**：三种方式——「预设生成器 + 参数」、`recipe@1`（配方 DSL，由基础元素组合，见下）和 `custom`（受限 SVG，栅格化后下发）。编辑部写生成器代码和图像模型背景不在计划内。
- **预设库的来源**：编辑部生成的主题、背景参数和 custom 图形，效果好的经人工挑选后收进预设库，既当兜底，也当示例。
- **background.generator**（清单以 `packages/spec/src/backgrounds/` 注册表为准，下表是当前内容；`list_components` 的 `backgrounds` 给出每个生成器的用途和参数 schema。生成器 id 带版本号，已出版的画法不再改变，改画法要新增版本）：

| generator   | 效果                                 | 主要参数                       |
| ----------- | ------------------------------------ | ------------------------------ |
| `plain@1`   | 素纸加细纹                           | —                              |
| `inkflow@1` | 墨晕、流线、叠写淡墨层               | `tint, density, flow, inkFrom` |
| `ripple@1`  | 同心水纹，每圈对应一个小时的投稿热度 | `tint, center`                 |
| `grain@1`   | 纸纹加稿纸网格                       | `tint, grid`                   |
| `stars@1`   | 夜空，每颗星是一位作者               | `tint`                         |
| `recipe@1`  | 由基础元素组合的背景（配方 DSL）     | `layers`（见下）               |
| `custom`    | 编辑部绘制的图案，栅格化后下发       | `src`                          |

**配方 DSL `recipe@1`**：`{ "generator": "recipe@1", "params": { "layers": [ … ] } }`。按顺序叠画，先画纸色。

| 元素    | 效果                     | 参数（均可选，有默认值）                                  |
| ------- | ------------------------ | --------------------------------------------------------- |
| `wash`  | 线性渐变铺满画布         | `from, to`（颜色）、`angle`（度）、`opacity`              |
| `glow`  | 径向光晕                 | `color, at:[u,v], radius`（相对画布短边）、`opacity`      |
| `lines` | 平行直线                 | `color, angle, gap, width, opacity`                       |
| `flow`  | 噪声流线                 | `color, count, length, scale, angle, opacity`             |
| `rings` | 同心圆；可按小时热度加粗 | `color, at:[u,v], count, gap, byHours`（布尔）、`opacity` |
| `dots`  | 点阵或随机点             | `color, gap, radius, jitter`（0–1）、`opacity`            |
| `grid`  | 稿纸网格                 | `color, cell, margin, opacity`                            |
| `noise` | 纸纹颗粒                 | `amount`（0–1）                                           |

- **颜色**只能是主题色 token（`paper/ink/accent/muted`）或十六进制 `tint`；不能引用外部资源。
- **上限**：最多 8 个元素；`flow.count` ≤ 2000，`rings.count` ≤ 48，`opacity` ≤ 0.6（`wash` 除外）；参数越界时 schema 校验失败。
- **确定性**：随机性只来自期次种子（每个元素用 `fork(元素序号)` 派生子流），同一配方同一种子结果完全一致。

### 2.3 组件

| type       | 用途                                                      | style / 主要 props                                                                                                                                                   | 必需         |
| ---------- | --------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------ |
| `mark`     | 刊名标记                                                  | `style: rule \| corner \| seal \| spine`（书脊）                                                                                                                     | ✓            |
| `date`     | 日期（全页最大的字，L9）                                  | `style: giant \| stack \| vertical \| ring`（ring 为居中的 stack）；`numerals: arabic \| cn`（廿七）；`align: start \| end`；`lunar`（附农历）；交节当天自动附节气名 | ✓            |
| `almanac`  | 农历、干支、节气（可选）                                  | `direction: h \| v`；`fields: lunar \| ganzhi \| jieqi`，默认 `lunar, jieqi`；节气只在交节当天印出；`style`、`sun` 仍可写但不再画框、不印日出日落                    |              |
| `headline` | 集句                                                      | `layout: stack \| flow \| scatter`；`direction: h \| v`；`credit: count \| dots \| none`；`emphasis: none \| first \| last`                                          | 有句子时必需 |
| `field`    | **碎片场（含词云）**，见 2.4                              | `variant`、`mask`、`edge` 等                                                                                                                                         | ✓（1–3 个）  |
| `ink`      | 叠写                                                      | `char`；`layout: overlay \| grid`（overlay 为一份清晰主笔加至多 6 份虚化底影；grid 是原迹排成方阵，最多 9 格；旧页的 fan 按 overlay 画）；`caption: true \| false`   |              |
| `text`     | 编辑部短句（16 字以内）                                   | `role: yi \| ji \| note \| label`；`badge: circle \| square \| none`（只决定是否印出强调色的「宜」「忌」字，不画底块）；`direction`                                  |              |
| `stat`     | 数字                                                      | `which: fragments \| contributors \| sites \| glyphs`；`style: number \| tally`（正字计数）；`label`                                                                 |              |
| `hours`    | 24 小时投稿热度                                           | `style: bars \| ring \| line`；日出到日落的时段用强调色                                                                                                              |              |
| `shape`    | 圆、框、弧、点阵（线条仅为兼容旧页保留，L6 禁止用作分隔） | `kind: line \| circle \| rect \| arc \| dots`；`stroke`、`fill`（主题色）；`width`、`dash`、`gap`                                                                    |              |
| `custom`   | 编辑部绘制的装饰图形或背景                                | 提交受限 SVG（不能含文字和脚本，不超过 16 KB）；Spec 中的 `src` 是栅格化后的 WebP                                                                                    |              |
| `question` | 明日一问                                                  | `style: bar \| card \| vertical \| stamp \| foot`（都不画边框；foot 是页脚一行小字、不带标签）；`stats: true \| false`                                               | ✓            |

举报入口由组件外框提供，**不属于编排**，编辑部无法隐藏它。

### 2.4 碎片场 `field`（词云是它的一个变体）

一页可以有 1–3 个 field 图层，例如一个词云加一片散落的手写字。三个预设可以作为起点，所有参数都可以单独覆盖：

| variant   | 默认内容         | 默认参数                             | 适合               |
| --------- | ---------------- | ------------------------------------ | ------------------ |
| `cloud`   | 词               | 紧凑；字号按平方根映射；1/4 的词竖排 | 经典词云           |
| `mixed`   | 词、手写、微缩句 | 宽松；手写过的词标强调色             | 「每片都在」的主场 |
| `scatter` | 手写             | 随机散落，每个字倾斜 ±12°            | 手写字像星星或落叶 |

| 参数                                   | 取值                                                                                     | 说明                                                                                                                                                                                                                                                  |
| -------------------------------------- | ---------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `content`                              | `words`、`glyphs`、`micro` 的任意组合                                                    | 承载哪些碎片                                                                                                                                                                                                                                          |
| `mask`                                 | `rect`、`circle`、`ellipse`、`diamond`、`arch`；**`blob`**；**`glyph:<字>`**；**`path`** | 边界形状。`blob` 是由种子生成的不规则团块；`glyph:月` 把碎片排进一个字的字形；`path` 是编辑部画的轮廓（0–1 单位坐标，按 box 缩放，例如一只猫头）。形状清单见 `packages/spec/src/masks.ts`；`irregularity` 只对注册为可变形的形状（目前是 `blob`）有效 |
| `irregularity`                         | 0–1                                                                                      | 只对 `blob` 生效，越大越不规整                                                                                                                                                                                                                        |
| `edge`                                 | `hard` / `soft` / `ragged`                                                               | `hard`：所有碎片完全落在边界内；`soft`：靠近边界的碎片变淡；`ragged`：碎片可以探出边界一部分，边缘参差                                                                                                                                                |
| `packing`                              | `tight` / `loose`                                                                        | 碎片之间的间距                                                                                                                                                                                                                                        |
| `angles`                               | 角度列表，例如 `[0]`、`[0, 90]`、`[-30, 0, 30]`                                          | 每个词从中随机选一个；90° 按中文竖排处理                                                                                                                                                                                                              |
| `scale`                                | `linear` / `sqrt` / `log` / `pow`                                                        | 频次到字号的映射                                                                                                                                                                                                                                      |
| `sizeRange`                            | `[min, max]` 逻辑像素                                                                    | 不填时按 box 面积推算；下限不低于 14。每个碎片场最多保留约 40 个词，其余词只在为某位作者占位时出现（L8）                                                                                                                                              |
| `font`                                 | `serif` / `kai` / `sans` / `mixed`                                                       | `mixed` 按种子为每个词随机选一种                                                                                                                                                                                                                      |
| `weight`                               | `regular` / `bold` / `contrast`                                                          | `contrast`：前 3 个词最粗，其余最细                                                                                                                                                                                                                   |
| `palette`                              | `mono` / `accent-top` / `muted`                                                          | `mono`：透明度随频次变化；`accent-top`：前 3 个词用强调色                                                                                                                                                                                             |
| `inkMode`                              | `overlay` / `off`                                                                        | 有人手写过的词是否用叠写呈现                                                                                                                                                                                                                          |
| `density`、`flow`、`tilt`、`glyphSize` | 数值                                                                                     | 低频词保留比例、微缩句流线方向、手写倾斜、手写相对大小                                                                                                                                                                                                |
| `top`                                  | 3–60                                                                                     | 显示成字的高频词个数（另可多留一个冷词）                                                                                                                                                                                                              |
| `dust`                                 | `true` / `false`                                                                         | 只显示 `top` 个词（默认 20）和至多 6 个手写字，其余每片碎片画成一个淡墨点，越靠外越稀；用于让碎片场小而透气，同时满足 L8                                                                                                                              |

## 3. 编排工具 API（供编辑部 Agent 调用）

这些工具以函数调用的形式提供给模型，只在服务端内部使用，不对外开放。工具入参和出参都用 zod 定义（`packages/spec`），给模型的 JSON Schema 由 `z.toJSONSchema` 生成。

| 工具                           | 输入                                                                                                                                                               | 输出                                                                                                                                     |
| ------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------- |
| `get_brief()`                  | —                                                                                                                                                                  | 素材摘要：碎片数、热词前 30 及其叠写份数、冷词、句子主题、时段分布、站点数；集句；黄历；近 7 期的版面指纹和缩略图描述；版式守则          |
| `list_components()`            | —                                                                                                                                                                  | 组件目录、通用样式、主题、背景生成器（用途与参数）、各自的 props schema，以及 3 个预设示例                                               |
| `try_layout(doc, { preview })` | composition 文档（结构与 Spec 中的 `theme`、`background`、`layers` 相同；`box` 也可以用网格单位 `{ "grid": [c, r, w, h] }`）。`preview: true` 表示同时要一张预览图 | `{ ok, issues: [{rule, layer, detail}], metrics: {textBoxes, fitSizes, contrast, similarity, coverage}, previewsLeft, preview?: image }` |
| `submit()`                     | —                                                                                                                                                                  | 只有最近一次 `try_layout` 返回 `ok` 时才会成功                                                                                           |

- **轮数**：每期最多 4 次 `try_layout`，其中**最多 3 次**可以带 `preview: true`。用完后再要预览会返回 `PREVIEW_EXHAUSTED`，但 issues 照常返回。
- **预览图**：整页渲染的 JPEG，长边 1024 像素，叠加半透明的图层框和 id，便于模型把画面和 issues 对上。

**brief 的字段**（`get_brief()` 的输出）：

| 字段        | 内容                                                                         |
| ----------- | ---------------------------------------------------------------------------- |
| `edition`   | 日期、期号、种子                                                             |
| `almanac`   | 农历、干支、节气及第几日、日出日落                                           |
| `counts`    | 碎片数、作者数、站点数、手写字数，以及词、句、手写各自的数量                 |
| `hotWords`  | 热词前 30：`{ text, count, ink }`，`ink` 为手写份数（≥ 8 份时可做叠写）      |
| `rareWords` | 冷词（只出现一次、且编辑部可以注释的词），最多 5 个                          |
| `inks`      | 可做叠写的字：`{ char, copies, people }`                                     |
| `sentences` | 句子样本（最多 12 条，按种子抽取）和句子总数                                 |
| `hours`     | 24 小时投稿分布，以及最集中的时段                                            |
| `headline`  | 已选定的集句（2–4 段）或兜底整句                                             |
| `editor`    | 明日一问和短句（宜、忌、冷词注等）                                           |
| `recent`    | 近 7 期：`{ date, preset?, fingerprint, summary }`，`summary` 是一句版面描述 |
| `guide`     | 版式守则、必需组件、Lint 规则摘要、轮数和看图预算                            |

**集句步骤**（装订第 4 步，在编排回路之前）：

- 输入：当期全部句子 `{ id, contributor, text }`（去掉被撤稿的）。
- 模型输出：`{ pieces: [{ src, text }] }`，2–4 段。
- 程序校验：每段是 `src` 原句的连续子串（只允许去掉首尾标点）、来自不同作者、总长不超过 40 字；拼接后的整句过文本审核（S3）。
- 失败时重试 1 次；仍失败时按种子选一整句（≤ 40 字）作为集句。结果写入 brief 的 `headline`。

**模拟装订的产物**（M2 用 CLI 代替服务端，M3 改为对象存储）：`out/editions/<date>/` 下有 `brief.json`、`headline.json`、`rounds.jsonl`（每轮模型输入输出和 try_layout 结果）、`composition.json`（含来源 `agent` 或 `preset`）、`spec.json`、`story.png` 和 `fingerprint.json`；近 7 期的 `recent` 从这里读取。`simulate` 另在 `out/editions/report.json` 写出报告：编辑部通过数与比例、兜底次数、lint 通过数、L7 最高相似度与违规期次，以及每期的轮数、看图次数、每轮问题和成品图路径。

问题示例：

```json
{
  "ok": false,
  "issues": [
    { "rule": "L3", "layer": "head", "detail": "与 date 重叠 42×18" },
    { "rule": "L5", "layer": "yi", "detail": "对比度 3.1 < 4.5（落在 field 的深色区域）" },
    { "rule": "L8", "layer": "-", "detail": "手写的「冷」「月」「好」没有任何图层承载" }
  ],
  "previewsLeft": 2
}
```

## 4. HTTP API v1

基础路径：`https://api.example.cn/v1`。错误统一返回 `{ "error": { "code", "message" } }`。写接口需要携带 `X-Site-Key` 和 `X-Device-Id` 两个请求头。

### 4.1 读取

| 方法 | 路径                                              | 说明                                                                                                                                                               |
| ---- | ------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| GET  | `/spaces/public/today`                            | 返回 `{ date, first, state, sun, nextTransitionAt, latestPublished: {date, spec}, acceptingFor }`；`first` 是第一期的日期（挂历从这一天翻起），还没有出版时为 null |
| GET  | `/spaces/public/live?date=`                       | 活页快照：`{ question, closesAt, counts, hotWords, recentGlyphs }`；日落后可传明天的日期                                                                           |
| GET  | `/spaces/public/editions/{date}`                  | 302 跳转到当前修订版的 spec.json                                                                                                                                   |
| GET  | `/spaces/public/editions?month=2026-11`           | 往期列表：`[{ date, no, source, revision, spec, thumb, flip }]`；`flip` 是站点挂历翻页用的 JPEG（长边 1000），休刊页的 `thumb` 和 `flip` 为 null                   |
| GET  | `/spaces/public/today.png?size=story\|og\|readme` | 302 跳转到今天这一页的图（M3 只实现 story）：已出版时是成品页；活页和装订中是最近一张活页图；日出前、休刊或还没有活页图时，退回最新一期成品页                      |
| GET  | `/today.png`、`/{date}.png`（站点根路径）         | 短地址。`/today.png` 同上；`/{date}.png` 跳到这一天的成品页（今天未出版时为活页图），休刊、未出版或格式不对返回 404。往期缓存 1 天，今天缓存 5 分钟                |
| GET  | `/fragments/{id}/source`                          | 已出版页面上碎片的来源：`{ at, site }`，站点未同意时 `site` 为 null（FR-RC-2）                                                                                     |

### 4.2 投稿

`POST /fragments`，请求体为以下三种之一：

```json
{ "type": "word", "text": "蘸水笔" }
{ "type": "sentence", "text": "下班路上看见月亮，忽然原谅了今天。" }
{ "type": "handwriting", "cells": [ { "v": 1, "w": 256, "h": 256, "durationMs": 2100, "strokes": [[…]] } ] }
```

三种请求体都可以加 `"for": "next"`，表示在日历上翻到明天后投稿（BR-3a），碎片归入下一期；不加时按 BR-3 归期。

成功时返回 `202 { receiptId, edition, status: "pending_review" }`。

| HTTP 状态 | code             | 场景                                  |
| --------- | ---------------- | ------------------------------------- |
| 400       | `INVALID_INPUT`  | 投稿内容不符合约束                    |
| 403       | `SITE_FORBIDDEN` | site key 无效，或 Origin 不在白名单内 |
| 409       | `QUOTA_EXCEEDED` | 超出本期配额                          |
| 422       | `REJECTED`       | 被本地规则直接拒收，不说明原因        |
| 429       | `RATE_LIMITED`   | 触发限流，响应附带 `Retry-After`      |

`DELETE /fragments/{id}`：删除尚未封存的碎片，需要携带同一个设备 ID。

### 4.3 回执与找到你

`GET /receipts?ids=rcpt_a,rcpt_b`：

```json
[
  {
    "id": "rcpt_a",
    "edition": "2026-11-27",
    "status": "on_page",
    "placement": { "layer": "field", "bbox": [80, 520, 22, 66] }
  },
  { "id": "rcpt_b", "edition": "2026-11-27", "status": "accepted" }
]
```

`status` 的取值为 `pending_review | accepted | on_page | rejected`。客户端拿到 `placement` 后，可以调用 `<sometimes-page>.locate(placement)` 来放大并高亮对应位置。

### 4.4 举报

`POST /reports`，请求体为 `{ edition, layer?, fragmentId?, reason }`，`reason` 不超过 200 字。和投稿一样需要 `X-Site-Key`、`X-Device-Id` 并受限流约束，返回 `202 { reportId }`。待处理列表和关闭由运营 CLI 完成（`pnpm --filter @sometimes/server ops reports`）。

## 5. 嵌入代码

```html
<script type="module" src="https://cdn.example.cn/elements/v1/sometimes.js"></script>
<sometimes-page site-key="pk_xxx" size="standard" theme="auto"></sometimes-page>
<sometimes-submit site-key="pk_xxx"></sometimes-submit>

<img src="https://api.example.cn/v1/spaces/public/today.png?size=readme" alt="有时 · 今天这一页" width="480">
```

| 属性     | 取值                                                                        | 默认值     |
| -------- | --------------------------------------------------------------------------- | ---------- |
| `size`   | `compact`（约 260px，摘录卡）/ `standard`（约 360–480px，编排缩放）/ `full` | `standard` |
| `theme`  | `auto / light / dark`（只影响外框和摘录卡；编排页本身使用当天的配色）       | `auto`     |
| `date`   | `YYYY-MM-DD`                                                                | 当天       |
| `submit` | `on / off`                                                                  | `off`      |
| `nav`    | `on / off`：是否显示可前后翻的日历（FR-AR-2）；服务端自带的站点页为 `on`    | `off`      |

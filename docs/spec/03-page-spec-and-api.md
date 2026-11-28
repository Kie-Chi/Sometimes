# 03 · Page Spec v2、组件目录与 API

## 1. Page Spec v2

Page Spec 是一份不可变、自包含的版面描述。客户端只依赖它和它所引用的资源来渲染当期页面。

```json
{
  "specVersion": "2.0",
  "edition": {
    "space": "public",
    "date": "2026-11-27",
    "no": 331,
    "revision": 1,
    "state": "published"
  },
  "almanac": {
    "weekday": 5,
    "lunar": {
      "yearGanzhi": "丙午",
      "zodiac": "马",
      "month": "十月",
      "day": "十九"
    },
    "jieqi": { "current": "小雪", "dayIndex": 6 },
    "sun": {
      "rise": "2026-11-27T07:12:00+08:00",
      "set": "2026-11-27T16:51:00+08:00",
      "place": "北京"
    }
  },
  "canvas": { "w": 900, "h": 1500 },
  "theme": {
    "preset": "paper",
    "paper": "#f3efe6",
    "ink": "#1b1b1b",
    "accent": "#c8402a",
    "muted": "#6b655c"
  },
  "fonts": {
    "songti@1": "fonts/songti-1.woff2",
    "xiaowei@1": "fonts/xiaowei-1.woff2"
  },
  "background": {
    "generator": "inkflow@1",
    "params": {
      "tint": "#3a4a5c",
      "density": 0.62,
      "flow": 30,
      "inkFrom": "困"
    }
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
    {
      "id": "mark",
      "type": "mark",
      "box": [72, 56, 400, 30],
      "props": { "style": "corner" }
    },
    {
      "id": "date",
      "type": "date",
      "box": [520, 110, 308, 340],
      "props": {
        "style": "numeral@1",
        "font": "xiaowei@1",
        "params": { "info": "below" },
        "align": "end"
      }
    },
    {
      "id": "head",
      "type": "headline",
      "box": [72, 150, 340, 260],
      "props": {
        "font": "songti@1",
        "size": 36,
        "layout": "stack",
        "credit": "count"
      }
    },
    {
      "id": "field",
      "type": "field",
      "box": [72, 660, 520, 540],
      "props": { "arrangement": "circle@1", "params": { "top": 9 } },
      "data": "field/field.json"
    },
    {
      "id": "q",
      "type": "question",
      "box": [72, 1384, 756, 44],
      "props": {
        "text": "明天想听你说：今年最想撤回的一句话？",
        "size": 22,
        "style": "foot"
      }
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
- `fonts` 列出本期用到的每种字体（键是字体注册表 id，见 2.1），值是按本页实际用字切出的 woff2 子集。舞台和读者端用同一份子集画，所以两边字形一致。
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
      "op": 0.9,
      "ink": { "char": "困", "count": 37 },
      "n": 38
    },
    {
      "k": "word",
      "t": "蘸水笔",
      "x": 80,
      "y": 520,
      "size": 22,
      "op": 0.5,
      "font": "songti@1",
      "weight": 400,
      "src": ["frg_1xZ9"]
    },
    {
      "k": "dust",
      "p": [212, 340, 236, 361],
      "src": ["frg_9Qa frg_9Qb", "frg_K2"],
      "r": 3
    }
  ]
}
```

- 遮罩已经在服务端栅格化并参与排布，`field.json` 只记录结果坐标，客户端不需要知道遮罩形状。
- `word` 带有 `ink` 时表示它是头部词，同时用手写呈现（见 2.4 的 `ink`）；`font`/`weight` 是该词实际使用的字体和字重。碎片数量较多的词只记录计数 `n`；每条碎片在页面上的位置写入 `placements` 表，供回执查询使用。
- `dust` 是每位投稿人一个点：`p` 为扁平坐标 `[x, y, …]`，`src[i]` 是第 i 个点承载的碎片 id（空格分隔；超过 1500 个点时一个点承载多片）。带 `r` 时这些点描出排法的形状（圆、拱、字中字），画得更大更深。每个点都可点开来源、可被「找到它」定位。
- `axis` 是时间轴排法的横轴与刻度。

### 1.2 笔画格式 `strokes@1`

每个格子的逻辑尺寸为 256×256。每一笔是一个扁平的整数数组：第一个点用绝对值 `x, y, t, p` 表示，后续各点都是相对前一点的差值。`t` 是毫秒，`p` 是压力（0–255；设备不支持压力时取 128）。叠写文件 `inks/<码位>.json` 由多份经过归一化的笔画组成：`{ char, count, items: [strokes@1 …] }`。

## 2. 组件目录 v1

编排的自由度来自三层：**组件选择与摆放**（box 任意）、**每个组件的 style 和参数**、**所有图层共有的通用样式**。所有选项都写在 zod schema 里，`list_components()` 原样返回给编辑部。组件小样见 `mockups/page-anatomy.html` 第 ② 节。

### 2.1 通用样式（所有图层）

| prop      | 取值                                                                                                                        | 约束                                                                                     |
| --------- | --------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| `size`    | token（`xs` 20 / `s` 28 / `m` 40 / `l` 64 / `xl` 120 / `giant` 320）、数字 20–360，或 `fit`                                 | `fit`：渲染器从大往小试，取能放进 box 的最大字号；缩到 20 仍放不下时报 L4                |
| `font`    | 字体注册表 id：`songti@1`（宋体）/ `hei@1`（黑体）/ `kai@1`（霞鹜文楷）/ `xiaowei@1`（站酷小薇）/ `bodoni@1`（Bodoni Moda） | 每页最多两种（L17）；`xiaowei@1` 只用于 40px 以上的日数，`bodoni@1` 只用于阿拉伯数字日数 |
| `color`   | `ink` / `accent` / `muted` / `paper`                                                                                        | 只能用主题色，不能写任意颜色                                                             |
| `rotate`  | 角度                                                                                                                        | 文字类组件 ±8° 以内（L4）；图形不限                                                      |
| `opacity` | 0.2–1                                                                                                                       | —                                                                                        |
| `blend`   | `normal` / `multiply` / `screen`                                                                                            | 只对图形类组件生效                                                                       |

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

| type       | 用途                         | style / 主要 props                                                                                                      | 必需         |
| ---------- | ---------------------------- | ----------------------------------------------------------------------------------------------------------------------- | ------------ |
| `mark`     | 刊名标记（刊头，不算元素）   | `style: rule \| corner`                                                                                                 | ✓            |
| `date`     | 日期（全页最醒目，L9）       | `style`：日期样式注册表 id，见 2.5；`params` 按样式填；`align: start \| end`；`lunar`；`font`                           | ✓            |
| `almanac`  | 农历、干支、节气（可选）     | `direction: h \| v`；`fields: lunar \| ganzhi \| jieqi`，默认 `lunar, jieqi`；节气只在交节当天印出                      | —            |
| `headline` | 集句                         | `layout: stack \| flow`；`direction: h \| v`；`credit: count \| hours \| none`（hours：今日投稿人数加 24 小时投稿细柱） | 有句子时必需 |
| `field`    | **碎片场（含词云）**，见 2.4 | `arrangement`、`params`、`font`、`ink`、`accent`                                                                        | ✓            |
| `ink`      | 叠写                         | `char`；`layout: overlay \| grid`（overlay 为一份清晰的手写；grid 是原迹排成方阵，最多 9 格）；`caption`                | —            |
| `text`     | 编辑部短句（16 字以内）      | `role: yi \| ji \| note \| label`；`direction`                                                                          | —            |
| `shape`    | 圆、框、弧、点阵             | `kind: circle \| rect \| arc \| dots`；`stroke`、`fill`（主题色）；`width`、`gap`                                       | —            |
| `custom`   | 编辑部绘制的装饰图形或背景   | 提交受限 SVG（不能含文字和脚本，不超过 16 KB）；Spec 中的 `src` 是栅格化后的 WebP                                       | —            |
| `question` | 明日一问                     | `style: foot \| vertical`（foot 是页脚一行小字、不带标签）                                                              | ✓            |

举报入口由组件外框提供，**不属于编排**，编辑部无法隐藏它。

### 2.4 碎片场 `field`

每页一个碎片场。`arrangement` 从排法注册表（`packages/spec/src/arrangements.ts` 的 `ARRANGEMENTS`，画法在 `packages/field/src/arrangements.ts`）选一种。所有排法都让每位投稿人有一个点（最多 1500 个点，多出的碎片合进点里），只有前 `top` 个词写成字（不超过 40，L19），所以 30、300、3000 片时都每片有位置（L8）。

| arrangement  | 样子                                       | 适合                             | 形状类 | params                          |
| ------------ | ------------------------------------------ | -------------------------------- | ------ | ------------------------------- |
| `cloud@1`    | 词团，字号按频次                           | 默认                             | —      | `top`（≤ 40）                   |
| `grid@1`     | 词整齐排成几列                             | 词比较平均                       | —      | `top`（≤ 24）、`cols`（2–6）    |
| `timeline@1` | 一条 24 小时横轴，词落在它最常被写的钟点上 | 投稿集中在某几个小时             | —      | `top`（≤ 30）                   |
| `circle@1`   | 点阵描出一个大圆，词在圆内                 | 「日期·字场」方向                | ✓      | `top`（≤ 20）                   |
| `arch@1`     | 点阵描出一道拱                             | 同上                             | ✓      | `top`（≤ 20）                   |
| `glyph@1`    | 点阵描出一个字，默认今天的日数             | 同上；特别的日子写头部词的一个字 | ✓      | `top`（≤ 12）、`char`（一个字） |

| prop     | 取值            | 说明                                                                          |
| -------- | --------------- | ----------------------------------------------------------------------------- |
| `font`   | 字体 id         | 词的字体，默认宋体                                                            |
| `ink`    | 0–3，默认 1     | 头部词里有手写的，前几个用最典型的一份手写印出来；0 不用手写                  |
| `accent` | 布尔，默认 true | 第一个词用强调色。日期样式自带强调色时设 false，保证全页只有一处强调色（L16） |

- 形状类排法的 box 宽至少为画布的 55%（L18）。
- 遮罩在服务端栅格化并参与排布，客户端只拿到 `field.json` 里的坐标。
- 排法 id 带版本号，出版后冻结，规则同背景：`packages/field/src/golden.json` 记录布局哈希。

### 2.5 日期样式

`date.style` 从日期样式注册表（`packages/spec/src/date-styles.ts` 的 `DATE_STYLES`，画法在 `packages/stage/src/date-styles.ts`）选一种，默认 `numeral@1`。`hero` 是它靠什么成为最醒目的元素：figure 靠字号（L9：日数至少 160px，且是其他文字的 1.6 倍以上），area 靠面积（至少占画布 10%）。

| style         | 样子                                                                                 | hero   | params                                                                     |
| ------------- | ------------------------------------------------------------------------------------ | ------ | -------------------------------------------------------------------------- |
| `numeral@1`   | 大号阿拉伯日数，旁边或下面印月份、星期；flank 时居中，上下小签、左右竖排农历和干支年 | figure | `weight: light \| regular \| bold`；`info: side \| below \| none \| flank` |
| `vertical@1`  | 汉字竖排「廿七日」                                                                   | figure | —                                                                          |
| `words@1`     | 当天的词填满日数的字形                                                               | area   | `info`（布尔）                                                             |
| `dots@1`      | 每位投稿人一个点，点出日数                                                           | area   | `info`（布尔）                                                             |
| `month@1`     | 整月月历，今天画强调色圆圈                                                           | area   | `weekStart`                                                                |
| `postmark@1`  | 邮戳，圈内印日期                                                                     | area   | —                                                                          |
| `masthead@1`  | 横贯顶部的报头行「11 · 27」                                                          | figure | `weight`                                                                   |
| `yicut@1`     | 居中大数被一行「宜 …」横切，切口镂空，宜字用强调色                                   | figure | `line`（必填，编辑写的宜，≤16 字）；`weight`                               |
| `monthname@1` | 括号英文月名压在两位大数上，星期、农历在另一侧                                       | figure | `weight`                                                                   |

日数的字形由 `font` 决定（字体注册表的 day 角色：宋体、黑体、楷体、小薇、Bodoni）。样式 id 带版本号，出版后冻结：`packages/stage/src/date-golden.json` 记录画法哈希。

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

| 字段        | 内容                                                                                                                                                                                                                                                                                                  |
| ----------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `edition`   | 日期、期号、种子                                                                                                                                                                                                                                                                                      |
| `almanac`   | 农历、干支、节气及第几日、日出日落                                                                                                                                                                                                                                                                    |
| `counts`    | 碎片数、作者数、站点数、手写字数，以及词、句、手写各自的数量                                                                                                                                                                                                                                          |
| `hotWords`  | 热词前 30：`{ text, count, ink }`，`ink` 为手写份数（≥ 8 份时可做叠写）                                                                                                                                                                                                                               |
| `rareWords` | 冷词（只出现一次、且编辑部可以注释的词），最多 5 个                                                                                                                                                                                                                                                   |
| `inks`      | 可做叠写的字：`{ char, copies, people }`                                                                                                                                                                                                                                                              |
| `sentences` | 句子样本（最多 12 条，按种子抽取）和句子总数                                                                                                                                                                                                                                                          |
| `hours`     | 24 小时投稿分布，以及最集中的时段                                                                                                                                                                                                                                                                     |
| `headline`  | 已选定的集句（2–4 段）或兜底整句                                                                                                                                                                                                                                                                      |
| `editor`    | 明日一问和短句（宜、忌、冷词注等）                                                                                                                                                                                                                                                                    |
| `recent`    | 近 7 期：`{ date, preset?, hero?, dateStyle?, arrangement?, theme?, background?, fonts?, fingerprint, summary }`，`hero` 是日期以外的主角（`headline`/`ink`/`field`，都没有时为 `date`），`summary` 是一句版面描述                                                                                    |
| `signals`   | 当天的信号，守则据此选方向：`words`（不同词数）、`headShare`（头部词占比）、`peakShare`（最忙三小时的投稿占比）、`jieqi`（节气首日）、`firstOfMonth`、`newMoon`（农历初一）、`recentHeroes`、`recentDateStyles`、`recentArrangements`、`recentThemes`、`recentBackgrounds`、`recentFonts`（新的在前） |
| `guide`     | 版式守则（layout skill 正文）、必需组件、Lint 规则摘要、轮数和看图预算                                                                                                                                                                                                                                |

**集句步骤**（装订第 4 步，在编排回路之前）：

- 输入：当期全部句子 `{ id, contributor, text }`（去掉被撤稿的）。
- 模型输出：`{ pieces: [{ src, text }] }`，2–4 段。
- 程序校验：每段是 `src` 原句的连续子串（只允许去掉首尾标点）、来自不同作者、总长不超过 40 字；拼接后的整句过文本审核（S3）。
- 失败时重试 1 次；仍失败时按种子选一整句（≤ 40 字）作为集句。结果写入 brief 的 `headline`。

**模拟装订的产物**（M2 用 CLI 代替服务端，M3 改为对象存储）：`out/editions/<date>/` 下有 `brief.json`、`headline.json`、`rounds.jsonl`（每轮模型输入输出和 try_layout 结果）、`composition.json`（含来源 `agent` 或 `preset`）、`spec.json`、`story.png` 和 `fingerprint.json`；近 7 期的 `recent` 从这里读取。`simulate` 另在 `out/editions/report.json` 写出报告：编辑部通过数与比例、兜底次数、lint 通过数、L7 最高相似度与违规期次，每期的轮数、看图次数、每轮问题、成品图路径和用到的主角、日期样式、排法、主题、背景、字体（`used`），以及这六项的分布（`variety`：各取值次数、与上一期相同的期数、最长连用期数）。

**骨架规则 L12–L21**（阈值在 `packages/lint/src/index.ts` 的 `SKELETON`，守则用占位符引用）：

| 规则 | 检查                                                           |
| ---- | -------------------------------------------------------------- |
| L12  | 元素不超过 5 个（mark 不算）                                   |
| L13  | 日期、集句、碎片场两两相隔至少画布宽的 10%（碎片场按核心区算） |
| L14  | 四边边距至少画布宽的 8%（mark 除外）                           |
| L15  | 字号最多 3 级，相邻两级至少差 1.6 倍                           |
| L16  | 强调色只出现在一个图层                                         |
| L17  | 字体不超过 2 种                                                |
| L18  | 形状类排法的 box 宽至少为画布的 55%                            |
| L19  | 碎片场写成字的词不超过 40 个                                   |
| L20  | 除日期、mark、碎片场外，全页只出现 1 个数字                    |
| L21  | 排法与最近一期不同                                             |

问题示例：

```json
{
  "ok": false,
  "issues": [
    { "rule": "L3", "layer": "head", "detail": "与 date 重叠 42×18" },
    {
      "rule": "L5",
      "layer": "yi",
      "detail": "对比度 3.1 < 4.5（落在 field 的深色区域）"
    },
    {
      "rule": "L8",
      "layer": "-",
      "detail": "手写的「冷」「月」「好」没有任何图层承载"
    }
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
<script
  type="module"
  src="https://cdn.example.cn/elements/v1/sometimes.js"
></script>
<sometimes-page site-key="pk_xxx" size="standard" theme="auto"></sometimes-page>
<sometimes-submit site-key="pk_xxx"></sometimes-submit>

<img
  src="https://api.example.cn/v1/spaces/public/today.png?size=readme"
  alt="有时 · 今天这一页"
  width="480"
/>
```

| 属性     | 取值                                                                        | 默认值     |
| -------- | --------------------------------------------------------------------------- | ---------- |
| `size`   | `compact`（约 260px，摘录卡）/ `standard`（约 360–480px，编排缩放）/ `full` | `standard` |
| `theme`  | `auto / light / dark`（只影响外框和摘录卡；编排页本身使用当天的配色）       | `auto`     |
| `date`   | `YYYY-MM-DD`                                                                | 当天       |
| `submit` | `on / off`                                                                  | `off`      |
| `nav`    | `on / off`：是否显示可前后翻的日历（FR-AR-2）；服务端自带的站点页为 `on`    | `off`      |

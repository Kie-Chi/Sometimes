# 02 · 架构与模块

## 1. 总览

```
┌─────────────────────── Clients（嵌入在任意站点）───────────────────────┐
│ <sometimes-page>  舞台渲染器：按 Page Spec 把图层画到 900×1500 舞台并等比缩放 │
│ <sometimes-submit> 词 / 句 / 稿纸格手写          <img src=today.png> 兜底   │
└──────────▲──────────────────────▲───────────────────────────┬──────────┘
           │ 不可变 Spec 与资源     │ /today /live /receipts      │ POST /fragments
┌──────────┴─────────┐  ┌─────────┴───────────────────────────▼──────────┐
│ CDN + 对象存储      │◀─│ API（Hono）：read · intake · receipts · ops      │
└────────────────────┘  └─────────┬───────────────────────────▲──────────┘
                                  ▼                           │
┌──────────────────────────────── Worker（pg-boss）────────────────────────────────┐
│ scheduler ─ moderation ─ binding:                                                  │
│   统计 → 叠写素材 → 集句 → 【编排回路：编辑部 Agent ⇄ 布局工具（排布引擎·渲染·校验）】 │
│   → 组装 Spec → 渲染 PNG → 出版                                                    │
└────────────────────────────────┬─────────────────────────────────────────────────┘
                                 ▼
                     PostgreSQL（业务数据 + 队列 + 限流）
外部服务：云内容安全（文本 / 图片 / 单字 OCR）· 大模型 API（OpenAI 兼容，需支持函数调用）
```

设计原则：

- 读取链路是静态的：已出版的内容都是不可变文件，经 CDN 分发。
- 第一期只有一个代码库、两个进程（api 和 worker），不引入 Redis。
- **编排、校验和 PNG 渲染使用同一个渲染器**：Playwright 打开真实的 `<sometimes-page>`。因此编辑部在预览中看到的、校验工具测量的，和读者最终看到的完全一致。

## 2. 仓库结构

```
sometimes/
├─ packages/
│  ├─ spec/         # Page Spec v2、组件 props、编排工具 I/O 的 zod schema、装订数据 Dataset；主题、背景、形状、字体、日期样式、排法注册表（前后端共享）
│  ├─ almanac/      # tyme4ts + suncalc 封装
│  ├─ strokes/      # 笔画编解码、perfect-freehand 轮廓、叠写归一化
│  ├─ field/        # 碎片场排布引擎（纯函数，输入素材+排法+种子 → 位置），各排法的布局函数
│  ├─ backgrounds/  # 主题派生（culori OKLCH）、各背景生成器的画法与画法冻结测试
│  ├─ stage/        # 舞台渲染：组件注册表、日期样式画法、字体加载、图层渲染、缩放、找到你
│  └─ elements/     # Lit 组件：<sometimes-page>、<sometimes-submit>（嵌入包 sometimes.js）；站点页挂历 <sometimes-calendar>（calendar.js）
│  （另有 seed、lint、sanitize、brief、composer 等共享包；presets 负责加载 skill 与预设模板；fixtures 只生成演示与测试数据，正式代码不依赖它）
├─ apps/binder/     # 装订：bindEdition、假编辑部、pi 中转（M2 CLI，M3 由 worker 复用）；stage/ 是舞台页，预先构建到 stage/dist
├─ apps/playground/ # 演示与 e2e：组件目录、预设预览
├─ apps/server/     # Hono API + worker；ops、sim 两个 CLI
├─ skills/layout-editor/    # 编辑部的版式守则 SKILL.md 与示例版面 presets/*.json（内容，不含代码）
├─ skills/sometimes-contrib/ # 给编码 agent 的说明：怎样新增背景、主题、形状、预设和修改守则（应用不加载）
└─ docs/
```

## 3. 服务端模块

| 模块         | 职责                                                                                  | 依赖                                     |
| ------------ | ------------------------------------------------------------------------------------- | ---------------------------------------- |
| `http`       | 路由、CORS、site key 和 Origin 校验                                                   | hono, zod                                |
| `ratelimit`  | 按设备、IP、站点限流，并执行每期配额                                                  | rate-limiter-flexible                    |
| `intake`     | 校验和归一化投稿，按 BR-3 判定归属哪一期，写入碎片                                    | @sometimes/spec                          |
| `moderation` | 本地敏感词过滤 + 云文本审核；手写逐格栅格化后做单字 OCR 和图像审核                    | mint-filter, 云内容安全, @napi-rs/canvas |
| `scheduler`  | 计算日出日落，注册开张、封存和硬截止任务                                              | pg-boss, @sometimes/almanac              |
| `live`       | 生成活页快照，缓存 30 秒                                                              | —                                        |
| `tally`      | 统计词频（含单站权重上限）、冷词、时段分布；从句子中抽取关键词                        | @node-rs/jieba                           |
| `inks`       | 按 OCR 字标签分组手写、归一化并抽样，生成叠写素材                                     | @sometimes/strokes                       |
| `headline`   | 调用模型生成集句，再用程序校验原文子串和投稿者是否不同                                | openai, zod                              |
| `composer`   | **编辑部 Agent**：用函数调用驱动编排回路（见第 5 节）                                 | openai                                   |
| `field`      | 按图层的 box 和排法（字场、网格、时间轴、圆、拱、字中字）排布碎片场，每位投稿人一个点 | @sometimes/field                         |
| `renderer`   | Playwright 渲染预览和 PNG，并把真实包围盒回传给校验模块                               | playwright, sharp                        |
| `lint`       | 执行 L1–L21 校验（L12–L21 是骨架规则），计算版面指纹                                  | —                                        |
| `sanitize`   | 按白名单净化 custom SVG，栅格化为 WebP，并做 OCR 和图像审核                           | dompurify, jsdom, @resvg/resvg-js        |
| `publisher`  | 上传不可变产物，更新 today 指针，刷新 CDN，写入碎片位置                               | @aws-sdk/client-s3                       |
| `receipts`   | 查询回执状态和碎片位置                                                                | —                                        |
| `ops`        | 管理 site key、撤稿（重新排布并生成新修订版）、处理举报（第一期可以先用 CLI）         | —                                        |

M3 的落地情况：云审核、OCR、对象存储都先实现为接口 + 本地实现（Q6 未定）。本地敏感词用 mint-filter；云审核接口默认放行；手写 OCR 默认返回空，按「无名墨迹」处理（BR-5）；存储是本地目录，由 Hono 以 `/cdn/*` 提供并带 `immutable` 缓存头。`tally` 暂未做句子关键词抽取。

## 4. 数据模型（示意）

```
editions    (date PK, no, state enum(pending,live,binding,published), sunrise_at, sunset_at,
             hard_deadline_at, revision, seed, question_text, spec_path,
             composition_source enum(agent,preset,closed), published_at)
sites       (id, key_public, name, allowed_origins[], show_name, status)
fragments   (id, edition_date, type enum(word,sentence,handwriting),
             text,                  -- 词/句；手写为各格 OCR 字拼接
             cells jsonb,           -- 手写：[{strokes, durationMs, ocrChar, confidence}]，ocrChar 为空即无名墨迹
             device_id, site_id, moderation enum(pending,pass,reject), received_at, deleted_at)
placements  (edition_date, revision, fragment_id, layer_id, bbox int4[4])  -- 找到你；bbox 为 [x, y, w, h]
compositions(edition_date, revision, doc jsonb, lint jsonb, fingerprint, chosen bool)
binding_runs(edition_date, step, status, input jsonb, output jsonb, model, tokens, at)
reports     (id, edition_date, layer, fragment_id, reason, device_id, status enum(open,closed), at)
ops_actions (kind, target jsonb, note, at)   -- site key 发放/吊销、撤稿、举报处理
rate_limits                                  -- rate-limiter-flexible 的 Drizzle 存储
```

## 5. 装订流程与编排回路

| #   | 步骤           | 产出                                                                                                 | 失败时的处理                             |
| --- | -------------- | ---------------------------------------------------------------------------------------------------- | ---------------------------------------- |
| 1   | 收口           | 冻结当期已通过审核的碎片集合                                                                         | —                                        |
| 2   | 统计           | 词频、冷词、时段分布、主题候选                                                                       | —                                        |
| 3   | 叠写素材       | 每个字的叠写数据（strokes bundle）                                                                   | —                                        |
| 4   | 集句           | 2–4 段原话及其来源，经过校验和文本审核                                                               | 按种子随机选一整句                       |
| 5   | **编排回路**   | 通过校验的 composition                                                                               | 改用预设版式                             |
| 6   | 编辑部文字审核 | 明日一问和短句通过文本审核                                                                           | 改用题库中的问题，删除短句               |
| 7   | 组装           | Page Spec v2、字体子集、碎片场数据、栅格化后的 custom 图片                                           | custom 审核不通过时删掉该图层，重新 Lint |
| 8   | 渲染           | story PNG（当天编排）；og、readme PNG（横版摘录卡）                                                  | 只发布 Spec，PNG 稍后重试                |
| 9   | 出版           | 上传到 `editions/<date>/r<rev>/`（spec.json、story.png、翻页图 flip.jpg），写入 placements，更新指针 | 重试                                     |

### 5.1 编排回路

```
         ┌──────────── brief：素材摘要 · 黄历 · 近 7 期版面指纹 · 版式守则 ────────────┐
         ▼                                                                         │
 编辑部 Agent ──get_brief / list_components──▶ 了解素材与可用组件                     │
      │                                                                            │
      └──try_layout(composition)──▶ schema 校验 → 净化 custom → 排布碎片场            │
                                     → 舞台渲染（Playwright）→ 测量 → Lint L1–L21      │
             ◀── { ok, issues[], previewsLeft, preview.jpg（≤3 次）, 指纹距离 } ──────┘
      （最多 4 轮）
      └──submit()──▶ 只有最近一次 try_layout 的结果为 ok 时才能提交
```

- **布局辅助**：编辑部可以按网格单位摆放组件（30×50 的网格，每格 30 px），由工具换算成像素。字号和颜色通过 token 指定（`xs/s/m/l/xl/giant`；`paper/ink/accent/muted`），以减少数值错误。
- **反馈形式**：每轮都返回结构化的问题，例如「L3：headline 与 date 重叠 42×18px」。编辑部在调用 `try_layout` 时可以要求附带预览图，**每期最多 3 次**；预览图上叠加图层框和 id，便于把画面和问题对上。因此模型需要支持图像输入（Q9 已定）。
- **字号 fit**：`size: "fit"` 的图层由渲染器二分查找能放进 box 的最大字号，结果写进 metrics 返回给编辑部，并在组装 Spec 时固化为数字。
- **提示词结构**：
  - 角色：编辑部美编；
  - 版式守则（`skills/layout-editor/SKILL.md` 全文，见 5.4）：每页固定骨架（日期最醒目，一句集句、一个碎片场、一行明日一问，留白是内容）；按 brief 的当天信号在四种主角中选一个——甲「集句为主角」（句子好时）、乙「叠写为主角」（某字手写份数够多时，只画一个清楚的大字）、丙「词为主角」（词很集中时）、丁「大日期」（节气首日、1 日、初一或投稿少时），同一主角最多连用两期，四种轮着出现；再选日期样式、排法、主题、背景和字体，主题、背景、字体与上一期至少换一样；
  - 硬性约束：Lint 规则和必需组件；
  - 示例：3 个预设版式，各附一句设计理由；
  - 当天的 brief。
- **确定性**：模型温度取低值，每轮的输入和输出都存入 `compositions`。重跑时直接复用已选定的编排，排布引擎和背景只依赖种子。
- **成本**：每期约 1 次集句调用和最多 4 轮编排调用；渲染最多 4 次，其中最多 3 张预览图送入模型。总量与访问量无关。

### 5.2 预设版式库

预设版式同时承担三个作用：失败时的兜底、给模型的示例、冷启动时的默认版式。现有 19 个预设，按主角 × 日期样式 × 排法 × 字体组合，id 写成「主角-日期样式-排法或字体」（甲 `jia-*` 集句、乙 `yi-*` 叠写、丙 `bing-*` 词、丁 `ding-*` 大日期，如 `jia-vertical-kai`、`yi-masthead-ink`、`bing-month-circle`、`ding-words-grid`），主题与背景各不相同，其中两个的碎片场只剩每人一点（`top: 0`）。每个都是一份带占位的 composition，在 30、300、3000 片时都通过 L1–L21（L7 除外），带集句的预设还要放得下最长的集句（`LIMITS.headlineChars` 字，e2e 用 fixtures 的 `longHeadline`）。

- **存放与加载**：所有预设都是 layout skill 的 `skills/layout-editor/presets/<id>.json` 模板（`{id, name, note, from?, doc}`，当天文字写作 `{{question}}`、`{{yi}}`、`{{ji}}`、`{{rareNote}}`，叠写的字写作 `{{ink}}`），代码里不写预设。带 `{{ink}}` 的预设只在当天有可叠写的字时提供（`presetsFor`），兜底、假编辑和测试都经过它。Node 端随 skill 一起由 `loadSkill(dir)`（`@sometimes/presets/node`）读取，浏览器端用 `@sometimes/presets/bundled`（Vite glob 打包同一目录）；两者都校验模板、拒绝重复 id，并按 id 排序。装订不设默认预设，加载方式见 5.4。

- **兜底选择**：从预设库中选一个与近 7 期指纹相似度都低于 L7 阈值、且排法与最近一期不同（L21）的版式，按种子在候选中挑选；全部雷同时选相似度最低的。
- **收录**：`preset:promote <date>` 把某期的 composition 去掉当天文字（明日一问、宜、忌、冷词注改为 `{{question}}` 等占位；自由标签删除；stat 的 label 删除），存入 skill 的预设目录（`--skill`，默认 `skills/layout-editor`，写入其 `presets/`）的 `ed-<date>.json`；人工挑选后执行。收录的预设和其他预设一样进入兜底候选和给模型的示例。
- **M2 模拟**：服务端到 M3 才有，M2 用 CLI 跑通装订第 2–8 步，产物见 03 第 3 节：`pnpm bind --date <date>` 装订一期，`pnpm simulate --days 14` 连续装订并写出报告。默认调用 `.env` 里配置的真实模型（`SOMETIMES_LLM_API` 选协议：`chat` 为 OpenAI Chat Completions，`responses` 为 OpenAI Responses，`anthropic` 为 Anthropic Messages，`pi` 经 pi 的模型运行时中转、复用 pi 已配置的供应商与密钥，此时 `SOMETIMES_LLM_MODEL` 写 `供应商/模型`（模型不在 pi 配置列表里时，沿用同一供应商的地址和协议，只换模型名），`SOMETIMES_LLM_REASONING` 可设推理档位；`SOMETIMES_LLM_TEMPERATURE` 留空表示不传温度）；加 `--fake` 用脚本化假编辑（按种子挑与近 7 期不雷同的预设或其镜像，并避开上一期的排法、日期样式、主角和主题，逐轮试排，通过即提交），不消耗模型调用。

### 5.3 主题与背景

- `@sometimes/backgrounds` 同时提供主题预设和主题派生：编辑部给出 1–2 个基色时，用 culori 在 OKLCH 空间派生其余颜色，校验对比度，不达标时沿明度修正或退回最接近的预设。
- 背景 = 预设生成器 + 参数、配方 DSL `recipe@1`（M2，见 03 第 2.2 节），以及 custom（经 `sanitize` 净化、栅格化）。
- **内容注册表**：主题、背景生成器和碎片场形状各只在一处定义，控制代码（schema、brief、编辑部提示词、组件目录、演示页）都从注册表推导，不点名具体内容。
  - 主题：`packages/spec/src/themes.ts` 的 `THEMES`（名字、中文名、四色）。
  - 背景：`packages/spec/src/backgrounds/<名>.ts` 定义 id、中文名、用途、参数 schema 和示例，`packages/backgrounds/src/generators/<名>.ts` 写画法；漏写画法时编译报错。
  - 碎片场形状：`packages/spec/src/masks.ts` 的 `MASKS`，点判定在 `packages/field/src/mask.ts`，同样由类型保证一一对应。
  - 字体：`packages/spec/src/fonts.ts` 的 `FONTS`（id、中文名、角色 day/text/note、回退字体栈、许可证、固定版本的下载地址和 sha256）。字体文件不进仓库，`pnpm fonts:fetch` 下载并校验到 `fonts/`；舞台用全量文件，出版时按页面实际用字切出 woff2 子集（subset-font）写进 spec 的 `fonts`。
  - 日期样式：`packages/spec/src/date-styles.ts` 的 `DATE_STYLES`（id、用途、hero 类型、参数 schema、示例），画法在 `packages/stage/src/date-styles.ts` 的 `DATE_DRAWERS`，画法哈希在 `date-golden.json`。
  - 排法：`packages/spec/src/arrangements.ts` 的 `ARRANGEMENTS`，布局函数在 `packages/field/src/arrangements.ts` 的 `ARRANGERS`；漏写时编译报错。
  - 每个日期样式、排法和字体在 `examples/styles/<id>/` 有一页示例（spec 与 composition，`pnpm render` 重画），测试检查目录与注册表一致。
  - `examples/editions/<date>/` 是假编辑部连续装订的几期，`examples/editions-astra/<date>/` 是真模型（astra）装订的几期，格式相同，测试检查每期的 spec 与 composition 相配。
- **画法冻结**：已出版的页面由读者浏览器用当前代码重画，所以一个生成器 id（如 `inkflow@1`）的画法出版后不能再变；要改画法就新增 `inkflow@2`。`packages/backgrounds/src/golden.json` 记录每个 id 示例图的像素哈希。还没出版的 id 可以改画法，用 `UPDATE_GOLDEN=1` 重新记录；出版后在定义里标 `frozen: true`，此后哈希锁定、不能删除也不能取消冻结（`packages/fixtures/src/golden.ts`）。
- **主版本回退**：spec 带 `specVersion`（`packages/spec/src/version.ts`）。读者端只画主版本不高于自己的 spec，更高的主版本改为显示同目录的 `story.png`。
- **守则中的数字**：版式守则（以占位符写，见 5.4）和编辑部提示词里的阈值（占用率、最大空白块、主角字号、对比期数、画布与网格尺寸、可变形的形状）从 lint 与 spec 的常量填入，不手抄。
- L5 在 renderer 输出的位图上取样：对每个文字框覆盖的背景区域（文字层隐藏后渲染一次）取若干点，按最不利值计算对比度。
- 编辑部生成的主题、背景参数和 custom 图形都存入 `compositions`；运营人工挑选效果好的收进预设库。

### 5.4 编辑部 skill

版式守则和示例版面合成一个内容包 `skills/layout-editor/`：`SKILL.md`（frontmatter 写 name、description；正文分节写骨架、按当天信号选主角、日期样式怎么选、排法怎么选、主题背景字体怎么选、手写、lint 不通过时怎么改）和 `presets/*.json`。

- **占位符**：凡是 lint 或 spec 已有的数字都写成 `{MAX_OCCUPANCY}`、`{HERO.headlineFs}`、`{SAFE_MARGIN}` 这样的占位符，加载时从常量填入（可用名字见 `packages/presets/src/skill.ts` 的 `GUIDE_VALUES`）；名字写错直接报错。建议性的范围（如 26–30 字号）直接写文字。
- **加载**：`loadSkill(dir)` 读出填好的正文和预设。brief 不读文件：`buildBrief(ds, { guide })` 把正文原样放进 `guide.style`。服务端配置 `LAYOUT_SKILL_DIR`（默认仓库内的 `skills/layout-editor`，可挂载在镜像之外）加载一次，出版、重排和假编辑共用；binder CLI 用 `--skill <dir>`。
- 目前只有一个 skill，全文放进 brief，不提供按需读取 skill 的工具；出现第二个 skill 时再加。
- `skills/sometimes-contrib/SKILL.md` 是给编码 agent 的仓库说明，应用不加载；测试检查其中引用的仓库路径都存在。

## 6. 客户端：舞台渲染器

- 舞台的逻辑尺寸为 900×1500。图层按 `box` 绝对定位，整个舞台通过 CSS `transform: scale()` 等比缩放到容器宽度。
- 组件注册表：`type → render(layer, spec)`。遇到未知类型就跳过；如果 `specVersion` 的主版本号高于客户端所支持的版本，就改用 PNG 显示。
- 碎片场：渲染为一个 SVG。词用 `<text>`，每位投稿人一个点用 `<circle>`，头部词的手写由 ink 图层用笔画轮廓 `<path>` 画出。每个元素都带 `data-src` 属性，供「找到你」和溯源使用。
- custom 组件：客户端只拿到服务端净化并栅格化之后的 WebP，以 `<img>` 方式加载，看不到 SVG 源码。
- `compact` 尺寸使用固定的摘录卡模板，内容取自 `excerpt` 字段。
- 存储：设备 ID 和回执保存在宿主页面源的 localStorage 中（键名前缀 `sometimes:`），因此同一个人在不同站点有不同的设备 ID，这一点可以接受。

## 7. 缓存

| 资源                                                                        | 缓存策略                          |
| --------------------------------------------------------------------------- | --------------------------------- |
| `cdn/editions/<date>/r<n>/*`（spec、碎片场、笔画、背景、custom、字体、PNG） | `immutable`，有效期一年           |
| `/today`                                                                    | 30 秒 + stale-while-revalidate    |
| `/live`                                                                     | 30 秒                             |
| `/today.png`                                                                | 302 跳转到不可变 PNG，缓存 5 分钟 |

## 8. 部署

一台国内云主机运行 Docker Compose，包含 api、worker（基于 Playwright 镜像；构建时运行 `pnpm fonts:fetch` 取得注册表里的字体，或用 `SOMETIMES_FONT_DIR` 指向已有目录）和 postgres；另配同一家云厂商的对象存储和 CDN；域名需要完成 ICP 备案。

worker 装订时打开的舞台页是构建产物：镜像构建时执行 `pnpm --filter @sometimes/binder build`，生成 `apps/binder/stage/dist`。运行时只读这些文件，经 Playwright 请求拦截送入页面，不起开发服务器、不占端口，多个装订任务可以并行。版式守则和预设所在的 skill 目录由 `LAYOUT_SKILL_DIR` 指定，可以挂载在镜像之外，改守则、增删预设不用改代码。

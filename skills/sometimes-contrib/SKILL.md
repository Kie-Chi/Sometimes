---
name: sometimes-contrib
description: 给「有时」仓库加内容或改版式守则时使用：新增背景、主题、字体、日期样式、碎片场排法、预设，修改编辑部的 layout-editor skill。说明每类改动要改哪些文件、不能改什么、改完跑哪些检查。
---

# 给「有时」添加内容

内容（主题、背景、字体、日期样式、排法、预设、守则）和控制代码（出版、编排循环、lint、服务端）是分开的。每种内容只在一处登记，控制代码只遍历注册表，不点名具体条目。加内容时不要去改控制代码；如果发现非改不可，先停下来说明原因。

## 新增背景

1. 在 `packages/spec/src/backgrounds/` 新建 `<名>.ts`，用 `defineBackground` 写 id（如 `dune@1`）、中文名 label、英文 purpose、参数 schema（zod，`.partial().strict()`）和 example。
2. 加进 `packages/spec/src/backgrounds/index.ts` 的 `BACKGROUND_DEFS`。
3. 在 `packages/backgrounds/src/generators/` 新建同名文件，用 `drawer(id, fn)` 写画法；随机数只能用传入的 random（`@sometimes/seed`），不要用 `Math.random`。
4. 加进 `packages/backgrounds/src/generators/index.ts` 的 `DRAWERS`。漏了这一步会编译失败并报出缺少的 id。
5. 在 `packages/backgrounds` 下运行 `UPDATE_GOLDEN=1 npx vitest run src/golden.test.ts`，记录新画法的哈希到 `packages/backgrounds/src/golden.json`。

**出版后冻结。** 还没有出版过的条目可以改画法，改完用 `UPDATE_GOLDEN=1` 重新记录。一旦有一期用它出版，就在定义里写 `frozen: true`：从此 golden 测试锁定它的哈希，`UPDATE_GOLDEN=1` 也不会覆盖，条目不能删除，也不能再取消冻结。要改已冻结的画法，就新增 `xxx@2`（新的定义和画法文件），旧的保留。工具函数是 `packages/fixtures/src/golden.ts` 的 `goldenCheck`，日期样式和排法的画法测试也用它。

读者端只画主版本不高于 `SPEC_MAJOR`（`packages/spec/src/version.ts`）的 spec；遇到更高的主版本就显示同目录的 `story.png`。spec 有不兼容的改动时，把 `SPEC_MAJOR` 加一。

## 新增主题

在 `packages/spec/src/themes.ts` 的 `THEMES` 加一项：label（中文名）和 paper、ink、accent、muted 四色。ink 与 paper 的对比度要达到 lint L5 的要求，`packages/backgrounds/src/backgrounds.test.ts` 会逐个主题检查。

## 新增字体

1. 只收 SIL OFL 1.1 或 Apache 2.0 许可的字体：要允许商用、嵌入和子集化。不要用方正、汉仪等商业字体。
2. 在 `packages/spec/src/fonts.ts` 的 `FONT_DEFS` 加一项：带版本的 id（如 `kai@1`）、中文名、用途、角色（day 日数 / text 正文 / note 注释）、本机回退字体栈、字重范围、许可证、项目主页，以及固定版本的下载地址和 sha256（先下载一次，用 `shasum -a 256` 算出）。地址要固定到某个发布版或某次提交，不要指向会变的最新版。
3. 运行 `pnpm fonts:fetch`。文件下载到 `fonts/`，不进仓库；sha256 不一致的文件会被拒收。
4. 每期出版时，装订程序按页面上实际画出的字切出 woff2 子集，和 spec 放在一起；读者端和舞台用同一份子集画（`apps/binder/src/fonts.ts`）。

换了字体文件（字形变了）就是新版本：新增 `xxx@2`，旧条目保留。出版后冻结的规则同背景。

## 新增日期样式

1. 在 `packages/spec/src/date-styles.ts` 的 `DATE_STYLE_DEFS` 里加一条：`id`（`xxx@1`）、`label`、`purpose`（给编辑看的用途）、`hero`（`figure`：靠大字号领先，数字要标 `data-fig`；`area`：靠面积领先，至少占画布 10%）、`params`（zod，全部可选）、`example`（box 与参数）。
2. 在 `packages/stage/src/date-styles.ts` 的 `DATE_DRAWERS` 里写同名画法；漏写会编译报错。需要栅格化或按投稿人布点的，写 `prepare`（在 assemble 里执行一次，结果存在图层上；放进去的碎片 id 计入 L8 覆盖）。
3. `cd packages/stage && UPDATE_GOLDEN=1 npx vitest run src/date-styles.test.ts` 记录画法哈希；出版后冻结的规则同背景。

不要在 lint、brief、编辑器或 playground 里写样式名，它们都读注册表。新样式要在 `skills/layout-editor/SKILL.md` 的「日期样式怎么选」里写一句什么时候用。

## 新增碎片场排法

1. 在 `packages/spec/src/arrangements.ts` 的 `ARRANGEMENT_DEFS` 里加一条：`id`（`xxx@1`）、`label`、`purpose`（什么样、适合哪种日子）、`shape`（是否由点阵描出形状；形状类必须画得大）、`params`（zod，只放这种排法自己需要的少量选项，全部可选）、`example`。
2. 在 `packages/field/src/arrangements.ts` 的 `ARRANGERS` 里写同名布局函数，用 `Kit` 提供的工具：`pack`（螺旋密排进遮罩）、`word`（放一个词）、`dots`（每位投稿人一个点，L8 靠它保证）、`freeCells`、`axis`。漏写会编译失败。新的几何形状加在 `packages/field/src/mask.ts` 的 `SHAPES`。
3. `cd packages/field && UPDATE_GOLDEN=1 npx vitest run` 记录布局哈希；测试会检查确定性和 30/300/3000 下每位作者都有位置。出版后冻结的规则同背景。
4. 在 `skills/layout-editor/SKILL.md` 的「排法怎么选」里写一句什么时候用。

## 预设

预设是 `skills/layout-editor/presets/<id>.json`，格式 `{ id, name, note, from?, doc }`。doc 是一份完整的 composition，当天的文字写成 `{{question}}`、`{{yi}}`、`{{ji}}`、`{{rareNote}}`。列表按 id 排序，id 不能重复。id 写成「主角-日期样式-排法」：主角用 `jia`（集句）、`yi`（叠写）、`bing`（词）、`ding`（大日期），见守则（如 `jia-numeral-kai`、`yi-numeral-ink`、`bing-month-circle`、`ding-dots-timeline`）。叠写预设的字写成 `{{ink}}`，只在当天有可叠写的字时可用。预设要守骨架（L12–L21），一页不超过两种字体。

- 把某期收录为预设：`pnpm preset:promote <date> [--dir out/editions] [--skill skills/layout-editor]`，它会去掉当天文字后写进 skill 的 presets 目录。
- 新预设要在 30、300、3000 片时都通过 lint，带集句的还要放得下最长的集句（fixtures 的 `longHeadline`，40 字）：`pnpm test:e2e`（`apps/playground/e2e/presets.spec.ts` 逐个预设检查）；`packages/stage` 的测试检查每种碎片都有位置。

## 修改编辑部守则

守则只在 `skills/layout-editor/SKILL.md`。正文按节写：骨架、按当天信号选方向、日期样式怎么选、排法怎么选、字体怎么选、手写、lint 不通过时怎么改。

- 凡是 lint 或 spec 里已有的数字，都写成占位符，例如 `{MAX_OCCUPANCY}`、`{HERO.headlineFs}`、`{SAFE_MARGIN}`、`{SKELETON.margin}`。可用的名字列在 `packages/presets/src/skill.ts` 的 `GUIDE_VALUES`；需要新的就加在那里，从常量取值，不要手写数字。写错名字时加载直接报错。
- 只是建议的范围（如「26–30 字号」）直接写文字。
- 服务端通过 `LAYOUT_SKILL_DIR` 指向 skill 目录，binder CLI 用 `--skill`。改守则会改变编辑部的行为，改完至少跑一次假模型 7 天；真实模型验证要先征得用户同意。

## 改完跑什么

| 改了什么   | 检查                                                                                                          |
| ---------- | ------------------------------------------------------------------------------------------------------------- |
| 任何内容   | `pnpm -r --no-bail typecheck`                                                                                 |
| 背景       | `packages/backgrounds` 下 `npx vitest run`（含 golden）                                                       |
| 主题、形状 | `packages/backgrounds`、`packages/field` 的测试                                                               |
| 字体       | `packages/spec` 的测试；`pnpm fonts:fetch` 后 `apps/binder` 的 `src/fonts.test.ts`（子集与全量渲染一致）      |
| 预设       | `packages/presets`、`packages/stage` 的测试；`pnpm test:e2e`                                                  |
| 守则       | `packages/presets`、`packages/brief` 的测试；`cd apps/binder && pnpm simulate --days 7 --fake --dir out/sim7` |
| 提交前     | `pnpm -r --workspace-concurrency=1 test`；`npx biome check .`                                                 |

文档在 `docs/spec/`（中文）。代码、注释、commit message 用英文。

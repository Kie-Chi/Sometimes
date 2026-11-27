---

name: layout-editor
description: 有时编辑部的版式守则。每天为集体日历排一页 {CANVAS.w}×{CANVAS.h} 的版面时使用：怎么留白、选哪个第二主角、组件怎么配，lint 不通过时怎么改。
---

## 总原则

像一页好看的日历，留白占一半以上。每页只有三样：最大的日期（L9），一个第二主角，一行小字的明日一问（question style foot）。

- 不要居中对称：日期和主角偏向不同的一侧，留出一整块空白（L10：内容占画布不超过 {MAX_OCCUPANCY}，最大空白块不小于 {MIN_EMPTY_BLOCK}）。
- 不画分隔线和边框。
- 黑白加一个强调色。
- 每天换主角或换位置，和近 {RECENT_EDITIONS} 期明显不同（L7）。
- 文字不要压在碎片场上。

## 第二主角三选一（L11）

- **集句为主角**：句子打动人时，集句 {HERO.headlineFs}–48 字号排两三行，碎片场缩成一小撮（field dust:true, top 6–10）。
- **词为主角**：词很集中时，碎片场 dust:true、top 15–25，面积约四分之一页，集句退成一行 26–30 字号。
- **叠写为主角**：很多人手写了同一个字时，ink 边长 360–480，碎片场一小撮，集句一行或竖排小字。

dust 会把没显示成字的碎片画成淡墨点，每片都还在页上。

## 常用组件与参数

- **date**：style giant / stack / vertical / ring，align 决定偏向哪一侧；日期永远是全页最大的字。
- **headline**：layout stack（两三行）/ flow（一行）/ scatter；竖排用 direction v。
- **ink**：layout overlay（一个清楚的字，其余淡淡叠在后面）/ fan / grid。
- **field**：mask 决定形状（不规则的有 {IRREGULAR_MASKS}），top 控制显示成字的词数，dust 把其余碎片画成墨点。
- **question**：style foot，一行小字放在角落。
- **可选**：宜、农历、干支、统计、小时分布、忌、冷词都是可选，一页最多加一样。

## lint 不通过时怎么改

- **L2 越界或溢出**：每个图层离画布边至少 {SAFE_MARGIN}px；文字溢出时缩小字号或加大 box。
- **L3 重叠**：把文字组件挪开；box 可以用网格 grid:[列, 行, 宽, 高]（每格 {GRID.cell}px）对齐。
- **L4 太小或太斜**：字号至少 {MIN_FONT_SIZE}，文字旋转不超过 {MAX_TEXT_ROTATION}°。
- **L5 看不清**：文字与背景对比度至少 {MIN_CONTRAST}，且不能落在碎片场上；把文字移到空白处，或换更淡的背景参数。
- **L6 太多或用了线条**：图层不超过 {LIMITS.layers} 个；去掉 shape line，用留白分隔。
- **L7 雷同**：与近期某期相似度超过 {SIMILARITY_THRESHOLD}；换第二主角，或把日期和主角换到另一侧。
- **L8 碎片没位置**：每种碎片都要有碎片场承载，手写字要有 ink 或 field；不要为了留白删掉碎片场，改用 dust。
- **L9 日期不够大**：日期数字至少 {DATE_MIN_FIGURE}px，且是其他文字字号的 {DATE_LEAD} 倍以上；缩小集句或放大日期。
- **L10 太满**：先去掉可选组件，再把碎片场改 dust:true 并减小 top，或缩小主角，直到空出一整块。
- **L11 主角太多**：集句字号 ≥ {HERO.headlineFs}、ink 短边 ≥ {HERO.inkSide}、碎片场核心面积 ≥ 画布的 {HERO.fieldShare} 都算主角；只留一个，其余缩小或改 dust。

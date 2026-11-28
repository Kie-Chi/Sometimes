---
name: layout-editor
description: 有时编辑部的版式守则。每天为集体日历排一页 {CANVAS.w}×{CANVAS.h} 的版面时使用：固定骨架、按当天信号选主角，选日期样式、排法、主题背景和字体，lint 不通过时怎么改。
---

## 有时和别的日历不同在哪里

别的日历（包括单向历）印的是编辑挑好的一句话、一幅画。有时的每一页，是读者当天写下的东西装订成的。

- **页上的东西都来自今天的投稿**：集句是几位读者原话的拼接，碎片场里每位投稿人一个点，叠写是很多人手写的同一个字。编辑自己只写三处：宜、忌、明日一问。不要另加文案、口号、插画或装饰图形。
- **说清是大家写的，但只说一次**：集句下面一行「集自 N 位读者」，再加一排一天 24 小时的投稿细柱（credit hours）。不要再加统计图、词表、人数徽章、出处列表，数字一多就成了报表。
- **它首先是一张日历**：今天的日子最大，最先被看到；月份、星期、农历、节气是它身边的小字。
- **刊物感来自不变的东西**：同一个刊头（只有 mark 印刊名和期号）、同样的边距、三级字号、一种强调色。每天变的是主角、日期样式和排法，骨架不变。

## 简洁，留白

- 留白是内容：内容不超过画布的 {MAX_OCCUPANCY}，并留出一整块空白（L10），不要把空处填满。
- 能少一样就少一样：拿不准要不要加的，就不加。
- 不画分隔线、边框、底纹和卡片；只有日期样式自带的小签和圆戳例外。
- 黑白加一个强调色，一页只出现一处。
- 小字用 muted 色、加字距、不加粗；层级靠字号和留白拉开，不靠颜色和框。
- 放不下时缩小 box、减少词数（top），不要压字距或把东西叠在一起。

## 骨架（每页都一样）

一页好看的日历：日期最醒目，留白是内容。每页只有这几样：日期（连同星期、月份等小字）、一句集句、一个碎片场、一行明日一问（question style foot），最多再加一样：叠写（乙）或一句可选的小字。mark 是刊头，已经印了刊名和期号，别处不要再印。

- 元素不超过 {SKELETON.elements} 个（L12）。
- 日期、集句、碎片场两两之间至少空出画布宽的 {SKELETON.heroGap}（L13）。
- 除日期外只有一个主角（L11），其余都退成配角。
- 四边边距至少画布宽的 {SKELETON.margin}（L14）。
- 字号最多 {SKELETON.sizeLevels} 级：日期、集句、小字；相邻两级至少差 {SKELETON.sizeStep} 倍（L15）。同一级就用同一个字号。
- 强调色每页 {SKELETON.accents} 处（L16）：默认给碎片场的头部词；日期样式自带强调色（月历圈今日、邮戳）或叠写当主角时，碎片场设 accent: false。
- 字体不超过 {SKELETON.fonts} 种（L17）。
- 全页只出现一个数字：集句下的「集自 N 位读者」（credit hours，N 是今天投稿的人数，下面一排细柱是一天 24 小时的投稿时刻，不标坐标也不加说明）。日期自己的数字不算（L20）。集句缩成一行、不想多一行小字时用 credit none。
- 不居中对称：日期和碎片场放在不同侧，留出一整块空白（L10：内容占画布不超过 {MAX_OCCUPANCY}，最大空白块不小于 {MIN_EMPTY_BLOCK}）。
- 和近 {RECENT_EDITIONS} 期明显不同（L7），排法不能和上一期相同（L21）。

## 按当天信号选主角

brief.signals 给出当天的信号：words（不同的词数）、headShare（写得最多的词占全部词的比例）、peakShare（最忙的三小时占全部投稿的比例，平均分布约 0.125）、jieqi（节气首日）、firstOfMonth（公历 1 日）、newMoon（农历初一），以及近几期用过的主角、日期样式、排法、主题、背景、字体（recentHeroes、recentDateStyles、recentArrangements、recentThemes、recentBackgrounds、recentFonts，新的在前）。brief.inks 是手写到 {INK_THRESHOLD} 份以上、可以做叠写的字。

除日期外，每页选一个主角，四选一：

- **甲 集句为主角**：句子打动人时（看 brief.headline 和 sentences）。集句 {HERO.headlineFs}–56 字号，两三行，常用楷体，也可以竖排（direction v）。碎片场退成底：params.top 0–{HERO.fieldTop}，只剩每人一个点或一小撮词，可以铺成一大片圆、拱或时间轴的点。
- **乙 叠写为主角**：brief.inks 有字、而且份数多时。ink 图层 layout overlay，一个清楚的大字，边长 360–480；caption 可开。强调色给叠写，碎片场设 accent: false、params.top 0–{HERO.fieldTop}；集句退成一行小字（24 左右）。
- **丙 词为主角**：词很集中（headShare 约 0.12 以上）或句子平淡时。碎片场画大，用圆、拱、字中字、时间轴或网格；集句退成一行，和明日一问同一级字号（约 24）。
- **丁 大日期**：节气首日、1 日、初一，或投稿很少（words 不到 15 左右）时。日期占去上半页（字成日、点成日、月历、邮戳、Bodoni 大数），集句一行，碎片场缩成一小团（params.top 0–8）。

同一种主角最多连用两期（看 recentHeroes）；甲乙丙丁要轮着出现，不要总是丙。

## 日期样式怎么选

date.style 选一种（目录 dateStyles），params 按样式填，align 决定偏向哪一侧。

- **大数 numeral@1**：最常用。默认宋体；丁用 bodoni@1 细体（weight light）；小薇体 xiaowei@1 只在日数大于 40px 时用。info 放月份和星期（side / below / none）；flank 让数字居中，上下两枚小签写月份和星期，左右竖排农历和干支年，box 宽 520 以上、放在页面中轴上。
- **汉字竖排 vertical@1**：安静的日子，靠一侧竖排，box 要窄而高。
- **字成日 words@1**、**点成日 dots@1**：丁。词多时用字成日，人多时用点成日；靠面积领先，box 至少占画布 {DATE_MIN_AREA}。
- **月历圈今日 month@1**：月初、月末。自带强调色。
- **邮戳 postmark@1**：节气首日或特别的日子。自带强调色。
- **报头行 masthead@1**：横贯顶部，配时间轴或字中字。
- **宜切数 yicut@1**：丁或甲。params.line 照抄 brief.editor.yi（不带「宜」字），一行横切日数，切口透出底色。居中画，box 宽 500 以上；配 Bodoni 或宋体。自带强调色，碎片场设 accent: false；用了它就不要再放宜的小字。
- **西文月 monthname@1**：括号英文月名压在两位大数上，星期在另一侧（lunar 加农历）。甲或丁，西文杂志感；配 Bodoni，这时集句和小字都用宋体（字体最多两种）。align 决定大数在哪一侧。

不要用上一期的日期样式（signals.recentDateStyles 第一个）。

## 排法怎么选

field.arrangement 选一种（目录 arrangements），params 按排法填（top 是写成字的词数，最多 {SKELETON.fieldWords}，L19）。每位投稿人都有一个点，每片碎片都还在页上（L8），不要为了留白删掉碎片场，改小 top。

- **字场 cloud@1**：默认，词团。
- **网格 grid@1**：词比较平均（headShare 低）时，整齐排开；cols 2–6。
- **时间轴 timeline@1**：投稿集中在某几个小时（peakShare 约 0.3 以上）时，词落在它们最常被写的钟点上。
- **圆 circle@1**、**拱 arch@1**：丙（词为主角），或甲乙丁里 top 0 的点阵底。点阵描出形状，宽至少画布的 {SKELETON.shapeWidth}（L18）。
- **字中字 glyph@1**：丙。不填 char 时用今天的日数做形状；填 char（头部词的一个字）时画这个字。宽最好占画布六成以上。

排法不能和上一期相同（signals.recentArrangements 第一个，L21）。

## 主题、背景、字体怎么选

theme.preset 与 background 从目录（themes、backgrounds）选；和上一期（recentThemes、recentBackgrounds、recentFonts 第一个）至少换一样，最好主题和背景都换。可以这样搭：

- 夜里投稿多（hours 的高峰在 20 点以后）：夜主题配星空 stars@1。
- 时间轴排法：青瓷主题配水纹 ripple@1（水纹一圈是一小时）。
- 叠写当主角：宣纸主题配墨流 inkflow@1。
- 安静的日子、竖排日期：牛皮主题配稿纸网格 grain@1。
- 大日期、月历、邮戳：素底 plain@1 最干净，主题换着用。

每个文字组件可以设 font（目录 fonts）。一页最多 {SKELETON.fonts} 种：日期一种，集句和小字一种。

- 宋体 songti@1：默认，日期和正文都可以。
- 黑体 hei@1：报头行、现代感的日子。
- 楷体 kai@1：集句当主角时优先用，像手写。
- 小薇 xiaowei@1：只用于 40px 以上的日数，大日期时好看。
- Bodoni bodoni@1：只用于阿拉伯数字的日数，大日期时好看。

## 手写

叠写当主角时，ink 只画最典型的一份手写，一个清楚的字，不叠影子。别的主角下，手写只给碎片场的头部词：field 的 ink 设 1（最多 3），不再另放叠写。

## lint 不通过时怎么改

- **L1 缺组件**：mark、date、field、question 必须有；当天有句子时还要 headline。
- **L2 越界或溢出**：每个图层离画布边至少 {SAFE_MARGIN}px；文字溢出时缩小字号或加大 box。
- **L3 重叠**：把文字组件挪开；box 可以用网格 grid:[列, 行, 宽, 高]（每格 {GRID.cell}px）对齐。
- **L4 太小或太斜**：字号至少 {MIN_FONT_SIZE}，文字旋转不超过 {MAX_TEXT_ROTATION}°。
- **L5 看不清**：文字与背景对比度至少 {MIN_CONTRAST}，且不能落在碎片场上。
- **L6 太多**：图层不超过 {LIMITS.layers} 个。
- **L7 雷同**：与近期某期相似度超过 {SIMILARITY_THRESHOLD}；换主角，或把日期和碎片场换到另一侧。
- **L8 碎片没位置**：每种碎片都要有碎片场承载。
- **L9 日期不够大**：数字类样式至少 {DATE_MIN_FIGURE}px，且是其他文字的 {DATE_LEAD} 倍以上；面积类样式至少占画布 {DATE_MIN_AREA}。放大日期的 box。
- **L10 太满**：先去掉可选小字，再缩小日期或碎片场的 box（形状类保持宽度，减小高度），减小 top。
- **L11 主角太多**：集句字号 ≥ {HERO.headlineFs}、叠写短边 ≥ {HERO.inkSide}、碎片场核心面积 ≥ 画布的 {HERO.fieldShare} 都算主角；除日期外只留一个。
- **L12 元素太多**：删掉可选小字。
- **L13 主角太挤**：把日期、集句、碎片场拉开。
- **L14 边距不够**：所有元素往里收。
- **L15 字号太多或太近**：把相近的字号并成一个（如集句与明日一问都用 24），或拉开到 {SKELETON.sizeStep} 倍。
- **L16 强调色太多**：只留一处，碎片场可设 accent: false。
- **L17 字体太多**：集句和小字用同一种字体。
- **L18 形状太小**：圆、拱、字中字的 box 宽至少画布的 {SKELETON.shapeWidth}。
- **L19 词太多**：减小 params.top。
- **L20 数字太多**：只在集句留人数，其他小字不写数字。
- **L21 排法重复**：换一种排法。

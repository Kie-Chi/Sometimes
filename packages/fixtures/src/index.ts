import { addDays, almanac, dateLabels, editionNo } from "@sometimes/almanac";
import { createRandom } from "@sometimes/seed";
import type { EncodedStrokes } from "@sometimes/spec";
import { simulateGlyph } from "./handwriting";

export { HANDWRITTEN_CHARS, simulateGlyph } from "./handwriting";

export const DATE = "2026-11-27";
export const SCALES = [30, 300, 3000] as const;

export interface Fragment {
  id: string;
  type: "word" | "sentence" | "glyph";
  contributor: string;
  site: string;
  /** Submission time, ISO with +08:00. */
  at: string;
  text?: string;
  /** For glyphs: the OCR label and the strokes. */
  char?: string;
  strokes?: EncodedStrokes;
}

export interface WordAgg {
  text: string;
  count: number;
  srcs: string[];
  contributors: string[];
  rare?: boolean;
  ink?: number;
}

export interface Dataset {
  date: string;
  seed: string;
  fragments: Fragment[];
  /** Aggregated input for field layout (BR-4: recognized handwriting counts toward words). */
  field: {
    words: WordAgg[];
    glyphs: { src: string; contributor: string; strokes: EncodedStrokes }[];
    sentences: { src: string; contributor: string; text: string }[];
  };
  /** Characters shown as overlays, with every handwritten copy. */
  inks: { char: string; count: number; items: EncodedStrokes[] }[];
  headline: { text: string; src: string }[];
  stats: { fragments: number; contributors: number; sites: number; glyphs: number };
  /** Submissions per local hour, 24 entries. */
  hours: number[];
  editor: { question: string; yi: string; ji: string; rareNote: string };
  almanac: ReturnType<typeof almanac>;
  labels: ReturnType<typeof dateLabels>;
  no: number;
}

const VOCAB: [string, number][] = [
  ["困", 38],
  ["降温", 31],
  ["月亮", 22],
  ["冷", 19],
  ["加班", 16],
  ["火锅", 15],
  ["周五", 14],
  ["想家", 12],
  ["围巾", 11],
  ["咖啡", 10],
  ["快递", 9],
  ["晚霞", 9],
  ["失眠", 8],
  ["猫", 8],
  ["考试", 7],
  ["发呆", 7],
  ["暖气", 7],
  ["红薯", 6],
  ["地铁", 6],
  ["年终总结", 6],
  ["小雪", 6],
  ["慢慢来", 5],
  ["外婆", 5],
  ["散步", 5],
  ["关机", 4],
  ["橘子", 4],
  ["银杏", 4],
  ["晴", 4],
  ["耳机", 3],
  ["被窝", 3],
  ["退烧", 3],
  ["日记", 3],
  ["撤回", 3],
  ["月", 3],
  ["好", 3],
];
const RARE_WORDS = [
  "蘸水笔",
  "搪瓷杯",
  "绿皮火车",
  "煤油灯",
  "爆米花机",
  "晾衣竿",
  "铁皮青蛙",
  "缝纫机",
  "传呼机",
  "粮票",
  "收音机",
  "暖水瓶",
  "公用电话",
  "糖画",
];
const EXTRA: string[] = [
  "初雪",
  "冰糖葫芦",
  "加湿器",
  "毛衣",
  "体检",
  "搬家",
  "面试",
  "演唱会",
  "流感",
  "热汤",
  "落叶",
  "通勤",
  "年假",
  "暖宝宝",
  "跨年",
  "烤肠",
  "台灯",
  "手套",
  "老友",
  "夜跑",
];
const QUESTIONS = [
  "明天想听你说：今年最想撤回的一句话？",
  "明天想听你说：最近一次被陌生人温暖？",
  "明天想听你说：你的冬天是什么味道？",
  "明天想听你说：今天谁让你笑了？",
  "明天想听你说：一样舍不得扔的旧东西？",
  "明天想听你说：下班后的第一件事？",
  "明天想听你说：最想回到哪一天？",
  "明天想听你说：用一个词形容这周？",
  "明天想听你说：手机里最近的一张照片？",
  "明天想听你说：你在等什么？",
  "明天想听你说：小时候的一个怕？",
  "明天想听你说：今年学会的一件事？",
  "明天想听你说：最近反复听的歌？",
  "明天想听你说：给明天的自己一句话？",
];
const YI = [
  "早一站下车走回家",
  "给老朋友发条消息",
  "吃一碗热汤面",
  "早点睡",
  "晒被子",
  "整理书桌",
  "散步二十分钟",
  "写三行日记",
  "喝温水",
  "看一次日落",
  "给植物浇水",
  "关掉通知",
  "出门晒太阳",
  "听完一张专辑",
];
const JI = [
  "深夜撤回消息",
  "空腹喝咖啡",
  "熬夜刷手机",
  "跟自己较劲",
  "临时改计划",
  "冲动下单",
  "忘带伞",
  "说气话",
  "久坐不动",
  "反复看已读",
  "把事拖到明天",
  "吃太撑",
  "和猫抢被子",
  "翻旧聊天记录",
];

/** Per-date variation over a 14-day cycle; day 0 (DATE) keeps the original demo data. */
function variant(date: string) {
  const k = ((Math.round((Date.parse(date) - Date.parse(DATE)) / 86_400_000) % 14) + 14) % 14;
  const r = createRandom(`variant|${date}`);
  const vocab: [string, number][] =
    k === 0
      ? VOCAB
      : [
          ...VOCAB.map(([w, n]) => [w, Math.max(1, Math.round(n * r.range(0.3, 1.8)))] as [string, number]),
          ...r
            .shuffle(EXTRA)
            .slice(0, 6)
            .map((w) => [w, r.int(4, 26)] as [string, number]),
        ];
  const chars = ["困", "冷", "月", "好"];
  const lead = chars[k % 4]!;
  const glyphs: [string, number][] =
    k === 0
      ? GLYPH_WEIGHTS
      : [
          [lead, 37],
          ...r.shuffle(chars.filter((c) => c !== lead)).map((c, i) => [c, 6 - i] as [string, number]),
        ];
  const hours = k === 0 ? HOUR_WEIGHTS : HOUR_WEIGHTS.map((w) => w * r.range(0.6, 1.4));
  const rareText = RARE_WORDS[k]!;
  return {
    vocab,
    glyphs,
    hours,
    rare: { id: k === 0 ? "frg_1xZ9" : `frg_rare${k}`, text: rareText },
    editor: {
      question: QUESTIONS[k]!,
      yi: YI[k]!,
      ji: JI[k]!,
      rareNote: `冷词「${rareText}」仅一人写下`,
    },
  };
}

const HEADLINE_SOURCES = [
  { id: "frg_A1", text: "下班路上看见月亮，忽然原谅了今天。", piece: "下班路上看见月亮" },
  { id: "frg_B7", text: "风很冷，围巾借给了同事。", piece: "风很冷" },
  { id: "frg_C3", text: "加班到九点，但有人等我回家。", piece: "但有人等我回家" },
];
const SENTENCES = [
  "今天的咖啡比昨天苦一点。",
  "猫把我的耳机线咬断了。",
  "年终总结写完了，虽然没人会看。",
  "外婆打电话问我冷不冷。",
  "银杏叶全落了，像谁打翻了一盒金子。",
  "考完试走出教室，天已经黑了。",
  "想吃烤红薯，想回家。",
  "地铁上有人在读纸质书。",
  "楼下的桂花早谢了，香味还记得。",
  "给路过的猫起名叫周五。",
  "暖气还没来，被窝是唯一的岛。",
  "今天没有哭，算是赢了。",
  "晚霞是橘子味的。",
  "发呆了一个下午，什么也没想。",
  "第一次自己修好了水龙头。",
  "火锅店排了四十分钟。",
  "朋友结婚了，我在角落里鼓掌。",
  "退烧了，世界重新有了声音。",
  "写日记写到一半睡着了。",
  "雪还没下，天气预报先下了。",
];
const GLYPH_WEIGHTS: [string, number][] = [
  ["困", 37],
  ["冷", 6],
  ["月", 5],
  ["好", 4],
];
/** Characters with at least this many handwritten copies become overlays. */
export const INK_THRESHOLD = 8;

/** Hourly weights of submissions (local time), shaped like the mockup's day. */
const HOUR_WEIGHTS = [2, 1, 1, 0, 0, 1, 3, 9, 22, 30, 34, 38, 41, 36, 33, 35, 40, 22, 6, 5, 4, 3, 3, 2];

function weighted<T>(r: () => number, items: [T, number][]): T {
  const total = items.reduce((s, [, w]) => s + w, 0);
  let x = r() * total;
  for (const [v, w] of items) {
    x -= w;
    if (x < 0) return v;
  }
  return items[items.length - 1]![0];
}

/** Seeded demo data for one edition with `n` fragments (n >= 10); content varies by date. */
export function makeDataset(n: number, opts: { date?: string; seed?: string } = {}): Dataset {
  const date = opts.date ?? DATE;
  const seed = opts.seed ?? `public|${date}|${n}`;
  const r = createRandom(seed);
  const v = variant(date);
  const RARE = v.rare;
  const people = Math.max(4, Math.round(n * 0.48));
  const sites: [string, number][] = Array.from(
    { length: Math.min(17, Math.max(3, Math.round(n / 20))) },
    (_, i) => [`site_${i + 1}`, 1 / (i + 1)],
  );
  const person = () => `dev_${r.int(1, people).toString(36).padStart(3, "0")}`;
  const at = () => {
    const hour = weighted(
      r,
      v.hours.map((w, i) => [i, w] as [number, number]),
    );
    const min = r.int(0, 59);
    // Hours after sunset belong to the next edition (BR-3), so shift them to the previous evening.
    const day = hour >= 17 ? addDays(date, -1) : date;
    return `${day}T${String(hour).padStart(2, "0")}:${String(min).padStart(2, "0")}:00+08:00`;
  };
  const fragments: Fragment[] = [];
  let k = 0;
  const id = () => `frg_${(k++).toString(36).padStart(4, "0")}`;
  const add = (f: Omit<Fragment, "contributor" | "site" | "at">) =>
    fragments.push({ ...f, contributor: person(), site: weighted(r, sites), at: at() });

  for (const h of HEADLINE_SOURCES) add({ id: h.id, type: "sentence", text: h.text });
  add({ id: RARE.id, type: "word", text: RARE.text });
  const nSentences = Math.max(0, Math.round(n * 0.25) - HEADLINE_SOURCES.length);
  const nGlyphs = Math.max(4, Math.round(n * 0.15));
  const nWords = Math.max(0, n - fragments.length - nSentences - nGlyphs);
  for (let i = 0; i < nSentences; i++) add({ id: id(), type: "sentence", text: r.pick(SENTENCES) });
  for (let i = 0; i < nGlyphs; i++) {
    const ch = i < v.glyphs.length ? v.glyphs[i]![0] : weighted(r, v.glyphs);
    const fid = id();
    add({ id: fid, type: "glyph", char: ch, strokes: simulateGlyph(ch, fid) });
  }
  for (let i = 0; i < nWords; i++) add({ id: id(), type: "word", text: weighted(r, v.vocab) });

  // ---- aggregate ----
  const byChar = new Map<string, Fragment[]>();
  for (const f of fragments) if (f.type === "glyph") byChar.set(f.char!, [...(byChar.get(f.char!) ?? []), f]);
  const inkChars = new Set([...byChar].filter(([, fs]) => fs.length >= INK_THRESHOLD).map(([c]) => c));
  const words = new Map<string, WordAgg>();
  for (const f of fragments) {
    const text = f.type === "word" ? f.text! : f.type === "glyph" ? f.char! : null;
    if (!text) continue;
    const w = words.get(text) ?? { text, count: 0, srcs: [], contributors: [] };
    w.count++;
    w.srcs.push(f.id);
    if (!w.contributors.includes(f.contributor)) w.contributors.push(f.contributor);
    words.set(text, w);
  }
  for (const w of words.values()) {
    if (inkChars.has(w.text)) w.ink = byChar.get(w.text)!.length;
    if (w.text === RARE.text) w.rare = true;
  }
  const hours = Array.from({ length: 24 }, () => 0);
  for (const f of fragments) hours[Number(f.at.slice(11, 13))]!++;

  return {
    date,
    seed,
    fragments,
    field: {
      words: [...words.values()],
      glyphs: fragments
        .filter((f) => f.type === "glyph" && !inkChars.has(f.char!))
        .map((f) => ({ src: f.id, contributor: f.contributor, strokes: f.strokes! })),
      sentences: fragments
        .filter((f) => f.type === "sentence" && !HEADLINE_SOURCES.some((h) => h.id === f.id))
        .map((f) => ({ src: f.id, contributor: f.contributor, text: f.text! })),
    },
    inks: [...inkChars].map((char) => {
      const items = byChar.get(char)!.map((f) => f.strokes!);
      return { char, count: items.length, items };
    }),
    headline: HEADLINE_SOURCES.map((h) => ({ text: h.piece, src: h.id })),
    stats: {
      fragments: fragments.length,
      contributors: new Set(fragments.map((f) => f.contributor)).size,
      sites: new Set(fragments.map((f) => f.site)).size,
      glyphs: nGlyphs,
    },
    hours,
    editor: v.editor,
    almanac: almanac(date),
    labels: dateLabels(date),
    no: editionNo(date),
  };
}

import { describe, expect, it } from "vitest";
import { checkHeadline, pickHeadline, type Sentence, say, scriptedModel } from "./index";

const S: Sentence[] = [
  { id: "a", contributor: "u1", text: "下班路上看见月亮，忽然原谅了今天。" },
  { id: "b", contributor: "u2", text: "风很冷，围巾借给了同事。" },
  { id: "c", contributor: "u3", text: "加班到九点，但有人等我回家。" },
  { id: "d", contributor: "u1", text: "猫把我的耳机线咬断了。" },
  { id: "e", contributor: "u4", text: "今天的咖啡比昨天苦一点。" },
];
const pick = (...pieces: [string, string][]) => ({ pieces: pieces.map(([src, text]) => ({ src, text })) });

describe("checkHeadline", () => {
  it("accepts verbatim pieces from different people, trimming edge punctuation", () => {
    const r = checkHeadline(pick(["a", "下班路上看见月亮，"], ["c", "，但有人等我回家。"]), S);
    expect(r.problems).toEqual([]);
    expect(r.pieces).toEqual([
      { src: "a", text: "下班路上看见月亮" },
      { src: "c", text: "但有人等我回家" },
    ]);
  });

  it.each([
    ["an edited piece", pick(["a", "下班路上看到月亮"], ["b", "风很冷"]), /verbatim/],
    ["an unknown source", pick(["x", "风很冷"], ["b", "风很冷"]), /no such sentence/],
    [
      "the same contributor twice",
      pick(["a", "看见月亮"], ["d", "猫把我的耳机线咬断了"]),
      /same contributor/,
    ],
    ["a single piece", pick(["a", "看见月亮"]), /pieces/],
    ["five pieces", pick(["a", "月亮"], ["b", "风"], ["c", "九点"], ["a", "今天"], ["b", "同事"]), /pieces/],
    [
      "over 40 characters",
      pick(
        ["a", "下班路上看见月亮，忽然原谅了今天"],
        ["b", "风很冷，围巾借给了同事"],
        ["c", "加班到九点，但有人等我回家"],
        ["e", "今天的咖啡比昨天苦一点"],
      ),
      /too long/,
    ],
  ])("rejects %s", (_n, raw, re) => {
    expect(checkHeadline(raw, S).problems.join("\n")).toMatch(re);
  });
});

describe("pickHeadline", () => {
  it("uses a valid model pick", async () => {
    const model = scriptedModel([say(JSON.stringify(pick(["a", "看见月亮"], ["b", "风很冷"])))]);
    const r = await pickHeadline({ model, sentences: S, seed: "s" });
    expect(r).toMatchObject({
      source: "model",
      headline: [
        { src: "a", text: "看见月亮" },
        { src: "b", text: "风很冷" },
      ],
    });
    expect(model.requests[0]!.json).toBe(true);
  });

  it("retries once with the problems, then accepts", async () => {
    const model = scriptedModel([
      say("not json"),
      say(`好的：${JSON.stringify(pick(["c", "有人等我回家"], ["b", "风很冷"]))}`),
    ]);
    const r = await pickHeadline({ model, sentences: S, seed: "s" });
    expect(r.source).toBe("model");
    expect(r.log[0]!.problems[0]).toMatch(/invalid reply/);
    expect(JSON.stringify(model.requests[1]!.messages.at(-1))).toContain("没有通过校验");
  });

  it("falls back to one whole sentence by seed", async () => {
    const bad = say(JSON.stringify(pick(["a", "看到月亮"], ["b", "风很冷"])));
    const r1 = await pickHeadline({ model: scriptedModel([bad, bad]), sentences: S, seed: "s" });
    const r2 = await pickHeadline({ model: scriptedModel([bad, bad]), sentences: S, seed: "s" });
    expect(r1.source).toBe("fallback");
    expect(r1.headline).toEqual(r2.headline);
    expect(r1.headline).toHaveLength(1);
    expect(S.map((s) => s.text.replace(/。$/, ""))).toContain(r1.headline![0]!.text);
  });

  it("re-moderates the joined headline (S3)", async () => {
    const ok = say(JSON.stringify(pick(["a", "看见月亮"], ["b", "风很冷"])));
    const r = await pickHeadline({
      model: scriptedModel([ok, ok]),
      sentences: S,
      seed: "s",
      moderate: async (t) => ({ pass: t !== "看见月亮风很冷", reason: "拼接歧义" }),
    });
    expect(r.source).toBe("fallback");
    expect(r.log.map((l) => l.problems[0])).toEqual(["moderation: 拼接歧义", "moderation: 拼接歧义"]);
  });

  it("returns null without sentences", async () => {
    expect(await pickHeadline({ model: scriptedModel([]), sentences: [], seed: "s" })).toMatchObject({
      headline: null,
      source: "none",
    });
  });
});

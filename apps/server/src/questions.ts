/** Question bank used when no editor question exists for an edition (cold start, S4 fallback). */
export const QUESTION_BANK = [
  "今天想听你说：此刻窗外是什么？",
  "今天想听你说：今天最想记住的一件小事？",
  "今天想听你说：最近一次笑出声是因为什么？",
  "今天想听你说：今天吃到的最好吃的一口？",
  "今天想听你说：你现在最想对谁说一句话？",
] as const;

export function bankQuestion(no: number): string {
  return QUESTION_BANK[no % QUESTION_BANK.length]!;
}

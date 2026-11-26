import { getTimes } from "suncalc";
import { SolarDay } from "tyme4ts";

/** Reference location for sunrise and sunset (BR-2). */
export const BASE_PLACE = { name: "北京", lat: 39.9042, lng: 116.4074 } as const;
/** Asia/Shanghai has had no DST since 1991, so a fixed offset is exact for every edition. */
const OFFSET_MIN = 480;
const OFFSET_MS = OFFSET_MIN * 60_000;
const DAY_MS = 86_400_000;

export const BIND_TARGET_MS = 30 * 60_000;
export const HARD_DEADLINE_BEFORE_SUNRISE_MS = 60 * 60_000;

/** Edition date, `YYYY-MM-DD` in Asia/Shanghai. */
export type EditionDate = string;
export type Phase = "pending" | "live" | "binding";

function parse(date: EditionDate): [number, number, number] {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  if (!m) throw new RangeError(`invalid edition date: ${date}`);
  return [Number(m[1]), Number(m[2]), Number(m[3])];
}

/** Calendar date in Asia/Shanghai of an instant (BR-1). */
export function localDate(instant: Date): EditionDate {
  return new Date(instant.getTime() + OFFSET_MS).toISOString().slice(0, 10);
}

export function addDays(date: EditionDate, days: number): EditionDate {
  const [y, m, d] = parse(date);
  return new Date(Date.UTC(y, m - 1, d) + days * DAY_MS).toISOString().slice(0, 10);
}

/** ISO 8601 with the +08:00 offset, rounded to the minute, as used in the Page Spec. */
export function toLocalIso(instant: Date): string {
  const rounded = Math.round(instant.getTime() / 60_000) * 60_000;
  return `${new Date(rounded + OFFSET_MS).toISOString().slice(0, 16)}:00+08:00`;
}

/** Sunrise and sunset at the base place on an edition date (upper limb, -0.833°). */
export function sunTimes(date: EditionDate): { rise: Date; set: Date } {
  const [y, m, d] = parse(date);
  const t = getTimes(new Date(Date.UTC(y, m - 1, d, 4)), BASE_PLACE.lat, BASE_PLACE.lng, 0, OFFSET_MIN);
  if (!t.sunrise || !t.sunset) throw new Error(`no sunrise/sunset on ${date}`);
  return { rise: t.sunrise, set: t.sunset };
}

/** Key instants of one edition (FR-LC). */
export function lifecycle(date: EditionDate) {
  const { rise, set } = sunTimes(date);
  const nextRise = sunTimes(addDays(date, 1)).rise;
  return {
    opensAt: rise,
    sealsAt: set,
    bindTarget: new Date(set.getTime() + BIND_TARGET_MS),
    hardDeadline: new Date(nextRise.getTime() - HARD_DEADLINE_BEFORE_SUNRISE_MS),
  };
}

/** Time-driven phase of an edition; `published` is a server fact and not derived here. */
export function phaseAt(date: EditionDate, now: Date): Phase {
  const { opensAt, sealsAt } = lifecycle(date);
  if (now < opensAt) return "pending";
  if (now < sealsAt) return "live";
  return "binding";
}

/** BR-3: a fragment belongs to the edition of the first sunset after it was submitted. */
export function editionFor(submittedAt: Date): EditionDate {
  const today = localDate(submittedAt);
  return submittedAt < sunTimes(today).set ? today : addDays(today, 1);
}

/** Issue number: the day of the year. */
export function editionNo(date: EditionDate): number {
  const [y, m, d] = parse(date);
  return (Date.UTC(y, m - 1, d) - Date.UTC(y, 0, 1)) / DAY_MS + 1;
}

/** Almanac block of the Page Spec. */
export function almanac(date: EditionDate) {
  const [y, m, d] = parse(date);
  const solar = SolarDay.fromYmd(y, m, d);
  const lunarDay = solar.getLunarDay();
  const lunarMonth = lunarDay.getLunarMonth();
  const cycle = lunarMonth.getLunarYear().getSixtyCycle();
  const term = solar.getTermDay();
  const { rise, set } = sunTimes(date);
  return {
    weekday: solar.getWeek().getIndex() || 7,
    lunar: {
      yearGanzhi: cycle.getName(),
      zodiac: cycle.getEarthBranch().getZodiac().getName(),
      month: lunarMonth.getName(),
      day: lunarDay.getName(),
    },
    jieqi: { current: term.getSolarTerm().getName(), dayIndex: term.getDayIndex() + 1 },
    sun: { rise: toLocalIso(rise), set: toLocalIso(set), place: BASE_PLACE.name },
  };
}

const CN_DIGITS = ["", "一", "二", "三", "四", "五", "六", "七", "八", "九"];
const MONTH_EN = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];
const WEEK_CN = ["", "星期一", "星期二", "星期三", "星期四", "星期五", "星期六", "星期日"];
const WEEK_EN = ["", "MON", "TUE", "WED", "THU", "FRI", "SAT", "SUN"];

/** 1..31 in plain Chinese numerals: 十一, 二十七. */
function cnNumber(n: number): string {
  if (n < 10) return CN_DIGITS[n]!;
  const tens = Math.floor(n / 10);
  return `${tens > 1 ? CN_DIGITS[tens] : ""}十${CN_DIGITS[n % 10]}`;
}

/** Day of month in calendar style: 廿七, 卅一. */
function cnDay(n: number): string {
  if (n <= 10 || n === 20 || n === 30) return cnNumber(n);
  const prefix = ["", "十", "廿", "卅"][Math.floor(n / 10)];
  return `${prefix}${CN_DIGITS[n % 10]}`;
}

/** Display strings used by date-like components. */
export function dateLabels(date: EditionDate) {
  const [y, m, d] = parse(date);
  const weekday = SolarDay.fromYmd(y, m, d).getWeek().getIndex() || 7;
  return {
    year: y,
    month: m,
    day: d,
    monthCn: `${cnNumber(m)}月`,
    monthEn: MONTH_EN[m - 1]!,
    dayCn: cnDay(d),
    fullCn: `${cnNumber(m)}月${cnNumber(d)}日`,
    weekdayCn: WEEK_CN[weekday]!,
    weekdayEn: WEEK_EN[weekday]!,
  };
}

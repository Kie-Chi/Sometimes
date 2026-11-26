import { describe, expect, it } from "vitest";
import {
  addDays,
  almanac,
  dateLabels,
  editionFor,
  editionNo,
  lifecycle,
  localDate,
  phaseAt,
  sunTimes,
  toLocalIso,
} from "./index";

const at = (iso: string) => new Date(iso);
const hm = (d: Date) => toLocalIso(d).slice(11, 16);

describe("dates", () => {
  it("uses the Asia/Shanghai calendar day", () => {
    expect(localDate(at("2026-11-26T16:30:00Z"))).toBe("2026-11-27");
    expect(localDate(at("2026-11-26T15:59:59Z"))).toBe("2026-11-26");
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(addDays("2028-03-01", -1)).toBe("2028-02-29");
  });

  it("numbers editions by day of year", () => {
    expect(editionNo("2026-11-27")).toBe(331);
    expect(editionNo("2026-01-01")).toBe(1);
    expect(editionNo("2028-12-31")).toBe(366);
  });

  it("rejects malformed dates", () => {
    expect(() => editionNo("2026-1-1")).toThrow(RangeError);
  });
});

describe("sun and lifecycle", () => {
  // Reference values agree with published Beijing almanacs to the minute.
  it("matches the Beijing sunrise and sunset", () => {
    const { rise, set } = sunTimes("2026-11-27");
    expect(hm(rise)).toBe("07:12");
    expect(hm(set)).toBe("16:51");
    const winter = sunTimes("2026-12-21");
    expect(hm(winter.rise)).toBe("07:32");
    expect(hm(winter.set)).toBe("16:52");
    const summer = sunTimes("2026-06-21");
    expect(hm(summer.rise)).toBe("04:46");
    expect(hm(summer.set)).toBe("19:46");
  });

  it("derives bind target and hard deadline", () => {
    const l = lifecycle("2026-11-27");
    expect(l.bindTarget.getTime() - l.sealsAt.getTime()).toBe(30 * 60_000);
    expect(hm(l.hardDeadline)).toBe(hm(new Date(sunTimes("2026-11-28").rise.getTime() - 3600_000)));
  });

  it("assigns fragments to the next sunset (BR-3)", () => {
    expect(editionFor(at("2026-11-27T01:00:00+08:00"))).toBe("2026-11-27");
    expect(editionFor(at("2026-11-27T16:50:00+08:00"))).toBe("2026-11-27");
    expect(editionFor(at("2026-11-27T16:52:00+08:00"))).toBe("2026-11-28");
    expect(editionFor(at("2026-11-27T23:59:00+08:00"))).toBe("2026-11-28");
  });

  it("reports the time-driven phase", () => {
    expect(phaseAt("2026-11-27", at("2026-11-27T06:00:00+08:00"))).toBe("pending");
    expect(phaseAt("2026-11-27", at("2026-11-27T12:00:00+08:00"))).toBe("live");
    expect(phaseAt("2026-11-27", at("2026-11-27T17:00:00+08:00"))).toBe("binding");
  });
});

describe("almanac", () => {
  it("builds the Page Spec almanac block", () => {
    expect(almanac("2026-11-27")).toEqual({
      weekday: 5,
      lunar: { yearGanzhi: "丙午", zodiac: "马", month: "十月", day: "十九" },
      jieqi: { current: "小雪", dayIndex: 6 },
      sun: { rise: "2026-11-27T07:12:00+08:00", set: "2026-11-27T16:51:00+08:00", place: "北京" },
    });
    expect(almanac("2026-11-29").weekday).toBe(7);
  });

  it("formats display labels", () => {
    expect(dateLabels("2026-11-27")).toMatchObject({
      monthCn: "十一月",
      monthEn: "NOV",
      dayCn: "廿七",
      fullCn: "十一月二十七日",
      weekdayCn: "星期五",
      weekdayEn: "FRI",
    });
    expect(dateLabels("2026-01-10").dayCn).toBe("十");
    expect(dateLabels("2026-01-31").dayCn).toBe("卅一");
    expect(dateLabels("2026-01-15").dayCn).toBe("十五");
  });
});

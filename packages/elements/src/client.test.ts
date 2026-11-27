import { SPEC_MAJOR, SPEC_VERSION } from "@sometimes/spec";
import { describe, expect, it } from "vitest";
import { storyFallback } from "./client";

const url = "https://cdn.example/editions/2026-12-07/r1/spec.json";

describe("spec version fallback", () => {
  it("draws specs up to its own major version", () => {
    expect(storyFallback(url, SPEC_VERSION)).toBeNull();
    expect(storyFallback(url, `${SPEC_MAJOR}.9`)).toBeNull();
    expect(storyFallback(url, "1.0")).toBeNull();
    expect(storyFallback(url, undefined)).toBeNull();
  });

  it("shows the stored story image for a higher major version", () => {
    expect(storyFallback(url, `${SPEC_MAJOR + 1}.0`)).toBe(
      "https://cdn.example/editions/2026-12-07/r1/story.png",
    );
    expect(storyFallback(`${url}?v=2`, `${SPEC_MAJOR + 1}.0`)).toMatch(/story\.png\?v=2$/);
  });
});

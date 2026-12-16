import { describe, expect, test } from "vitest";
import { entryId, entryLabel, journey, navigation, stackblitz } from "@/lib/content";
import { locate, pickActive } from "@/lib/scroll-spy";

describe("the page's map", () => {
  const ids = navigation.flatMap((item) => [item.id, ...(item.children ?? []).map((child) => child.id)]);

  test("every anchor is unique and usable in a URL", () => {
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of ids) expect(id).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/);
  });

  test("lists the sections in page order", () => {
    expect(navigation.map((item) => item.id)).toEqual([
      "about",
      "contact",
      "work",
      "ghost-typer",
      "learning-autocomplete",
      "career",
      "projects",
      "interests",
      "playground",
    ]);
  });

  test("the work and career sections list their entries, by short name", () => {
    const work = navigation.find((item) => item.id === "work");
    // The first entry is the section's introduction; the section link covers it.
    expect(work?.children?.map((child) => child.label)).toEqual(stackblitz.slice(1).map(entryLabel));
    expect(work?.children?.map((child) => child.id)).toEqual(["the-problem", "what-i-built", "the-evals", "what-it-changed", "open-source"]);

    const career = navigation.find((item) => item.id === "career");
    expect(career?.children?.map((child) => child.id)).toEqual(journey.map(entryId));
    expect(career?.children?.[0]).toEqual({ id: "github-and-vercel", label: "GitHub & Vercel" });
  });

  test("labels are short enough for a narrow rail", () => {
    for (const item of navigation.flatMap((entry) => [entry, ...(entry.children ?? [])])) {
      expect(item.label.length, item.label).toBeLessThanOrEqual(24);
      expect(item.label).not.toContain(":");
    }
  });
});

describe("locate", () => {
  test("a section is its own place", () => {
    const place = locate(navigation, "career");
    expect(place.index).toBe(5);
    expect(place.section.label).toBe("Career");
    expect(place.child).toBeUndefined();
  });

  test("an entry belongs to its section", () => {
    const place = locate(navigation, "the-evals");
    expect(place.index).toBe(2);
    expect(place.section.id).toBe("work");
    expect(place.child?.label).toBe("The evals");
  });

  test("an unknown anchor falls back to the first section", () => {
    expect(locate(navigation, "nope")).toEqual({ index: 0, section: navigation[0] });
  });

  test("the location bar's text fits a phone", () => {
    // About 36 characters fit at 390px beside the menu icon and the "3/9" counter.
    for (const section of navigation)
      for (const child of section.children ?? [])
        expect(`${section.label} › ${child.label}`.length, child.label).toBeLessThanOrEqual(36);
  });
});

describe("pickActive", () => {
  const anchors = (tops: number[]) => tops.map((top, i) => ({ id: `s${i}`, top }));

  test("nothing to pick from", () => {
    expect(pickActive([], 96, false)).toBeUndefined();
  });

  test("at the top of the page, the first section", () => {
    expect(pickActive(anchors([120, 900, 2000]), 96, false)).toBe("s0");
  });

  test("the last section that has reached the reading line", () => {
    expect(pickActive(anchors([-1500, -200, 96, 700]), 96, false)).toBe("s2");
    expect(pickActive(anchors([-1500, -200, 97, 700]), 96, false)).toBe("s1");
  });

  test("a long section stays active while the reader is inside it", () => {
    expect(pickActive(anchors([-4000, -3000, 1200]), 96, false)).toBe("s1");
  });

  test("at the bottom of the page, the last section even if it never reached the line", () => {
    expect(pickActive(anchors([-4000, -3000, 400]), 96, true)).toBe("s2");
  });
});

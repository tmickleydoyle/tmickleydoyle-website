import { existsSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, test } from "vitest";
import {
  VIDEO_THEMES,
  ghostTyper,
  interests,
  journey,
  learningAutocomplete,
  stackblitz,
} from "@/lib/content";

describe("recordings", () => {
  const entries = [...stackblitz, ghostTyper, learningAutocomplete, ...journey, ...interests];
  const videos = entries.flatMap((entry) => (entry.video ? [entry.video] : []));

  test("the learning autocomplete shows its recording", () => {
    expect(videos).toContain(learningAutocomplete.video);
  });

  test("every recording ships in both color themes, each with a poster", () => {
    for (const video of videos) {
      expect(video.base.startsWith("/"), video.base).toBe(true);
      for (const theme of VIDEO_THEMES) {
        for (const extension of ["mp4", "jpg"]) {
          const path = `${video.base}-${theme}.${extension}`;
          expect(existsSync(join(process.cwd(), "public", path)), path).toBe(true);
        }
      }
    }
  });

  test("every recording says what it shows and reserves its space", () => {
    for (const video of videos) {
      expect(video.label.length).toBeGreaterThan(20);
      expect(video.width).toBeGreaterThan(0);
      expect(video.height).toBeGreaterThan(0);
    }
  });
});

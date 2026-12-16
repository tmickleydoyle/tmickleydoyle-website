"use client";

import { useEffect, useRef, useState } from "react";
import { VIDEO_THEMES, type Video } from "@/lib/content";

/**
 * A silent screen recording that loops while it is on screen, like a GIF but
 * a fraction of the size. There are no player controls drawn over it, only a
 * [pause] link underneath; visitors who ask for reduced motion get [play]
 * instead and nothing moves until they press it.
 */
export function Recording({ video }: { video: Video }) {
  const container = useRef<HTMLDivElement>(null);
  // null until the reader presses the link; after that their choice wins.
  const [wanted, setWanted] = useState<boolean | null>(null);
  const [playing, setPlaying] = useState(false);

  useEffect(() => {
    const autoplay = !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    // The recording for the other color theme is hidden, which the observer
    // reports as off screen, so only the visible one ever plays.
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          const element = entry.target as HTMLVideoElement;
          if (entry.isIntersecting && (wanted ?? autoplay)) element.play().catch(() => {});
          else element.pause();
        }
      },
      { threshold: 0.4 }
    );
    container.current?.querySelectorAll("video").forEach((element) => observer.observe(element));
    return () => observer.disconnect();
  }, [wanted]);

  return (
    <div ref={container} className="mt-4">
      {VIDEO_THEMES.map((theme) => (
        <video
          key={theme}
          muted
          loop
          playsInline
          preload="none"
          poster={`${video.base}-${theme}.jpg`}
          width={video.width}
          height={video.height}
          aria-label={video.label}
          onPlay={() => setPlaying(true)}
          // The hidden recording also reports pauses; only the visible one counts.
          onPause={(event) => event.currentTarget.offsetParent && setPlaying(false)}
          className={`h-auto w-full rounded-md border border-term-border ${
            theme === "dark" ? "hidden dark:block" : "dark:hidden"
          }`}
        >
          <source src={`${video.base}-${theme}.mp4`} type="video/mp4" />
        </video>
      ))}
      <div className="mt-2 text-term-muted">
        <button
          type="button"
          onClick={() => setWanted(!playing)}
          className="text-term-link underline-offset-4 transition-colors hover:text-term-accent hover:underline"
        >
          [{playing ? "pause" : "play"}]
        </button>{" "}
        screen recording, no sound
      </div>
    </div>
  );
}

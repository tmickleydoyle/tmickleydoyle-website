"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";

// Index of the section whose command is being typed. Sections before it are
// done; sections after it are waiting. -1 until the browser takes over.
type Sequence = { active: number; advance: (from: number) => void };

// Height of the sticky title bar that covers the top of the viewport.
const TITLE_BAR_HEIGHT = 48;

const SequenceContext = createContext<Sequence>({ active: -1, advance: () => {} });

export function Prompt() {
  return (
    <span className="whitespace-nowrap text-term-prompt">
      <span className="hidden sm:inline">thomas@portfolio:</span>~$
    </span>
  );
}

export function TypedSequence({ count, children }: { count: number; children: ReactNode }) {
  const [active, setActive] = useState(-1);

  useEffect(() => {
    const animate = document.documentElement.dataset.typing === "1";
    const frame = requestAnimationFrame(() => setActive(animate ? 0 : count));
    if (!animate) return () => cancelAnimationFrame(frame);

    // Any key press skips the intro, so nobody has to wait for it. So does
    // jumping somewhere with the navigation, which sends "skip-intro".
    const skip = () => setActive(count);
    window.addEventListener("keydown", skip, { once: true });
    window.addEventListener("skip-intro", skip, { once: true });
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("keydown", skip);
      window.removeEventListener("skip-intro", skip);
    };
  }, [count]);

  useEffect(() => {
    if (active < count) return;
    delete document.documentElement.dataset.typing;
    try {
      sessionStorage.setItem("typed", "1");
    } catch {
      // Storage can be blocked; the intro just plays again next time.
    }
  }, [active, count]);

  const advance = useCallback(
    (from: number) => setActive((current) => (current === from ? from + 1 : current)),
    []
  );
  const value = useMemo(() => ({ active, advance }), [active, advance]);

  return <SequenceContext.Provider value={value}>{children}</SequenceContext.Provider>;
}

export function Section({
  index,
  command,
  id,
  children,
}: {
  index: number;
  command: string;
  /** An anchor, when the navigation links here. */
  id?: string;
  children: ReactNode;
}) {
  const { active, advance } = useContext(SequenceContext);
  const state = active === index ? "typing" : active > index ? "done" : "pending";
  const commandRef = useRef<HTMLDivElement>(null);
  const [typed, setTyped] = useState(0);

  useEffect(() => {
    if (state !== "typing" || !commandRef.current) return;

    let count = 0;
    let running = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const finish = () => advance(index);
    const tick = () => {
      if (count >= command.length) {
        timer = setTimeout(finish, 180);
        return;
      }
      count += 1;
      setTyped(count);
      timer = setTimeout(tick, 16 + Math.random() * 34);
    };

    // Type when the command scrolls into view. If the reader has already
    // scrolled past it (or it sits under the sticky title bar), print it at
    // once rather than make them wait.
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          if (!running) {
            running = true;
            timer = setTimeout(tick, 100);
          }
        } else if (entry.boundingClientRect.top < (entry.rootBounds?.top ?? 0)) {
          finish();
        } else {
          running = false;
          clearTimeout(timer);
        }
      },
      { rootMargin: `-${TITLE_BAR_HEIGHT}px 0px 0px 0px` }
    );
    observer.observe(commandRef.current);

    return () => {
      observer.disconnect();
      clearTimeout(timer);
    };
  }, [state, command, index, advance]);

  return (
    <section id={id} data-state={state} className="jump-target mb-8">
      <div ref={commandRef}>
        <Prompt />{" "}
        <span className="text-term-strong">
          {state === "typing" ? command.slice(0, typed) : command}
        </span>
        {state === "typing" && <span className="term-cursor" aria-hidden="true" />}
      </div>
      <div className="term-out mt-2">{children}</div>
    </section>
  );
}

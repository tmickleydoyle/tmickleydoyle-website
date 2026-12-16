"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { navigation, type NavItem } from "@/lib/content";
import { locate, pickActive } from "@/lib/scroll-spy";

// The page's navigation: a rail beside the terminal on wide screens, and a
// location bar under the title bar on narrow ones. Both show where the reader is.

const ANCHOR_IDS = navigation.flatMap((item) => [item.id, ...(item.children ?? []).map((child) => child.id)]);
// An anchor counts as reached once it is this close to the bottom of the sticky
// header. Small enough that a jump to a section doesn't also reach the entry under it.
const READING_GAP = 24;

// --- where the reader is: one scroll listener, shared by everything that asks

let activeId = ANCHOR_IDS[0];
let frame = 0;
const listeners = new Set<() => void>();

function measure() {
  frame = 0;
  const anchors = ANCHOR_IDS.flatMap((id) => {
    const element = document.getElementById(id);
    return element ? [{ id, top: element.getBoundingClientRect().top }] : [];
  });
  const atBottom = window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 2;
  // The header is taller on narrow screens, where it carries the location bar.
  const headerBottom = document.querySelector("header")?.getBoundingClientRect().bottom ?? 48;
  const next = pickActive(anchors, headerBottom + READING_GAP, atBottom) ?? ANCHOR_IDS[0];
  if (next !== activeId) {
    activeId = next;
    listeners.forEach((listener) => listener());
  }
}
const schedule = () => {
  frame ||= requestAnimationFrame(measure);
};

function subscribe(listener: () => void) {
  if (!listeners.size) {
    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", schedule);
  }
  listeners.add(listener);
  schedule();
  return () => {
    listeners.delete(listener);
    if (!listeners.size) {
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
    }
  };
}

const useActiveId = () =>
  useSyncExternalStore(
    subscribe,
    () => activeId,
    () => ANCHOR_IDS[0]
  );

// Jumping somewhere means the reader wants it now, not after the typed intro.
const skipIntro = () => window.dispatchEvent(new Event("skip-intro"));

/** `sheet`: the touch layout, with taller rows and two columns when there is room. */
function NavList({ sheet = false, onNavigate }: { sheet?: boolean; onNavigate?: () => void }) {
  const active = useActiveId();
  const position = ANCHOR_IDS.indexOf(active);

  const link = (item: NavItem, nested: boolean) => {
    const here = item.id === active;
    const holdsActive = item.children?.some((child) => child.id === active) ?? false;
    const passed = ANCHOR_IDS.indexOf(item.id) < position;
    // The left edge is a track: grey for what has been read, green for where
    // the reader is, faint for what is still ahead.
    const edge = here ? "border-term-prompt" : passed ? "border-term-muted" : "border-term-border";
    const text = here || holdsActive ? "text-term-strong" : "text-term-muted hover:text-term-strong";
    return (
      <a
        href={`#${item.id}`}
        aria-current={here ? "location" : undefined}
        onClick={() => {
          skipIntro();
          onNavigate?.();
        }}
        className={`block border-l-2 transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-term-link ${edge} ${text} ${nested ? "pl-6" : "pl-3"} ${sheet ? (nested ? "py-2" : "py-2.5") : "py-1"}`}
      >
        {item.label}
        {item.tag && <span className="ml-2 text-xs text-term-accent">{item.tag}</span>}
      </a>
    );
  };

  return (
    <ul className={sheet ? "sm:columns-2 sm:gap-x-6" : ""}>
      {navigation.map((item) => (
        <li key={item.id} className="break-inside-avoid">
          {link(item, false)}
          {item.children && (
            <ul className="text-[0.8125rem]">
              {item.children.map((child) => (
                <li key={child.id}>{link(child, true)}</li>
              ))}
            </ul>
          )}
        </li>
      ))}
    </ul>
  );
}

/** Wide screens: the map sits beside the terminal and stays in view. */
export function NavRail() {
  return (
    <nav
      aria-label="On this page"
      className="sticky top-0 hidden max-h-screen w-52 shrink-0 overflow-y-auto py-3 text-sm min-[1180px]:block"
    >
      <p className="mb-3 pl-3 text-xs uppercase tracking-widest text-term-faint">On this page</p>
      <NavList />
    </nav>
  );
}

/**
 * Narrow screens: a bar under the title bar that always says where the reader
 * is ("Work at StackBlitz › The evals, 3/9") and opens the same map as a sheet.
 */
export function NavMenu() {
  // Where the sheet starts (the bottom of the header) while it is open.
  const [sheetTop, setSheetTop] = useState<number | null>(null);
  const open = sheetTop !== null;
  const buttonRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLElement>(null);
  const { index, section, child } = locate(navigation, useActiveId());

  useEffect(() => {
    if (!open) return;
    // On a short screen the sheet scrolls; start it where the reader is.
    panelRef.current?.querySelector('[aria-current="location"]')?.scrollIntoView({ block: "nearest" });
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      setSheetTop(null);
      buttonRef.current?.focus();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open]);

  const toggle = () =>
    setSheetTop(open ? null : (buttonRef.current?.closest("header")?.getBoundingClientRect().bottom ?? 0));

  return (
    <div className="min-[1180px]:hidden">
      <button
        ref={buttonRef}
        type="button"
        aria-expanded={open}
        aria-controls="site-menu"
        aria-label={`On this page. You are in ${section.label}${child ? `, ${child.label}` : ""}: section ${index + 1} of ${navigation.length}`}
        onClick={toggle}
        className="flex h-10 w-full items-center gap-2 border-t border-term-border bg-term-bg px-3 text-left text-[0.8125rem] focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-term-link"
      >
        <span aria-hidden="true" className="text-term-muted">
          ≡
        </span>
        <span className="min-w-0 flex-1 truncate">
          <span className="text-term-strong">{section.label}</span>
          {child && (
            <>
              <span className="text-term-faint"> › </span>
              {child.label}
            </>
          )}
        </span>
        <span className="text-xs tabular-nums text-term-faint">
          {index + 1}/{navigation.length}
        </span>
        <span aria-hidden="true" className={`text-term-muted transition-transform ${open ? "rotate-180" : ""}`}>
          ▾
        </span>
      </button>
      {open && (
        <>
          {/* Dims the page under the sheet; a tap anywhere on it closes the sheet. */}
          <div
            aria-hidden="true"
            onClick={() => setSheetTop(null)}
            className="fixed inset-x-0 bottom-0 bg-black/40"
            style={{ top: sheetTop }}
          />
          <nav
            ref={panelRef}
            id="site-menu"
            aria-label="On this page"
            className="absolute inset-x-[-1px] top-full max-h-[calc(100dvh-7rem)] overflow-y-auto overscroll-contain rounded-b-lg border border-t-0 border-term-border bg-term-bg p-3 text-sm shadow-xl"
          >
            <NavList sheet onNavigate={() => setSheetTop(null)} />
          </nav>
        </>
      )}
    </div>
  );
}

/** A thin line under the title bar that fills as the page is read: the page has an end. */
export function ReadingProgress() {
  const barRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let pending = 0;
    const update = () => {
      pending = 0;
      const scrollable = document.documentElement.scrollHeight - window.innerHeight;
      const done = scrollable > 0 ? Math.min(1, window.scrollY / scrollable) : 0;
      if (barRef.current) barRef.current.style.transform = `scaleX(${done})`;
    };
    const onScroll = () => {
      pending ||= requestAnimationFrame(update);
    };
    update();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    return () => {
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
      cancelAnimationFrame(pending);
    };
  }, []);

  return (
    <div
      ref={barRef}
      aria-hidden="true"
      className="absolute inset-x-0 bottom-0 h-0.5 origin-left bg-term-prompt"
      style={{ transform: "scaleX(0)" }}
    />
  );
}

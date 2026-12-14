// Which part of the page is the reader in? Given where each anchor currently
// sits on screen, the answer is the last one that has reached the reading line.

export type AnchorPosition = { id: string; top: number };

type Nested<T> = { id: string; children?: T[] };
export type Place<T> = { index: number; section: T; child?: T };

/** The section an anchor belongs to (and the entry inside it, if it is one). Unknown ids fall back to the first section. */
export function locate<T extends Nested<T>>(items: T[], id: string): Place<T> {
  for (const [index, section] of items.entries()) {
    if (section.id === id) return { index, section };
    const child = section.children?.find((entry) => entry.id === id);
    if (child) return { index, section, child };
  }
  return { index: 0, section: items[0] };
}

/**
 * @param anchors every anchor, in page order, with its distance from the top of the viewport
 * @param line how far down the viewport an anchor must be to count as reached
 * @param atBottom true when the page can't scroll any further
 */
export function pickActive(anchors: AnchorPosition[], line: number, atBottom: boolean): string | undefined {
  if (!anchors.length) return undefined;
  // At the very bottom the last anchor may never reach the line, but it is where the reader is.
  if (atBottom) return anchors[anchors.length - 1].id;
  const reached = anchors.filter((anchor) => anchor.top <= line);
  return (reached[reached.length - 1] ?? anchors[0]).id;
}

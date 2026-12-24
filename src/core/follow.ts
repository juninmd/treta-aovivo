/** Close enough to the end to count as "reading the live edge": about two turns. */
const NEAR_END_PX = 120;

export interface ScrollState {
  top: number;
  lastTop: number;
  /** End of the list minus the bottom of the viewport: positive while the end is still below. */
  endBelow: number;
  viewport: number;
}

/** The end of the list is on screen or just under it. Content after the list does not count. */
export const isAtEnd = ({ endBelow, viewport }: Pick<ScrollState, "endBelow" | "viewport">): boolean =>
  endBelow <= NEAR_END_PX && endBelow > -viewport;

/**
 * Scrolling away from the end releases the tail, up or past it. New or growing turns also push the
 * end down, but they never move `top` backwards, so they do not count as leaving.
 */
export function followsTail(following: boolean, scroll: ScrollState): boolean {
  if (isAtEnd(scroll)) return true;
  if (scroll.endBelow < 0) return false;
  return following && scroll.top >= scroll.lastTop;
}

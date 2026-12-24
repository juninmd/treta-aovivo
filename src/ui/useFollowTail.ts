import { useCallback, useEffect, useRef, useState } from "react";
import { followsTail, isAtEnd } from "../core/follow";

/** Where the end marker sits in the box that scrolls: the column on wide screens, the page on narrow ones. */
function measure(end: Element) {
  let box = end.parentElement;
  while (box && !/auto|scroll/.test(getComputedStyle(box).overflowY)) box = box.parentElement;
  const bottom = end.getBoundingClientRect().bottom;
  if (!box || box === document.body || box === document.documentElement) {
    return { top: window.scrollY, endBelow: bottom - window.innerHeight, viewport: window.innerHeight };
  }
  return { top: box.scrollTop, endBelow: bottom - box.getBoundingClientRect().bottom, viewport: box.clientHeight };
}

/**
 * Keeps a growing list pinned to its end only while the reader is already there.
 * Scroll away and the list stops moving; `unseen` counts what arrived meanwhile.
 * `view` names what is listed: when it changes, or the list restarts, nothing is unseen.
 */
export function useFollowTail(count: number, view: string) {
  const end = useRef<HTMLDivElement>(null);
  const following = useRef(true);
  const seen = useRef(count);
  const latest = useRef(count);
  const listed = useRef(view);
  const [unseen, setUnseen] = useState(0);

  const markSeen = useCallback(() => {
    seen.current = latest.current;
    setUnseen(0);
  }, []);

  const toEnd = useCallback(() => {
    following.current = true;
    markSeen();
    end.current?.scrollIntoView({ block: "end", behavior: "smooth" });
  }, [markSeen]);

  useEffect(() => {
    let lastTop = 0;
    // Capture phase: scroll events do not bubble, and either box can be the one moving.
    const onScroll = () => {
      if (!end.current) return;
      const scroll = measure(end.current);
      following.current = followsTail(following.current, { ...scroll, lastTop });
      lastTop = scroll.top;
      if (following.current) markSeen();
    };
    window.addEventListener("scroll", onScroll, { capture: true, passive: true });
    return () => window.removeEventListener("scroll", onScroll, { capture: true });
  }, [markSeen]);

  useEffect(() => {
    const restarted = listed.current !== view || count < latest.current;
    latest.current = count;
    listed.current = view;
    if (restarted && end.current) {
      following.current = isAtEnd(measure(end.current));
      markSeen();
    }
    if (following.current) toEnd();
    else setUnseen(count - seen.current);
  }, [count, view, markSeen, toEnd]);

  return { end, unseen, jump: toEnd };
}

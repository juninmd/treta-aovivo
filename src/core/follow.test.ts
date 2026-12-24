import { describe, expect, it } from "vitest";
import { followsTail } from "./follow";

const viewport = 800;

describe("followsTail", () => {
  it("releases the tail when the reader scrolls up", () => {
    expect(followsTail(true, { top: 300, lastTop: 900, endBelow: 700, viewport })).toBe(false);
  });

  it("stays released while new turns arrive below", () => {
    expect(followsTail(false, { top: 300, lastTop: 300, endBelow: 1100, viewport })).toBe(false);
  });

  it("keeps following when a tall turn opens a gap or the smooth scroll is halfway", () => {
    expect(followsTail(true, { top: 950, lastTop: 900, endBelow: 400, viewport })).toBe(true);
    expect(followsTail(true, { top: 900, lastTop: 900, endBelow: 400, viewport })).toBe(true);
  });

  it("follows again when the reader comes back near the end, even with the scoreboard below it", () => {
    expect(followsTail(false, { top: 1000, lastTop: 800, endBelow: 90, viewport })).toBe(true);
    expect(followsTail(false, { top: 3000, lastTop: 2000, endBelow: -300, viewport })).toBe(true);
  });

  it("does not pull back a reader who went past the transcript, to the scoreboard", () => {
    expect(followsTail(true, { top: 3800, lastTop: 3000, endBelow: -1100, viewport })).toBe(false);
  });
});

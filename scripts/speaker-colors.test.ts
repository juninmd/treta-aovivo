import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { SPEAKER_COLORS, speakerColor } from "../src/ui/common";

type Rgb = number[];
const css = readFileSync(new URL("../src/styles.css", import.meta.url), "utf8");
const themes = { dark: css.split("prefers-color-scheme: light")[0], light: css.split("prefers-color-scheme: light")[1] };
const token = (theme: string, name: string): Rgb => {
  const hex = theme.match(new RegExp(`--${name}: #([0-9a-f]{6});`))?.[1];
  if (!hex) throw new Error(`--${name} is missing`);
  return [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
};
const times = (m: number[][], c: Rgb) => m.map((row) => row.reduce((sum, k, i) => sum + k * c[i], 0));
const contrast = (a: Rgb, b: Rgb) => {
  const [hi, lo] = [a, b].map((c) => times([[0.2126, 0.7152, 0.0722]], c)[0]).sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};
/** Perceived distance (OKLab x 100): about 2 is the smallest difference an eye notices side by side. */
const distance = (a: Rgb, b: Rgb) => {
  const lab = (c: Rgb) => times(
    [[0.2104542553, 0.793617785, -0.0040720468], [1.9779984951, -2.428592205, 0.4505937099], [0.0259040371, 0.7827717662, -0.808675766]],
    times([[0.4122214708, 0.5363325363, 0.0514459929], [0.2119034982, 0.6806995451, 0.1073969566], [0.0883024619, 0.2817188376, 0.6299787005]], c).map(Math.cbrt),
  );
  const [x, y] = [lab(a), lab(b)];
  return 100 * Math.hypot(...x.map((v, i) => v - y[i]));
};
/** Red-green colour blindness (Machado et al. 2009, full severity). */
const SIGHT: Record<string, number[][]> = {
  usual: [[1, 0, 0], [0, 1, 0], [0, 0, 1]],
  deuteranopia: [[0.367322, 0.860646, -0.227968], [0.280085, 0.672501, 0.047413], [-0.01182, 0.04294, 0.968881]],
  protanopia: [[0.152286, 1.052583, -0.204868], [0.114503, 0.786281, 0.099216], [-0.003882, -0.048116, 1.051998]],
};

describe("speaker colours", () => {
  it("eight voices get eight colours, and the ninth starts over", () => {
    expect(new Set(Array.from({ length: 8 }, (_, id) => speakerColor(id))).size).toBe(8);
    expect(speakerColor(8)).toBe(speakerColor(0));
  });

  describe.each(Object.entries(themes))("%s theme", (_, theme) => {
    const colours = () => Array.from({ length: SPEAKER_COLORS }, (_, i) => token(theme, `s${i + 1}`));

    it("a name in any of them is readable (4.5:1)", () => {
      for (const c of colours()) for (const bg of ["bg", "panel"]) expect(contrast(c, token(theme, bg))).toBeGreaterThanOrEqual(4.5);
    });

    it.each(Object.entries(SIGHT))("no two look alike with %s sight", (_, sight) => {
      const seen = colours().map((c) => times(sight, c).map((v) => Math.min(1, Math.max(0, v))));
      seen.forEach((a, i) => seen.slice(i + 1).forEach((b) => expect(distance(a, b)).toBeGreaterThan(7)));
    });
  });
});

import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

describe("UI assets stay local", () => {
  it.each(["src/styles.css", "src/fonts.css", "src/ui/sonido-bridge.css", "index.html"])("%s loads nothing from another host", (path) => {
    expect(read(path)).not.toMatch(/(?:@import\s+|url\(|src=|href=)["']?(?:https?:)?\/\//);
  });

  it("the CSP allows styles and fonts only from the app itself", () => {
    const csp: string = JSON.parse(read("src-tauri/tauri.conf.json")).app.security.csp;
    const directive = (name: string) => csp.split(";").map((d) => d.trim()).find((d) => d.startsWith(name));
    expect(directive("style-src")).toBe("style-src 'self' 'unsafe-inline'");
    expect(directive("font-src")).toBe("font-src 'self'");
  });
});

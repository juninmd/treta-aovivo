import { describe, expect, it, vi } from "vitest";

const plugin = vi.hoisted(() => ({ fetch: vi.fn() }));
vi.mock("@tauri-apps/plugin-http", () => plugin);
vi.mock("@tauri-apps/api/core", () => ({ invoke: vi.fn(), Channel: class {} }));
const { httpFetch } = await import("./tauri");

describe("httpFetch", () => {
  it("explains a host the app may not call instead of the plugin's scope message", async () => {
    plugin.fetch.mockRejectedValueOnce("url not allowed on the configured scope: http://192.0.2.10:4000/v1/models");
    await expect(httpFetch("http://192.0.2.10:4000/v1/models")).rejects.toThrow(/só fala com https/);
  });
  it("passes any other failure through", async () => {
    const down = new Error("error sending request");
    plugin.fetch.mockRejectedValueOnce(down);
    await expect(httpFetch("https://api.exemplo.com/v1/models")).rejects.toBe(down);
  });
});

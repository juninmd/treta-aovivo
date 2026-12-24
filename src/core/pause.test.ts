import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { keyIsPrivate, parseBaseURL } from "./endpoints";
import { afterPause, TYPING_PAUSE_MS } from "./pause";
import { listModels, type FetchFn } from "./providers";

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

const auth = (init?: RequestInit) => new Headers(init?.headers).get("authorization");

describe("listing models while the user types", () => {
  it("sends one request, to the finished address, instead of the key to every prefix", async () => {
    const sent: string[] = [];
    const fake = (async (url: string, init?: RequestInit) => {
      sent.push(`${url} ${auth(init)}`);
      return Response.json({ data: [] });
    }) as FetchFn;
    let cancel = () => {};
    const url = "https://api.exemplo.com/v1";
    for (let i = 1; i <= url.length; i++) {
      cancel();
      const typed = url.slice(0, i);
      cancel = afterPause((signal) => parseBaseURL(typed) && listModels({ baseURL: typed, apiKey: "fake-key-1" }, fake, signal));
      vi.advanceTimersByTime(80);
    }
    await vi.advanceTimersByTimeAsync(TYPING_PAUSE_MS);
    expect(sent).toEqual(["https://api.exemplo.com/v1/models Bearer fake-key-1"]);
  });

  it("cancels the request still running for an older address", async () => {
    const signals: AbortSignal[] = [];
    const slow = ((_url: string, init?: RequestInit) => {
      signals.push(init!.signal!);
      return new Promise(() => {});
    }) as FetchFn;
    const list = (baseURL: string) => afterPause((signal) => listModels({ baseURL }, slow, signal), 10);
    const cancel = list("https://old.example/v1");
    vi.advanceTimersByTime(10);
    cancel();
    list("https://new.example/v1");
    vi.advanceTimersByTime(10);
    expect(signals.map((s) => s.aborted)).toEqual([true, false]);
  });
});

describe("where the key may go", () => {
  it.each([
    ["https://api.exemplo.com/v1", "Bearer fake-key-1"],
    ["http://localhost:11434/v1", "Bearer fake-key-1"],
    ["http://127.0.0.1:4000/v1", "Bearer fake-key-1"],
    ["http://[::1]:4000/v1", "Bearer fake-key-1"],
    ["http://192.0.2.10:4000/v1", null],
    ["http://localhost.evil.example/v1", null],
  ])("%s receives %s", async (baseURL, expected) => {
    let got: string | null = "never called";
    await listModels({ baseURL, apiKey: "fake-key-1" }, (async (_u: string, init?: RequestInit) => {
      got = auth(init);
      return Response.json({ data: [] });
    }) as FetchFn);
    expect(got).toBe(expected);
    expect(keyIsPrivate(baseURL)).toBe(expected !== null);
  });

  it("an incomplete address is not a base URL yet", () => {
    for (const url of ["", "http", "https://", "ftp://x"]) expect(parseBaseURL(url)).toBeNull();
  });
});

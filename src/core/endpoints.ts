/** The typed base URL, or null while it is not a complete http(s) address. */
export function parseBaseURL(baseURL: string): URL | null {
  try {
    const u = new URL(baseURL.trim());
    return u.protocol === "http:" || u.protocol === "https:" ? u : null;
  } catch {
    return null;
  }
}

/** A key only travels encrypted, or to this same machine. */
export function keyIsPrivate(baseURL: string): boolean {
  const u = parseBaseURL(baseURL);
  return u?.protocol === "https:" || ["localhost", "127.0.0.1", "[::1]"].includes(u?.hostname ?? "");
}

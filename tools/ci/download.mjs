/** The bytes at a URL. A network error, a busy server, or a rate limit gets more attempts. */
export async function download(url, { attempts = 4, wait = 2000, fetch = globalThis.fetch } = {}) {
  for (let attempt = 1; ; attempt += 1) {
    let problem;
    let again = true;
    try {
      const response = await fetch(url, { redirect: "follow" });
      if (response.ok) return Buffer.from(await response.arrayBuffer());
      problem = `HTTP ${response.status}`;
      again = response.status >= 500 || response.status === 429;
    } catch (error) {
      problem = error.cause?.message ?? error.message;
    }
    if (!again || attempt === attempts) {
      throw new Error(`download of ${url} failed with ${problem}`);
    }
    // Twice as long each time.
    await new Promise((resolve) => setTimeout(resolve, wait * 2 ** (attempt - 1)));
  }
}

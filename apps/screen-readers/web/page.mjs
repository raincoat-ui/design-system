// The web reference app, served to a browser that a screen reader drives. Nothing else may touch the
// browser: an automation tool would take the keyboard away from the screen reader. So the page itself
// says where focus is, through a script that this server adds to it, and goes to the next screen when
// it is told to.
import { createReadStream, readFileSync, statSync } from "node:fs";
import { createServer } from "node:http";
import { extname, join, normalize } from "node:path";

const TYPES = {
  ".css": "text/css",
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript",
  ".svg": "image/svg+xml",
  ".woff2": "font/woff2",
};

/** Runs in the page: answers questions from this server, one after another. */
function agent() {
  const send = (message) =>
    fetch("/__audit", { method: "POST", body: JSON.stringify(message) }).catch(() => {});
  window.__name = (element) => {
    if (!element || element === document.body || element === document.documentElement) return null;
    const label = element.labels?.[0]?.textContent;
    const text = element.getAttribute("aria-label") ?? label ?? element.textContent ?? "";
    const role = element.getAttribute("role") ?? element.tagName.toLowerCase();
    return `${role} ${JSON.stringify(text.trim().split("\n")[0].slice(0, 60))}`;
  };
  // Which keys reached the page: a screen reader, or the browser around the page, can have them.
  window.__keys = [];
  addEventListener("keydown", (event) => window.__keys.push(event.key), true);
  const listen = async () => {
    for (;;) {
      let task;
      try {
        task = await (await fetch("/__audit/next")).json();
      } catch {
        await new Promise((resolve) => setTimeout(resolve, 250));
        continue;
      }
      if (task.go) {
        location.assign(task.go);
        return;
      }
      if (!task.run) continue;
      let value;
      let error;
      try {
        // biome-ignore lint/security/noGlobalEval: the questions come from this repository's own script.
        value = await globalThis.eval(task.run);
      } catch (cause) {
        error = String(cause);
      }
      await send({ id: task.id, value: value ?? null, error });
    }
  };
  addEventListener("load", () => {
    send({ loaded: location.pathname });
    listen();
  });
}

/** Serves the built app in `folder`. `run` asks the page something, `go` opens a screen. */
export async function servePage(folder) {
  const waiting = []; // the page's open request for its next task
  const tasks = [];
  const answers = new Map();
  let loaded;
  let next = 1;

  const hand = () => {
    while (tasks.length > 0 && waiting.length > 0) {
      waiting.shift().end(JSON.stringify(tasks.shift()));
    }
  };
  const server = createServer((request, response) => {
    const { pathname } = new URL(request.url, "http://localhost");
    if (pathname === "/__audit/next") {
      response.setHeader("content-type", "application/json");
      waiting.push(response);
      response.on("close", () => {
        const index = waiting.indexOf(response);
        if (index !== -1) waiting.splice(index, 1);
      });
      hand();
      return;
    }
    if (pathname === "/__audit") {
      let body = "";
      request.on("data", (part) => {
        body += part;
      });
      request.on("end", () => {
        response.end();
        const message = JSON.parse(body);
        if (message.loaded !== undefined) loaded?.(message.loaded);
        else answers.get(message.id)?.(message);
      });
      return;
    }
    const file = join(folder, normalize(pathname));
    if (extname(file) && statSync(file, { throwIfNoEntry: false })?.isFile()) {
      response.setHeader("content-type", TYPES[extname(file)] ?? "application/octet-stream");
      createReadStream(file).pipe(response);
      return;
    }
    if (extname(file)) {
      response.statusCode = 404;
      response.end();
      return;
    }
    // Every other path is a screen of the app, which reads the path itself.
    const html = readFileSync(join(folder, "index.html"), "utf8");
    response.setHeader("content-type", TYPES[".html"]);
    response.end(html.replace("<head>", () => `<head><script>(${agent})()</script>`));
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address();

  const within = (seconds, what, start) =>
    new Promise((resolve, reject) => {
      const timer = setTimeout(
        () => reject(new Error(`${what}: no answer in ${seconds} s`)),
        seconds * 1000,
      );
      start((value) => {
        clearTimeout(timer);
        resolve(value);
      });
    });

  return {
    url: `http://127.0.0.1:${port}`,
    close: () => server.closeAllConnections() ?? server.close(),
    /** Waits until the page of a screen has loaded. */
    opened: () =>
      within(60, "The page did not load", (done) => {
        loaded = done;
      }),
    async go(path) {
      const arrival = this.opened();
      tasks.push({ go: path });
      hand();
      return arrival;
    },
    async run(code) {
      const id = next++;
      const { value, error } = await within(20, code, (done) => {
        answers.set(id, done);
        tasks.push({ id, run: code });
        hand();
      });
      answers.delete(id);
      if (error) throw new Error(`${code}: ${error}`);
      return value;
    },
    focus() {
      return this.run("__name(document.activeElement)");
    },
  };
}

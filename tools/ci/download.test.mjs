import assert from "node:assert/strict";
import { test } from "node:test";
import { download } from "./download.mjs";

/** A server that gives each answer once, in order, and counts the requests. */
function server(...answers) {
  const fetch = async () => {
    const answer = answers[fetch.requests];
    fetch.requests += 1;
    if (answer instanceof Error) throw answer;
    return answer;
  };
  fetch.requests = 0;
  return fetch;
}

const url = "https://example.com/tool";

test("a busy server and a lost connection get another attempt", async () => {
  const fetch = server(
    new Response("", { status: 504 }),
    new TypeError("fetch failed", { cause: new Error("socket hang up") }),
    new Response("tool"),
  );
  assert.equal((await download(url, { fetch, wait: 1 })).toString(), "tool");
  assert.equal(fetch.requests, 3);
});

test("it gives up after the last attempt and says why", async () => {
  const fetch = server(...Array.from({ length: 5 }, () => new Response("", { status: 504 })));
  await assert.rejects(
    download(url, { fetch, wait: 1 }),
    /example\.com\/tool failed with HTTP 504/,
  );
  assert.equal(fetch.requests, 4);
});

test("a file that is not there is not asked for again", async () => {
  const fetch = server(new Response("", { status: 404 }));
  await assert.rejects(download(url, { fetch, wait: 1 }), /HTTP 404/);
  assert.equal(fetch.requests, 1);
});

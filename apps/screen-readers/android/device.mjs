// An Android emulator with TalkBack on: what TalkBack says, and a finger on the screen.
//
// What it says comes from the speech engine in engine/, which TalkBack hands every word to. The
// finger is a touchscreen of its own, made with Android's shell tool `uinput`: TalkBack takes its
// touches for those of a person, which it does not do with `adb shell input`.
import { execFileSync, spawn } from "node:child_process";
import { writeFileSync } from "node:fs";
import { createInterface } from "node:readline";

const TALKBACK = "com.google.android.marvin.talkback";
const SERVICE = `${TALKBACK}/${TALKBACK}.TalkBackService`;
const ENGINE = "io.github.raincoatui.hearing";

export const wait = (ms) => new Promise((done) => setTimeout(done, ms));

export function adb(...options) {
  return execFileSync("adb", options, { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
}
export const shell = (command) => adb("shell", command).trim();

// Event types and codes of Linux's input system, by number.
const SYNC = [0, 0, 0];
const touch = (id) => [3, 57, id];
const at = (x, y) => [3, 53, x, 3, 54, y];
const finger = (down) => [1, 330, down ? 1 : 0];

/** A touchscreen of 10,000 by 10,000, which Android stretches over the display. */
const axis = (code, maximum) => ({
  code,
  info: { value: 0, minimum: 0, maximum, fuzz: 0, flat: 0, resolution: 0 },
});
const TOUCHSCREEN = {
  id: 1,
  command: "register",
  name: "Raincoat finger",
  vid: 0x18d1,
  pid: 1,
  bus: "usb",
  configuration: [
    { type: 100, data: [1, 3] },
    { type: 101, data: [330] },
    { type: 103, data: [47, 53, 54, 57] },
    { type: 110, data: [1] },
  ],
  abs_info: [axis(47, 9), axis(53, 9999), axis(54, 9999), axis(57, 65535)],
};

/** Turns TalkBack on with our speech engine, and answers with what it says and how to touch. */
export async function talkBack() {
  shell(`settings put secure tts_default_synth ${ENGINE}`);
  // It asks for the permission to send notifications when it comes on, over the app.
  shell(`pm grant ${TALKBACK} android.permission.POST_NOTIFICATIONS || true`);

  const spoken = [];
  let speaking = 0;
  let last = Date.now();
  adb("logcat", "-c");
  const log = spawn("adb", ["logcat", "-v", "raw", "-s", "Hearing:I"]);
  createInterface({ input: log.stdout }).on("line", (line) => {
    if (!line.startsWith("{")) return;
    const { what, text } = JSON.parse(line);
    last = Date.now();
    if (what === "says") {
      speaking += 1;
      spoken.push(text);
    } else {
      speaking = Math.max(0, speaking - 1);
      if (what === "cut off") spoken.push(`[cut off: ${text.slice(0, 40)}]`);
    }
  });

  const input = spawn("adb", ["shell", "uinput -"], { stdio: ["pipe", "ignore", "inherit"] });
  let touches = 0;
  const send = (...commands) => {
    for (const command of commands) input.stdin.write(`${JSON.stringify({ id: 1, ...command })}\n`);
  };
  const inject = (...events) => ({ command: "inject", events: events.flat() });
  const pause = (duration) => ({ command: "delay", duration });
  send(TOUCHSCREEN);
  await wait(1500);
  // The first events of a new device come in late.
  for (let i = 0; i < 10; i++) send(inject(SYNC), pause(8));

  shell(`settings put secure enabled_accessibility_services ${SERVICE}`);
  shell("settings put secure accessibility_enabled 1");

  return {
    version: shell(`dumpsys package ${TALKBACK} | grep -m1 versionName`),
    on: () => shell("dumpsys accessibility").includes("TalkBack"),
    /** Waits until it is quiet, and answers with everything heard since the last time. */
    async heard({ quiet = 900, most = 15000 } = {}) {
      const start = Date.now();
      last = Math.max(last, start);
      while (Date.now() - start < most) {
        if (speaking === 0 && Date.now() - last > quiet) break;
        await wait(50);
      }
      speaking = 0;
      return spoken.splice(0);
    },
    /** One finger from here to there, in hundredths of the screen. */
    async swipe([fromX, fromY], [toX, toY]) {
      const steps = 6;
      send(inject(touch(++touches), at(fromX * 100, fromY * 100), finger(true), SYNC), pause(8));
      for (let i = 1; i <= steps; i++) {
        const along = (from, to) => Math.round((from + ((to - from) * i) / steps) * 100);
        send(inject(at(along(fromX, toX), along(fromY, toY)), SYNC), pause(8));
      }
      send(inject(touch(-1), finger(false), SYNC), pause(8));
      await wait(100);
    },
    /** Two quick taps, anywhere: TalkBack activates what it is on. */
    async doubleTap(x = 50, y = 50) {
      for (let i = 0; i < 2; i++) {
        send(
          inject(touch(++touches), at(x * 100, y * 100), finger(true), SYNC),
          pause(40),
          inject(touch(-1), finger(false), SYNC),
          pause(80),
        );
      }
      await wait(300);
    },
    /** One finger that rests on a place: TalkBack goes to what is there. */
    async touchAt(x, y) {
      send(
        inject(touch(++touches), at(Math.round(x * 100), Math.round(y * 100)), finger(true), SYNC),
        pause(400),
        inject(touch(-1), finger(false), SYNC),
        pause(8),
      );
      await wait(500);
    },
    picture: (file) =>
      writeFileSync(
        file,
        execFileSync("adb", ["exec-out", "screencap", "-p"], { maxBuffer: 64 * 1024 * 1024 }),
      ),
    close() {
      shell("settings delete secure enabled_accessibility_services");
      shell("settings put secure accessibility_enabled 0");
      input.stdin.end();
      log.kill();
    },
  };
}

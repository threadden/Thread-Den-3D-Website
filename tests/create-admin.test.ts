import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { EventEmitter } from "node:events";
import path from "node:path";
import { Writable } from "node:stream";
import { test } from "node:test";
import {
  AdminCliError,
  parseAdminEmailArg,
  promptAndConfirmPassword,
  validateAdminPassword,
  type PromptIO,
} from "../scripts/create-admin";

class FakeTtyInput extends EventEmitter {
  isTTY = true;
  isRaw = false;
  paused = true;
  rawHistory: boolean[] = [];

  setRawMode(mode: boolean) {
    this.isRaw = mode;
    this.rawHistory.push(mode);
  }
  isPaused() {
    return this.paused;
  }
  resume() {
    this.paused = false;
  }
  pause() {
    this.paused = true;
  }
  send(chunk: string | Buffer) {
    this.emit("data", chunk);
  }
}

class CaptureOutput extends Writable {
  text = "";
  _write(chunk: Buffer | string, _enc: BufferEncoding, cb: () => void) {
    this.text += chunk.toString();
    cb();
  }
}

function makeFakeTty(): { input: FakeTtyInput; output: CaptureOutput; io: PromptIO } {
  const input = new FakeTtyInput();
  const output = new CaptureOutput();
  return { input, output, io: { input: input as unknown as PromptIO["input"], output } };
}

test("parseAdminEmailArg accepts only one normalized email and rejects CLI passwords", () => {
  assert.equal(parseAdminEmailArg(["  Admin@ThreadDen.IN  "]), "admin@threadden.in");
  assert.throws(() => parseAdminEmailArg([]), (e: unknown) => e instanceof AdminCliError && e.exitCode === 1);
  assert.throws(
    () => parseAdminEmailArg(["admin@threadden.in", "secret-pass-123"]),
    (e: unknown) => e instanceof AdminCliError && /Do not pass the password/.test(e.message) && !e.message.includes("secret-pass-123"),
  );
  assert.throws(() => parseAdminEmailArg(["not-an-email"]), AdminCliError);
});

test("validateAdminPassword enforces minimum length, max length, and confirmation match without leaking values", () => {
  const short = "shortpw1!";
  assert.throws(() => validateAdminPassword(short, short), (e: unknown) => e instanceof AdminCliError && !e.message.includes(short));
  const ok = "Strong-Pass-1234!";
  assert.equal(validateAdminPassword(ok, ok), ok);
  assert.throws(
    () => validateAdminPassword(ok, "Different-Pass-1234!"),
    (e: unknown) => e instanceof AdminCliError && /do not match/i.test(e.message) && !e.message.includes(ok),
  );
  const tooLong = "x".repeat(201);
  assert.throws(() => validateAdminPassword(tooLong, tooLong), (e: unknown) => e instanceof AdminCliError && /under 200/i.test(e.message));
});

test("TTY prompt hides password, supports backspace, ignores arrow escapes, confirms twice, and restores raw mode", async () => {
  const { input, output, io } = makeFakeTty();
  const p = promptAndConfirmPassword(io);

  // First prompt: type with a typo, backspace, arrow escape, pasted suffix, then Enter
  await new Promise((r) => setImmediate(r));
  assert.equal(input.isRaw, true);
  input.send("ThreadX");
  input.send("\x7f"); // backspace 'X'
  input.send("\x1b[A"); // arrow up escape (ignored)
  input.send("Den!2027");
  input.send("\r");

  // Second prompt: matching confirmation
  await new Promise((r) => setImmediate(r));
  input.send("ThreadDen!2027\n");

  const result = await p;
  assert.equal(result, "ThreadDen!2027");
  assert.equal(output.text.includes("ThreadDen"), false, "Password must never be echoed");
  assert.equal(output.text.includes("2027"), false, "Password must never be echoed");
  assert.equal(input.isRaw, false, "Raw mode must be restored");
  assert.equal(input.paused, true, "Paused state must be restored");
});

test("TTY prompt handles Ctrl+C cancellation safely and restores raw mode", async () => {
  const { input, output, io } = makeFakeTty();
  const p = promptAndConfirmPassword(io);

  await new Promise((r) => setImmediate(r));
  input.send("SecretPartial");
  input.send("\x03"); // Ctrl+C

  await assert.rejects(
    p,
    (e: unknown) => e instanceof AdminCliError && e.exitCode === 130 && /Cancelled/.test(e.message) && !e.message.includes("SecretPartial"),
  );
  assert.equal(output.text.includes("SecretPartial"), false);
  assert.equal(input.isRaw, false);
});

test("CLI rejects extra password arg, short password, mismatch, and EOF without connecting to DB", () => {
  const tsxBin = path.resolve(process.cwd(), "node_modules", ".bin", "tsx");
  const script = path.resolve(process.cwd(), "scripts", "create-admin.ts");
  const env = { ...process.env, DATABASE_URL: "", DIRECT_URL: "", PGLITE_DIR: "/nonexistent-must-not-open" };

  // Extra password argument refused
  const rArg = spawnSync(tsxBin, [script, "admin@example.com", "leaked-arg-123"], { env, encoding: "utf8" });
  assert.equal(rArg.status, 1);
  assert.match(rArg.stderr, /Do not pass the password/);
  assert.equal((rArg.stdout + rArg.stderr).includes("leaked-arg-123"), false);

  // Short password rejected on first prompt
  const rShort = spawnSync(tsxBin, [script, "admin@example.com"], { input: "short123\n", env, encoding: "utf8" });
  assert.equal(rShort.status, 1);
  assert.match(rShort.stderr, /at least 10 characters/);
  assert.equal((rShort.stdout + rShort.stderr).includes("short123"), false);

  // Mismatched confirmation rejected without exposing password
  const rMismatch = spawnSync(tsxBin, [script, "admin@example.com"], {
    input: "HiddenPassword-One!\nHiddenPassword-Two!\n",
    env,
    encoding: "utf8",
  });
  assert.equal(rMismatch.status, 1);
  assert.match(rMismatch.stderr, /do not match/i);
  assert.equal((rMismatch.stdout + rMismatch.stderr).includes("HiddenPassword"), false);

  // EOF cancellation exits cleanly with 130
  const rEof = spawnSync(tsxBin, [script, "admin@example.com"], { input: "", env, encoding: "utf8" });
  assert.equal(rEof.status, 130);
  assert.match(rEof.stderr, /Cancelled/);
});

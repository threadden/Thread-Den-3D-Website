/** npm run admin:create -- you@example.com   (prompts interactively for a hidden password twice; stop the dev server first when using the embedded database) */
import { existsSync } from "node:fs";
import path from "node:path";
import { StringDecoder } from "node:string_decoder";
import { fileURLToPath } from "node:url";

export const MIN_PASSWORD_LENGTH = 10;
export const MAX_PASSWORD_LENGTH = 200;

export class AdminCliError extends Error {
  exitCode: number;
  constructor(message: string, exitCode = 1) {
    super(message);
    this.name = "AdminCliError";
    this.exitCode = exitCode;
  }
}

export type PromptIO = {
  input: NodeJS.ReadableStream & { isTTY?: boolean; isRaw?: boolean; isPaused?: () => boolean; setRawMode?: (mode: boolean) => unknown; resume?: () => unknown; pause?: () => unknown };
  output: NodeJS.WritableStream;
};

/** Validates that only the email was supplied on the command line (never a password). */
export function parseAdminEmailArg(argv: string[]): string {
  if (argv.length === 0) {
    throw new AdminCliError("Usage: npm run admin:create -- <admin-email>\nThe password is entered securely at the prompt.", 1);
  }
  if (argv.length > 1) {
    throw new AdminCliError("Do not pass the password as a command-line argument. Usage: npm run admin:create -- <admin-email>", 1);
  }
  const email = argv[0].trim().toLowerCase();
  if (!email || email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new AdminCliError("Enter a valid admin email address, like you@example.com.", 1);
  }
  return email;
}

/** Validates password length and confirmation match without exposing either value. */
export function validateAdminPassword(password: string, confirmation: string): string {
  if (password.length < MIN_PASSWORD_LENGTH) {
    throw new AdminCliError(`Password must be at least ${MIN_PASSWORD_LENGTH} characters.`, 1);
  }
  if (password.length > MAX_PASSWORD_LENGTH) {
    throw new AdminCliError(`Password must be under ${MAX_PASSWORD_LENGTH} characters.`, 1);
  }
  if (password !== confirmation) {
    throw new AdminCliError("Passwords do not match. No account was created or changed.", 1);
  }
  return password;
}

/** Creates a hidden line reader that supports raw TTY input (no echo, backspace, ANSI skip, Ctrl+C/D) and piped stdin. */
function createHiddenReader(io: PromptIO) {
  const { input, output } = io;
  const isTty = Boolean(input.isTTY && typeof input.setRawMode === "function");

  if (isTty) {
    const readSecretLine = (label: string) =>
      new Promise<string>((resolve, reject) => {
        const decoder = new StringDecoder("utf8");
        const chars: string[] = [];
        const wasRaw = Boolean(input.isRaw);
        const wasPaused = typeof input.isPaused === "function" ? input.isPaused() : false;
        let done = false;
        let escState: "none" | "esc" | "csi" = "none";
        let skipNextLf = false;

        const cleanup = () => {
          input.off("data", onData);
          input.off("end", onEnd);
          input.off("close", onEnd);
          input.off("error", onError);
          try {
            input.setRawMode?.(wasRaw);
          } catch {}
          if (wasPaused) input.pause?.();
        };

        const finish = (err: Error | null, value?: string) => {
          if (done) return;
          done = true;
          cleanup();
          output.write("\n");
          if (err) reject(err);
          else resolve(value ?? "");
        };

        const onEnd = () => finish(new AdminCliError("Cancelled. No account was created or changed.", 130));
        const onError = () => finish(new AdminCliError("Could not read password input. No account was created or changed.", 1));

        const onData = (chunk: Buffer | string) => {
          const text = typeof chunk === "string" ? chunk : decoder.write(chunk);
          for (const ch of text) {
            if (escState === "esc") {
              escState = ch === "[" || ch === "O" ? "csi" : "none";
              continue;
            }
            if (escState === "csi") {
              // Consume CSI/SS3 parameter & intermediate bytes until a final byte (0x40-0x7E).
              const code = ch.charCodeAt(0);
              if (code >= 0x40 && code <= 0x7e) escState = "none";
              continue;
            }
            if (skipNextLf) {
              skipNextLf = false;
              if (ch === "\n") continue;
            }
            if (ch === "\x03" || ch === "\x04") {
              finish(new AdminCliError("Cancelled. No account was created or changed.", 130));
              return;
            }
            if (ch === "\r" || ch === "\n") {
              skipNextLf = ch === "\r";
              finish(null, chars.join(""));
              return;
            }
            if (ch === "\x7f" || ch === "\b") {
              chars.pop();
              continue;
            }
            if (ch === "\x1b") {
              escState = "esc";
              continue;
            }
            if (ch.charCodeAt(0) < 0x20) continue;
            chars.push(ch);
          }
        };

        output.write(label);
        try {
          input.setRawMode?.(true);
        } catch {
          cleanup();
          reject(new AdminCliError("Terminal does not support hidden password input. No account was created or changed.", 1));
          return;
        }
        input.on("data", onData);
        input.once("end", onEnd);
        input.once("close", onEnd);
        input.once("error", onError);
        input.resume?.();
      });

    return { readSecretLine, close() {} };
  }

  // Piped / non-TTY mode: read sequentially from one shared buffer so multi-line input never drops the confirmation line.
  const decoder = new StringDecoder("utf8");
  let buffered = "";
  let ended = false;
  let readErr: Error | null = null;
  let wake: (() => void) | null = null;

  const notify = () => {
    const fn = wake;
    wake = null;
    fn?.();
  };
  const onData = (chunk: Buffer | string) => {
    buffered += typeof chunk === "string" ? chunk : decoder.write(chunk);
    notify();
  };
  const onEnd = () => {
    buffered += decoder.end();
    ended = true;
    notify();
  };
  const onError = () => {
    readErr = new AdminCliError("Could not read password input. No account was created or changed.", 1);
    ended = true;
    notify();
  };

  input.on("data", onData);
  input.once("end", onEnd);
  input.once("close", onEnd);
  input.once("error", onError);
  input.resume?.();

  const waitForMore = () => new Promise<void>((resolve) => { wake = resolve; });

  const readSecretLine = async (label: string): Promise<string> => {
    output.write(label);
    while (true) {
      if (readErr) {
        output.write("\n");
        throw readErr;
      }
      const nl = buffered.indexOf("\n");
      if (nl !== -1) {
        const line = buffered.slice(0, nl).replace(/\r$/, "");
        buffered = buffered.slice(nl + 1);
        output.write("\n");
        return line;
      }
      if (ended) {
        output.write("\n");
        if (buffered.length > 0) {
          const line = buffered.replace(/\r$/, "");
          buffered = "";
          return line;
        }
        throw new AdminCliError("Cancelled. No account was created or changed.", 130);
      }
      await waitForMore();
    }
  };

  const close = () => {
    input.off("data", onData);
    input.off("end", onEnd);
    input.off("close", onEnd);
    input.off("error", onError);
  };

  return { readSecretLine, close };
}

/** Prompts twice for a hidden password and validates length + match. */
export async function promptAndConfirmPassword(io: PromptIO = { input: process.stdin, output: process.stdout }): Promise<string> {
  const reader = createHiddenReader(io);
  try {
    const first = await reader.readSecretLine(`Password (${MIN_PASSWORD_LENGTH}+ characters, hidden): `);
    if (first.length < MIN_PASSWORD_LENGTH) {
      throw new AdminCliError(`Password must be at least ${MIN_PASSWORD_LENGTH} characters.`, 1);
    }
    if (first.length > MAX_PASSWORD_LENGTH) {
      throw new AdminCliError(`Password must be under ${MAX_PASSWORD_LENGTH} characters.`, 1);
    }
    const second = await reader.readSecretLine("Confirm password (hidden): ");
    return validateAdminPassword(first, second);
  } finally {
    reader.close();
  }
}

async function main() {
  for (const f of [".env.local", ".env"]) if (existsSync(f)) process.loadEnvFile(f);
  const email = parseAdminEmailArg(process.argv.slice(2));
  const password = await promptAndConfirmPassword();
  const { getHandle } = await import("../src/db/index");
  const { ensureAdmin } = await import("../src/db/seed");
  const h = await getHandle({ direct: true });
  try {
    await ensureAdmin(h.db, email, password);
  } finally {
    await h.close();
  }
  console.log(`${email} can now sign in at /login and open /admin.`);
}

const isMain = Boolean(process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url)));
if (isMain) {
  main().catch((e: unknown) => {
    if (e instanceof AdminCliError) {
      console.error(e.message);
      process.exit(e.exitCode);
    }
    console.error("Failed to create admin account:", e instanceof Error ? e.message : String(e));
    process.exit(1);
  });
}

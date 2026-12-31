import type { Angle } from "@/db/schema";

/** What the shop needs from an image-to-3D service. To change service, write another one of these and return it from `provider()`. */
export type Provider = {
  id: string; name: string; site: string;
  ready: () => boolean;
  /** What one model usually costs, in the service's own credits, and where that number comes from. */
  cost: { credits: number; note: string };
  /** The most photos one model can be made from. */
  photos: number;
  create: (images: { data: string; angle: Angle }[]) => Promise<{ task: string; wait: number }>;
  read: (task: string) => Promise<Reading>;
  /** Works only while the task is still queued. Returns false once the service has started. */
  cancel: (task: string) => Promise<boolean>;
  /** Tasks made since a moment in time. Used after a lost connection, so the same model is never paid for twice. */
  since: (t: Date) => Promise<string[]>;
  balance: () => Promise<number | null>;
};
export type Reading = { state: "queued" | "working" | "done" | "failed" | "cancelled"; progress: number | null; ahead: number | null; credits: number | null; model?: string; error?: Trouble; wait: number };
export type Kind = "setup" | "credits" | "busy" | "photos" | "service" | "network" | "timeout" | "gone" | "download" | "model" | "storage";
/** `again`: the same request can simply be sent once more. `unsure`: we can't tell whether the service received it. */
export type Trouble = { kind: Kind; message: string; again?: boolean; wait?: number; unsure?: boolean };
export class ProviderError extends Error { constructor(public t: Trouble) { super(t.message); } }

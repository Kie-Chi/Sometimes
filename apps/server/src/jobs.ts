import type { PgBoss } from "pg-boss";

export const QUEUES = {
  moderate: "moderate",
  tick: "tick",
  planDay: "plan-day",
  bind: "bind",
  closed: "closed",
  liveShot: "live-shot",
} as const;

/** Background job sink; the api enqueues and the worker runs them. */
export interface Jobs {
  send(name: string, data: object, options?: { startAfter?: Date; singletonKey?: string }): Promise<void>;
}

export function bossJobs(boss: PgBoss): Jobs {
  return {
    async send(name, data, options) {
      await boss.send(name, data, options ?? {});
    },
  };
}

/** Records jobs instead of running them (tests and scripts drive the handlers directly). */
export class MemoryJobs implements Jobs {
  sent: { name: string; data: object; options?: { startAfter?: Date; singletonKey?: string } }[] = [];
  async send(name: string, data: object, options?: { startAfter?: Date; singletonKey?: string }) {
    this.sent.push({ name, data, ...(options ? { options } : {}) });
  }
}

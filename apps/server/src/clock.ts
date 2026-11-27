/** Source of the current time; tests drive a manual clock to replay days quickly. */
export interface Clock {
  now(): Date;
}

export const systemClock: Clock = { now: () => new Date() };

export class ManualClock implements Clock {
  #t: number;
  constructor(start: Date | string) {
    this.#t = new Date(start).getTime();
  }
  now() {
    return new Date(this.#t);
  }
  set(t: Date | string) {
    this.#t = new Date(t).getTime();
  }
  advance(ms: number) {
    this.#t += ms;
  }
}

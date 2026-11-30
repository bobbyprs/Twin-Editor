import type { Dispose } from "./types";

/** Minimal typed event emitter. A throwing handler never breaks the others. */
export class Emitter<Events extends object> {
  private handlers = new Map<keyof Events, Set<(payload: never) => void>>();

  constructor(private readonly onHandlerError?: (error: unknown) => void) {}

  on<K extends keyof Events>(event: K, handler: (payload: Events[K]) => void): Dispose {
    let set = this.handlers.get(event);
    if (!set) {
      set = new Set();
      this.handlers.set(event, set);
    }
    const h = handler as (payload: never) => void;
    set.add(h);
    return () => {
      set.delete(h);
    };
  }

  emit<K extends keyof Events>(event: K, payload: Events[K]): void {
    const set = this.handlers.get(event);
    if (!set || set.size === 0) return;
    for (const handler of [...set]) {
      try {
        (handler as (p: Events[K]) => void)(payload);
      } catch (error) {
        this.onHandlerError?.(error);
      }
    }
  }

  has(event: keyof Events): boolean {
    return (this.handlers.get(event)?.size ?? 0) > 0;
  }

  clear(): void {
    this.handlers.clear();
  }
}

import type { Dispose } from "./types";

export class DuplicateRegistrationError extends Error {
  constructor(kind: string, key: string) {
    super(
      `[editor] ${kind} "${key}" is already registered. Dispose the existing registration first, or use a unique namespaced id such as "acme/${key}".`,
    );
    this.name = "DuplicateRegistrationError";
  }
}

/**
 * Keyed registry with ordered iteration and change notification.
 * Lookups are O(1); `values()` is cached until the next mutation.
 */
export class Registry<T> {
  private readonly items = new Map<string, T>();
  private cache: T[] | null = null;
  private readonly listeners = new Set<() => void>();

  constructor(
    readonly kind: string,
    private readonly keyOf: (item: T) => string,
    private readonly order: (a: T, b: T) => number = () => 0,
  ) {}

  register(item: T): Dispose {
    const key = this.keyOf(item);
    if (!key) throw new Error(`[editor] ${this.kind} must have a non-empty id or name.`);
    if (this.items.has(key)) throw new DuplicateRegistrationError(this.kind, key);
    this.items.set(key, item);
    this.changed();
    return () => {
      if (this.items.get(key) === item) {
        this.items.delete(key);
        this.changed();
      }
    };
  }

  get(key: string): T | undefined {
    return this.items.get(key);
  }

  has(key: string): boolean {
    return this.items.has(key);
  }

  values(): T[] {
    if (!this.cache) this.cache = [...this.items.values()].sort(this.order);
    return this.cache;
  }

  subscribe(fn: () => void): Dispose {
    this.listeners.add(fn);
    return () => {
      this.listeners.delete(fn);
    };
  }

  private changed(): void {
    this.cache = null;
    for (const fn of this.listeners) fn();
  }
}

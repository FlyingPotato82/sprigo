// Dev-only boot-error override consumed by src/store.tsx (M3). Module-level, one slot: set before boot, consumed once.
export type BootErrorOverride = { kind: "locked" | "unreachable"; detail: string };

let pending: BootErrorOverride | null = null;

export function setBootError(err: BootErrorOverride | null) {
  pending = err;
}

export function consumeBootError(): BootErrorOverride | null {
  const err = pending;
  pending = null;
  return err;
}

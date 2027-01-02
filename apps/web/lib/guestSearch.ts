import { useSyncExternalStore } from "react";

/**
 * The guest looked for from anywhere, for the guests screen to show. Kept in memory: a person's
 * name does not go into an address, which servers and browsers remember.
 */
let wanted = "";
const listeners = new Set<() => void>();

export const lookForGuest = (name: string) => {
  wanted = name;
  for (const listener of listeners) listener();
};

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};

export const useGuestSearch = () =>
  useSyncExternalStore(
    subscribe,
    () => wanted,
    () => "",
  );

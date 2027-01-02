"use client";

import type { NavLink } from "@hostaria/design-system";
import { useRouter } from "next/navigation";
import { type KeyboardEvent, useEffect, useRef, useState } from "react";
import { useT } from "@/lib/i18n";
import { api } from "./api";
import { lookForGuest } from "./guestSearch";

const SHOWN = 8;
type Entry = { key: string; label: string; kind: "Screen" | "Guest"; go: () => void };

/**
 * ⌘K (Ctrl+K): jump to a screen or to a guest. It offers only what the menu offers, and guests are
 * asked to the server, which says who may see them. Used by keyboard, so nothing moves.
 */
export const CommandPalette = (props: Props) => {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const key = (event: globalThis.KeyboardEvent) => {
      if (event.key.toLowerCase() !== "k" || !(event.metaKey || event.ctrlKey)) return;
      event.preventDefault();
      setOpen((now) => !now);
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, []);

  return open ? <Palette {...props} close={() => setOpen(false)} /> : null;
};

type Props = { links: NavLink[]; hotelId?: string };

/** Made anew each time it opens, so it starts empty. */
const Palette = ({ links, hotelId, close }: Props & { close: () => void }) => {
  const t = useT();
  const router = useRouter();
  const dialog = useRef<HTMLDialogElement>(null);
  const [typed, setTyped] = useState("");
  const [at, setAt] = useState(0);
  const [guests, setGuests] = useState<{ id: string; name: string }[]>([]);

  useEffect(() => {
    dialog.current?.showModal?.();
    if (!hotelId) return;
    // Without them the screens are still there to jump to.
    api<{ guests?: { id: string; name: string }[] }>(`hotels/${hotelId}/desk`)
      .then((desk) => setGuests(desk?.guests ?? []))
      .catch(() => setGuests([]));
  }, [hotelId]);

  const wanted = typed.trim().toLocaleLowerCase();
  const matches = (text: string) => text.toLocaleLowerCase().includes(wanted);
  const screens: Entry[] = links
    .filter((link) => matches(link.label))
    .map((link) => ({
      key: link.href,
      label: link.label,
      kind: "Screen",
      go: () => router.push(link.href),
    }));
  const people: Entry[] = wanted
    ? guests
        .filter((guest) => matches(guest.name))
        .slice(0, SHOWN)
        .map((guest) => ({
          key: guest.id,
          label: guest.name,
          kind: "Guest",
          go: () => {
            lookForGuest(guest.name);
            router.push("/guests");
          },
        }))
    : [];
  const entries = [...screens, ...people];
  const current = Math.min(at, entries.length - 1);

  const choose = (entry: Entry | undefined) => {
    if (!entry) return;
    close();
    entry.go();
  };

  const move = (event: KeyboardEvent) => {
    const step = { ArrowDown: 1, ArrowUp: -1 }[event.key];
    if (step) {
      event.preventDefault();
      setAt((current + step + entries.length) % Math.max(entries.length, 1));
    }
    if (event.key === "Enter") {
      event.preventDefault();
      choose(entries[current]);
    }
  };

  return (
    <dialog
      ref={dialog}
      aria-label={t("common.search")}
      onClose={close}
      onCancel={close}
      className="mx-auto mt-[12dvh] overscroll-contain w-[min(34rem,calc(100vw-2rem))] rounded-panel border border-line bg-surface p-near text-ink shadow-xl backdrop:bg-sidebar/60"
    >
      <input
        // The dialog exists to type in it: it was opened by a key.
        autoFocus
        role="combobox"
        aria-expanded="true"
        aria-controls="palette-list"
        aria-activedescendant={entries[current] ? `palette-${entries[current].key}` : undefined}
        aria-label={t("common.searchScreensAndGuests")}
        name="search"
        spellCheck={false}
        placeholder={t("common.searchScreensAndGuests2")}
        autoComplete="off"
        value={typed}
        onChange={(event) => {
          setTyped(event.target.value);
          setAt(0);
        }}
        onKeyDown={move}
        className="h-control w-full rounded-control border border-line-strong bg-ground px-group"
      />
      <div
        id="palette-list"
        role="listbox"
        aria-label={t("common.results")}
        className="mt-near flex flex-col"
      >
        {entries.map((entry, index) => (
          <button
            key={entry.key}
            id={`palette-${entry.key}`}
            type="button"
            role="option"
            aria-selected={index === current}
            tabIndex={-1}
            onMouseMove={() => setAt(index)}
            onClick={() => choose(entry)}
            className={`flex min-h-control cursor-pointer items-center justify-between gap-item rounded-control px-group text-left ${index === current ? "bg-action-tint text-action-ink" : ""}`}
          >
            <span
              className="min-w-0 truncate"
              translate={entry.kind === "Guest" ? "no" : undefined}
            >
              {entry.label}
            </span>
            <span className="text-small text-muted">
              {t(entry.kind === "Guest" ? "common.guest" : "common.screen")}
            </span>
          </button>
        ))}
      </div>
      {entries.length === 0 ? (
        <p className="p-item text-muted">{t("common.nothingMatches")}</p>
      ) : null}
    </dialog>
  );
};

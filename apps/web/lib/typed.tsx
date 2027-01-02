"use client";

import { useEffect, useRef, useState } from "react";

/** One step of the writing, and into how many the text still to write is shared. */
const STEP_MS = 16;
const STEPS = 20;

/**
 * An answer that writes itself. Screen readers are given it whole: while it is still arriving
 * (`live`) they wait, so they are not told it again with every piece.
 */
export const Typed = ({ text, live = false }: { text: string; live?: boolean }) => {
  const [shown, setShown] = useState(() =>
    globalThis.matchMedia?.("(prefers-reduced-motion: reduce)").matches ? text.length : 0,
  );
  const writing = useRef<HTMLSpanElement>(null);
  const done = shown >= text.length;

  useEffect(() => {
    if (done) return;
    const timer = setInterval(() => {
      // A share of what is left: quick when far behind, and it never overshoots what is there.
      setShown((now) => Math.min(text.length, now + Math.ceil((text.length - now) / STEPS)));
      writing.current?.scrollIntoView?.({ block: "nearest" });
    }, STEP_MS);
    return () => clearInterval(timer);
  }, [done, text]);

  if (done && !live) return text;
  return (
    <>
      {live ? null : <span className="sr-only">{text}</span>}
      <span ref={writing} aria-hidden="true">
        {text.slice(0, shown)}
      </span>
    </>
  );
};

import type { ReactNode } from "react";

export const initials = (name: string) =>
  name
    .split(/\s+/)
    .slice(0, 2)
    .map((word) => word[0]?.toUpperCase() ?? "")
    .join("");

const SIZES = { small: "size-compact text-small", large: "size-16 font-display text-heading" };

/** A person's photo, or their initials. Decorative: their name is always written next to it. */
export const Avatar = ({
  name,
  src,
  size = "small",
}: {
  name: string;
  src?: string;
  size?: keyof typeof SIZES;
}) =>
  src ? (
    <img src={src} alt="" className={`shrink-0 rounded-full object-cover ${SIZES[size]}`} />
  ) : (
    <span
      aria-hidden="true"
      translate="no"
      className={`flex shrink-0 items-center justify-center rounded-full bg-action font-semibold text-white ${SIZES[size]}`}
    >
      {initials(name)}
    </span>
  );

const TONES = {
  ok: "bg-ok text-ok-ink",
  neutral: "bg-ground text-subtle",
  action: "bg-action-tint text-action-ink",
  /* The building's colors: somebody in, on the way out, or a stay that never happened. */
  occupied: "bg-occupied text-ink",
  leave: "bg-leave-tint text-leave",
  danger: "bg-danger-tint text-danger",
};

/** A short state, such as "This browser". */
export const Badge = ({
  tone = "neutral",
  children,
}: {
  tone?: keyof typeof TONES;
  children: ReactNode;
}) => (
  <span
    className={`whitespace-nowrap rounded-full px-item py-hair text-caption font-semibold ${TONES[tone]}`}
  >
    {children}
  </span>
);

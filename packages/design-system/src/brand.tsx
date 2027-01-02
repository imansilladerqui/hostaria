/** The strokes of the mark, in a 64×64 box. */
export const LOGO_ROOF = "M14 33L32 17l18 16";
export const LOGO_SPARK = "M32 33q1.6 7.4 9 9q-7.4 1.6-9 9q-1.6-7.4-9-9q7.4-1.6 9-9z";

/** hostar.ia's mark: a roof (the hotel) over a four-point spark (the AI). */
export const Logo = ({ size = 32 }: { size?: number }) => (
  <svg viewBox="0 0 64 64" width={size} height={size} aria-hidden="true" className="shrink-0">
    <rect width="64" height="64" rx="14" fill="#17132f" />
    <path
      d={LOGO_ROOF}
      fill="none"
      stroke="white"
      strokeWidth="7"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
    <path d={LOGO_SPARK} fill="#a593ff" />
  </svg>
);

/** The spark alone is the signature of anything an AI does. Inherits the text colour. */
export const Spark = ({ size = 16 }: { size?: number }) => (
  <svg
    viewBox="0 0 24 24"
    width={size}
    height={size}
    fill="currentColor"
    aria-hidden="true"
    className="shrink-0"
  >
    <path d="M12 2q1.8 8.2 10 10q-8.2 1.8-10 10q-1.8-8.2-10-10q8.2-1.8 10-10z" />
  </svg>
);

/** Logo plus wordmark. `onDark` lightens ".ia" for the ink sidebar. */
export const Wordmark = ({ size = 32, onDark = false }: { size?: number; onDark?: boolean }) => (
  <span
    className={`flex items-center gap-item font-display font-bold tracking-tight ${size >= 56 ? "text-4xl" : "text-heading"}`}
  >
    <Logo size={size} />
    <span>
      hostar<span className={onDark ? "text-ai" : "text-action-ink"}>.ia</span>
    </span>
  </span>
);

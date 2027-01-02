import type { ReactNode } from "react";
import { Wordmark } from "./brand.js";
import { useT } from "./language.js";

export const Panel = ({
  title,
  description,
  action,
  className = "",
  children,
}: {
  /** Left out where the screen's own title already says it. */
  title?: string;
  description?: ReactNode;
  /** Sits beside the title: the panel's main control. */
  action?: ReactNode;
  className?: string;
  children?: ReactNode;
}) => (
  <section
    className={`flex min-w-0 flex-col gap-group rounded-panel border border-line bg-surface p-section sm:p-section ${className}`}
  >
    {title || description || action ? (
      <header className="flex items-start justify-between gap-group">
        <div className="flex min-w-0 flex-col gap-tight">
          {title ? (
            <h2 className="font-display text-title font-semibold text-balance">{title}</h2>
          ) : null}
          {description ? <p className="max-w-prose text-muted">{description}</p> : null}
        </div>
        {action ? <div className="ml-auto shrink-0">{action}</div> : null}
      </header>
    ) : null}
    {children}
  </section>
);

export const Row = ({ children }: { children: ReactNode }) => (
  <div className="flex flex-wrap items-center justify-between gap-item border-t border-line py-item first-of-type:border-t-0 last:pb-0">
    {children}
  </div>
);

/** A band of the AI's violet crossing what is not there yet. */
const SHINE =
  "animate-shimmer bg-[linear-gradient(90deg,var(--color-occupied)_35%,var(--color-action-tint)_50%,var(--color-occupied)_65%)] bg-size-[200%_100%] motion-reduce:animate-none";

/** The shape of something still on its way. Decoration: say what is loading beside it. */
export const Skeleton = ({ className = "h-4 w-full" }: { className?: string }) => (
  <span aria-hidden="true" className={`block rounded-panel ${SHINE} ${className}`} />
);

/**
 * A screen on its way, drawn as the shapes it will have: a title, figures and a list. Or why the
 * wait ended badly.
 */
export const Loading = ({ error }: { error?: string }) => {
  const t = useT();
  return (
    <div
      role="status"
      className="flex min-h-dvh w-full justify-center px-group py-section lg:px-page lg:py-page"
    >
      {error ? (
        <p className="self-center text-muted">{error}</p>
      ) : (
        <div className="flex w-full max-w-6xl flex-col gap-section">
          <span className="sr-only">{t("ds.loading")}</span>
          <Skeleton className="h-control-sm w-56" />
          <div className="grid grid-cols-3 gap-item">
            <Skeleton className="h-24" />
            <Skeleton className="h-24" />
            <Skeleton className="h-24" />
          </div>
          <div className="flex flex-col gap-item rounded-panel border border-line bg-surface p-section">
            <Skeleton className="h-5 w-1/3" />
            <Skeleton className="h-control" />
            <Skeleton className="h-control" />
            <Skeleton className="h-control" />
          </div>
        </div>
      )}
    </div>
  );
};

/** A screen outside the panel: sign in, or "connect an application". */
export const AuthCard = ({ heading, children }: { heading: string; children: ReactNode }) => {
  const t = useT();
  return (
    <main className="grid min-h-dvh place-items-center px-group py-page">
      <div className="flex w-full max-w-md animate-rise flex-col items-center gap-section">
        <div className="flex flex-col items-center gap-group text-center text-ink">
          <Wordmark size={64} />
          <p className="font-display text-display font-bold tracking-tight text-balance">
            {t("ds.aiProposesYouDecide")}
          </p>
        </div>
        {/* The same box as a panel inside the app. */}
        <div className="flex w-full flex-col gap-group rounded-panel border border-line bg-surface p-section text-ink sm:p-section">
          <h1 className="text-center font-display text-title font-semibold text-balance">
            {heading}
          </h1>
          {children}
        </div>
      </div>
    </main>
  );
};

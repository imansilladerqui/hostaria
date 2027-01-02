import { Wordmark } from "@hostaria/design-system";
import type { CSSProperties, ReactNode } from "react";
import type { Face } from "./guestApi";

/*
 * The hotel's colour takes over everything that is ours in the theme. On a dark screen it is
 * lightened, or a dark colour would be lost in the night.
 */
const theme = (color: string | null) => {
  if (!color) return undefined;
  const night = (share: number, base = "white") =>
    `color-mix(in srgb, ${color} ${share}%, ${base})`;
  return {
    "--color-action": `light-dark(${color}, ${night(65)})`,
    "--color-action-hover": `light-dark(${night(80, "black")}, ${night(55, "black")})`,
    "--color-action-tint": `light-dark(${night(12)}, ${night(25, "var(--color-surface)")})`,
    "--color-action-ink": `light-dark(${color}, ${night(40)})`,
  } as CSSProperties;
};

/** A page a guest sees: the hotel's logo, name and colour above, ours small below. */
export const HotelPage = ({
  hotel,
  summary,
  children,
}: {
  hotel: Face;
  summary: string;
  children: ReactNode;
}) => (
  <main className="mx-auto flex max-w-2xl flex-col gap-group p-group sm:py-page">
    <div style={theme(hotel.color)} className="contents">
      <header className="flex flex-col items-start gap-near">
        {hotel.logo ? (
          // biome-ignore lint/performance/noImgElement: a data URL, there is nothing to optimise
          <img
            src={hotel.logo}
            alt=""
            width={160}
            height={60}
            className="h-14 w-auto object-contain"
          />
        ) : null}
        <h1 className="text-balance break-words font-display text-display font-bold">
          {hotel.name}
        </h1>
        <p className="text-muted">{summary}</p>
      </header>
      {children}
    </div>
    {/* Our mark keeps our colour, whatever the hotel's is. */}
    <footer className="flex items-center justify-center gap-near pt-group text-small text-muted">
      Powered by <Wordmark size={16} />
    </footer>
  </main>
);

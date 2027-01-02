import { Wordmark } from "@hostaria/design-system";
import type { CSSProperties, ReactNode } from "react";
import type { Face } from "./guestApi";

/** The hotel's colour takes over everything that is ours in the theme. */
const theme = (color: string | null) =>
  color
    ? ({
        "--color-action": color,
        "--color-action-hover": `color-mix(in srgb, ${color} 80%, black)`,
        "--color-action-tint": `color-mix(in srgb, ${color} 12%, white)`,
        "--color-action-ink": color,
      } as CSSProperties)
    : undefined;

const OURS = { "--color-action": "#5b46e0" } as CSSProperties;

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
  <main style={theme(hotel.color)} className="mx-auto flex max-w-2xl flex-col gap-4 p-4 sm:py-10">
    <header className="flex flex-col items-start gap-2">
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
      <h1 className="text-balance break-words font-display text-2xl font-bold">{hotel.name}</h1>
      <p className="text-muted">{summary}</p>
    </header>
    {children}
    {/* Our mark keeps our colour, whatever the hotel's is. */}
    <footer
      style={OURS}
      className="flex items-center justify-center gap-2 pt-4 text-[13px] text-muted"
    >
      Powered by <Wordmark size={16} />
    </footer>
  </main>
);

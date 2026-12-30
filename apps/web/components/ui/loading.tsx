import { LOGO_ROOF, LOGO_SPARK } from "@/components/brand";
import { cn } from "@/lib/utils";

/**
 * La carga de hostar.ia: SOLO la marca, en gris, centrada, con un brillo que la recorre.
 *
 * Sin esqueletos de los componentes: una sola imagen de «cargando» en toda la app, que dice
 * «es hostar.ia preparando tu pantalla» y no adelanta una forma que luego no coincide.
 * En gris y sin el lila: el color queda para cuando hay algo que leer.
 * Con «reducir movimiento», el brillo se para.
 */

type Tone = "light" | "dark";

const SWEEP = "animate-shimmer bg-size-[200%_100%] motion-reduce:animate-none";

/** Gris sobre gris: la banda clara que pasa es el «shiny». */
const GREYS: Record<Tone, string> = {
  light: "bg-[linear-gradient(90deg,#b4bbc8_35%,#eef0f4_50%,#b4bbc8_65%)]",
  dark: "bg-[linear-gradient(90deg,#3a4560_35%,#8a93a8_50%,#3a4560_65%)]",
};

/**
 * El símbolo (tejado y chispa) como máscara: el mismo degradado gris pinta el símbolo y las
 * letras, así el brillo cruza los dos de una pasada.
 */
const MARK_MASK = `url("data:image/svg+xml,${encodeURIComponent(
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="10 12 44 44"><path d="${LOGO_ROOF}" fill="none" stroke="#000" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"/><path d="${LOGO_SPARK}"/></svg>`,
)}")`;

const BrandMark = ({ tone = "light", compact = false }: { tone?: Tone; compact?: boolean }) => (
  <span
    aria-hidden="true"
    className={cn(
      "flex items-center font-display font-bold tracking-tight",
      compact ? "gap-2 text-xl" : "gap-4 text-5xl",
    )}
  >
    <span
      className={cn(SWEEP, GREYS[tone], compact ? "size-8" : "size-16")}
      style={{ maskImage: MARK_MASK, WebkitMaskImage: MARK_MASK, maskSize: "contain" }}
    />
    <span className={cn("bg-clip-text text-transparent", SWEEP, GREYS[tone])}>hostar.ia</span>
  </span>
);

/**
 * Una carga: la marca centrada en el sitio del contenido y el texto para lectores de pantalla.
 * `compact` para dentro de una tarjeta o un panel; sin él, ocupa la zona de la pantalla.
 */
export const Loading = ({
  label,
  tone = "light",
  compact = false,
  className,
}: {
  label: string;
  tone?: Tone;
  compact?: boolean;
  className?: string;
}) => (
  <div
    role="status"
    aria-live="polite"
    className={cn(
      "flex w-full animate-fade items-center justify-center",
      compact ? "min-h-24" : "min-h-[50vh]",
      className,
    )}
  >
    <span className="sr-only">{label}</span>
    <BrandMark tone={tone} compact={compact} />
  </div>
);

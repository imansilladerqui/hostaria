import type { SVGProps } from "react";
import { cn } from "@/lib/utils";

/**
 * La marca de hostar.ia (opción G, «Tejado y chispa»): un tejado, que es el hotel, y debajo
 * una chispa de cuatro puntas, que es la IA.
 *
 * La chispa sola es nuestra FIRMA: aparece en todo lo que propone la IA (las tarjetas
 * «hostar.ia propone», su página, su entrada del menú). Así el usuario aprende un único
 * símbolo: «esto lo dice la IA, tú decides».
 */

/** Los trazos del logo, en una caja de 64×64. Los comparten el componente, el favicon y el icono de Apple. */
export const LOGO_ROOF = "M14 33L32 17l18 16";
export const LOGO_SPARK = "M32 33q1.6 7.4 9 9q-7.4 1.6-9 9q-1.6-7.4-9-9q7.4-1.6 9-9z";
export const BRAND = { ink: "#121826", ai: "#8c98f2" } as const;

type IconProps = Omit<SVGProps<SVGSVGElement>, "children"> & { size?: number };

/** La chispa sola. Sustituye a cualquier icono de «IA»: es la firma. Hereda el color del texto. */
export const Spark = ({ size = 16, className, ...props }: IconProps) => (
  <svg
    viewBox="0 0 24 24"
    width={size}
    height={size}
    fill="currentColor"
    aria-hidden="true"
    className={cn("shrink-0", className)}
    {...props}
  >
    <path d="M12 2q1.8 8.2 10 10q-8.2 1.8-10 10q-1.8-8.2-10-10q8.2-1.8 10-10z" />
  </svg>
);

/** El logo completo: el cuadrado oscuro, el tejado blanco y la chispa lila. */
export const Logo = ({ size = 32, className, ...props }: IconProps) => (
  <svg
    viewBox="0 0 64 64"
    width={size}
    height={size}
    aria-hidden="true"
    className={cn("shrink-0", className)}
    {...props}
  >
    <rect width="64" height="64" rx="14" fill={BRAND.ink} />
    <path
      d={LOGO_ROOF}
      fill="none"
      stroke="white"
      strokeWidth="7"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
    <path d={LOGO_SPARK} fill={BRAND.ai} />
  </svg>
);

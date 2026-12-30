import { type ClassValue, clsx } from "clsx";
import { twMerge } from "tailwind-merge";

/** Une clases de Tailwind y resuelve conflictos: cn("px-2", "px-4") = "px-4". */
export const cn = (...inputs: ClassValue[]) => twMerge(clsx(inputs));

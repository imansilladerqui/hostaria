import type { SelectHTMLAttributes, TextareaHTMLAttributes } from "react";
import { cn } from "@/lib/utils";

/** Select nativo: en móvil abre el selector del sistema y es accesible sin trabajo extra. La flecha, en globals.css. */
export const Select = ({ className, ...props }: SelectHTMLAttributes<HTMLSelectElement>) => (
  <select
    className={cn(
      "h-11 w-full rounded-control border border-line-strong bg-surface pl-3 text-ink aria-invalid:border-danger",
      className,
    )}
    {...props}
  />
);

export const Textarea = ({ className, ...props }: TextareaHTMLAttributes<HTMLTextAreaElement>) => (
  <textarea
    className={cn(
      "min-h-20 w-full rounded-control border border-line-strong bg-surface px-3 py-2 text-ink placeholder:text-muted",
      className,
    )}
    {...props}
  />
);

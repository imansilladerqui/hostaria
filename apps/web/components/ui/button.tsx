import { cva, type VariantProps } from "class-variance-authority";
import type { ButtonHTMLAttributes } from "react";
import { cn } from "@/lib/utils";

/**
 * Componentes al estilo shadcn/ui: el código vive en el repo (no es una dependencia),
 * así que se adapta a «Mostrador» sin pelearse con estilos ajenos.
 */
export const buttonVariants = cva(
  "inline-flex h-11 items-center justify-center gap-2 rounded-control px-4 font-medium whitespace-nowrap transition-colors disabled:pointer-events-none disabled:opacity-50 cursor-pointer",
  {
    variants: {
      variant: {
        primary: "bg-action text-white font-semibold hover:bg-action-hover",
        secondary: "border border-line-strong bg-surface text-ink hover:bg-ground",
        danger: "border border-line-strong bg-surface text-danger hover:bg-danger-tint",
        ghost: "text-ink hover:bg-ground",
      },
      size: {
        md: "h-11 px-4",
        icon: "h-10 w-10 px-0",
      },
    },
    defaultVariants: { variant: "secondary", size: "md" },
  },
);

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & VariantProps<typeof buttonVariants>;

export const Button = ({ className, variant, size, type = "button", ...props }: ButtonProps) => (
  <button type={type} className={cn(buttonVariants({ variant, size }), className)} {...props} />
);

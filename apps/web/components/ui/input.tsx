import type { InputHTMLAttributes, LabelHTMLAttributes } from "react";
import { cn } from "@/lib/utils";

export const Input = ({ className, ...props }: InputHTMLAttributes<HTMLInputElement>) => (
  <input
    className={cn(
      "h-11 w-full rounded-control border border-line-strong bg-surface px-3 text-ink placeholder:text-muted aria-invalid:border-danger",
      className,
    )}
    {...props}
  />
);

export const Label = ({ className, ...props }: LabelHTMLAttributes<HTMLLabelElement>) => (
  // biome-ignore lint/a11y/noLabelWithoutControl: el control llega como hijo o con htmlFor
  <label className={cn("flex flex-col gap-1.5 text-[13px] text-subtle", className)} {...props} />
);

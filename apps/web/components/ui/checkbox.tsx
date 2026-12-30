import { cn } from "@/lib/utils";

/** Casilla con su texto: toda la fila es clicable (44 px de alto, cómodo con ratón y con el dedo). */
export const Checkbox = ({
  checked,
  onChange,
  label,
  className,
  disabled,
}: {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label: string;
  className?: string;
  disabled?: boolean;
}) => (
  <label
    className={cn(
      "flex min-h-11 cursor-pointer items-center gap-3",
      disabled && "cursor-default opacity-60",
      className,
    )}
  >
    <input
      type="checkbox"
      className="size-5 accent-action"
      checked={checked}
      disabled={disabled}
      onChange={(event) => onChange(event.target.checked)}
    />
    {label}
  </label>
);

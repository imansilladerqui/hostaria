import { cloneElement, type ReactElement, useId } from "react";
import { cn } from "@/lib/utils";

/**
 * Etiqueta + control + error, conectados para lectores de pantalla:
 * el error se anuncia (`aria-describedby`) y el control se marca (`aria-invalid`).
 */
export const Field = ({
  label,
  error,
  hint,
  required,
  className,
  children,
}: {
  label: string;
  error?: string;
  hint?: string;
  /** Asterisco en la etiqueta y `aria-required` en el control. */
  required?: boolean;
  className?: string;
  children: ReactElement<Record<string, unknown>>;
}) => {
  const id = useId();
  const messageId = `${id}-message`;
  return (
    <div className={cn("flex flex-col gap-1.5", className)}>
      <label htmlFor={id} className="text-[13px] font-medium text-subtle">
        {label}
        {required && (
          <span aria-hidden="true" className="text-danger">
            {" *"}
          </span>
        )}
      </label>
      {cloneElement(children, {
        id,
        "aria-required": required || undefined,
        "aria-invalid": error ? true : undefined,
        "aria-describedby": error || hint ? messageId : undefined,
      })}
      {error ? (
        <span id={messageId} className="text-[13px] text-danger">
          {error}
        </span>
      ) : (
        hint && (
          <span id={messageId} className="text-[13px] text-muted">
            {hint}
          </span>
        )
      )}
    </div>
  );
};

import type { HTMLAttributes, ReactNode } from "react";
import { cn } from "@/lib/utils";

/** Cabecera de pantalla: título, subtítulo y acciones a la derecha. */
export const PageHeader = ({
  title,
  subtitle,
  actions,
}: {
  title: string;
  subtitle?: ReactNode;
  actions?: ReactNode;
}) => (
  <header className="flex flex-wrap items-center gap-4">
    <div className="mr-auto flex flex-col gap-0.5">
      <h1 className="font-display text-[28px] font-semibold tracking-tight">{title}</h1>
      {subtitle && <span className="text-muted">{subtitle}</span>}
    </div>
    {actions}
  </header>
);

/** Bloque blanco con título: cada sección de una pantalla de ajustes. */
export const Section = ({
  title,
  description,
  actions,
  className,
  children,
  ...props
}: Omit<HTMLAttributes<HTMLElement>, "title"> & {
  title: string;
  description?: string;
  actions?: ReactNode;
}) => (
  <section
    className={cn("flex flex-col gap-4 rounded-panel border border-line bg-surface p-5", className)}
    {...props}
  >
    <div className="flex flex-wrap items-start gap-3">
      <div className="mr-auto flex flex-col gap-0.5">
        <h2 className="font-display text-lg font-semibold">{title}</h2>
        {description && <p className="text-[13px] text-muted">{description}</p>}
      </div>
      {actions}
    </div>
    {children}
  </section>
);

/** Tabla densa y legible: cabecera gris, filas con separador y números alineados. */
export const Table = ({ className, ...props }: HTMLAttributes<HTMLTableElement>) => (
  <div className="overflow-x-auto">
    <table
      className={cn(
        "w-full border-collapse text-left [&_td]:border-b [&_td]:border-[#EEF0F3] [&_td]:px-3 [&_td]:py-2.5 [&_th]:border-b [&_th]:border-line [&_th]:bg-ground [&_th]:px-3 [&_th]:py-2 [&_th]:text-xs [&_th]:font-semibold [&_th]:text-muted",
        className,
      )}
      {...props}
    />
  </div>
);

export const Empty = ({ children }: { children: ReactNode }) => (
  <p className="rounded-control border border-dashed border-line-strong px-4 py-6 text-center text-muted">
    {children}
  </p>
);

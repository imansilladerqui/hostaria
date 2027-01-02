import type { ReactNode } from "react";

/* Figures and their history, for dashboards. Presentational only. */

/** One figure that matters, and how it moved. */
export const Metric = ({
  label,
  value,
  change,
  trend = "flat",
  children,
}: {
  label: string;
  value: ReactNode;
  /** In words, such as "3 more than yesterday": never colour alone. */
  change?: string;
  trend?: "up" | "down" | "flat";
  /** Something under the figure, such as a `Bars`. */
  children?: ReactNode;
}) => (
  <section
    aria-label={label}
    className="flex min-w-0 animate-rise flex-col gap-1 rounded-panel border border-line bg-surface p-4 sm:p-5"
  >
    <h2 className="text-[13px] font-semibold text-muted">{label}</h2>
    <p className="font-display text-3xl font-bold tracking-tight break-words">{value}</p>
    {change ? (
      <p
        className={`w-fit rounded-md px-1.5 py-0.5 text-xs font-semibold ${trend === "up" ? "bg-ok text-ok-ink" : trend === "down" ? "bg-leave-tint text-leave" : "bg-ground text-muted"}`}
      >
        {change}
      </p>
    ) : null}
    {children}
  </section>
);

/** One series over time. The last bar, the latest, stands out; each says its figure on hover. */
export const Bars = ({
  label,
  items,
}: {
  label: string;
  items: { label: string; value: number; shown?: string }[];
}) => {
  const top = Math.max(1, ...items.map((item) => item.value));
  return (
    <figure className="mt-3 flex flex-col gap-1">
      <div aria-hidden="true" className="flex h-24 items-end gap-0.5 border-b border-line">
        {items.map((item, index) => (
          <span
            key={item.label}
            title={`${item.label}: ${item.shown ?? item.value}`}
            className="group flex h-full flex-1 items-end"
          >
            <span
              className={`block w-full rounded-t-[4px] transition-opacity group-hover:opacity-70 ${index === items.length - 1 ? "bg-action" : "bg-bar"}`}
              style={{
                height: `${item.value > 0 ? Math.max(6, (item.value / top) * 100) : 0}%`,
              }}
            />
          </span>
        ))}
      </div>
      <div aria-hidden="true" className="flex justify-between text-[11px] text-muted">
        <span>{items[0]?.label}</span>
        <span>{items.at(-1)?.label}</span>
      </div>
      <table className="sr-only">
        <caption>{label}</caption>
        <tbody>
          {items.map((item) => (
            <tr key={item.label}>
              <th scope="row">{item.label}</th>
              <td>{item.shown ?? item.value}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </figure>
  );
};

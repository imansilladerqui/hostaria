import { ChevronLeft, ChevronRight } from "lucide-react";
import { useId } from "react";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/select";
import { useTranslation } from "@/lib/useTranslation";

/** Cuántas filas por página se pueden elegir; 0 = todas. */
export const PAGE_SIZES = [20, 50, 100, 0] as const;

/**
 * «21–40 de 50» y las flechas. Con `onSize`, además, cuántas por página (20, 50, 100 o todas).
 * Si todo cabe en la página más pequeña no ocupa sitio.
 */
export const Pager = ({
  page,
  pages,
  from,
  to,
  total,
  onPage,
  size,
  onSize,
}: {
  page: number;
  pages: number;
  from: number;
  to: number;
  total: number;
  onPage: (page: number) => void;
  size?: number;
  onSize?: (size: number) => void;
}) => {
  const { t } = useTranslation();
  const sizeId = useId();
  if (onSize ? total <= PAGE_SIZES[0] : pages <= 1) return null;
  // «Todas»: la lista entera, sin paginación; solo queda el selector para volver.
  const showAll = onSize !== undefined && size === 0;
  return (
    <nav
      aria-label={t("pager.label")}
      className="mt-3 flex items-center justify-end gap-2 text-[13px] text-muted"
    >
      {onSize && (
        <span className="mr-auto flex items-center gap-2">
          <label htmlFor={sizeId}>{t("pager.perPage")}</label>
          <Select
            id={sizeId}
            className="h-9 w-auto pr-8"
            value={size ?? 0}
            onChange={(event) => onSize(Number(event.target.value))}
          >
            {PAGE_SIZES.map((option) => (
              <option key={option} value={option}>
                {option === 0 ? t("pager.all") : option}
              </option>
            ))}
          </Select>
        </span>
      )}
      {!showAll && <span className="tabular-nums">{t("pager.range", { from, to, total })}</span>}
      <Button
        variant="secondary"
        size="icon"
        aria-label={t("pager.previous")}
        disabled={page <= 1}
        hidden={showAll || pages <= 1}
        onClick={() => onPage(page - 1)}
      >
        <ChevronLeft size={16} />
      </Button>
      <Button
        variant="secondary"
        size="icon"
        aria-label={t("pager.next")}
        disabled={page >= pages}
        hidden={showAll || pages <= 1}
        onClick={() => onPage(page + 1)}
      >
        <ChevronRight size={16} />
      </Button>
    </nav>
  );
};

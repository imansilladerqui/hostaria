import { Skeleton } from "@hostaria/design-system";
import { useT } from "@/lib/i18n";

/** A part of a screen still on its way, or why it will not come. */
export const Waiting = ({ error }: { error?: string }) => {
  const t = useT();
  return error ? (
    <p className="text-muted">{error}</p>
  ) : (
    <div role="status" className="flex flex-col gap-near">
      <span className="sr-only">{t("common.loading")}</span>
      <Skeleton className="h-control" />
      <Skeleton className="h-control w-2/3" />
    </div>
  );
};

import type { AnchorHTMLAttributes, ComponentType } from "react";
import { useT } from "./language.js";

/** A step of the way here. The last one is the screen itself and has no address. */
export type Crumb = { label: string; href?: string };
type LinkProps = AnchorHTMLAttributes<HTMLAnchorElement> & { href: string };

const Anchor = (props: LinkProps) => <a {...props} />;

/** Where a nested screen sits, with a way back to each level above it. */
export const Breadcrumbs = ({
  items,
  linkComponent: LinkComponent = Anchor,
}: {
  items: Crumb[];
  /** The app's router link, such as Next's `Link`. Plain anchors by default. */
  linkComponent?: ComponentType<LinkProps>;
}) => {
  const t = useT();
  return (
    <nav aria-label={t("ds.breadcrumb")} className="text-small">
      <ol className="flex flex-wrap items-center gap-x-near">
        {items.map((item, index) => (
          <li key={item.href ?? item.label} className="flex min-w-0 items-center gap-near">
            {index > 0 ? (
              <span aria-hidden="true" className="text-muted">
                /
              </span>
            ) : null}
            {item.href ? (
              <LinkComponent
                href={item.href}
                className="flex min-h-compact items-center rounded-control font-medium text-action-ink hover:underline"
              >
                {item.label}
              </LinkComponent>
            ) : (
              <span
                aria-current="page"
                className="min-h-compact content-center truncate text-muted"
              >
                {item.label}
              </span>
            )}
          </li>
        ))}
      </ol>
    </nav>
  );
};

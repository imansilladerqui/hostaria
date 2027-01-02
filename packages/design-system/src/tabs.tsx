import type { AnchorHTMLAttributes, ComponentType } from "react";

export type Tab = { href: string; label: string };
type LinkProps = AnchorHTMLAttributes<HTMLAnchorElement> & { href: string };

const Anchor = (props: LinkProps) => <a {...props} />;

/** The screens of one thing, such as a hotel. Each is a page of its own, so these are links. */
export const Tabs = ({
  label,
  tabs,
  currentPath,
  linkComponent: LinkComponent = Anchor,
}: {
  /** Names the group for screen readers. */
  label: string;
  tabs: Tab[];
  currentPath: string;
  /** The app's router link, such as Next's `Link`. Plain anchors by default. */
  linkComponent?: ComponentType<LinkProps>;
}) => (
  <nav aria-label={label} className="border-b border-line">
    <ul className="flex flex-wrap gap-tight">
      {tabs.map((tab) => (
        <li key={tab.href}>
          <LinkComponent
            href={tab.href}
            aria-current={currentPath === tab.href ? "page" : undefined}
            className="-mb-px flex min-h-control items-center border-b-2 border-transparent px-item text-muted transition-colors duration-200 hover:border-line-strong hover:text-ink aria-[current=page]:border-action aria-[current=page]:font-semibold aria-[current=page]:text-action-ink"
          >
            {tab.label}
          </LinkComponent>
        </li>
      ))}
    </ul>
  </nav>
);

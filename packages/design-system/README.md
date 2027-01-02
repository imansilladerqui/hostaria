# @hostaria/design-system

hostar.ia's design system ("Aurora"): tokens, brand and React components, shared by every
product as a workspace package.

## Work on it

From the repository root:

```bash
pnpm storybook
```

Before finishing: `pnpm lint && pnpm typecheck && pnpm test`.

## Use it in an app

Needs React 19 and Tailwind 4.

```css
@import "tailwindcss";
@import "@hostaria/design-system/theme.css";
```

```tsx
import { Button, Panel } from "@hostaria/design-system";
```

Fonts: set `--font-inter` and `--font-space-grotesk` (for example with `next/font`).

## Rules

- A component comes here when a product needs it, not before.
- Components know nothing about APIs, routers or a product's data: they get props.
- Aurora and the AI tokens are only for what an AI says or proposes.
- Two themes, one set of tokens: `data-theme="dark"` on `<html>`. Use tokens, never `white` or a
  hex color, on anything that changes with the theme.
- Space and type come from the tokens in `theme.css` (`gap-item`, `p-section`, `text-small`), never
  from numbers. A test checks it.
- Everything is in English.

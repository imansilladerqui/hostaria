import { createElement, type ReactElement, type ReactNode } from "react";
import { vi } from "vitest";

// Components are tested in English, inside the provider an app gives them.
vi.mock("@testing-library/react", async (original) => {
  const real = await original<typeof import("@testing-library/react")>();
  const { IntlProvider } = await import("use-intl");
  const { designMessages } = await import("../src/messages.js");
  const wrapper = ({ children }: { children: ReactNode }) =>
    createElement(IntlProvider, {
      locale: "en",
      messages: { ds: designMessages.en },
      timeZone: "UTC",
      children,
    });
  return {
    ...real,
    render: (ui: ReactElement, options = {}) => real.render(ui, { wrapper, ...options }),
  };
});

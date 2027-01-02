import { Toaster } from "@hostaria/design-system";
import { cleanup, render } from "@testing-library/react";
import { createElement } from "react";
import { afterEach, beforeEach, vi } from "vitest";

// Screens are tested in English, inside the provider the app's layout gives them.
vi.mock("@testing-library/react", async (original) => {
  const real = await original<typeof import("@testing-library/react")>();
  const { NextIntlClientProvider } = await import("next-intl");
  const { messagesFor } = await import("@/lib/messages");
  const React = await import("react");
  const wrapper = ({ children }: { children: React.ReactNode }) =>
    React.createElement(NextIntlClientProvider, {
      locale: "en",
      messages: messagesFor("en"),
      timeZone: "Europe/Madrid",
      children,
    });
  return {
    ...real,
    render: (ui: React.ReactElement, options = {}) => real.render(ui, { wrapper, ...options }),
  };
});

// Some tests run without a browser.
const inBrowser = typeof window !== "undefined";

if (inBrowser) {
  // jsdom has the dialog element but not the methods that open and close it.
  HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) {
    this.open = true;
  };
  HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) {
    this.open = false;
  };
  // Sonner asks for it, and jsdom does not have it.
  window.matchMedia ??= (query: string) =>
    ({
      matches: false,
      media: query,
      addEventListener: () => {},
      removeEventListener: () => {},
      addListener: () => {},
      removeListener: () => {},
    }) as unknown as MediaQueryList;
}

// The app's layout shows the toasts; a screen on its own needs them too.
beforeEach(() => {
  if (inBrowser) render(createElement(Toaster));
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

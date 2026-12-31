import { Toaster } from "@hostaria/design-system";
import { cleanup, render } from "@testing-library/react";
import { createElement } from "react";
import { afterEach, beforeEach, vi } from "vitest";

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

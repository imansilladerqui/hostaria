// @vitest-environment jsdom

import { fireEvent, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { renderToStaticMarkup as staticMarkup } from "react-dom/server";
import { IntlProvider } from "use-intl";
import { describe, expect, it } from "vitest";
import { AppShell, Button, ProposalCard, TextField } from "../src/index.js";
import { designMessages } from "../src/messages.js";

const noop = () => {};

const renderToStaticMarkup = (ui: ReactNode) =>
  staticMarkup(
    <IntlProvider locale="en" messages={{ ds: designMessages.en }} timeZone="UTC">
      {ui}
    </IntlProvider>,
  );

describe("components", () => {
  it("a button does not submit forms unless asked to", () => {
    expect(renderToStaticMarkup(<Button>Go</Button>)).toContain('type="button"');
  });

  it("connects a field with its label and error", () => {
    const html = renderToStaticMarkup(<TextField id="email" label="Email" error="Required" />);
    expect(html).toContain('for="email"');
    expect(html).toContain('aria-describedby="email-error"');
    expect(html).toContain('aria-invalid="true"');
  });

  it("marks the current page and shows the user's initials", () => {
    const html = renderToStaticMarkup(
      <AppShell
        links={[{ href: "/account", label: "My account" }]}
        currentPath="/account"
        userName="Jane Doe"
        userHref="/account"
        onSignOut={noop}
        title="My account"
      >
        {null}
      </AppShell>,
    );
    expect(html).toContain('aria-current="page"');
    expect(html).toContain("JD");
  });

  it("shows who proposes a change and both values", () => {
    const html = renderToStaticMarkup(
      <ProposalCard
        proposedBy="Claude"
        title="Change your name"
        from="Jane"
        to="Jane D."
        onConfirm={noop}
        onDiscard={noop}
      />,
    );
    expect(html).toContain("Proposed by Claude");
    expect(html).toContain("Jane D.");
  });
});

describe("a button that waits for the server", () => {
  it("shows which one was pressed, and stops the others", () => {
    const buttons = (busy: boolean) => (
      <>
        <Button busy={busy}>Save</Button>
        <Button busy={busy}>Remove</Button>
      </>
    );
    const { rerender } = render(buttons(false));
    const [save, remove] = screen.getAllByRole<HTMLButtonElement>("button");
    fireEvent.click(screen.getByText("Save"));
    rerender(buttons(true));
    expect(save?.getAttribute("aria-busy")).toBe("true");
    expect(remove?.getAttribute("aria-busy")).toBeNull();
    expect([save?.disabled, remove?.disabled]).toEqual([true, true]);
    rerender(buttons(false));
    expect(save?.getAttribute("aria-busy")).toBeNull();
    expect(save?.disabled).toBe(false);
  });
});

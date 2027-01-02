"use client";

import { Panel, Segmented } from "@hostaria/design-system";
import { useEffect, useState } from "react";
import { THEME_COOKIE, type Theme, themeOf } from "@/lib/theme";

/** Light or dark, for every screen. A choice of this browser: anyone makes their own. */
export const AppearancePanel = () => {
  const [theme, setTheme] = useState<Theme>("light");
  useEffect(() => setTheme(themeOf(document.documentElement.dataset.theme)), []);

  const choose = (next: Theme) => {
    setTheme(next);
    document.documentElement.dataset.theme = next;
    // biome-ignore lint/suspicious/noDocumentCookie: the Cookie Store API is not everywhere yet
    document.cookie = `${THEME_COOKIE}=${next}; path=/; max-age=31536000; samesite=lax`;
  };

  return (
    <Panel title="Appearance" description="For you, on this browser.">
      <Segmented
        label="Theme"
        value={theme}
        onChange={choose}
        options={[
          { value: "light", label: "Light" },
          { value: "dark", label: "Dark" },
        ]}
      />
    </Panel>
  );
};

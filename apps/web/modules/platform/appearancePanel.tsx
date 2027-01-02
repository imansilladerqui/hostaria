"use client";

import { Panel, Segmented } from "@hostaria/design-system";
import { useRouter } from "next/navigation";
import { useLocale } from "next-intl";
import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import { useT } from "@/lib/i18n";
import { LANGUAGE_COOKIE } from "@/lib/language";
import { problem } from "@/lib/notice";
import { THEME_COOKIE, type Theme, themeOf } from "@/lib/theme";

/** Light or dark, and the language. Anyone chooses their own, and it follows their account. */
export const AppearancePanel = () => {
  const t = useT();
  const [theme, setTheme] = useState<Theme>("light");
  useEffect(() => setTheme(themeOf(document.documentElement.dataset.theme)), []);

  const language = useLocale();
  const router = useRouter();
  // Saved in the account so it follows them; the cookie is what draws this browser right away.
  const save = (look: { language: string } | { theme: Theme }) =>
    api("me/look", "PATCH", look).catch(problem);

  const speak = async (next: string) => {
    // biome-ignore lint/suspicious/noDocumentCookie: the Cookie Store API is not everywhere yet
    document.cookie = `${LANGUAGE_COOKIE}=${next}; path=/; max-age=31536000; samesite=lax`;
    await save({ language: next });
    // The server renders the page again with that language's texts.
    router.refresh();
  };

  const choose = (next: Theme) => {
    setTheme(next);
    document.documentElement.dataset.theme = next;
    // biome-ignore lint/suspicious/noDocumentCookie: the Cookie Store API is not everywhere yet
    document.cookie = `${THEME_COOKIE}=${next}; path=/; max-age=31536000; samesite=lax`;
    save({ theme: next });
  };

  return (
    <Panel title={t("account.appearance")} description={t("account.forYouOnAnyDevice")}>
      <Segmented
        label={t("account.theme")}
        value={theme}
        onChange={choose}
        options={[
          { value: "light", label: t("account.light") },
          { value: "dark", label: t("account.dark") },
        ]}
      />
      {/* Each language is named in its own, so that it can be found from the other. */}
      <Segmented
        label={t("account.language")}
        value={language}
        onChange={speak}
        options={[
          { value: "en", label: "English" },
          { value: "es", label: "Español" },
        ]}
      />
    </Panel>
  );
};

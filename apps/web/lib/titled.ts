import type { Metadata } from "next";
import type { Key } from "@/lib/messages";
import { serverTexts } from "@/lib/serverLanguage";

type Page = Extract<Key, `pages.${string}`>;

/** A screen's tab title, in the reader's language. */
export const titled =
  (key: Page, rest: Metadata = {}) =>
  async (): Promise<Metadata> => ({ ...rest, title: (await serverTexts())(key) });

"use client";

import { Button, Panel } from "@hostaria/design-system";
import { type ChangeEvent, useRef } from "react";
import { problem } from "@/lib/notice";
import type { Screen } from "@/modules/hotels/hotelScreen";
import { logoImage } from "./logoImage";

export type Settings = {
  enabled: boolean;
  roomChoice: boolean;
  color: string | null;
  logo: string | null;
};

/** The server's list, each dark enough for white text. Nothing chosen is ours, the first. */
const COLORS = [
  { value: null, name: "Indigo", swatch: "#5b46e0" },
  { value: "#0f766e", name: "Teal", swatch: "#0f766e" },
  { value: "#166534", name: "Green", swatch: "#166534" },
  { value: "#9a3412", name: "Terracotta", swatch: "#9a3412" },
  { value: "#9f1239", name: "Wine", swatch: "#9f1239" },
  { value: "#6b21a8", name: "Purple", swatch: "#6b21a8" },
  { value: "#1f2937", name: "Charcoal", swatch: "#1f2937" },
];

/** How the guest's pages look for this hotel. */
export const Appearance = ({
  settings,
  busy,
  run,
}: {
  settings: Settings;
  busy: boolean;
  run: Screen<unknown>["run"];
}) => {
  const picker = useRef<HTMLInputElement>(null);

  const upload = async (event: ChangeEvent<HTMLInputElement>) => {
    const [file] = event.target.files ?? [];
    // Emptied so that choosing the same file again still counts as a change.
    event.target.value = "";
    if (!file) return;
    try {
      const image = await logoImage(file);
      await run({ path: "checkin/logo", method: "PUT", body: { image }, done: "Logo saved" });
    } catch (cause) {
      problem(cause);
    }
  };

  return (
    <Panel title="Your hotel's look" description="On the pages your guests open.">
      <div className="flex flex-wrap items-center gap-item">
        {settings.logo ? (
          // biome-ignore lint/performance/noImgElement: a data URL, there is nothing to optimise
          <img src={settings.logo} alt="Your logo" className="h-12 w-auto object-contain" />
        ) : null}
        <Button busy={busy} onClick={() => picker.current?.click()}>
          {settings.logo ? "Change logo" : "Upload logo"}
        </Button>
        {settings.logo ? (
          <Button
            busy={busy}
            onClick={() => run({ path: "checkin/logo", method: "DELETE", done: "Logo removed" })}
          >
            Remove logo
          </Button>
        ) : null}
        <input
          ref={picker}
          type="file"
          accept="image/jpeg,image/png,image/webp"
          aria-label="Hotel logo"
          onChange={upload}
          hidden
        />
      </div>
      <fieldset className="mt-group flex flex-wrap gap-near">
        <legend className="mb-near font-semibold">Colour</legend>
        {COLORS.map((color) => (
          <button
            key={color.name}
            type="button"
            aria-label={color.name}
            title={color.name}
            aria-pressed={settings.color === color.value}
            disabled={busy}
            style={{ background: color.swatch }}
            className="size-control-sm cursor-pointer rounded-full border-2 border-line-strong aria-pressed:outline-2 aria-pressed:outline-ink"
            onClick={() =>
              run({
                path: "checkin/settings",
                method: "PUT",
                body: {
                  enabled: settings.enabled,
                  roomChoice: settings.roomChoice,
                  color: color.value,
                },
                done: "Saved",
              })
            }
          />
        ))}
      </fieldset>
    </Panel>
  );
};

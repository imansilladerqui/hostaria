import type { Meta, StoryObj } from "@storybook/react-vite";
import { Logo, Spark, Wordmark } from "../src/index.js";

const meta: Meta = { title: "Foundations" };
export default meta;

const COLORS = {
  Surfaces: ["ground", "surface", "line", "line-strong"],
  Text: ["ink", "subtle", "muted"],
  Action: ["action", "action-hover", "action-tint", "action-ink"],
  States: ["ok", "ok-ink", "danger", "danger-tint"],
  AI: ["ai", "ai-sky", "ai-violet", "ai-surface", "ai-line", "ai-ink"],
};

export const Colors: StoryObj = {
  render: () => (
    <div className="flex flex-col gap-5">
      {Object.entries(COLORS).map(([group, names]) => (
        <section key={group}>
          <h2 className="mb-2 font-display text-base font-semibold">{group}</h2>
          <ul className="flex flex-wrap gap-3">
            {names.map((name) => (
              <li key={name} className="w-28">
                <span
                  className="block h-14 rounded-control border border-line"
                  style={{ background: `var(--color-${name})` }}
                />
                {name}
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  ),
};

export const Typography: StoryObj = {
  render: () => (
    <div className="flex flex-col gap-3">
      <p className="font-display text-2xl font-bold tracking-tight">Space Grotesk, for titles</p>
      <p>Inter, for everything you read and fill in. Room 112, 1,240.50 €.</p>
    </div>
  ),
};

export const Brand: StoryObj = {
  render: () => (
    <div className="flex items-center gap-8">
      <Logo size={64} />
      <Wordmark />
      <span className="rounded-control bg-sidebar p-4 text-white">
        <Wordmark onDark />
      </span>
      <span className="text-action">
        <Spark size={24} />
      </span>
    </div>
  ),
};

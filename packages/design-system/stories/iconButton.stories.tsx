import type { Meta, StoryObj } from "@storybook/react-vite";
import { IconButton } from "../src/index.js";

const meta: Meta = { title: "Controls/IconButton" };
export default meta;

export const Actions: StoryObj = {
  render: () => (
    <div className="flex gap-2 p-10">
      <IconButton label="Open Hotel Mar" icon="open" />
      <IconButton label="Resend to Ana" icon="resend" />
      <IconButton label="Cancel Ana's invitation" icon="cancel" tone="danger" />
      <IconButton label="Remove Ana" icon="remove" tone="danger" />
    </div>
  ),
};

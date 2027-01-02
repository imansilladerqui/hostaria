import type { Meta, StoryObj } from "@storybook/react-vite";
import { fn } from "storybook/test";
import { Button, CopyField, PasswordField, TextField } from "../src/index.js";

const meta: Meta<typeof Button> = {
  title: "Controls/Button",
  component: Button,
  args: { children: "Save name", variant: "primary", disabled: false, onClick: fn() },
  argTypes: { variant: { control: "inline-radio", options: ["primary", "secondary", "danger"] } },
};
export default meta;

type Story = StoryObj<typeof Button>;

export const Primary: Story = {};
export const Secondary: Story = { args: { variant: "secondary", children: "Do not allow" } };
export const Danger: Story = { args: { variant: "danger", children: "Revoke access" } };
export const Disabled: Story = { args: { disabled: true, children: "Signing in…" } };

export const Text: StoryObj<typeof TextField> = {
  args: { label: "Email", type: "email", autoComplete: "email" },
  render: (args) => <TextField {...args} className="max-w-sm" />,
};

export const TextWithError: StoryObj<typeof TextField> = {
  args: { label: "Your name", defaultValue: "J", error: "Use at least 2 characters." },
  render: (args) => <TextField {...args} className="max-w-sm" />,
};

export const Password: StoryObj<typeof PasswordField> = {
  args: { label: "Password", autoComplete: "current-password" },
  render: (args) => <PasswordField {...args} className="max-w-sm" />,
};

export const Copy: StoryObj = {
  render: () => <CopyField label="Invitation link" value="https://hostar.ia/invitation#abc123" />,
};

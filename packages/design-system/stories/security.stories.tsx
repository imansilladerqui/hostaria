import type { Meta, StoryObj } from "@storybook/react-vite";
import { useState } from "react";
import { Avatar, Badge, Panel, Switch } from "../src/index.js";

const meta: Meta = { title: "Controls/Security" };
export default meta;

const Toggle = ({ start }: { start: boolean }) => {
  const [checked, setChecked] = useState(start);
  return (
    <Panel
      title="Two-step verification"
      description="Your password, then your passkey."
      action={<Switch label="Two-step verification" checked={checked} onChange={setChecked} />}
    />
  );
};

export const Off: StoryObj = { render: () => <Toggle start={false} /> };
export const On: StoryObj = { render: () => <Toggle start /> };

export const PeopleAndStates: StoryObj = {
  render: () => (
    <div className="flex items-center gap-3">
      <Avatar name="Jane Doe" />
      <Avatar name="Jane Doe" size="large" />
      <Badge>Terminal</Badge>
      <Badge tone="ok">This browser</Badge>
      <Badge tone="action">AI assistant</Badge>
    </div>
  ),
};

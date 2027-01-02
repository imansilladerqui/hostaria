import type { Meta, StoryObj } from "@storybook/react-vite";
import { fn } from "storybook/test";
import { AiNote, ProposalCard } from "../src/index.js";

const meta: Meta<typeof ProposalCard> = { title: "AI", component: ProposalCard };
export default meta;

export const Proposal: StoryObj<typeof ProposalCard> = {
  args: {
    proposedBy: "Claude Code",
    title: "Change your name",
    from: "Jane Doe",
    to: "Jane D.",
    onConfirm: fn(),
    onDiscard: fn(),
  },
};

export const Note: StoryObj = {
  render: () => (
    <AiNote>
      It is an AI assistant: it can propose changes, which only apply if you confirm them here.
    </AiNote>
  ),
};

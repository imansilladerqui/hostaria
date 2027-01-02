import type { Meta, StoryObj } from "@storybook/react-vite";
import { Button, Toaster, toast } from "../src/index.js";

const meta: Meta = { title: "Feedback/Toaster" };
export default meta;

export const All: StoryObj = {
  render: () => (
    <div className="flex gap-2">
      <Button onClick={() => toast.success("Passkey added")}>Success</Button>
      <Button onClick={() => toast.error("That proposal is no longer pending")}>Error</Button>
      <Button onClick={() => toast("The passkey was not used. Try again.")}>Info</Button>
      <Toaster />
    </div>
  ),
};

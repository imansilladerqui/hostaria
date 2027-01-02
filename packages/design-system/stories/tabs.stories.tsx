import type { Meta, StoryObj } from "@storybook/react-vite";
import { Tabs } from "../src/index.js";

const meta: Meta<typeof Tabs> = { title: "Navigation/Tabs", component: Tabs };
export default meta;

export const Default: StoryObj<typeof Tabs> = {
  args: {
    label: "Hotel",
    currentPath: "#rooms",
    tabs: [
      { href: "#overview", label: "Overview" },
      { href: "#rooms", label: "Rooms" },
    ],
  },
};

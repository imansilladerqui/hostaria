import type { Meta, StoryObj } from "@storybook/react-vite";
import { Breadcrumbs } from "../src/index.js";

const meta: Meta<typeof Breadcrumbs> = {
  title: "Navigation/Breadcrumbs",
  component: Breadcrumbs,
};
export default meta;

export const Nested: StoryObj<typeof Breadcrumbs> = {
  args: {
    items: [
      { label: "Hotels", href: "/hotels" },
      { label: "Hotel Mar", href: "/hotels/1" },
      { label: "Bookings" },
    ],
  },
};

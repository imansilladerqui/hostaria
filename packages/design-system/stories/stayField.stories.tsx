import type { Meta, StoryObj } from "@storybook/react-vite";
import { StayField } from "../src/index.js";

const meta: Meta<typeof StayField> = { title: "Controls/StayField", component: StayField };
export default meta;

export const Stay: StoryObj<typeof StayField> = {
  args: {
    label: "Stay",
    checkInName: "checkIn",
    checkOutName: "checkOut",
    defaultCheckIn: "2027-03-10",
    defaultCheckOut: "2027-03-13",
  },
};

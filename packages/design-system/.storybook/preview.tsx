import type { Preview } from "@storybook/react-vite";
import "@fontsource-variable/inter";
import "@fontsource-variable/space-grotesk";
import "./preview.css";

const preview: Preview = {
  parameters: { layout: "padded" },
  tags: ["autodocs"],
};

export default preview;

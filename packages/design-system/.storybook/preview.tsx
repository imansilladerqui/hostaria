import type { Preview } from "@storybook/react-vite";
import "@fontsource-variable/inter";
import "@fontsource-variable/space-grotesk";
import "./preview.css";
import { IntlProvider } from "use-intl";
import { designMessages } from "../src/messages.js";

const preview: Preview = {
  parameters: { layout: "padded" },
  tags: ["autodocs"],
  decorators: [
    (Story) => (
      <IntlProvider locale="en" messages={{ ds: designMessages.en }} timeZone="UTC">
        <Story />
      </IntlProvider>
    ),
  ],
};

export default preview;

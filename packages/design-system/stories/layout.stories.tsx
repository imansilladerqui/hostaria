import type { Meta, StoryObj } from "@storybook/react-vite";
import {
  AppShell,
  AuthCard,
  Button,
  Loading,
  Panel,
  PasswordField,
  Row,
  TextField,
} from "../src/index.js";

const meta: Meta = { title: "Layout" };
export default meta;

export const PanelWithRows: StoryObj = {
  render: () => (
    <Panel title="Applications signing in as you">
      <Row>
        <span>Claude Code</span>
        <Button variant="danger">Revoke access</Button>
      </Row>
      <Row>
        <span>hostaria terminal</span>
        <Button variant="danger">Revoke access</Button>
      </Row>
    </Panel>
  ),
};

export const Waiting: StoryObj<typeof Loading> = { render: () => <Loading /> };

export const SignIn: StoryObj = {
  parameters: { layout: "fullscreen" },
  render: () => (
    <AuthCard heading="Sign in to your PMS">
      <TextField label="Email" type="email" />
      <PasswordField label="Password" />
      <Button variant="primary">Sign in</Button>
    </AuthCard>
  ),
};

export const Shell: StoryObj = {
  parameters: { layout: "fullscreen" },
  render: () => (
    <AppShell
      links={[
        { href: "/", label: "Home" },
        { href: "/account", label: "My account" },
      ]}
      currentPath="/account"
      userName="Jane Doe"
      userHref="/account"
      onSignOut={() => {}}
      title="My account"
    >
      <Panel title="Who you are">Jane Doe</Panel>
    </AppShell>
  ),
};

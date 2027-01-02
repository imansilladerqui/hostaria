import type { Meta, StoryObj } from "@storybook/react-vite";
import { useState } from "react";
import { Button, Modal, TextField } from "../src/index.js";

const meta: Meta = { title: "Layout/Modal" };
export default meta;

const Example = () => {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button variant="primary" onClick={() => setOpen(true)}>
        Add a hotel
      </Button>
      {open ? (
        <Modal title="Add a hotel" onClose={() => setOpen(false)}>
          <TextField label="Hotel name" />
          <Button variant="primary" onClick={() => setOpen(false)}>
            Create hotel
          </Button>
        </Modal>
      ) : null}
    </>
  );
};

export const FromAButton: StoryObj = { render: () => <Example /> };

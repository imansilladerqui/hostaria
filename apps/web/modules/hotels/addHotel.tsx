"use client";

import { Button, Modal } from "@hostaria/design-system";
import { useState } from "react";
import { api } from "@/lib/api";
import { success } from "@/lib/notice";
import { HotelForm } from "./hotelForm";

/** The button an administrator adds a hotel with. */
export const AddHotel = ({ onAdded }: { onAdded: () => Promise<unknown> }) => {
  const [adding, setAdding] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();

  const close = () => {
    setAdding(false);
    setError(undefined);
  };
  const create = async (hotel: object) => {
    setBusy(true);
    setError(undefined);
    try {
      await api("hotels", "POST", hotel);
      close();
      success("Hotel created");
      await onAdded();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Something went wrong. Try again.");
    }
    setBusy(false);
  };

  return (
    <>
      <Button variant="primary" onClick={() => setAdding(true)}>
        Add hotel
      </Button>
      {adding ? (
        <Modal title="Add a hotel" error={error} onClose={close}>
          <HotelForm submit="Create hotel" busy={busy} onSubmit={create} />
        </Modal>
      ) : null}
    </>
  );
};

"use client";

import { Button, Modal } from "@hostaria/design-system";
import { useState } from "react";
import { api } from "@/lib/api";
import { useT } from "@/lib/i18n";
import { success } from "@/lib/notice";
import { HotelForm } from "./hotelForm";

/** The button an administrator adds a hotel with. */
export const AddHotel = ({ onAdded }: { onAdded: () => Promise<unknown> }) => {
  const t = useT();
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
      success(t("hotels.hotelCreated"));
      await onAdded();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : t("hotels.somethingWentWrongTryAgain"));
    }
    setBusy(false);
  };

  return (
    <>
      <Button variant="primary" onClick={() => setAdding(true)}>
        {t("hotels.addHotel")}
      </Button>
      {adding ? (
        <Modal title={t("hotels.addAHotel")} error={error} onClose={close}>
          <HotelForm submit={t("hotels.createHotel")} busy={busy} onSubmit={create} />
        </Modal>
      ) : null}
    </>
  );
};

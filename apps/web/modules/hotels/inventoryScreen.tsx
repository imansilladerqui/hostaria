"use client";

import { Loading, Modal } from "@hostaria/design-system";
import { useParams } from "next/navigation";
import { type ReactNode, useState } from "react";
import { api, type User } from "@/lib/api";
import { problem, success } from "@/lib/notice";
import { Shell } from "@/lib/shell";
import { useData } from "@/lib/useData";
import { HotelTabs } from "./hotelTabs";
import type { Inventory } from "./inventory";

export type Change = { path: string; method: string; body?: unknown; done: string };
export type Screen = {
  inventory: Inventory;
  busy: boolean;
  /** A change asked for from a table: what went wrong shows as a notice. */
  run: (change: Change) => Promise<void>;
  /** Opens a form in a modal; what went wrong shows inside it. */
  ask: (form: { title: string; fields: (send: (change: Change) => void) => ReactNode }) => void;
};

type Form = Parameters<Screen["ask"]>[0];

/** What the three screens of a hotel's rooms share: the data, the frame and how to change it. */
export const InventoryScreen = ({ children }: { children: (screen: Screen) => ReactNode }) => {
  const { id } = useParams<{ id: string }>();
  const path = `hotels/${encodeURIComponent(id)}`;
  const me = useData<User>("me");
  const inventory = useData<Inventory>(`${path}/inventory`);
  const [busy, setBusy] = useState(false);
  const [form, setForm] = useState<Form>();
  const [error, setError] = useState<string>();

  if (!me.data || !inventory.data) return <Loading error={me.error ?? inventory.error} />;

  const close = () => {
    setForm(undefined);
    setError(undefined);
  };

  const apply = async (change: Change, failed: (cause: unknown) => void) => {
    setBusy(true);
    try {
      await api(`${path}/${change.path}`, change.method, change.body);
      success(change.done);
      close();
    } catch (cause) {
      failed(cause);
    }
    await inventory.reload();
    setBusy(false);
  };

  return (
    <Shell user={me.data} title={inventory.data.name}>
      <HotelTabs id={id} />
      {children({
        inventory: inventory.data,
        busy,
        run: (change) => apply(change, problem),
        ask: setForm,
      })}
      {form ? (
        <Modal title={form.title} error={error} onClose={close}>
          {form.fields((change) => {
            setError(undefined);
            apply(change, (cause) =>
              setError(cause instanceof Error ? cause.message : "Something went wrong. Try again."),
            );
          })}
        </Modal>
      ) : null}
    </Shell>
  );
};

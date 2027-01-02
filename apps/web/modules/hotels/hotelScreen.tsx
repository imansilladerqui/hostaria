"use client";

import { Loading, Modal } from "@hostaria/design-system";
import { useParams } from "next/navigation";
import { type ReactNode, useState } from "react";
import { api, type User } from "@/lib/api";
import { useT } from "@/lib/i18n";
import { problem, success } from "@/lib/notice";
import { Shell } from "@/lib/shell";
import { useData } from "@/lib/useData";
import { HotelCrumbs } from "./hotelCrumbs";
import { HotelTabs } from "./hotelTabs";

export type Change = {
  path: string;
  method: string;
  body?: unknown;
  /** What to say once done, which may depend on what the server answered. */
  done: string | ((answer: unknown) => string);
};
export type Screen<T> = {
  data: T;
  busy: boolean;
  /** A change asked for from a table: what went wrong shows as a notice. */
  run: (change: Change) => Promise<void>;
  /** Opens a form in a modal; what went wrong shows inside it. */
  ask: (form: { title: string; fields: (send: (change: Change) => void) => ReactNode }) => void;
};

type Form = Parameters<Screen<unknown>["ask"]>[0];

/** What the hotel's screens share: the data, the frame and how to change it. */
export const HotelScreen = <T extends { name: string }>({
  source,
  outside,
  children,
}: {
  source:
    | "inventory"
    | "desk"
    | "checkin"
    | "assistant"
    | "documents"
    | "imports"
    | `bookings/${string}/account`;
  /** A screen of the main menu: the hotel is chosen there instead of being part of the address. */
  outside?: { hotelId: string; title: string; top: (data: T) => ReactNode };
  children: (screen: Screen<T>) => ReactNode;
}) => {
  const t = useT();
  const params = useParams<{ id: string }>();
  const id = outside?.hotelId ?? params.id;
  const path = `hotels/${encodeURIComponent(id)}`;
  const me = useData<User>("me");
  const loaded = useData<T>(`${path}/${source}`);
  const [busy, setBusy] = useState(false);
  const [form, setForm] = useState<Form>();
  const [error, setError] = useState<string>();

  if (!me.data || !loaded.data) return <Loading error={me.error ?? loaded.error} />;

  const close = () => {
    setForm(undefined);
    setError(undefined);
  };

  const apply = async (change: Change, failed: (cause: unknown) => void) => {
    setBusy(true);
    try {
      const answer = await api(`${path}/${change.path}`, change.method, change.body);
      success(typeof change.done === "string" ? change.done : change.done(answer));
      close();
    } catch (cause) {
      failed(cause);
    }
    await loaded.reload();
    setBusy(false);
  };

  return (
    <Shell
      user={me.data}
      title={outside?.title ?? loaded.data.name}
      breadcrumbs={outside ? undefined : <HotelCrumbs id={id} hotel={loaded.data.name} />}
      wide
    >
      {outside ? outside.top(loaded.data) : <HotelTabs id={id} />}
      {children({
        data: loaded.data,
        busy,
        run: (change) => apply(change, problem),
        ask: setForm,
      })}
      {form ? (
        <Modal title={form.title} error={error} onClose={close}>
          {form.fields((change) => {
            setError(undefined);
            apply(change, (cause) =>
              setError(
                cause instanceof Error ? cause.message : t("hotels.somethingWentWrongTryAgain"),
              ),
            );
          })}
        </Modal>
      ) : null}
    </Shell>
  );
};

"use client";

import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Loading } from "@/components/ui/loading";
import { Overlay } from "@/components/ui/overlay";
import { Pager } from "@/components/ui/pager";
import { Empty, PageHeader, Section, Table } from "@/components/ui/panel";
import { useTranslation } from "@/lib/useTranslation";
import { type GuestEditState, useGuestEdit } from "../useGuestEdit";
import { useGuests } from "../useGuests";
import { TravellerFields } from "./travellerFields";

/** Capa 3 · Huéspedes. Solo pinta: lo que decide vive en useGuests. */
export const GuestsView = () => {
  const state = useGuests();
  const edit = useGuestEdit();
  const { t } = useTranslation();
  return (
    <>
      <PageHeader title={t("title.guests")} subtitle={t("guests.subtitle")} />
      <Section title={t("guests.listTitle")}>
        <Input
          type="search"
          aria-label={t("guests.search")}
          placeholder={t("guests.search")}
          value={state.q}
          onChange={(event) => state.setQ(event.target.value)}
          className="max-w-md"
        />
        {state.loading ? (
          <Loading compact label={t("guests.loading")} />
        ) : state.guests.length === 0 ? (
          <Empty>{state.q ? t("guests.noResults") : t("guests.empty")}</Empty>
        ) : (
          <Table className="mt-4">
            <thead>
              <tr>
                <th>{t("common.name")}</th>
                <th>{t("guests.document")}</th>
                <th>{t("checkIn.nationality")}</th>
                <th className="text-right">{t("guests.stays")}</th>
                <th>{t("guests.lastStay")}</th>
                <th>
                  <span className="sr-only">{t("common.edit")}</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {state.guests.map((guest) => (
                <tr key={guest.id}>
                  <td className="font-semibold">{guest.name}</td>
                  <td className="text-subtle">{guest.document}</td>
                  <td>{guest.nationality}</td>
                  <td className="text-right tabular-nums">{guest.stays}</td>
                  <td>
                    {guest.lastStay ? (
                      <Link href={guest.lastStay.href} className="text-action hover:underline">
                        {guest.lastStay.label}
                      </Link>
                    ) : (
                      "—"
                    )}
                  </td>
                  <td className="text-right">
                    {guest.editable && (
                      <Button onClick={() => edit.start(guest.id)}>{t("common.edit")}</Button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
        <Pager
          page={state.pager.page}
          pages={state.pager.pages}
          from={state.pager.from}
          to={state.pager.to}
          total={state.pager.total}
          onPage={state.pager.onPage}
          size={state.pager.size}
          onSize={state.pager.onSize}
        />
      </Section>
      <GuestEditPanel state={edit} />
    </>
  );
};

const GuestEditPanel = ({ state }: { state: GuestEditState }) => {
  const { t } = useTranslation();
  return (
    <Overlay
      open={state.open}
      onClose={state.close}
      title={state.title || t("guests.editLoading")}
      footer={
        <>
          <Button onClick={state.close}>{t("common.cancel")}</Button>
          <Button variant="primary" disabled={state.saving || !state.values} onClick={state.submit}>
            {state.saving ? t("common.saving") : t("common.save")}
          </Button>
        </>
      }
    >
      {state.values ? (
        <form
          className="flex flex-col gap-3"
          onSubmit={(event) => {
            event.preventDefault();
            state.submit();
          }}
        >
          <p className="text-[13px] text-muted">{t("guests.editHelp")}</p>
          <TravellerFields values={state.values} errors={state.errors} onChange={state.set} />
        </form>
      ) : (
        <Loading compact label={t("guests.editLoading")} />
      )}
    </Overlay>
  );
};

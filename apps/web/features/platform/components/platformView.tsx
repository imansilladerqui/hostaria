"use client";

import { Ban, Globe, LifeBuoy, RotateCcw } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Confirm } from "@/components/ui/confirm";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Loading } from "@/components/ui/loading";
import { Overlay } from "@/components/ui/overlay";
import { Empty, PageHeader, Section, Table } from "@/components/ui/panel";
import { Select, Textarea } from "@/components/ui/select";
import { InvitationLinkBox } from "@/features/team/components/invitationLink";
import { useTranslation } from "@/lib/useTranslation";
import type { PlatformTab } from "../sections";
import { type PlatformState, usePlatform } from "../usePlatform";
import { TranslationsPanel } from "./translationsPanel";

/** Capa 3 · la consola de la plataforma. Solo pinta: todo lo que decide vive en usePlatform. */
export const PlatformView = ({ tab }: { tab: PlatformTab }) => {
  const state = usePlatform(tab);
  const { t } = useTranslation();
  // Sin permiso no se enseña nada: la API respondería 404 igualmente.
  if (!state.allowed) return null;
  return (
    <>
      <PageHeader title={state.title} subtitle={t("platform.subtitle")} />
      {state.tab === "requests" && <Requests state={state} />}
      {state.tab === "invitations" && <Invitations state={state} />}
      {state.tab === "hotels" && <Hotels state={state} />}
      {state.tab === "events" && <Events state={state} />}
      {state.tab === "translations" && <TranslationsPanel />}
      {state.tab === "settings" && <Settings state={state} />}
    </>
  );
};

/** Lo que llega de «Pide tu alta» en la web. Invitar es un clic: email y hotel ya vienen. */
const Requests = ({ state }: { state: PlatformState }) => {
  const { requests, invitations } = state;
  const { t } = useTranslation();
  return (
    <Section title={t("platform.requests.title")} description={t("platform.requests.description")}>
      {invitations.sent && (
        <InvitationLinkBox sent={invitations.sent} onClose={invitations.closeSent} />
      )}
      {requests.loading ? (
        <Loading label={t("platform.requests.title")} />
      ) : requests.rows.length === 0 ? (
        <Empty>{t("platform.requests.none")}</Empty>
      ) : (
        <Table>
          <thead>
            <tr>
              <th>{t("platform.invitations.hotel")}</th>
              <th>{t("platform.requests.person")}</th>
              <th>{t("platform.hotels.rooms")}</th>
              <th>{t("platform.invitations.created")}</th>
              <th>{t("platform.hotels.state")}</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {requests.rows.map((row) => (
              <tr key={row.id}>
                <td className="font-medium">
                  {row.hotelName}
                  <p className="text-xs font-normal text-muted">
                    {row.town}
                    {row.website && <> · {row.website}</>}
                  </p>
                </td>
                <td>
                  {row.name}
                  <p className="text-xs text-muted">{row.email}</p>
                </td>
                <td className="text-subtle">{row.roomsLabel}</td>
                <td className="text-subtle">{row.created}</td>
                <td>
                  <Badge tone={row.tone}>{row.statusLabel}</Badge>
                  {row.dismissNote && (
                    <p className="mt-1 max-w-56 text-xs text-muted">{row.dismissNote}</p>
                  )}
                </td>
                <td className="whitespace-nowrap text-right">
                  {row.canAct && (
                    <div className="flex items-center justify-end gap-2">
                      <Select
                        aria-label={t("platform.invite.jobTitle")}
                        value={row.jobTitle}
                        onChange={(event) => row.setJobTitle(event.target.value)}
                        className="w-40"
                      >
                        {state.jobTitles.map((jobTitle) => (
                          <option key={jobTitle.value} value={jobTitle.value}>
                            {jobTitle.label}
                          </option>
                        ))}
                      </Select>
                      <Button variant="primary" disabled={requests.busy} onClick={row.invite}>
                        {t("platform.requests.invite")}
                      </Button>
                      <Button variant="ghost" disabled={requests.busy} onClick={row.dismiss}>
                        {t("platform.requests.dismiss")}
                      </Button>
                    </div>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </Table>
      )}
      <DismissDialog state={state} />
    </Section>
  );
};

/** Descartar: un motivo opcional y, por defecto, un correo amable en el idioma de quien pidió. */
const DismissDialog = ({ state }: { state: PlatformState }) => {
  const { dismissal } = state.requests;
  const { t } = useTranslation();
  const request = dismissal.request;
  return (
    <Overlay
      open={request !== null}
      onClose={dismissal.close}
      side="center"
      title={t("platform.requests.dismissTitle", { hotel: request?.hotelName ?? "" })}
    >
      <div className="flex flex-col gap-4">
        <Field label={t("platform.requests.reason")}>
          <Textarea
            rows={4}
            maxLength={1000}
            value={dismissal.reason}
            onChange={(event) => dismissal.setReason(event.target.value)}
            placeholder={t("platform.requests.reasonPlaceholder")}
          />
        </Field>
        <Checkbox
          checked={dismissal.notify}
          onChange={dismissal.setNotify}
          label={t("platform.requests.notify", { email: request?.email ?? "" })}
        />
        {dismissal.notify && request?.english && (
          <p className="text-[13px] text-muted">{t("platform.requests.inEnglish")}</p>
        )}
        <div className="flex gap-2">
          <Button type="button" onClick={dismissal.close}>
            {t("common.back")}
          </Button>
          <Button
            type="button"
            variant="primary"
            className="ml-auto"
            disabled={dismissal.pending}
            onClick={dismissal.confirm}
          >
            {dismissal.pending
              ? t("common.oneMoment")
              : dismissal.notify
                ? t("platform.requests.dismissAndNotify")
                : t("platform.requests.dismiss")}
          </Button>
        </div>
      </div>
    </Overlay>
  );
};

const Invitations = ({ state }: { state: PlatformState }) => {
  const { invitations } = state;
  const { t } = useTranslation();
  return (
    <>
      <Section title={t("platform.invite.title")} description={t("platform.invite.description")}>
        <form
          {...invitations.form}
          onSubmit={invitations.submit}
          noValidate
          className="grid gap-4 md:grid-cols-3"
        >
          <Field label={t("team.email")} error={invitations.errors.email}>
            <Input name="email" type="email" autoComplete="off" required />
          </Field>
          <Field label={t("platform.invite.jobTitle")}>
            <Select name="jobTitle" defaultValue="owner">
              {state.jobTitles.map((jobTitle) => (
                <option key={jobTitle.value} value={jobTitle.value}>
                  {jobTitle.label}
                </option>
              ))}
            </Select>
          </Field>
          <Field label={t("platform.invite.hotelName")} error={invitations.errors.hotelName}>
            <Input name="hotelName" autoComplete="off" />
          </Field>
          <Field
            label={t("platform.invite.note")}
            hint={t("platform.invite.noteHint")}
            error={invitations.errors.note}
            className="md:col-span-3"
          >
            <Input name="note" autoComplete="off" />
          </Field>
          <div className="md:col-span-3">
            <Button
              type="submit"
              variant="primary"
              disabled={invitations.sending || !invitations.changed}
            >
              {invitations.sending ? t("team.invite.sending") : t("platform.invite.submit")}
            </Button>
          </div>
        </form>
        {invitations.sent && (
          <InvitationLinkBox sent={invitations.sent} onClose={invitations.closeSent} />
        )}
      </Section>

      <Section title={t("platform.invitations.title")}>
        {invitations.loading ? (
          <Loading label={t("platform.invitations.title")} />
        ) : invitations.rows.length === 0 ? (
          <Empty>{t("platform.invitations.none")}</Empty>
        ) : (
          <Table>
            <thead>
              <tr>
                <th>{t("team.email")}</th>
                <th>{t("platform.invitations.hotel")}</th>
                <th>{t("platform.invite.jobTitle")}</th>
                <th>{t("platform.invitations.created")}</th>
                <th>{t("platform.hotels.state")}</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {invitations.rows.map((row) => (
                <tr key={row.id}>
                  <td className="font-medium">
                    {row.email}
                    {row.note && <p className="text-xs font-normal text-muted">{row.note}</p>}
                  </td>
                  <td>{row.hotelLabel}</td>
                  <td className="text-subtle">{row.jobTitleLabel}</td>
                  <td className="text-subtle">{row.created}</td>
                  <td>
                    <Badge tone={row.tone}>{row.statusLabel}</Badge>
                  </td>
                  <td className="whitespace-nowrap text-right">
                    {row.canAct && (
                      <>
                        <Button variant="ghost" disabled={invitations.busy} onClick={row.resend}>
                          {t("team.resend")}
                        </Button>
                        <Button variant="ghost" disabled={invitations.busy} onClick={row.revoke}>
                          {t("team.revoke")}
                        </Button>
                      </>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
      </Section>
    </>
  );
};

const Hotels = ({ state }: { state: PlatformState }) => {
  const { hotels } = state;
  const { t } = useTranslation();
  return (
    <Section title={t("platform.hotels.title")} description={t("platform.hotels.description")}>
      {hotels.loading ? (
        <Loading label={t("platform.hotels.title")} />
      ) : (
        <>
          <Table>
            <thead>
              <tr>
                <th>{t("platform.invitations.hotel")}</th>
                <th>{t("platform.hotels.since")}</th>
                <th className="text-right">{t("platform.hotels.members")}</th>
                <th className="text-right">{t("platform.hotels.rooms")}</th>
                <th className="text-right">{t("platform.hotels.reservations")}</th>
                <th className="text-right">{t("platform.hotels.ai")}</th>
                <th>{t("platform.hotels.state")}</th>
                <th>
                  <span className="sr-only">{t("platform.hotels.actions")}</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {hotels.rows.map((hotel) => (
                <tr key={hotel.id}>
                  <td className="font-medium">{hotel.name}</td>
                  <td className="whitespace-nowrap text-subtle">{hotel.since}</td>
                  <td className="text-right tabular-nums">{hotel.members}</td>
                  <td className="text-right tabular-nums">{hotel.rooms}</td>
                  <td className="text-right tabular-nums">{hotel.reservations}</td>
                  <td className="text-right tabular-nums">{hotel.aiSpent}</td>
                  <td>
                    <Badge tone={hotel.tone}>{hotel.stateLabel}</Badge>
                    {hotel.suspended && (
                      <p className="mt-1 max-w-56 text-xs text-muted">
                        {t("platform.hotels.offSince", { date: hotel.suspendedSince ?? "" })} ·{" "}
                        {hotel.suspensionReason}
                      </p>
                    )}
                  </td>
                  <td className="whitespace-nowrap">
                    {/* Discretos en la fila: el rojo fuerte queda para confirmar en el diálogo. */}
                    <div className="flex flex-col items-start gap-0.5">
                      <Button
                        variant="ghost"
                        className="h-8 px-2 text-sm text-action hover:bg-action-tint"
                        disabled={hotels.entering}
                        onClick={hotel.enterSupport}
                        title={t("support.enter")}
                      >
                        <LifeBuoy aria-hidden="true" size={15} strokeWidth={2} />
                        {t("support.enterShort")}
                      </Button>
                      {!hotel.suspended &&
                        (hotel.channelConnected ? (
                          <span className="px-2 text-sm text-muted">
                            {t("platform.hotels.onPortals")}
                          </span>
                        ) : (
                          <Button
                            variant="ghost"
                            className="h-8 px-2 text-sm text-action hover:bg-action-tint"
                            disabled={hotels.connecting}
                            onClick={hotel.connect}
                          >
                            <Globe aria-hidden="true" size={15} strokeWidth={2} />
                            {t("platform.hotels.connect")}
                          </Button>
                        ))}
                      {hotel.suspended ? (
                        <Button
                          variant="ghost"
                          className="h-8 px-2 text-sm text-action hover:bg-action-tint"
                          onClick={hotel.askReactivate}
                        >
                          <RotateCcw aria-hidden="true" size={15} strokeWidth={2} />
                          {t("platform.hotels.reactivate")}
                        </Button>
                      ) : (
                        <Button
                          variant="ghost"
                          className="h-8 px-2 text-sm text-muted hover:bg-danger-tint hover:text-danger"
                          onClick={hotel.askSuspend}
                        >
                          <Ban aria-hidden="true" size={15} strokeWidth={2} />
                          {t("platform.hotels.suspend")}
                        </Button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </Table>
        </>
      )}
      <SuspendDialog state={state} />
      <Confirm
        open={hotels.reactivate.hotel !== null}
        title={t("platform.hotels.reactivateTitle", { hotel: hotels.reactivate.hotel?.name ?? "" })}
        confirmLabel={t("platform.hotels.reactivate")}
        pending={hotels.reactivate.pending}
        onConfirm={hotels.reactivate.confirm}
        onClose={hotels.reactivate.close}
      >
        {t("platform.hotels.reactivateText")}
      </Confirm>
    </Section>
  );
};

/** Dar de baja: qué pasa, el motivo y el nombre del hotel escrito a mano para confirmar. */
const SuspendDialog = ({ state }: { state: PlatformState }) => {
  const { suspend } = state.hotels;
  const { t } = useTranslation();
  const hotel = suspend.hotel;
  return (
    <Overlay
      open={hotel !== null}
      onClose={suspend.close}
      side="center"
      title={t("platform.hotels.suspendTitle", { hotel: hotel?.name ?? "" })}
    >
      <form {...suspend.form} onSubmit={suspend.submit} noValidate className="flex flex-col gap-4">
        <ul className="list-disc space-y-1 pl-5 text-sm leading-relaxed text-subtle">
          <li>{t("platform.hotels.effectAccess")}</li>
          <li>{t("platform.hotels.effectSales")}</li>
          <li>{t("platform.hotels.effectData")}</li>
        </ul>
        <Field label={t("platform.hotels.reason")} error={suspend.errors.reason}>
          <Textarea name="reason" rows={3} placeholder={t("platform.hotels.reasonPlaceholder")} />
        </Field>
        <Field
          label={t("platform.hotels.confirmName", { hotel: hotel?.name ?? "" })}
          error={suspend.errors.confirmName}
        >
          <Input name="confirmName" autoComplete="off" />
        </Field>
        <div className="flex gap-2">
          <Button type="button" onClick={suspend.close}>
            {t("common.back")}
          </Button>
          <Button
            type="submit"
            className="ml-auto bg-danger font-semibold text-white hover:bg-danger/90"
            disabled={suspend.pending || !suspend.changed}
          >
            {suspend.pending ? t("common.oneMoment") : t("platform.hotels.suspend")}
          </Button>
        </div>
      </form>
    </Overlay>
  );
};

/** El registro: quién hizo qué en la consola, lo último primero. */
const Events = ({ state }: { state: PlatformState }) => {
  const { events } = state;
  const { t } = useTranslation();
  return (
    <Section title={t("platform.tab.events")} description={t("platform.events.description")}>
      {events.loading ? (
        <Loading label={t("platform.tab.events")} />
      ) : events.rows.length === 0 ? (
        <Empty>{t("platform.events.empty")}</Empty>
      ) : (
        <Table>
          <thead>
            <tr>
              <th>{t("platform.events.when")}</th>
              <th>{t("platform.events.who")}</th>
              <th>{t("platform.events.what")}</th>
              <th>{t("platform.events.target")}</th>
            </tr>
          </thead>
          <tbody>
            {events.rows.map((entry) => (
              <tr key={entry.id}>
                <td className="whitespace-nowrap text-subtle tabular-nums">{entry.when}</td>
                <td>
                  <span className="font-medium">{entry.actorName}</span>
                  <span className="block text-xs text-muted">{entry.actorEmail}</span>
                </td>
                <td className="font-medium">{entry.actionLabel}</td>
                <td>
                  {entry.target}
                  {entry.detail && (
                    <span className="block max-w-96 text-xs text-muted">{entry.detail}</span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </Table>
      )}
    </Section>
  );
};

const Settings = ({ state }: { state: PlatformState }) => {
  const { settings } = state;
  const { t } = useTranslation();
  const values = settings.values;
  return (
    <Section title={t("platform.tab.settings")} description={t("platform.settings.description")}>
      {settings.loading || !values ? (
        <Loading label={t("platform.tab.settings")} />
      ) : (
        <form
          {...settings.form}
          onSubmit={settings.submit}
          noValidate
          className="grid gap-4 md:grid-cols-2"
        >
          <Field
            label={t("platform.settings.ttl")}
            hint={t("platform.settings.ttlHint")}
            error={settings.errors.invitationTtlDays}
          >
            <Input
              name="invitationTtlDays"
              type="number"
              min={1}
              max={30}
              defaultValue={values.invitationTtlDays}
            />
          </Field>
          <Field
            label={t("platform.settings.fromName")}
            hint={t("platform.settings.fromNameHint")}
            error={settings.errors.mailFromName}
          >
            <Input name="mailFromName" defaultValue={values.mailFromName} />
          </Field>
          <Field
            label={t("platform.settings.message")}
            hint={t("platform.settings.messageHint")}
            error={settings.errors.inviteMessage}
            className="md:col-span-2"
          >
            <Textarea name="inviteMessage" maxLength={1000} defaultValue={values.inviteMessage} />
          </Field>
          <Field
            label={t("platform.settings.announcement")}
            hint={t("platform.settings.announcementHint")}
            error={settings.errors.announcement}
            className="md:col-span-2"
          >
            <Input name="announcement" maxLength={280} defaultValue={values.announcement} />
          </Field>
          <fieldset className="grid gap-4 border-t border-line pt-4 sm:grid-cols-3 md:col-span-2">
            <legend className="float-left pr-3 font-semibold sm:col-span-3">
              {t("platform.settings.ai")}
            </legend>
            <Field
              label={t("platform.settings.aiMonthly")}
              hint={t("platform.settings.aiMonthlyHint")}
              error={settings.errors.aiMonthlyCents}
            >
              <Input
                name="aiMonthlyDollars"
                type="number"
                min={0.5}
                max={1000}
                step={0.5}
                defaultValue={values.aiMonthlyCents / 100}
              />
            </Field>
            <Field
              label={t("platform.settings.aiQuestions")}
              hint={t("platform.settings.aiQuestionsHint")}
              error={settings.errors.aiDailyQuestions}
            >
              <Input
                name="aiDailyQuestions"
                type="number"
                min={1}
                max={1000}
                defaultValue={values.aiDailyQuestions}
              />
            </Field>
            <Field
              label={t("platform.settings.aiReviews")}
              hint={t("platform.settings.aiReviewsHint")}
              error={settings.errors.aiDailyReviews}
            >
              <Input
                name="aiDailyReviews"
                type="number"
                min={1}
                max={24}
                defaultValue={values.aiDailyReviews}
              />
            </Field>
          </fieldset>
          <div className="md:col-span-2">
            <Button type="submit" variant="primary" disabled={settings.saving || !settings.changed}>
              {settings.saving ? t("common.saving") : t("common.save")}
            </Button>
          </div>
        </form>
      )}
    </Section>
  );
};

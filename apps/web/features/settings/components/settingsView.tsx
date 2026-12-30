"use client";

import type { FormEvent } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Confirm } from "@/components/ui/confirm";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Loading } from "@/components/ui/loading";
import { Pager } from "@/components/ui/pager";
import { Empty, PageHeader, Section, Table } from "@/components/ui/panel";
import { Select, Textarea } from "@/components/ui/select";
import { ReimportCheck } from "@/features/ai/components/importDialog";
import { BookingSettingsSection } from "@/features/booking/components/bookingSettingsSection";
import { CatalogForm, RowActions } from "@/features/catalog/catalogForm";
import { SupportAccessesSection } from "@/features/support/components/supportAccessesSection";
import { TeamSection } from "@/features/team/components/teamSection";
import { useTranslation } from "@/lib/useTranslation";
import { type SettingsState, useSettings } from "../useSettings";

/** Capa 3 · Ajustes. Solo pinta: todo lo que decide vive en useSettings. */
export const SettingsView = () => {
  const state = useSettings();
  const { t } = useTranslation();
  return (
    <>
      <PageHeader
        title={t("title.settings")}
        subtitle={state.canEdit ? t("settings.subtitle") : t("settings.readOnly")}
      />
      {state.loading ? (
        <Loading label={t("settings.loading")} />
      ) : (
        <>
          <HotelSection state={state} />
          <RoomTypesSection state={state} />
          <RoomsSection state={state} />
          {state.canEdit && <BookingSettingsSection />}
          {state.canEdit && (
            <Section
              title={t("reimport.section.title")}
              description={t("reimport.section.description")}
              actions={<ReimportCheck />}
            />
          )}
          <TeamSection />
          <SupportAccessesSection />
        </>
      )}
    </>
  );
};

const HotelSection = ({ state }: { state: SettingsState }) => {
  const { hotel, canEdit } = state;
  const { t } = useTranslation();
  const onSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = event.currentTarget;
    if (!hotel.save())
      requestAnimationFrame(() => form.querySelector<HTMLElement>("[aria-invalid=true]")?.focus());
  };
  return (
    <Section title={t("settings.hotel.title")} description={t("settings.hotel.description")}>
      <form onSubmit={onSubmit} noValidate className="grid gap-4 md:grid-cols-3">
        <Field label={t("settings.hotel.name")} error={hotel.errors.name}>
          <Input
            value={hotel.values.name}
            disabled={!canEdit}
            onChange={(e) => hotel.set("name", e.target.value)}
          />
        </Field>
        <Field label={t("settings.hotel.legalName")} error={hotel.errors.legalName}>
          <Input
            value={hotel.values.legalName}
            disabled={!canEdit}
            onChange={(e) => hotel.set("legalName", e.target.value)}
          />
        </Field>
        <Field label={t("settings.hotel.taxId")} error={hotel.errors.taxId}>
          <Input
            value={hotel.values.taxId}
            disabled={!canEdit}
            onChange={(e) => hotel.set("taxId", e.target.value)}
          />
        </Field>
        <Field
          label={t("settings.hotel.address")}
          hint={t("settings.hotel.addressHint")}
          error={hotel.errors.address}
          className="md:col-span-3"
        >
          <Input
            value={hotel.values.address}
            disabled={!canEdit}
            onChange={(e) => hotel.set("address", e.target.value)}
          />
        </Field>
        <p className="text-[13px] text-muted md:col-span-2">
          {t("settings.hotel.fixed", {
            timezone: hotel.data?.timezone ?? "",
            currency: hotel.data?.currency ?? "",
          })}
        </p>
        {canEdit && (
          <div className="flex justify-end gap-2">
            {hotel.dirty && <Button onClick={hotel.reset}>{t("common.discard")}</Button>}
            <Button type="submit" variant="primary" disabled={!hotel.dirty || hotel.saving}>
              {hotel.saving ? t("common.saving") : t("common.save")}
            </Button>
          </div>
        )}
      </form>
    </Section>
  );
};

const RoomTypesSection = ({ state }: { state: SettingsState }) => {
  const editor = state.typeEditor;
  const values = editor.values;
  const { t } = useTranslation();
  return (
    <Section
      title={t("settings.types.title")}
      description={t("settings.types.description")}
      actions={
        state.canEdit && (
          <Button variant="primary" onClick={() => editor.open()}>
            {t("settings.types.new")}
          </Button>
        )
      }
    >
      {state.types.length === 0 ? (
        <Empty>{t("settings.types.empty")}</Empty>
      ) : (
        <Table>
          <thead>
            <tr>
              <th>{t("settings.types.code")}</th>
              <th>{t("settings.types.name")}</th>
              <th className="text-right">{t("settings.types.occupancy")}</th>
              <th className="text-right">{t("settings.types.rooms")}</th>
              <th>{t("settings.types.status")}</th>
              {state.canEdit && <th aria-label={t("common.actions")} />}
            </tr>
          </thead>
          <tbody>
            {state.types.map((type) => (
              <tr key={type.id}>
                <td className="font-semibold">{type.code}</td>
                <td>
                  {type.name}
                  {type.description && (
                    <span className="block text-[13px] text-muted">{type.description}</span>
                  )}
                </td>
                <td className="text-right tabular-nums">
                  {type.baseOccupancy === type.maxOccupancy
                    ? type.maxOccupancy
                    : `${type.baseOccupancy}–${type.maxOccupancy}`}
                </td>
                <td className="text-right tabular-nums">{type.rooms}</td>
                <td>
                  {type.active ? (
                    <Badge tone="ok">{t("settings.types.onSale")}</Badge>
                  ) : (
                    <Badge>{t("settings.types.inactive")}</Badge>
                  )}
                </td>
                {state.canEdit && (
                  <td>
                    <RowActions
                      label={type.code}
                      onEdit={() => editor.open(type)}
                      onRemove={() => editor.askRemove(type)}
                    />
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </Table>
      )}

      <CatalogForm
        editor={editor}
        title={{ create: t("settings.types.createTitle"), edit: t("settings.types.editTitle") }}
      >
        {values && (
          <>
            <Field
              label={t("settings.types.code")}
              error={editor.errors.code}
              hint={t("settings.types.codeHint")}
            >
              <Input
                value={values.code}
                onChange={(e) => editor.set("code", e.target.value.toUpperCase())}
              />
            </Field>
            <Field
              label={t("settings.types.order")}
              error={editor.errors.sortOrder}
              hint={t("settings.types.orderHint")}
            >
              <Input
                type="number"
                inputMode="numeric"
                value={values.sortOrder}
                onChange={(e) => editor.set("sortOrder", e.target.value)}
              />
            </Field>
            <Field
              label={t("settings.types.name")}
              error={editor.errors.name}
              className="col-span-2"
            >
              <Input value={values.name} onChange={(e) => editor.set("name", e.target.value)} />
            </Field>
            <Field
              label={t("settings.types.baseOccupancy")}
              error={editor.errors.baseOccupancy}
              hint={t("settings.types.baseHint")}
            >
              <Input
                type="number"
                inputMode="numeric"
                min={1}
                max={12}
                value={values.baseOccupancy}
                onChange={(e) => editor.set("baseOccupancy", e.target.value)}
              />
            </Field>
            <Field
              label={t("settings.types.maxOccupancy")}
              error={editor.errors.maxOccupancy}
              hint={t("settings.types.maxHint")}
            >
              <Input
                type="number"
                inputMode="numeric"
                min={1}
                max={12}
                value={values.maxOccupancy}
                onChange={(e) => editor.set("maxOccupancy", e.target.value)}
              />
            </Field>
            <Field
              label={t("settings.types.descriptionLabel")}
              error={editor.errors.description}
              className="col-span-2"
              hint={t("settings.types.descriptionHint")}
            >
              <Textarea
                value={values.description}
                onChange={(e) => editor.set("description", e.target.value)}
              />
            </Field>
            <Checkbox
              className="col-span-2"
              checked={values.active}
              onChange={(active) => editor.set("active", active)}
              label={t("settings.types.activeLabel")}
            />
          </>
        )}
      </CatalogForm>

      <Confirm
        open={editor.removing !== null}
        title={t("settings.types.removeTitle", { code: editor.removing?.code ?? "" })}
        confirmLabel={t("settings.types.removeConfirm")}
        pending={editor.removePending}
        onConfirm={editor.confirmRemove}
        onClose={editor.cancelRemove}
      >
        {t("settings.types.removeBody")}
      </Confirm>
    </Section>
  );
};

const RoomsSection = ({ state }: { state: SettingsState }) => {
  const editor = state.roomEditor;
  const values = editor.values;
  const { t } = useTranslation();
  return (
    <Section
      title={t("settings.rooms.title")}
      description={t("settings.rooms.description", {
        active: state.totals.active,
        total: state.totals.rooms,
      })}
      actions={
        state.canEdit && (
          <Button
            variant="primary"
            disabled={state.types.length === 0}
            onClick={() => editor.open()}
          >
            {t("settings.rooms.new")}
          </Button>
        )
      }
    >
      {state.rooms.length === 0 ? (
        <Empty>{t("settings.rooms.empty")}</Empty>
      ) : (
        <Table>
          <thead>
            <tr>
              <th>{t("settings.rooms.number")}</th>
              <th>{t("settings.rooms.type")}</th>
              <th className="text-right">{t("settings.rooms.floor")}</th>
              <th>{t("settings.types.status")}</th>
              {state.canEdit && <th aria-label={t("common.actions")} />}
            </tr>
          </thead>
          <tbody>
            {state.rooms.map((room) => (
              <tr key={room.id}>
                <td className="font-semibold">{room.number}</td>
                <td>{room.typeLabel}</td>
                <td className="text-right tabular-nums">{room.floor ?? "—"}</td>
                <td>
                  {room.active ? (
                    <Badge tone="ok">{t("settings.rooms.inService")}</Badge>
                  ) : (
                    <Badge tone="pending">{t("settings.rooms.outOfService")}</Badge>
                  )}
                </td>
                {state.canEdit && (
                  <td>
                    <RowActions
                      label={t("settings.rooms.rowLabel", { number: room.number })}
                      onEdit={() => editor.open(room)}
                      onRemove={() => editor.askRemove(room)}
                    />
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </Table>
      )}
      <Pager
        page={state.roomPager.page}
        pages={state.roomPager.pages}
        from={state.roomPager.from}
        to={state.roomPager.to}
        total={state.roomPager.total}
        onPage={state.roomPager.onPage}
        size={state.roomPager.size}
        onSize={state.roomPager.onSize}
      />

      <CatalogForm
        editor={editor}
        title={{ create: t("settings.rooms.createTitle"), edit: t("settings.rooms.editTitle") }}
      >
        {values && (
          <>
            <Field
              label={t("settings.rooms.number")}
              error={editor.errors.number}
              hint={t("settings.rooms.numberHint")}
            >
              <Input value={values.number} onChange={(e) => editor.set("number", e.target.value)} />
            </Field>
            <Field
              label={t("settings.rooms.floor")}
              error={editor.errors.floor}
              hint={t("settings.rooms.optional")}
            >
              <Input
                type="number"
                inputMode="numeric"
                value={values.floor}
                onChange={(e) => editor.set("floor", e.target.value)}
              />
            </Field>
            <Field
              label={t("settings.rooms.type")}
              error={editor.errors.roomTypeId}
              className="col-span-2"
            >
              <Select
                value={values.roomTypeId}
                onChange={(e) => editor.set("roomTypeId", e.target.value)}
              >
                {state.typeOptions.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </Select>
            </Field>
            <Checkbox
              className="col-span-2"
              checked={values.active}
              onChange={(active) => editor.set("active", active)}
              label={t("settings.rooms.inService")}
            />
          </>
        )}
      </CatalogForm>

      <Confirm
        open={editor.removing !== null}
        title={t("settings.rooms.removeTitle", { number: editor.removing?.number ?? "" })}
        confirmLabel={t("settings.rooms.removeConfirm")}
        pending={editor.removePending}
        onConfirm={editor.confirmRemove}
        onClose={editor.cancelRemove}
      >
        {t("settings.rooms.removeBody")}
      </Confirm>
    </Section>
  );
};

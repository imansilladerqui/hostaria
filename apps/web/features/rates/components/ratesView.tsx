"use client";

import { isoWeekday } from "@hostaria/shared";
import { ChevronLeft, ChevronRight } from "lucide-react";
import type { FormEvent } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Confirm } from "@/components/ui/confirm";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Loading } from "@/components/ui/loading";
import { Overlay } from "@/components/ui/overlay";
import { Empty, PageHeader, Section, Table } from "@/components/ui/panel";
import { Select } from "@/components/ui/select";
import { SectionProposals } from "@/features/ai/components/proposalCards";
import { CatalogForm, RowActions } from "@/features/catalog/catalogForm";
import { Tour } from "@/features/tour/tour";
import { useTranslation } from "@/lib/useTranslation";
import { cn } from "@/lib/utils";
import { MEAL_KEYS, WEEKDAYS } from "../ratesForms";
import { type RatesState, useRates } from "../useRates";

const dayFormat = new Intl.DateTimeFormat("es-ES", { day: "numeric", timeZone: "UTC" });
const utc = (date: string) => new Date(`${date}T00:00:00Z`);

/** Capa 3 · Tarifas. */

export const RatesView = () => {
  const state = useRates();
  const { t } = useTranslation();
  return (
    <>
      <PageHeader
        title={t("title.rates")}
        subtitle={state.canEdit ? t("rates.subtitle") : t("rates.readOnly")}
      />
      {state.loading ? (
        <Loading label={t("rates.loading")} />
      ) : (
        <>
          <CalendarSection state={state} />
          <PlansSection state={state} />
          <PoliciesSection state={state} />
          <BulkPanel state={state} />
        </>
      )}
      <Tour tour={state.tour} />
    </>
  );
};

const CalendarSection = ({ state }: { state: RatesState }) => {
  const { calendar } = state;
  const { t } = useTranslation();
  return (
    <Section
      data-tour="calendar"
      title={t("rates.calendar.title")}
      description={
        calendar.missing > 0
          ? t("rates.calendar.missing", { count: calendar.missing })
          : t("rates.calendar.help")
      }
      actions={
        <div className="flex flex-wrap items-center gap-2">
          <Select
            aria-label={t("rates.calendar.plan")}
            data-tour="plan-picker"
            className="w-auto min-w-56"
            value={calendar.planId}
            onChange={(event) => calendar.setPlanId(event.target.value)}
          >
            {calendar.planOptions.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </Select>
          <span className="flex items-center gap-1">
            <Button
              size="icon"
              aria-label={t("rates.calendar.previous")}
              onClick={calendar.previous}
            >
              <ChevronLeft aria-hidden="true" size={18} />
            </Button>
            <Input
              type="date"
              aria-label={t("rates.calendar.firstDay")}
              className="w-40"
              value={calendar.from}
              onChange={(event) => calendar.setFrom(event.target.value)}
            />
            <Button size="icon" aria-label={t("rates.calendar.next")} onClick={calendar.next}>
              <ChevronRight aria-hidden="true" size={18} />
            </Button>
          </span>
          {calendar.from !== calendar.today && (
            <Button onClick={calendar.goToday}>{t("common.today")}</Button>
          )}
          {state.canEdit && (
            <Button
              data-tour="bulk"
              variant="primary"
              onClick={state.bulk.openRange}
              disabled={!calendar.planId}
            >
              {t("rates.calendar.season")}
            </Button>
          )}
        </div>
      }
    >
      {calendar.rows.length === 0 ? (
        <Empty>{t("rates.calendar.noTypes")}</Empty>
      ) : (
        <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_280px]">
          <div
            className={cn(
              "flex min-w-0 flex-col gap-4 transition-opacity",
              calendar.refreshing && "opacity-60",
            )}
          >
            {calendar.rows.map((row) => (
              <section
                key={row.roomType.id}
                aria-label={row.roomType.name}
                className="flex flex-col gap-2"
              >
                <div className="flex flex-wrap items-baseline gap-x-3">
                  <h3 className="font-display text-base font-semibold">{row.roomType.name}</h3>
                  <span className="text-xs font-semibold text-muted">{row.roomType.code}</span>
                  <span
                    className={cn(
                      "ml-auto text-xs font-semibold",
                      row.missing > 0 ? "text-danger" : "text-ok-ink",
                    )}
                  >
                    {row.missing > 0
                      ? t("rates.calendar.rowMissing", { count: row.missing })
                      : t("rates.calendar.allPriced")}
                  </span>
                </div>
                <ul className="grid grid-cols-6 gap-1 sm:grid-cols-10 2xl:grid-cols-15">
                  {row.cells.map((cell) => (
                    <li key={cell.date}>
                      <NightCell
                        state={state}
                        roomTypeId={row.roomType.id}
                        code={row.roomType.code}
                        cell={cell}
                      />
                    </li>
                  ))}
                </ul>
              </section>
            ))}
            <Legend />
          </div>
          <PricePanel state={state} />
        </div>
      )}
    </Section>
  );
};

type Cell = RatesState["calendar"]["rows"][number]["cells"][number];

const NightCell = ({
  state,
  roomTypeId,
  code,
  cell,
}: {
  state: RatesState;
  roomTypeId: string;
  code: string;
  cell: Cell;
}) => {
  const { calendar, picker } = state;
  const { t } = useTranslation();
  const weekday = isoWeekday(cell.date);
  const picked = picker.isPicked(roomTypeId, cell.date);
  const none = cell.amountCents === null;
  const occupancy = cell.occupancy === null ? null : Math.round(cell.occupancy * 100);
  const label = `${code}, ${t(WEEKDAYS[weekday - 1].label)} ${dayFormat.format(utc(cell.date))}: ${
    none ? t("rates.cell.noPrice") : state.money(cell.amountCents ?? 0)
  }${occupancy === null ? "" : t("rates.cell.occupancy", { value: occupancy })}${
    cell.minStay > 1 ? t("rates.cell.minStay", { count: cell.minStay }) : ""
  }`;
  const content = (
    <>
      <span
        className={cn(
          "text-[10px] font-semibold",
          cell.date === calendar.today ? "text-action" : "text-muted",
        )}
      >
        {cell.date === calendar.today ? t("rates.cell.today") : t(WEEKDAYS[weekday - 1].short)}{" "}
        {dayFormat.format(utc(cell.date))}
      </span>
      <span className={cn("text-[13px] font-bold tabular-nums", none && "text-danger")}>
        {none ? t("rates.cell.missing") : state.wholeMoney(cell.amountCents ?? 0)}
      </span>
      <span aria-hidden="true" className="mt-auto flex h-1 overflow-hidden rounded-full bg-line">
        <span
          className={cn("h-1 origin-left animate-grow", occupancy === 100 ? "bg-ink" : "bg-action")}
          style={{ width: `${occupancy ?? 0}%` }}
        />
      </span>
    </>
  );
  const box = cn(
    "flex min-h-16 w-full flex-col items-stretch gap-0.5 rounded-lg border px-1 pt-1 pb-1.5 text-center",
    picked
      ? "border-2 border-action bg-action-tint"
      : none
        ? "border-dashed border-danger bg-danger-tint"
        : weekday >= 6
          ? "border-line bg-ground"
          : "border-line bg-surface",
  );
  return state.canEdit ? (
    <button
      type="button"
      aria-pressed={picked}
      aria-label={label}
      onClick={() => picker.toggle(roomTypeId, cell)}
      className={cn(
        box,
        "cursor-pointer transition-[transform,box-shadow] duration-150 hover:-translate-y-0.5 hover:shadow-lift motion-reduce:hover:translate-y-0",
      )}
    >
      {content}
    </button>
  ) : (
    <span className={box}>
      <span className="sr-only">{label}</span>
      <span aria-hidden="true" className="contents">
        {content}
      </span>
    </span>
  );
};

const Legend = () => {
  const { t } = useTranslation();
  return (
    <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-[13px] text-subtle">
      <span className="flex items-center gap-1.5">
        <span aria-hidden="true" className="h-1 w-6 rounded-full bg-action" />
        {t("rates.legend.occupancy")}
      </span>
      <span className="flex items-center gap-1.5">
        <span aria-hidden="true" className="h-1 w-6 rounded-full bg-ink" />
        {t("rates.legend.full")}
      </span>
      <span className="flex items-center gap-1.5">
        <span
          aria-hidden="true"
          className="size-3.5 rounded border border-dashed border-danger bg-danger-tint"
        />
        {t("rates.legend.noPrice")}
      </span>
      <span className="flex items-center gap-1.5">
        <span aria-hidden="true" className="size-3.5 rounded border border-line bg-ground" />
        {t("rates.legend.weekend")}
      </span>
    </div>
  );
};

const PricePanel = ({ state }: { state: RatesState }) => {
  const { picker, calendar } = state;
  const { t } = useTranslation();
  return (
    <aside className="flex flex-col gap-4 xl:sticky xl:top-6">
      {state.canEdit && (
        <section
          data-tour="price-panel"
          aria-label={t("rates.picker.title")}
          className="flex flex-col gap-3 rounded-panel border border-line bg-ground p-4"
        >
          <h3 className="font-semibold">{t("rates.picker.title")}</h3>
          {picker.active ? (
            <form
              className="flex animate-rise flex-col gap-3"
              onSubmit={(event) => {
                event.preventDefault();
                picker.save();
              }}
            >
              <div className="flex flex-col gap-0.5">
                <span className="font-semibold">
                  {picker.typeLabel} · {calendar.planLabel.split(" · ")[0]}
                </span>
                <span className="text-[13px] text-muted">
                  {t("rates.picker.nights", { count: picker.nights, dates: picker.datesLabel })}
                </span>
              </div>
              <Field label={t("rates.picker.price")} error={picker.amountError ?? undefined}>
                <div className="flex items-center gap-2">
                  <Button
                    size="icon"
                    aria-label={t("rates.picker.down")}
                    onClick={() => picker.nudge(-5)}
                  >
                    −
                  </Button>
                  <Input
                    inputMode="decimal"
                    className="w-24 text-right font-bold"
                    value={picker.amount}
                    onChange={(event) => picker.setAmount(event.target.value)}
                  />
                  <Button
                    size="icon"
                    aria-label={t("rates.picker.up")}
                    onClick={() => picker.nudge(5)}
                  >
                    +
                  </Button>
                </div>
              </Field>
              <div className="flex flex-wrap gap-2">
                <Button
                  type="submit"
                  variant="primary"
                  disabled={picker.saving || picker.amountError !== null || picker.amount === ""}
                >
                  {picker.saving
                    ? t("common.saving")
                    : t("rates.picker.save", { count: picker.nights })}
                </Button>
                <Button onClick={picker.clear}>{t("rates.picker.clear")}</Button>
              </div>
              <p className="text-xs text-muted">{t("rates.picker.keep")}</p>
            </form>
          ) : (
            <p className="text-[13px] text-muted">{t("rates.picker.help")}</p>
          )}
        </section>
      )}
      <SectionProposals only={["gaps", "demand"]} />
    </aside>
  );
};

const BulkPanel = ({ state }: { state: RatesState }) => {
  const { bulk } = state;
  const values = bulk.values;
  const { t } = useTranslation();
  const onSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = event.currentTarget;
    if (!bulk.submit())
      requestAnimationFrame(() => form.querySelector<HTMLElement>("[aria-invalid=true]")?.focus());
  };
  return (
    <Overlay
      open={bulk.open}
      onClose={bulk.close}
      title={t("rates.bulk.title")}
      footer={
        <>
          <p aria-live="polite" className="text-[13px] text-subtle">
            {bulk.nights > 0
              ? t("rates.bulk.summary", { count: bulk.nights, plan: state.calendar.planLabel })
              : t("rates.bulk.none")}
          </p>
          <div className="flex gap-2">
            <Button onClick={bulk.close}>{t("common.cancel")}</Button>
            <Button
              type="submit"
              form="bulk-rates"
              variant="primary"
              className="ml-auto"
              disabled={bulk.saving}
            >
              {bulk.saving ? t("common.saving") : t("rates.bulk.save")}
            </Button>
          </div>
        </>
      }
    >
      {values && (
        <form id="bulk-rates" onSubmit={onSubmit} noValidate className="grid grid-cols-2 gap-4">
          <p className="col-span-2 text-subtle">
            {t("rates.bulk.intro", { plan: state.calendar.planLabel })}
          </p>
          <Field label={t("rates.bulk.from")} error={bulk.errors.from}>
            <Input
              type="date"
              value={values.from}
              onChange={(e) => bulk.set("from", e.target.value)}
            />
          </Field>
          <Field label={t("rates.bulk.to")} error={bulk.errors.to}>
            <Input
              type="date"
              min={values.from}
              value={values.to}
              onChange={(e) => bulk.set("to", e.target.value)}
            />
          </Field>
          <fieldset className="col-span-2 flex flex-col gap-2">
            <legend className="mb-1 text-[13px] font-medium text-subtle">
              {t("rates.bulk.weekdays")}{" "}
              <span className="font-normal text-muted">{t("rates.bulk.weekdaysHint")}</span>
            </legend>
            <div className="flex flex-wrap gap-1.5">
              {WEEKDAYS.map((day) => {
                const on = values.weekdays.includes(day.value);
                return (
                  <button
                    key={day.value}
                    type="button"
                    aria-pressed={on}
                    aria-label={t(day.label)}
                    onClick={() => bulk.toggleWeekday(day.value)}
                    className={cn(
                      "size-11 cursor-pointer rounded-control border font-semibold",
                      on
                        ? "border-action bg-action text-white"
                        : "border-line-strong bg-surface hover:bg-ground",
                    )}
                  >
                    {t(day.short)}
                  </button>
                );
              })}
            </div>
          </fieldset>
          <fieldset className="col-span-2 flex flex-col">
            <legend className="mb-1 text-[13px] font-medium text-subtle">
              {t("rates.bulk.types")}
            </legend>
            {bulk.typeOptions.map((option) => (
              <Checkbox
                key={option.value}
                label={option.label}
                checked={values.roomTypeIds.includes(option.value)}
                onChange={() => bulk.toggleType(option.value)}
              />
            ))}
            {bulk.errors.roomTypeIds && (
              <span className="text-[13px] text-danger">{bulk.errors.roomTypeIds}</span>
            )}
          </fieldset>
          <Field
            label={t("rates.picker.price")}
            error={bulk.errors.amountCents}
            hint={t("rates.bulk.vat")}
          >
            <Input
              inputMode="decimal"
              placeholder="95,00"
              value={values.amount}
              onChange={(e) => bulk.set("amount", e.target.value)}
            />
          </Field>
          <Field
            label={t("rates.bulk.minStay")}
            error={bulk.errors.minStay}
            hint={t("rates.bulk.minStayHint")}
          >
            <Input
              type="number"
              inputMode="numeric"
              min={1}
              max={30}
              value={values.minStay}
              onChange={(e) => bulk.set("minStay", e.target.value)}
            />
          </Field>
        </form>
      )}
    </Overlay>
  );
};

const PlansSection = ({ state }: { state: RatesState }) => {
  const editor = state.planEditor;
  const values = editor.values;
  const { t } = useTranslation();
  return (
    <Section
      data-tour="plans"
      title={t("rates.plans.title")}
      description={t("rates.plans.description")}
      actions={
        state.canEdit && (
          <Button
            variant="primary"
            disabled={state.policies.length === 0}
            onClick={() => editor.open()}
          >
            {t("rates.plans.new")}
          </Button>
        )
      }
    >
      {state.plans.length === 0 ? (
        <Empty>{t("rates.plans.empty")}</Empty>
      ) : (
        <Table>
          <thead>
            <tr>
              <th>{t("common.code")}</th>
              <th>{t("common.name")}</th>
              <th>{t("rates.plans.meal")}</th>
              <th>{t("rates.plans.cancellation")}</th>
              <th>{t("common.status")}</th>
              {state.canEdit && <th aria-label={t("common.actions")} />}
            </tr>
          </thead>
          <tbody>
            {state.plans.map((plan) => (
              <tr key={plan.id}>
                <td className="font-semibold">{plan.code}</td>
                <td>{plan.name}</td>
                <td>{plan.meal}</td>
                <td>{plan.policyName}</td>
                <td>
                  {plan.active ? (
                    <Badge tone="ok">{t("common.onSale")}</Badge>
                  ) : (
                    <Badge>{t("common.inactive")}</Badge>
                  )}
                </td>
                {state.canEdit && (
                  <td>
                    <RowActions
                      label={plan.code}
                      onEdit={() => editor.open(plan)}
                      onRemove={() => editor.askRemove(plan)}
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
        title={{ create: t("rates.plans.createTitle"), edit: t("rates.plans.editTitle") }}
      >
        {values && (
          <>
            <Field
              label={t("common.code")}
              error={editor.errors.code}
              hint={t("rates.plans.codeHint")}
            >
              <Input
                value={values.code}
                onChange={(e) => editor.set("code", e.target.value.toUpperCase())}
              />
            </Field>
            <Field label={t("rates.plans.meal")} error={editor.errors.mealPlan}>
              <Select
                value={values.mealPlan}
                onChange={(e) => editor.set("mealPlan", e.target.value as typeof values.mealPlan)}
              >
                {Object.entries(MEAL_KEYS).map(([value, key]) => {
                  const label = t(key);
                  return (
                    <option key={value} value={value}>
                      {label[0]?.toUpperCase() + label.slice(1)}
                    </option>
                  );
                })}
              </Select>
            </Field>
            <Field
              label={t("common.name")}
              error={editor.errors.name}
              className="col-span-2"
              hint={t("rates.plans.nameHint")}
            >
              <Input value={values.name} onChange={(e) => editor.set("name", e.target.value)} />
            </Field>
            <Field
              label={t("rates.plans.policy")}
              error={editor.errors.cancellationPolicyId}
              className="col-span-2"
            >
              <Select
                value={values.cancellationPolicyId}
                onChange={(e) => editor.set("cancellationPolicyId", e.target.value)}
              >
                {state.policyOptions.map((option) => (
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
              label={t("common.activeLabel")}
            />
            {!editor.isNew && (
              <p className="col-span-2 text-[13px] text-muted">{t("rates.plans.policyChange")}</p>
            )}
          </>
        )}
      </CatalogForm>
      <Confirm
        open={editor.removing !== null}
        title={t("rates.plans.removeTitle", { code: editor.removing?.code ?? "" })}
        confirmLabel={t("rates.plans.removeConfirm")}
        pending={editor.removePending}
        onConfirm={editor.confirmRemove}
        onClose={editor.cancelRemove}
      >
        {t("rates.plans.removeBody")}
      </Confirm>
    </Section>
  );
};

const PoliciesSection = ({ state }: { state: RatesState }) => {
  const editor = state.policyEditor;
  const values = editor.values;
  const { t } = useTranslation();
  return (
    <Section
      data-tour="policies"
      title={t("rates.policies.title")}
      description={t("rates.policies.description")}
      actions={
        state.canEdit && (
          <Button variant="primary" onClick={() => editor.open()}>
            {t("rates.policies.new")}
          </Button>
        )
      }
    >
      {state.policies.length === 0 ? (
        <Empty>{t("rates.policies.empty")}</Empty>
      ) : (
        <Table>
          <thead>
            <tr>
              <th>{t("common.name")}</th>
              <th>{t("rates.policies.terms")}</th>
              <th className="text-right">{t("rates.policies.plans")}</th>
              {state.canEdit && <th aria-label={t("common.actions")} />}
            </tr>
          </thead>
          <tbody>
            {state.policies.map((policy) => (
              <tr key={policy.id}>
                <td className="font-semibold">{policy.name}</td>
                <td>{policy.summary}</td>
                <td className="text-right tabular-nums">{policy.plans}</td>
                {state.canEdit && (
                  <td>
                    <RowActions
                      label={policy.name}
                      onEdit={() => editor.open(policy)}
                      onRemove={() => editor.askRemove(policy)}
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
        title={{
          create: t("rates.policies.createTitle"),
          edit: t("rates.policies.editTitle"),
        }}
      >
        {values && (
          <>
            <Field label={t("common.name")} error={editor.errors.name} className="col-span-2">
              <Input value={values.name} onChange={(e) => editor.set("name", e.target.value)} />
            </Field>
            <Checkbox
              className="col-span-2"
              checked={values.refundable}
              onChange={(refundable) => editor.set("refundable", refundable)}
              label={t("rates.policies.refundable")}
            />
            {values.refundable && (
              <Field
                label={t("rates.policies.days")}
                error={editor.errors.freeCancellationDays}
                hint={t("rates.policies.daysHint")}
              >
                <Input
                  type="number"
                  inputMode="numeric"
                  min={0}
                  max={365}
                  value={values.freeCancellationDays}
                  onChange={(e) => editor.set("freeCancellationDays", e.target.value)}
                />
              </Field>
            )}
            <Field
              label={
                values.refundable ? t("rates.policies.lateCharge") : t("rates.policies.charge")
              }
              error={editor.errors.penalty}
            >
              <Select
                value={values.penalty}
                onChange={(e) => editor.set("penalty", e.target.value as typeof values.penalty)}
              >
                <option value="first_night">{t("rates.policies.firstNight")}</option>
                <option value="full_stay">{t("rates.policies.fullStay")}</option>
              </Select>
            </Field>
          </>
        )}
      </CatalogForm>
      <Confirm
        open={editor.removing !== null}
        title={t("rates.policies.removeTitle", { name: editor.removing?.name ?? "" })}
        confirmLabel={t("rates.policies.removeConfirm")}
        pending={editor.removePending}
        onConfirm={editor.confirmRemove}
        onClose={editor.cancelRemove}
      >
        {t("rates.policies.removeBody")}
      </Confirm>
    </Section>
  );
};

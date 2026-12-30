"use client";

import { Check, Plus, X } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Confirm } from "@/components/ui/confirm";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Loading } from "@/components/ui/loading";
import { Empty, PageHeader } from "@/components/ui/panel";
import { ImportReservations } from "@/features/ai/components/importDialog";
import { useTranslation } from "@/lib/useTranslation";
import { cn } from "@/lib/utils";
import { type ManualRoomTypesState, useManualRoomTypes } from "../useManualRoomTypes";
import { type OnboardingState, useOnboarding } from "../useOnboarding";

type Step = OnboardingState["steps"][number];

/** Capa 3 · la Bienvenida. Solo pinta: todo lo que decide vive en useOnboarding. */
export const OnboardingView = () => {
  const state = useOnboarding();
  const { t } = useTranslation();
  if (!state.canEdit) {
    return (
      <>
        <PageHeader title={t("title.welcome")} />
        <Empty>{t("welcome.ownerOnly")}</Empty>
      </>
    );
  }
  return (
    <>
      <PageHeader
        title={t("title.welcome")}
        subtitle={t("welcome.subtitle")}
        actions={
          !state.loading && (
            <Badge tone={state.canFinish ? "ok" : "neutral"}>{state.progress}</Badge>
          )
        }
      />
      {state.loading ? (
        <Loading label={t("welcome.loading")} />
      ) : (
        <>
          {state.completed && (
            <p className="rounded-panel bg-ok px-4 py-3 text-ok-ink">{t("welcome.completed")}</p>
          )}
          <ol className="flex flex-col gap-4">
            {state.steps.map((step, index) => (
              <StepCard key={step.key} step={step} number={index + 1}>
                {step.key === "import" && <ImportStep state={state} />}
              </StepCard>
            ))}
          </ol>
          {!state.completed && (
            <div className="flex flex-wrap items-center gap-3">
              <Button
                variant="primary"
                disabled={!state.canFinish || state.finishing}
                onClick={state.finish}
              >
                {t("welcome.finish")}
              </Button>
              {!state.canFinish && (
                <span className="text-[13px] text-muted">{t("welcome.finishHint")}</span>
              )}
            </div>
          )}
          <Confirm
            open={state.reviewing}
            title={t("welcome.review.confirmTitle")}
            confirmLabel={t("welcome.finish")}
            pending={state.finishing}
            onConfirm={state.confirmFinish}
            onClose={state.cancelFinish}
          >
            <div className="flex flex-col gap-3">
              <p>{t("welcome.review.body")}</p>
              <ul className="flex flex-wrap gap-x-4 gap-y-1">
                {state.checks.map((check) => (
                  <li key={check.href}>
                    <Link
                      href={check.href}
                      className="font-medium text-action underline"
                      onClick={state.cancelFinish}
                    >
                      {check.label}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          </Confirm>
        </>
      )}
    </>
  );
};

/** Un paso: número (o ✓ si está hecho), qué es, y lo que se puede hacer en él. */
const StepCard = ({
  step,
  number,
  children,
}: {
  step: Step;
  number: number;
  children?: ReactNode;
}) => {
  const { t } = useTranslation();
  return (
    <li className="flex gap-4 rounded-panel border border-line bg-surface p-5">
      <span
        aria-hidden="true"
        className={cn(
          "flex size-8 shrink-0 items-center justify-center rounded-full text-sm font-semibold",
          step.done ? "bg-ok text-ok-ink" : "bg-ground text-subtle",
        )}
      >
        {step.done ? <Check size={16} /> : number}
      </span>
      <div className="flex min-w-0 flex-1 flex-col gap-3">
        <div className="flex flex-wrap items-start gap-2">
          <div className="mr-auto flex flex-col gap-0.5">
            <h2 className="font-display text-lg font-semibold">{step.title}</h2>
            <p className="text-[13px] text-muted">{step.description}</p>
          </div>
          {step.done && <Badge tone="ok">{t("welcome.stepDone")}</Badge>}
        </div>
        {children}
        {step.link && (
          <Link href={step.link.href} className={cn(buttonVariants(), "self-start")}>
            {step.link.label}
          </Link>
        )}
      </div>
    </li>
  );
};

/**
 * El paso 4: la IA lee el Excel. Sin IA conectada, primero el paso 3. Un hotel recién abierto,
 * sin reservas que traer, escribe sus tipos a mano («No tengo reservas todavía»).
 */
const ImportStep = ({ state }: { state: OnboardingState }) => {
  const { t } = useTranslation();
  const manual = useManualRoomTypes();
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-3">
        <ImportReservations />
        <Button variant="ghost" onClick={manual.toggle} aria-expanded={manual.open}>
          {t("welcome.manual.toggle")}
        </Button>
      </div>
      {manual.open && <ManualRoomTypes manual={manual} />}
      {state.status && (
        <div className="flex flex-col gap-1 text-[13px]">
          <p className="text-muted">
            <span className="font-medium text-ink">{t("welcome.status.title")}</span>{" "}
            {state.status.have.join(" · ")}
          </p>
          {state.status.pending.map((line) => (
            <p key={line} className="text-pending-ink">
              {line}
            </p>
          ))}
        </div>
      )}
    </div>
  );
};

/** Los tipos a mano: nombre, cuántas habitaciones, precio por noche y personas como máximo. */
const ManualRoomTypes = ({ manual }: { manual: ManualRoomTypesState }) => {
  const { t } = useTranslation();
  return (
    <form
      onSubmit={manual.submit}
      noValidate
      className="flex flex-col gap-3 rounded-lg border border-line p-4"
    >
      <p className="text-[13px] text-muted">{t("welcome.manual.help")}</p>
      <ul className="flex flex-col gap-3">
        {manual.rows.map((row) => (
          <li
            key={row.key}
            className="grid items-start gap-3 sm:grid-cols-[minmax(0,1.4fr)_7rem_8rem_7rem_auto]"
          >
            <Field label={t("welcome.manual.name")} error={row.errors.name}>
              <Input name={`name-${row.key}`} placeholder={t("welcome.manual.namePlaceholder")} />
            </Field>
            <Field label={t("assistant.import.typeRooms")} error={row.errors.rooms}>
              <Input name={`rooms-${row.key}`} type="number" min={1} max={500} placeholder="50" />
            </Field>
            <Field label={t("assistant.import.typePrice")} error={row.errors.price}>
              <Input name={`price-${row.key}`} inputMode="decimal" placeholder="25" />
            </Field>
            <Field label={t("welcome.manual.guests")} error={row.errors.guests}>
              <Input name={`guests-${row.key}`} type="number" min={1} max={12} defaultValue={2} />
            </Field>
            {manual.rows.length > 1 && (
              <Button
                variant="ghost"
                className="sm:mt-6"
                onClick={() => manual.remove(row.key)}
                aria-label={t("welcome.manual.remove")}
              >
                <X aria-hidden="true" size={16} />
              </Button>
            )}
          </li>
        ))}
      </ul>
      <p className="text-xs text-muted">{t("assistant.import.typesNote")}</p>
      <div className="flex flex-wrap gap-3">
        {manual.canAdd && (
          <Button variant="ghost" onClick={manual.add}>
            <Plus aria-hidden="true" size={16} />
            {t("welcome.manual.add")}
          </Button>
        )}
        <Button type="submit" variant="primary" disabled={manual.saving}>
          {t(manual.saving ? "assistant.import.typesSaving" : "welcome.manual.save")}
        </Button>
      </div>
    </form>
  );
};

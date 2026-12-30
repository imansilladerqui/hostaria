"use client";

import { FileSpreadsheet, Upload } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { Spark } from "@/components/brand";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Overlay } from "@/components/ui/overlay";
import { Table } from "@/components/ui/panel";
import { useTranslation } from "@/lib/useTranslation";
import { cn } from "@/lib/utils";
import { type ImportFlowState, useImportFlow } from "../useImportReservations";

/**
 * Capa 3 · el botón «Importar» (en Reservas y en la Bienvenida) y su asistente. Solo dirección.
 */
export const ImportReservations = () => {
  const state = useImportFlow();
  const { t } = useTranslation();
  if (!state.visible) return null;
  return (
    <>
      <Button onClick={state.start}>
        <FileSpreadsheet aria-hidden="true" size={16} />
        {t("assistant.import.action")}
      </Button>
      <ImportAssistant state={state} />
    </>
  );
};

/** El asistente en sí: lo abre el botón de arriba o el chat de hostar.ia con un Excel adjunto. */
export const ImportAssistant = ({ state }: { state: ImportFlowState }) => {
  const { t } = useTranslation();
  return (
    <Overlay
      open={state.open}
      onClose={state.close}
      side="center"
      size="wide"
      title={t("assistant.import.title")}
      footer={<Footer state={state} />}
    >
      {state.step === "upload" && <UploadStep state={state} />}
      {state.step === "types" && <TypesStep state={state} />}
      {state.step === "review" && <ReviewStep state={state} />}
      {state.step === "check" && <CheckStep state={state} />}
      {state.step === "done" && <DoneStep state={state} />}
    </Overlay>
  );
};

const Footer = ({ state }: { state: ImportFlowState }) => {
  const { t } = useTranslation();
  if (state.step === "types") {
    return (
      <>
        <Button onClick={state.close}>{t("common.cancel")}</Button>
        <Button type="submit" form="import-types" variant="primary" disabled={state.savingTypes}>
          {t(state.savingTypes ? "assistant.import.typesSaving" : "assistant.import.typesSave")}
        </Button>
      </>
    );
  }
  if (state.step === "upload") {
    return (
      <>
        <Button onClick={state.close}>{t("common.cancel")}</Button>
        <Button variant="primary" disabled={!state.ready || state.reading} onClick={state.analyze}>
          <Spark size={16} />
          {t(state.reading ? "assistant.import.reading" : "assistant.import.analyze")}
        </Button>
      </>
    );
  }
  if (state.step === "check") {
    return (
      <>
        <Button onClick={state.close}>{t("common.cancel")}</Button>
        <Button variant="primary" disabled={state.applying} onClick={state.apply}>
          {t(state.applying ? "reimport.applying" : "reimport.apply")}
        </Button>
      </>
    );
  }
  if (state.step !== "review") {
    return <Button onClick={state.close}>{t("common.close")}</Button>;
  }
  return (
    <>
      <Button onClick={state.close}>{t("common.cancel")}</Button>
      <Button
        variant="primary"
        disabled={!state.rows.length || state.importing}
        onClick={state.confirm}
      >
        {t("assistant.import.confirm", { count: state.rows.length })}
      </Button>
    </>
  );
};

const UploadStep = ({ state }: { state: ImportFlowState }) => {
  const { t } = useTranslation();
  return (
    <div className="flex flex-col gap-4">
      <p className="text-[13px] text-muted">{t("assistant.import.help")}</p>
      <a
        href="/plantilla-reservas.csv"
        download
        className="self-start text-[13px] font-medium text-action underline"
      >
        {t("welcome.step.import.template")}
      </a>
      <label
        {...state.drop}
        className={cn(
          "flex cursor-pointer flex-col items-center gap-2 rounded-panel border border-dashed px-4 py-10 text-center transition-colors",
          state.dragging
            ? "border-2 border-action bg-action-tint"
            : state.ready
              ? "border-action bg-action-tint/50"
              : "border-line-strong hover:border-action",
        )}
      >
        {state.reading ? (
          <>
            <Spark size={22} />
            <span className="font-semibold">{t("assistant.import.reading")}</span>
          </>
        ) : state.dragging ? (
          <>
            <Upload aria-hidden="true" size={22} className="text-action" />
            <span className="font-semibold text-action">{t("assistant.import.drop")}</span>
          </>
        ) : state.ready ? (
          <>
            <FileSpreadsheet aria-hidden="true" size={22} className="text-action" />
            <span className="text-xs font-semibold uppercase tracking-wide text-action">
              {state.ready.title}
            </span>
            <span className="text-xs text-muted">{t("assistant.import.addMore")}</span>
          </>
        ) : (
          <>
            <Upload aria-hidden="true" size={22} className="text-muted" />
            <span className="font-semibold">{t("assistant.import.choose")}</span>
            <span className="text-xs text-muted">{t("assistant.import.chooseHint")}</span>
            <span className="text-xs text-muted">.xlsx · .xls · .csv · 5 MB</span>
          </>
        )}
        <input
          type="file"
          multiple
          accept=".xlsx,.xls,.csv,.tsv,.txt,text/csv,application/vnd.ms-excel,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
          className="sr-only"
          disabled={state.reading}
          onChange={(event) => {
            state.pick(event.target.files);
            event.target.value = "";
          }}
        />
      </label>
      {state.ready && !state.reading && (
        <ul className="flex flex-col divide-y divide-line rounded-lg border border-line">
          {state.ready.files.map((file) => (
            <li key={file.name} className="flex items-center gap-2 px-3 py-2 text-[13px]">
              <FileSpreadsheet aria-hidden="true" size={14} className="shrink-0 text-muted" />
              <span className="min-w-0 flex-1 truncate font-medium">{file.name}</span>
              <span className="text-xs text-muted">{file.size}</span>
              <button
                type="button"
                className="text-xs font-medium text-action underline"
                onClick={() => state.remove(file.name)}
              >
                {t("assistant.import.remove")}
              </button>
            </li>
          ))}
        </ul>
      )}
      {state.notice && (
        <p role="status" className="text-[13px] text-muted">
          {state.notice}
        </p>
      )}
    </div>
  );
};

/**
 * El mini formulario: la IA encontró en el Excel tipos que el hotel aún no tiene. Solo se
 * pregunta lo que el Excel no trae: cuántas habitaciones hay de cada uno y su precio por noche.
 */
const TypesStep = ({ state }: { state: ImportFlowState }) => {
  const { t } = useTranslation();
  return (
    <form id="import-types" onSubmit={state.submitTypes} noValidate className="flex flex-col gap-4">
      <p className="flex items-start gap-1.5 text-[13px] text-muted">
        <Spark size={14} />
        <span>{t("assistant.import.typesHelp")}</span>
      </p>
      <ul className="flex flex-col gap-3">
        {state.newTypes.map((type) => (
          <li
            key={type.name}
            className="grid gap-3 rounded-lg border border-line p-3 sm:grid-cols-[minmax(0,1fr)_9rem_9rem]"
          >
            <div className="flex flex-col justify-center">
              <span className="font-semibold">{type.name}</span>
              <span className="text-xs text-muted">{type.found}</span>
              {type.numbersText && <span className="text-xs text-muted">{type.numbersText}</span>}
            </div>
            <Field label={t("assistant.import.typeRooms")} error={type.roomsError}>
              <Input
                name={`rooms-${type.index}`}
                type="number"
                min={1}
                max={500}
                placeholder="50"
                defaultValue={type.roomNumbers.length || undefined}
                required
              />
            </Field>
            <Field label={t("assistant.import.typePrice")} error={type.priceError}>
              <Input name={`price-${type.index}`} inputMode="decimal" placeholder="25" required />
            </Field>
          </li>
        ))}
      </ul>
      <p className="text-xs text-muted">{t("assistant.import.typesNote")}</p>
    </form>
  );
};

const ReviewStep = ({ state }: { state: ImportFlowState }) => {
  const { t } = useTranslation();
  return (
    <div className="flex flex-col gap-5">
      <section className="flex flex-col gap-1 rounded-lg bg-ground px-3 py-2.5 text-[13px]">
        <p className="flex items-center gap-1.5 font-semibold">
          <FileSpreadsheet aria-hidden="true" size={14} />
          {state.sheetText}
        </p>
        {state.extrasText.map((line) => (
          <p key={line}>{line}</p>
        ))}
        {state.otherSheetsText && <p className="text-muted">{state.otherSheetsText}</p>}
        {state.ignoredText.map((line) => (
          <p key={line} className="text-muted">
            {line}
          </p>
        ))}
      </section>
      <section className="flex flex-col gap-2">
        <h3 className="flex items-center gap-1.5 font-semibold">
          <Spark size={14} />
          {t("assistant.import.mapping")}
        </h3>
        <dl className="grid grid-cols-2 gap-x-4 gap-y-1 text-[13px] sm:grid-cols-4">
          {state.mapping.map((item) => (
            <div key={item.field} className="flex flex-col">
              <dt className="text-muted">{item.label}</dt>
              <dd className={item.column ? "font-medium" : "text-muted"}>{item.column ?? "—"}</dd>
            </div>
          ))}
        </dl>
      </section>
      {state.rejected.length > 0 && (
        <section className="flex flex-col gap-2 rounded-lg bg-danger-tint px-3 py-2.5 text-[13px] text-danger">
          <h3 className="font-semibold">
            {t("assistant.import.rejected", { count: state.rejected.length })}
          </h3>
          <ul className="flex flex-col gap-1">
            {state.rejected.slice(0, 20).map((row) => (
              <li key={row.line}>
                {t("assistant.import.line", { line: row.line })}: {row.problems.join(" · ")}
              </li>
            ))}
          </ul>
        </section>
      )}
      <section className="flex flex-col gap-2">
        <h3 className="font-semibold">
          {t("assistant.import.ready", { count: state.rows.length })}
        </h3>
        <Table>
          <thead>
            <tr>
              <th>#</th>
              <th>{t("common.name")}</th>
              <th>{t("reservations.col.checkIn")}</th>
              <th>{t("reservations.col.checkOut")}</th>
              <th>{t("assistant.import.field.roomType")}</th>
              <th>{t("assistant.import.field.roomNumber")}</th>
              <th className="text-right">{t("assistant.import.field.totalCents")}</th>
            </tr>
          </thead>
          <tbody>
            {state.rows.slice(0, 50).map((row) => (
              <tr key={row.line}>
                <td className="text-muted">{row.line}</td>
                <td className="font-medium">{row.guestName}</td>
                <td className="whitespace-nowrap">{row.arrival}</td>
                <td className="whitespace-nowrap">{row.departure}</td>
                <td>{row.roomTypeCode}</td>
                <td className="text-muted">{row.roomNumber ?? "—"}</td>
                <td className="whitespace-nowrap text-right tabular-nums">{row.total}</td>
              </tr>
            ))}
          </tbody>
        </Table>
        {state.rows.length > 50 && (
          <p className="text-xs text-muted">
            {t("assistant.import.more", { count: state.rows.length - 50 })}
          </p>
        )}
      </section>
    </div>
  );
};

const DoneStep = ({ state }: { state: ImportFlowState }) => {
  const { t } = useTranslation();
  if (state.applied) return <AppliedStep state={state} />;
  const result = state.result;
  if (!result) return null;
  return (
    <div className="flex flex-col gap-3">
      <p className="font-semibold">{t("assistant.import.done", { count: result.created })}</p>
      {result.skipped > 0 && (
        <p className="text-muted">{t("assistant.import.skipped", { count: result.skipped })}</p>
      )}
      {result.overbooked.length > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          <Badge tone="danger">{t("channels.overbooked")}</Badge>
          <span className="text-[13px]">{result.overbooked.map((row) => row.code).join(", ")}</span>
        </div>
      )}
      {result.failed.map((row) => (
        <p key={row.line} className="text-[13px] text-danger">
          {t("assistant.import.line", { line: row.line })}: {row.problem}
        </p>
      ))}
    </div>
  );
};

/**
 * Capa 3 · «Reimportar y revisar», en Ajustes: los mismos pasos que importar (subir, tipos
 * nuevos), pero al final una comparación con lo que ya hay, y se aplica lo que el hotel elige.
 */
export const ReimportCheck = () => {
  const state = useImportFlow("check");
  const { t } = useTranslation();
  if (!state.visible) return null;
  return (
    <>
      <Button onClick={state.start}>
        <FileSpreadsheet aria-hidden="true" size={16} />
        {t("reimport.action")}
      </Button>
      <Overlay
        open={state.open}
        onClose={state.close}
        side="center"
        size="wide"
        title={t("reimport.title")}
        footer={<Footer state={state} />}
      >
        {state.step === "upload" && <UploadStep state={state} />}
        {state.step === "types" && <TypesStep state={state} />}
        {state.step === "check" && <CheckStep state={state} />}
        {state.step === "done" && <DoneStep state={state} />}
      </Overlay>
    </>
  );
};

/** Una cifra del resumen: cuántas, y qué son. */
const Tally = ({ count, label, tone }: { count: number; label: string; tone?: string }) => (
  <div className="flex flex-col rounded-lg border border-line px-3 py-2">
    <span className={cn("font-display text-xl font-semibold tabular-nums", tone)}>{count}</span>
    <span className="text-xs text-muted">{label}</span>
  </div>
);

const CheckStep = ({ state }: { state: ImportFlowState }) => {
  const { t } = useTranslation();
  const check = state.check;
  if (!check) return null;
  const { reservations: found, rooms } = check;
  const cancelled = state.listed(found.cancelled);
  const notInFile = state.listed(found.notInFile);
  const rejected = check.preview.rejected;
  return (
    <div className="flex flex-col gap-5">
      <p className="text-[13px] text-muted">{t("reimport.help")}</p>
      <section className="flex flex-col gap-1 rounded-lg bg-ground px-3 py-2.5 text-[13px]">
        <p className="flex items-center gap-1.5 font-semibold">
          <FileSpreadsheet aria-hidden="true" size={14} />
          {state.sheetText}
        </p>
        {state.extrasText.map((line) => (
          <p key={line}>{line}</p>
        ))}
      </section>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <Tally count={found.created} label={t("reimport.tally.created")} tone="text-action" />
        <Tally count={found.same} label={t("reimport.tally.same")} />
        <Tally
          count={found.changed.length}
          label={t("reimport.tally.changed")}
          tone={found.changed.length ? "text-pending-ink" : undefined}
        />
        <Tally
          count={found.cancelled.length + found.notInFile.length}
          label={t("reimport.tally.review")}
          tone={found.cancelled.length + found.notInFile.length ? "text-danger" : undefined}
        />
      </div>
      {(found.withoutRoom > 0 || found.withoutGuest > 0) && (
        <p className="text-[13px]">
          {[
            found.withoutRoom ? t("reimport.withoutRoom", { count: found.withoutRoom }) : null,
            found.withoutGuest ? t("reimport.withoutGuest", { count: found.withoutGuest }) : null,
          ]
            .filter(Boolean)
            .join(" · ")}
        </p>
      )}

      {rooms.missing.length > 0 && (
        <CheckSection title={t("reimport.rooms.missing", { count: rooms.missing.length })}>
          <ul className="flex flex-wrap gap-2">
            {rooms.missing.map((room) => (
              <li key={room.number}>
                <Choice
                  checked={state.keeps.room(room.number)}
                  onChange={() => state.toggleRoom(room.number)}
                  label={`${room.number} · ${room.type}`}
                />
              </li>
            ))}
          </ul>
        </CheckSection>
      )}
      {rooms.otherType.length > 0 && (
        <CheckSection title={t("reimport.rooms.otherType", { count: rooms.otherType.length })}>
          <ul className="flex flex-col gap-1 text-[13px]">
            {rooms.otherType.map((room) => (
              <li key={room.number}>
                {t("reimport.rooms.otherTypeLine", {
                  number: room.number,
                  file: room.file,
                  system: room.system,
                })}
              </li>
            ))}
          </ul>
        </CheckSection>
      )}

      {state.changed.length > 0 && (
        <CheckSection
          title={t("reimport.changed.title", { count: state.changed.length })}
          hint={t("reimport.changed.hint")}
        >
          <ul className="flex flex-col divide-y divide-line rounded-lg border border-line">
            {state.changed.map((item) => (
              <li key={item.id} className="flex flex-col gap-1.5 px-3 py-2.5">
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                  <Choice
                    checked={state.keeps.update(item.id)}
                    onChange={() => state.toggleUpdate(item.id)}
                    label={t("reimport.changed.fix")}
                  />
                  <Link href={item.href} className="font-semibold text-action hover:underline">
                    {item.code}
                  </Link>
                  <span className="font-medium">{item.guestName}</span>
                  <span className="text-xs text-muted">
                    {item.reference} · {item.stay}
                  </span>
                </div>
                <ul className="flex flex-col gap-0.5 pl-6 text-[13px]">
                  {item.lines.map((line) => (
                    <li key={line.field}>
                      <span className="text-muted">{line.label}: </span>
                      <span className="line-through decoration-muted">{line.system}</span>
                      {" → "}
                      <span className="font-semibold">{line.file}</span>
                    </li>
                  ))}
                </ul>
              </li>
            ))}
          </ul>
        </CheckSection>
      )}

      {cancelled.length > 0 && (
        <CheckSection
          title={t("reimport.cancelled.title", { count: cancelled.length })}
          hint={t("reimport.cancelled.hint")}
        >
          <ReservationList
            items={cancelled}
            choice={(id) => (
              <Choice
                checked={state.keeps.cancel(id)}
                onChange={() => state.toggleCancel(id)}
                label={t("reimport.cancelled.do")}
              />
            )}
          />
        </CheckSection>
      )}

      {notInFile.length > 0 && (
        <CheckSection
          title={t("reimport.notInFile.title", { count: notInFile.length })}
          hint={t("reimport.notInFile.hint")}
        >
          <ReservationList items={notInFile} />
        </CheckSection>
      )}

      {rejected.length > 0 && (
        <CheckSection title={t("assistant.import.rejected", { count: rejected.length })}>
          <ul className="flex flex-col gap-1 text-[13px]">
            {rejected.map((row) => (
              <li key={row.line}>
                <span className="font-semibold">
                  {t("assistant.import.line", { line: row.line })}
                </span>
                : {row.problems.join(" · ")}
              </li>
            ))}
          </ul>
        </CheckSection>
      )}
    </div>
  );
};

const CheckSection = ({
  title,
  hint,
  children,
}: {
  title: string;
  hint?: string;
  children: ReactNode;
}) => (
  <section className="flex flex-col gap-2">
    <div>
      <h3 className="font-semibold">{title}</h3>
      {hint && <p className="text-[13px] text-muted">{hint}</p>}
    </div>
    {children}
  </section>
);

/** Una casilla con su texto: marcada = se aplica este cambio. */
const Choice = (props: { checked: boolean; onChange: () => void; label: string }) => (
  <Checkbox {...props} className="min-h-8 gap-2 text-[13px]" />
);

const ReservationList = ({
  items,
  choice,
}: {
  items: {
    id: string;
    code: string;
    reference: string | null;
    guestName: string;
    stay: string;
    href: string;
  }[];
  choice?: (id: string) => ReactNode;
}) => (
  <ul className="flex flex-col divide-y divide-line rounded-lg border border-line">
    {items.map((item) => (
      <li
        key={item.id}
        className="flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2 text-[13px]"
      >
        {choice?.(item.id)}
        <Link href={item.href} className="font-semibold text-action hover:underline">
          {item.code}
        </Link>
        <span className="font-medium">{item.guestName}</span>
        <span className="text-xs text-muted">
          {item.reference ? `${item.reference} · ` : ""}
          {item.stay}
        </span>
      </li>
    ))}
  </ul>
);

const AppliedStep = ({ state }: { state: ImportFlowState }) => {
  const { t } = useTranslation();
  const applied = state.applied;
  if (!applied) return null;
  const lines = [
    applied.import.created ? t("assistant.import.done", { count: applied.import.created }) : null,
    applied.updated ? t("reimport.done.updated", { count: applied.updated }) : null,
    applied.cancelled ? t("reimport.done.cancelled", { count: applied.cancelled }) : null,
    applied.roomsCreated ? t("reimport.done.rooms", { count: applied.roomsCreated }) : null,
  ].filter((line): line is string => line !== null);
  return (
    <div className="flex flex-col gap-3">
      <p className="font-semibold">{t("reimport.applied")}</p>
      {lines.map((line) => (
        <p key={line}>{line}</p>
      ))}
      {applied.import.overbooked.length > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          <Badge tone="danger">{t("channels.overbooked")}</Badge>
          <span className="text-[13px]">
            {applied.import.overbooked.map((row) => row.code).join(", ")}
          </span>
        </div>
      )}
      {applied.failed.map((item) => (
        <p key={`${item.code}-${item.problem}`} className="text-[13px] text-danger">
          {item.code}: {item.problem}
        </p>
      ))}
      {applied.import.failed.map((row) => (
        <p key={row.line} className="text-[13px] text-danger">
          {t("assistant.import.line", { line: row.line })}: {row.problem}
        </p>
      ))}
    </div>
  );
};

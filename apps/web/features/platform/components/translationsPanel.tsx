"use client";

import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Loading } from "@/components/ui/loading";
import { Overlay } from "@/components/ui/overlay";
import { Empty, Section, Table } from "@/components/ui/panel";
import { Textarea } from "@/components/ui/select";
import { useTranslation } from "@/lib/useTranslation";
import { useTranslationsEditor } from "../useTranslationsEditor";

/** Capa 3 · «Traducciones»: un buscador, la tabla y un clic para editar. Solo pinta. */
export const TranslationsPanel = () => {
  const state = useTranslationsEditor({ enabled: true });
  const { t } = useTranslation();
  const editing = state.editing;
  return (
    <Section
      title={t("platform.tab.translations")}
      description={t("platform.translations.description")}
    >
      <Input
        type="search"
        value={state.search}
        onChange={(event) => state.setSearch(event.target.value)}
        placeholder={t("platform.translations.search")}
        aria-label={t("platform.translations.search")}
        className="mb-4 max-w-md"
      />
      {state.loading ? (
        <Loading label={t("platform.tab.translations")} />
      ) : state.rows.length === 0 ? (
        <Empty>{t("platform.translations.none")}</Empty>
      ) : (
        <Table>
          <thead>
            <tr>
              <th>{t("platform.translations.key")}</th>
              <th>{t("platform.translations.es")}</th>
              <th>{t("platform.translations.en")}</th>
            </tr>
          </thead>
          <tbody>
            {state.rows.map((row) => (
              <tr key={row.key} onClick={row.open} className="cursor-pointer hover:bg-ground">
                <td className="font-mono text-xs text-muted">
                  <button type="button" onClick={row.open} className="text-left">
                    {row.key}
                  </button>
                </td>
                <td className="max-w-80 truncate">{row.es}</td>
                <td className="max-w-80 truncate">{row.en}</td>
              </tr>
            ))}
          </tbody>
        </Table>
      )}
      {state.hidden > 0 && (
        <p className="mt-3 text-sm text-muted">
          {t("platform.translations.more", { count: state.hidden })}
        </p>
      )}
      <Overlay
        open={editing !== null}
        onClose={() => editing?.close()}
        side="center"
        title={editing?.key ?? ""}
      >
        {editing && (
          <form onSubmit={editing.submit} noValidate className="flex flex-col gap-4">
            <Field label={t("platform.translations.es")} error={editing.errors.es}>
              <Textarea name="es" defaultValue={editing.es} rows={3} />
            </Field>
            <Field label={t("platform.translations.en")} error={editing.errors.en}>
              <Textarea name="en" defaultValue={editing.en} rows={3} />
            </Field>
            <p className="text-xs text-muted">
              {editing.variables
                ? t("platform.translations.hintVariables", { variables: editing.variables })
                : t("platform.translations.hint")}
            </p>
            <div>
              <Button type="submit" variant="primary" disabled={editing.saving}>
                {editing.saving ? t("common.saving") : t("common.save")}
              </Button>
            </div>
          </form>
        )}
      </Overlay>
    </Section>
  );
};

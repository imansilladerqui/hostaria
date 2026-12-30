"use client";

import { Badge } from "@/components/ui/badge";
import { Loading } from "@/components/ui/loading";
import { Empty, Section, Table } from "@/components/ui/panel";
import { useTranslation } from "@/lib/useTranslation";
import { useSupportAccesses } from "../useSupport";

/** Capa 3 · en Ajustes: cada vez que el equipo de hostar.ia entró en el hotel como soporte. */
export const SupportAccessesSection = () => {
  const state = useSupportAccesses();
  const { t } = useTranslation();
  if (!state.visible) return null;
  return (
    <Section title={t("support.accesses.title")} description={t("support.accesses.description")}>
      {state.loading ? (
        <Loading label={t("support.accesses.title")} />
      ) : state.rows.length === 0 ? (
        <Empty>{t("support.accesses.empty")}</Empty>
      ) : (
        <Table>
          <thead>
            <tr>
              <th>{t("support.accesses.who")}</th>
              <th>{t("support.accesses.started")}</th>
              <th>{t("support.accesses.ended")}</th>
              <th className="text-right">{t("support.accesses.changes")}</th>
            </tr>
          </thead>
          <tbody>
            {state.rows.map((row) => (
              <tr key={row.id}>
                <td className="font-semibold">{row.who}</td>
                <td>{row.started}</td>
                <td>{row.ended ?? <Badge tone="ok">{t("support.accesses.inside")}</Badge>}</td>
                <td className="text-right tabular-nums">{row.changes}</td>
              </tr>
            ))}
          </tbody>
        </Table>
      )}
    </Section>
  );
};

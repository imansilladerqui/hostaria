"use client";

import { Button, type Column, IconButton, Modal, Panel, Table } from "@hostaria/design-system";
import { useParams } from "next/navigation";
import { useState } from "react";
import { useT } from "@/lib/i18n";
import { locale } from "@/lib/locale";
import { HotelScreen, type Screen } from "@/modules/hotels/hotelScreen";
import { type Added, counted, ImportForm, KINDS, type Kind } from "@/modules/imports/importForm";
import { ImportRecord } from "@/modules/imports/importRecord";

type Done = {
  id: string;
  fileName: string;
  kind: Kind;
  actorName: string;
  added: Added;
  createdAt: string;
};
type Data = { name: string; imports: Done[] };

const when = (moment: string) => new Date(moment).toLocaleString(locale());

const Imports = ({ data, busy, ask }: Screen<Data>) => {
  const t = useT();
  const { id } = useParams<{ id: string }>();
  const path = `hotels/${encodeURIComponent(id)}/imports`;
  const [shown, setShown] = useState<Done>();

  const start = () =>
    ask({
      title: t("imports.importAFile"),
      fields: (send) => (
        <ImportForm
          path={path}
          busy={busy}
          onImport={(body) =>
            send({ path: "imports", method: "POST", body, done: t("imports.imported") })
          }
        />
      ),
    });

  const columns: Column<Done>[] = [
    {
      key: "when",
      header: t("imports.when"),
      value: (each) => new Date(each.createdAt),
      render: (each) => when(each.createdAt),
      sortable: true,
    },
    { key: "file", header: t("imports.file"), value: (each) => each.fileName, filter: "text" },
    {
      key: "kind",
      header: t("imports.lists"),
      value: (each) => t(KINDS[each.kind]),
      filter: "select",
    },
    { key: "added", header: t("imports.added"), value: (each) => counted(each.added, t) },
    { key: "who", header: t("imports.by"), value: (each) => each.actorName },
    {
      key: "actions",
      header: t("imports.actions"),
      value: () => "",
      render: (each) => (
        <IconButton
          icon="view"
          label={t("imports.seeWhatOfBrought", {
            fileName: each.fileName,
            when: when(each.createdAt),
          })}
          onClick={() => setShown(each)}
        />
      ),
    },
  ];

  return (
    <>
      <Panel
        description={t("imports.bringRoomsGuestsOrBookings")}
        action={
          <Button variant="primary" onClick={start}>
            {t("imports.importAFile")}
          </Button>
        }
      >
        <Table
          caption={t("imports.imports")}
          columns={columns}
          rows={data.imports}
          rowKey={(each) => each.id}
          pageSize={20}
          empty={t("imports.nothingImportedYet")}
          emptyAction={<Button onClick={start}>{t("imports.importYourFirstFile")}</Button>}
        />
      </Panel>
      {shown ? (
        <Modal title={shown.fileName} onClose={() => setShown(undefined)}>
          <ImportRecord path={`${path}/${shown.id}`} />
        </Modal>
      ) : null}
    </>
  );
};

const ImportPage = () => (
  <HotelScreen<Data> source="imports">{(screen) => <Imports {...screen} />}</HotelScreen>
);

export default ImportPage;

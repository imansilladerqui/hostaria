"use client";

import {
  Button,
  type Column,
  ConfirmModal,
  IconButton,
  Panel,
  Table,
} from "@hostaria/design-system";
import { useState } from "react";
import { useT } from "@/lib/i18n";
import { DocumentForm, type HotelDocument } from "@/modules/assistant/documentForm";
import { HotelScreen, type Screen } from "@/modules/hotels/hotelScreen";

type Data = { name: string; documents: HotelDocument[] };

const Documents = ({ data, busy, run, ask }: Screen<Data>) => {
  const t = useT();
  const [removing, setRemoving] = useState<HotelDocument>();

  const edit = (document?: HotelDocument) =>
    ask({
      title: document ? t("hotels.edit2", { title: document.title }) : t("hotels.addDocument"),
      fields: (send) => (
        <DocumentForm
          document={document}
          busy={busy}
          onSubmit={(body) =>
            send({
              path: document ? `documents/${document.id}` : "documents",
              method: document ? "PATCH" : "POST",
              body,
              done: t("hotels.documentSaved"),
            })
          }
        />
      ),
    });

  const columns: Column<HotelDocument>[] = [
    {
      key: "title",
      header: t("hotels.title"),
      value: (each) => each.title,
      sortable: true,
      filter: "text",
    },
    {
      key: "content",
      header: t("hotels.startsWith"),
      value: (each) => each.content,
      render: (each) => <span className="line-clamp-2 text-muted">{each.content}</span>,
    },
    {
      key: "guests",
      header: t("hotels.guests"),
      value: (each) => (each.forGuests ? t("hotels.canRead") : t("hotels.staffOnly")),
      filter: "select",
    },
    {
      key: "actions",
      header: t("hotels.actions"),
      value: () => "",
      render: (each) => (
        <span className="flex gap-near">
          <IconButton
            icon="open"
            label={t("hotels.edit2", { title: each.title })}
            onClick={() => edit(each)}
          />
          <IconButton
            icon="remove"
            tone="danger"
            label={t("hotels.remove2", { title: each.title })}
            disabled={busy}
            onClick={() => setRemoving(each)}
          />
        </span>
      ),
    },
  ];

  return (
    <>
      <Panel
        description={t("hotels.whatHostarIaAnswersFrom")}
        action={
          <Button variant="primary" onClick={() => edit()}>
            {t("hotels.addDocument")}
          </Button>
        }
      >
        <Table
          caption={t("hotels.documents")}
          columns={columns}
          rows={data.documents}
          rowKey={(each) => each.id}
          pageSize={20}
          empty={t("hotels.noDocumentsYetHostarIa")}
          emptyAction={<Button onClick={() => edit()}>{t("hotels.writeYourFirstDocument")}</Button>}
        />
      </Panel>
      {removing ? (
        <ConfirmModal
          title={t("hotels.remove3", { title: removing.title })}
          description={t("hotels.hostarIaStopsAnsweringFrom")}
          confirm={t("hotels.removeDocument")}
          busy={busy}
          onClose={() => setRemoving(undefined)}
          onConfirm={() => {
            setRemoving(undefined);
            void run({
              path: `documents/${removing.id}`,
              method: "DELETE",
              done: t("hotels.documentRemoved"),
            });
          }}
        />
      ) : null}
    </>
  );
};

const DocumentsPage = () => (
  <HotelScreen<Data> source="documents">{(screen) => <Documents {...screen} />}</HotelScreen>
);

export default DocumentsPage;

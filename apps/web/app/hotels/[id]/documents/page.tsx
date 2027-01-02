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
import { DocumentForm, type HotelDocument } from "@/modules/assistant/documentForm";
import { HotelScreen, type Screen } from "@/modules/hotels/hotelScreen";

type Data = { name: string; documents: HotelDocument[] };

const Documents = ({ data, busy, run, ask }: Screen<Data>) => {
  const [removing, setRemoving] = useState<HotelDocument>();

  const edit = (document?: HotelDocument) =>
    ask({
      title: document ? `Edit ${document.title}` : "Add document",
      fields: (send) => (
        <DocumentForm
          document={document}
          busy={busy}
          onSubmit={(body) =>
            send({
              path: document ? `documents/${document.id}` : "documents",
              method: document ? "PATCH" : "POST",
              body,
              done: "Document saved",
            })
          }
        />
      ),
    });

  const columns: Column<HotelDocument>[] = [
    { key: "title", header: "Title", value: (each) => each.title, sortable: true, filter: "text" },
    {
      key: "content",
      header: "Starts with",
      value: (each) => each.content,
      render: (each) => <span className="line-clamp-2 text-muted">{each.content}</span>,
    },
    {
      key: "guests",
      header: "Guests",
      value: (each) => (each.forGuests ? "Can read" : "Staff only"),
      filter: "select",
    },
    {
      key: "actions",
      header: "Actions",
      value: () => "",
      render: (each) => (
        <span className="flex gap-near">
          <IconButton icon="open" label={`Edit ${each.title}`} onClick={() => edit(each)} />
          <IconButton
            icon="remove"
            tone="danger"
            label={`Remove ${each.title}`}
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
        description="What hostar.ia answers from: rules, schedules, services. Do not put guests' data here."
        action={
          <Button variant="primary" onClick={() => edit()}>
            Add document
          </Button>
        }
      >
        <Table
          caption="Documents"
          columns={columns}
          rows={data.documents}
          rowKey={(each) => each.id}
          pageSize={20}
          empty="No documents yet: hostar.ia has nothing of the hotel to answer from."
          emptyAction={<Button onClick={() => edit()}>Write your first document</Button>}
        />
      </Panel>
      {removing ? (
        <ConfirmModal
          title={`Remove ${removing.title}?`}
          description="hostar.ia stops answering from it."
          confirm="Remove document"
          busy={busy}
          onClose={() => setRemoving(undefined)}
          onConfirm={() => {
            setRemoving(undefined);
            void run({
              path: `documents/${removing.id}`,
              method: "DELETE",
              done: "Document removed",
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

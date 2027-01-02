"use client";

import { Button, type Column, IconButton, Modal, Panel, Table } from "@hostaria/design-system";
import { useParams } from "next/navigation";
import { useState } from "react";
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

const when = (moment: string) => new Date(moment).toLocaleString("en-GB");

const Imports = ({ data, busy, ask }: Screen<Data>) => {
  const { id } = useParams<{ id: string }>();
  const path = `hotels/${encodeURIComponent(id)}/imports`;
  const [shown, setShown] = useState<Done>();

  const start = () =>
    ask({
      title: "Import a file",
      fields: (send) => (
        <ImportForm
          path={path}
          busy={busy}
          onImport={(body) => send({ path: "imports", method: "POST", body, done: "Imported" })}
        />
      ),
    });

  const columns: Column<Done>[] = [
    {
      key: "when",
      header: "When",
      value: (each) => new Date(each.createdAt),
      render: (each) => when(each.createdAt),
      sortable: true,
    },
    { key: "file", header: "File", value: (each) => each.fileName, filter: "text" },
    { key: "kind", header: "Lists", value: (each) => KINDS[each.kind], filter: "select" },
    { key: "added", header: "Added", value: (each) => counted(each.added) },
    { key: "who", header: "By", value: (each) => each.actorName },
    {
      key: "actions",
      header: "Actions",
      value: () => "",
      render: (each) => (
        <IconButton
          icon="view"
          label={`See what ${each.fileName} of ${when(each.createdAt)} brought`}
          onClick={() => setShown(each)}
        />
      ),
    },
  ];

  return (
    <>
      <Panel
        description="Bring rooms, guests or bookings from another system. Rooms first, then bookings."
        action={
          <Button variant="primary" onClick={start}>
            Import a file
          </Button>
        }
      >
        <Table
          caption="Imports"
          columns={columns}
          rows={data.imports}
          rowKey={(each) => each.id}
          pageSize={20}
          empty="Nothing imported yet."
          emptyAction={<Button onClick={start}>Import your first file</Button>}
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

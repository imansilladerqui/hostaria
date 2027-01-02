import type { Meta, StoryObj } from "@storybook/react-vite";
import { Badge, type Column, Panel, Table } from "../src/index.js";

type Stay = { id: string; guest: string; room: number; status: string; arrival: Date };

const STAYS: Stay[] = Array.from({ length: 23 }, (_, index) => ({
  id: String(index),
  guest: ["Mara Soto", "Ana Vidal", "Rui Paz", "Ivy Ray"][index % 4] as string,
  room: 100 + index,
  status: index % 3 === 0 ? "Arriving" : "In house",
  arrival: new Date(2026, 0, index + 1),
}));

const COLUMNS: Column<Stay>[] = [
  { key: "guest", header: "Guest", value: (s) => s.guest, sortable: true, filter: "text" },
  { key: "room", header: "Room", value: (s) => s.room, sortable: true, filter: "range" },
  {
    key: "status",
    header: "Status",
    value: (s) => s.status,
    render: (s) => <Badge>{s.status}</Badge>,
    filter: "select",
  },
  {
    key: "arrival",
    header: "Arrival",
    value: (s) => s.arrival,
    render: (s) => s.arrival.toLocaleDateString("en-GB"),
    sortable: true,
    filter: "range",
  },
];

const meta: Meta = { title: "Data/Table" };
export default meta;

export const Everything: StoryObj = {
  render: () => (
    <Panel title="Stays">
      <Table
        caption="Stays"
        columns={COLUMNS}
        rows={STAYS}
        rowKey={(s: Stay) => s.id}
        pageSize={8}
      />
    </Panel>
  ),
};

export const Plain: StoryObj = {
  render: () => (
    <Panel title="Stays">
      <Table
        caption="Stays"
        columns={COLUMNS.map(({ filter: _filter, sortable: _sortable, ...column }) => column)}
        rows={STAYS.slice(0, 4)}
        rowKey={(s: Stay) => s.id}
      />
    </Panel>
  ),
};

export const Empty: StoryObj = {
  render: () => <Table caption="Stays" columns={COLUMNS} rows={[]} rowKey={(s: Stay) => s.id} />,
};

import type { Meta, StoryObj } from "@storybook/react-vite";
import { Floor, RoomTile } from "../src/index.js";

const meta: Meta<typeof RoomTile> = { title: "Planning/Room tile", component: RoomTile };
export default meta;

export const AFloor: StoryObj = {
  render: () => (
    <Floor label="1" taken={2} total={3}>
      <RoomTile
        number="101"
        category="Double"
        kind="arrive"
        guest="Ana Gil"
        strip={[true, true, false]}
        onClick={() => {}}
      />
      <RoomTile
        number="102"
        category="Double"
        kind="leave"
        guest="Leo Paz"
        strip={[false, false, true]}
        onClick={() => {}}
      />
      <RoomTile
        number="103"
        category="Single"
        kind="free"
        strip={[false, false, false]}
        onClick={() => {}}
      />
    </Floor>
  ),
};

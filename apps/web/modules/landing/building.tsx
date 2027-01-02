"use client";

import { Floor, type RoomKind, RoomTile } from "@hostaria/design-system";
import { useState } from "react";
import { type Key, useT } from "@/lib/i18n";

type Example = {
  number: string;
  category: string;
  kind: RoomKind;
  guest?: string;
  says: Key;
  /** Taken or not, today and the six days after. */
  week: string;
};

/* Invented rooms and people: an example of the screen, and said to be one. */
const FLOORS: { floor: string; rooms: Example[] }[] = [
  {
    floor: "2",
    rooms: [
      {
        number: "201",
        category: "Double",
        kind: "stay",
        guest: "R. Vidal",
        says: "landing.leavesFriday",
        week: "1110000",
      },
      {
        number: "202",
        category: "Double",
        kind: "arrive",
        guest: "M. Costa",
        says: "landing.arrivesToday",
        week: "1111100",
      },
      {
        number: "203",
        category: "Suite",
        kind: "free",
        says: "landing.freeTonight",
        week: "0011100",
      },
    ],
  },
  {
    floor: "1",
    rooms: [
      {
        number: "101",
        category: "Single",
        kind: "leave",
        guest: "J. Soler",
        says: "landing.leavesToday",
        week: "0000011",
      },
      {
        number: "102",
        category: "Double",
        kind: "swap",
        guest: "A. Ferrer",
        says: "landing.oneLeavesOneArrives",
        week: "1100111",
      },
      {
        number: "103",
        category: "Single",
        kind: "free",
        says: "landing.freeTonight",
        week: "0000000",
      },
    ],
  },
];

/** The planning in small: press a room and it says what happens in it today. */
export const ExampleBuilding = () => {
  const t = useT();
  const [picked, setPicked] = useState("202");
  const room = FLOORS.flatMap((each) => each.rooms).find((each) => each.number === picked);

  return (
    <figure className="flex min-w-0 flex-col gap-item rounded-panel bg-ground p-group text-ink sm:p-section">
      {FLOORS.map(({ floor, rooms }, level) => (
        <Floor key={floor} label={floor} total={rooms.length}>
          {rooms.map((each, index) => (
            <RoomTile
              key={each.number}
              number={each.number}
              category={each.category}
              kind={each.kind}
              guest={each.guest}
              strip={[...each.week].map((day) => day === "1")}
              selected={each.number === picked}
              delay={level * 90 + index * 40}
              onClick={() => setPicked(each.number)}
            />
          ))}
        </Floor>
      ))}
      <p aria-live="polite" className="rounded-field bg-surface px-item py-item font-semibold">
        {room
          ? t("landing.roomSays", {
              number: room.number,
              says: t(room.says),
              guest: room.guest ? `, ${room.guest}` : "",
            })
          : null}
      </p>
      <figcaption className="text-small text-muted">{t("landing.exampleCaption")}</figcaption>
    </figure>
  );
};

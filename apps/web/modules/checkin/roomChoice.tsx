"use client";

import { Floor, Panel } from "@hostaria/design-system";
import { useCallback, useEffect, useState } from "react";
import { problem, success } from "@/lib/notice";
import { floors } from "@/modules/hotels/building";
import { guestApi, type Rooms } from "./guestApi";

/** The building as the guest sees it: only the rooms that can be theirs. */
export const RoomChoice = ({
  token,
  category,
  onChosen,
}: {
  token: string;
  category: string;
  /** So the rest of the page says the new room too. */
  onChosen: () => Promise<void>;
}) => {
  const [data, setData] = useState<Rooms>();
  const [busy, setBusy] = useState(false);
  const load = useCallback(() => guestApi<Rooms>(token, "rooms").then(setData, problem), [token]);

  useEffect(() => {
    void load();
  }, [load]);

  if (!data) return null;

  const choose = async (roomId: string, number: string) => {
    setBusy(true);
    try {
      await guestApi(token, "room", "PUT", { roomId });
      success(`Room ${number} is yours`);
      await onChosen();
    } catch (cause) {
      problem(cause);
    }
    // Also after a refusal: someone else may have just taken it.
    await load();
    setBusy(false);
  };
  const rooms = data.rooms.map((room) => ({ ...room, category, price: null }));

  return (
    <Panel
      title="Choose your room"
      description={`These ${category} rooms are free for your whole stay, at your price.`}
    >
      <div className="flex flex-col gap-item">
        {floors(rooms).map(({ floor, rooms: own }) => (
          <Floor
            key={floor ?? "none"}
            label={floor === null ? "—" : String(floor)}
            total={own.length}
          >
            {own.map((room) => {
              const mine = room.id === data.current;
              return (
                <button
                  key={room.id}
                  type="button"
                  aria-pressed={mine}
                  disabled={busy}
                  onClick={() => (mine ? undefined : choose(room.id, room.number))}
                  className={`min-h-20 cursor-pointer rounded-control border-2 p-item text-left font-display text-heading font-bold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-action ${
                    mine
                      ? "border-action bg-action-tint"
                      : "border-line bg-surface hover:border-action"
                  }`}
                >
                  {room.number}
                  <span className="block font-sans text-small font-normal text-muted">
                    {mine ? "Your room" : "Free"}
                  </span>
                </button>
              );
            })}
          </Floor>
        ))}
      </div>
    </Panel>
  );
};

"use client";

import { useState } from "react";
import type { LandingCopy } from "../landingTypes";
import { MINIMUM_FEE, monthlyFee, PRICE_PER_ROOM } from "../pricing";

/** «¿Cuántas habitaciones tienes?»: mueves la barra y ves tu cuota. */
export const PriceCalculator = ({ copy }: { copy: LandingCopy["price"] }) => {
  const [rooms, setRooms] = useState(12);
  const fee = monthlyFee(rooms);
  return (
    <div className="calc">
      <output className="calc-fee" htmlFor="calc-rooms">
        {fee} € <small>{copy.month}</small>
      </output>
      <p className="calc-min">{rooms * PRICE_PER_ROOM < MINIMUM_FEE ? copy.minimum : null}</p>
      <label htmlFor="calc-rooms">
        {copy.rooms} <b>{rooms}</b>
      </label>
      <input
        id="calc-rooms"
        type="range"
        min={5}
        max={30}
        value={rooms}
        onChange={(event) => setRooms(Number(event.target.value))}
      />
    </div>
  );
};

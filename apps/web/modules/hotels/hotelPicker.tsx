"use client";

import { SelectField } from "@hostaria/design-system";

export type HotelName = { id: string; name: string; role?: string | null };

/** Which hotel is on screen, when there is more than one to choose from. */
export const HotelPicker = ({
  hotels,
  value,
  onChange,
}: {
  hotels: HotelName[];
  value: string;
  onChange: (id: string) => void;
}) => (
  <div className="w-full max-w-sm">
    <SelectField label="Hotel" value={value} onChange={(event) => onChange(event.target.value)}>
      {hotels.map((hotel) => (
        <option key={hotel.id} value={hotel.id}>
          {hotel.name}
        </option>
      ))}
    </SelectField>
  </div>
);

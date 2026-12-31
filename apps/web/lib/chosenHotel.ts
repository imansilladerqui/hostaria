/** The hotel being worked on, remembered on this browser for the menu and its screens. */
const KEY = "hotel";

export const rememberHotel = (id: string) => window.localStorage.setItem(KEY, id);

export const chosenHotel = <T extends { id: string }>(hotels: T[], wanted?: string) => {
  const id = wanted ?? window.localStorage.getItem(KEY);
  return hotels.find((each) => each.id === id) ?? hotels[0];
};

/** A hotel whose settings are yours: you manage it, or you run the platform (no role in it). */
export const managed = (hotel: { role?: string | null }) => hotel.role !== "reception";

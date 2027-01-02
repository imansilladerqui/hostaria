import { said } from "@/lib/say";
/** The guest's API: no session, only the link's token, which travels in a header. */
export type SavedTraveller = {
  id: string;
  firstName: string;
  lastName: string;
  secondLastName: string | null;
  sex: string;
  birthDate: string;
  nationality: string;
  documentType: string | null;
  documentEnding: string | null;
  hasSupport: boolean;
  address: string;
  city: string;
  postcode: string;
  country: string;
  phone: string | null;
  email: string | null;
  kinship: string | null;
};

/** How a hotel shows itself to its guests. */
export type Face = { name: string; city: string; color: string | null; logo: string | null };

export type GuestStay = {
  hotel: Face;
  code: string;
  /** What the desk scans, once the check-in is done. */
  qr: string | null;
  guest: { name: string; email: string | null };
  checkIn: string;
  checkOut: string;
  category: string;
  roomChoice: boolean;
  room: { id: string; number: string } | null;
  submitted: boolean;
  chat: boolean;
  arrivalTime: string | null;
  travellers: SavedTraveller[];
};

/** What the chat prepared, as the form would send it. */
export type Draft = {
  travellers: (Omit<SavedTraveller, "id" | "documentEnding" | "hasSupport"> & {
    documentNumber: string | null;
    documentSupport: string | null;
  })[];
  arrivalTime: string | null;
};

export type Said = { role: "user" | "assistant"; text: string };

export type Rooms = {
  current: string;
  rooms: { id: string; number: string; floor: number | null }[];
};

export const guestApi = async <T>(
  token: string,
  path: string,
  method = "GET",
  body?: unknown,
): Promise<T> => {
  const response = await fetch(`/api/checkin/${path}`, {
    method,
    headers: {
      authorization: `Checkin ${token}`,
      ...(body ? { "content-type": "application/json" } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
    cache: "no-store",
  });
  if (!response.ok) {
    const error = (await response.json().catch(() => null)) as { message?: string } | null;
    throw new Error(said(error?.message ?? "Something went wrong. Try again."));
  }
  return (response.status === 204 ? undefined : await response.json()) as T;
};

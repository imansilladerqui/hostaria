"use client";

import { Button, CopyField, Loading } from "@hostaria/design-system";
import Link from "next/link";
import { useState } from "react";
import { api } from "@/lib/api";
import { problem, success } from "@/lib/notice";
import { useData } from "@/lib/useData";
import { day } from "@/modules/hotels/desk";

type Person = {
  id: string;
  firstName: string;
  lastName: string;
  secondLastName: string | null;
  sex: "female" | "male" | "other";
  birthDate: string;
  nationality: string;
  documentType: "dni" | "passport" | "tie" | null;
  documentNumber: string | null;
  documentSupport: string | null;
  address: string;
  city: string;
  postcode: string;
  country: string;
  phone: string | null;
  email: string | null;
  kinship: string | null;
  signs: boolean;
};
type Data = {
  hotel: { name: string; city: string };
  code: string;
  room: string;
  checkIn: string;
  checkOut: string;
  travellers: Person[];
};

const SEX = { female: "Female", male: "Male", other: "Other" };
const DOCUMENT = { dni: "DNI", passport: "Passport", tie: "TIE" };

const facts = (person: Person): [string, string | null][] => [
  ["Sex", SEX[person.sex]],
  ["Date of birth", day(person.birthDate)],
  ["Nationality", person.nationality],
  ["Document", person.documentType && DOCUMENT[person.documentType]],
  ["Number", person.documentNumber],
  ["Support number", person.documentSupport],
  ["Address", `${person.address}, ${person.postcode} ${person.city}, ${person.country}`],
  ["Phone", person.phone],
  ["Email", person.email],
  ["Relationship", person.kinship],
];

/** One booking's travellers: checked against their documents, then printed and signed. */
export const Registration = ({ hotelId, bookingId }: { hotelId: string; bookingId: string }) => {
  const path = `hotels/${encodeURIComponent(hotelId)}/checkin/${encodeURIComponent(bookingId)}`;
  const { data, error } = useData<Data>(path);
  const [url, setUrl] = useState<string>();

  if (!data) return <Loading error={error} />;

  const createLink = async () => {
    try {
      setUrl((await api<{ url: string }>(`${path}/link`, "POST", { send: false })).url);
    } catch (cause) {
      problem(cause);
    }
  };

  return (
    <main className="mx-auto flex max-w-3xl flex-col gap-4 p-4 sm:p-8 print:p-0">
      <div className="flex flex-wrap items-center gap-3 print:hidden">
        <Link href="/arrivals" className="mr-auto">
          Back to online check-in
        </Link>
        <Button onClick={createLink}>Create a link to copy</Button>
        <Button
          variant="primary"
          disabled={data.travellers.length === 0}
          onClick={() => window.print()}
        >
          Print to sign
        </Button>
      </div>
      {url ? (
        <div className="print:hidden">
          <CopyField label="Check-in link" value={url} onCopy={() => success("Link copied")} />
        </div>
      ) : null}
      {data.travellers.length === 0 ? (
        <p className="text-muted">The guest has not filled in their details yet.</p>
      ) : null}
      {data.travellers.map((person) => (
        <article
          key={person.id}
          className="break-inside-avoid rounded-panel bg-surface p-5 print:break-after-page print:p-0"
        >
          <h1 className="font-display text-xl font-bold">
            {[person.firstName, person.lastName, person.secondLastName].filter(Boolean).join(" ")}
          </h1>
          <p className="text-[13px] text-muted">
            Traveller registration at {data.hotel.name}, {data.hotel.city}. Booking {data.code},
            room {data.room}, {day(data.checkIn)} to {day(data.checkOut)}.
          </p>
          <dl className="mt-4 grid gap-x-4 gap-y-2 sm:grid-cols-2 print:grid-cols-2">
            {facts(person).map(([label, value]) =>
              value ? (
                <div key={label}>
                  <dt className="text-[13px] text-muted">{label}</dt>
                  <dd className="break-words">{value}</dd>
                </div>
              ) : null,
            )}
          </dl>
          {person.signs ? (
            <p className="mt-10 border-t border-current pt-1 text-[13px] text-muted">Signature</p>
          ) : (
            <p className="mt-4 text-[13px] text-muted">Under 14: no signature needed.</p>
          )}
        </article>
      ))}
    </main>
  );
};

"use client";

import { Button, CopyField, Loading } from "@hostaria/design-system";
import Link from "next/link";
import { useState } from "react";
import { api } from "@/lib/api";
import type { Key, T } from "@/lib/i18n";
import { useT } from "@/lib/i18n";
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

const SEX = { female: "checkin.female", male: "checkin.male", other: "checkin.other" } as const;
const DOCUMENT = { dni: "DNI", passport: "checkin.passport", tie: "TIE" } as const;

const facts = (person: Person, t: T): [Key, string | null][] => [
  ["checkin.sex", t(SEX[person.sex])],
  ["checkin.dateOfBirth", day(person.birthDate)],
  ["checkin.nationality", person.nationality],
  [
    "checkin.document",
    person.documentType &&
      (person.documentType === "passport" ? t(DOCUMENT.passport) : DOCUMENT[person.documentType]),
  ],
  ["checkin.number", person.documentNumber],
  ["checkin.supportNumber", person.documentSupport],
  ["checkin.address", `${person.address}, ${person.postcode} ${person.city}, ${person.country}`],
  ["checkin.phone", person.phone],
  ["checkin.email", person.email],
  ["checkin.relationship", person.kinship],
];

/** One booking's travellers: checked against their documents, then printed and signed. */
export const Registration = ({ hotelId, bookingId }: { hotelId: string; bookingId: string }) => {
  const t = useT();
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
    <main className="mx-auto flex max-w-3xl flex-col gap-group p-group sm:p-page print:p-0">
      <div className="flex flex-wrap items-center gap-item print:hidden">
        <Link href="/arrivals" className="mr-auto">
          {t("checkin.backToOnlineCheckIn")}
        </Link>
        <Button onClick={createLink}>{t("checkin.createALinkToCopy")}</Button>
        <Button
          variant="primary"
          disabled={data.travellers.length === 0}
          onClick={() => window.print()}
        >
          {t("checkin.printToSign")}
        </Button>
      </div>
      {url ? (
        <div className="print:hidden">
          <CopyField
            label={t("checkin.checkInLink")}
            value={url}
            onCopy={() => success(t("checkin.linkCopied"))}
          />
        </div>
      ) : null}
      {data.travellers.length === 0 ? (
        <p className="text-muted">{t("checkin.theGuestHasNotFilled")}</p>
      ) : null}
      {data.travellers.map((person) => (
        <article
          key={person.id}
          className="break-inside-avoid rounded-panel bg-surface p-section print:break-after-page print:p-0"
        >
          <h1 className="font-display text-heading font-bold">
            {[person.firstName, person.lastName, person.secondLastName].filter(Boolean).join(" ")}
          </h1>
          <p className="text-small text-muted">
            {t("checkin.travellerRegistrationAt")} {data.hotel.name}, {data.hotel.city}
            {t("checkin.booking")} {data.code}
            {t("checkin.room2")} {data.room}, {day(data.checkIn)} {t("checkin.to")}{" "}
            {day(data.checkOut)}.
          </p>
          <dl className="mt-group grid gap-x-group gap-y-near sm:grid-cols-2 print:grid-cols-2">
            {facts(person, t).map(([label, value]) =>
              value ? (
                <div key={label}>
                  <dt className="text-small text-muted">{t(label)}</dt>
                  <dd className="break-words">{value}</dd>
                </div>
              ) : null,
            )}
          </dl>
          {person.signs ? (
            <p className="mt-page border-t border-current pt-tight text-small text-muted">
              {t("checkin.signature")}
            </p>
          ) : (
            <p className="mt-group text-small text-muted">
              {t("checkin.under14NoSignatureNeeded")}
            </p>
          )}
        </article>
      ))}
    </main>
  );
};

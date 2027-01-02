"use client";

import {
  Badge,
  Breadcrumbs,
  Button,
  type Column,
  ConfirmModal,
  IconButton,
  Panel,
  Table,
  TextField,
} from "@hostaria/design-system";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useState } from "react";
import { useT } from "@/lib/i18n";
import {
  type Account,
  type Charge,
  day,
  isOff,
  METHODS,
  nextDay,
  orNothing,
  type Payment,
  STATUS,
} from "@/modules/hotels/desk";
import { FieldsForm } from "@/modules/hotels/fieldsForm";
import { HotelScreen, type Screen } from "@/modules/hotels/hotelScreen";
import { money } from "@/modules/hotels/inventory";
import { PaymentFields } from "@/modules/hotels/paymentFields";

/** What a manager can take back, by where the booking is. */
const UNDO = {
  checked_in: "bookings.undoCheckIn",
  checked_out: "bookings.reopenStay",
  cancelled: "bookings.undoCancellation",
  no_show: "bookings.undoNoShow",
} as const;

type Line = { kind: "charges" | "payments"; id: string; label: string };

const AccountView = ({
  bookingId,
  data,
  busy,
  run,
  ask,
}: Screen<Account> & { bookingId: string }) => {
  const t = useT();
  const { currency, status, balance, canManage } = data;
  const [removing, setRemoving] = useState<Line>();
  const [leaving, setLeaving] = useState(false);
  const open = status !== "checked_out";
  const takesOff = open && canManage;
  // Nights still to come that the guest can give back by leaving now.
  const early =
    status === "checked_in" &&
    data.nights > 1 &&
    [data.today, data.checkOut].sort()[0] === data.today &&
    data.today !== data.checkOut;
  const [shortening, setShortening] = useState(false);
  const [missing, setMissing] = useState(false);
  const [undoing, setUndoing] = useState(false);
  const extend = () =>
    ask({
      title: t("bookings.extendStay"),
      fields: (send) => (
        <FieldsForm
          submit={t("bookings.extendStay")}
          busy={busy}
          onSubmit={({ checkOut }) =>
            send({
              path: `${base}/extend`,
              method: "POST",
              body: { checkOut },
              done: t("bookings.stayExtended"),
            })
          }
        >
          <TextField
            label={t("bookings.newCheckOut")}
            name="checkOut"
            type="date"
            min={nextDay([data.checkOut, data.today].sort()[1] as string)}
            required
          />
        </FieldsForm>
      ),
    });
  const base = `bookings/${bookingId}`;
  const amountField = (value?: number) => (
    <TextField
      label={t("bookings.amount2", { currency })}
      name="amount"
      type="number"
      inputMode="decimal"
      defaultValue={value}
      min={0.01}
      max={1000000}
      step={0.01}
      required
    />
  );

  // Paid over what is owed: the next payment is money going back.
  const refund = balance < 0;
  const paymentLabel = refund ? t("bookings.recordRefund") : t("bookings.addPayment");

  const add = (kind: Line["kind"]) =>
    ask({
      title: kind === "charges" ? t("bookings.addCharge") : paymentLabel,
      fields: (send) => (
        <FieldsForm
          submit={kind === "charges" ? t("bookings.addCharge") : paymentLabel}
          busy={busy}
          onSubmit={({ amount, reference, ...rest }) =>
            send({
              path: `${base}/${kind}`,
              method: "POST",
              body: {
                ...rest,
                ...(kind === "payments" ? { reference: orNothing(reference) } : {}),
                amount: kind === "payments" && refund ? -Number(amount) : Number(amount),
              },
              done: kind === "charges" ? t("bookings.chargeAdded") : t("bookings.accountUpdated"),
            })
          }
        >
          {kind === "charges" ? (
            <>
              <TextField
                label={t("bookings.description")}
                name="description"
                autoComplete="off"
                maxLength={120}
                required
              />
              {amountField()}
            </>
          ) : (
            <PaymentFields>{amountField(Math.abs(balance) || undefined)}</PaymentFields>
          )}
        </FieldsForm>
      ),
    });

  const remove = (kind: Line["kind"], id: string, label: string) => (
    <IconButton
      icon="remove"
      tone="danger"
      label={t("bookings.remove", { label })}
      disabled={busy}
      onClick={() => setRemoving({ kind, id, label })}
    />
  );
  const amount = <T extends { amount: number }>(): Column<T> => ({
    key: "amount",
    header: t("bookings.amount"),
    value: (row) => row.amount,
    render: (row) => money(row.amount, currency),
  });

  const charges: Column<Charge>[] = [
    { key: "description", header: t("bookings.description"), value: (row) => row.description },
    amount<Charge>(),
  ];
  const payments: Column<Payment>[] = [
    { key: "method", header: t("bookings.paidWith"), value: (row) => t(METHODS[row.method]) },
    amount<Payment>(),
    { key: "reference", header: t("bookings.ticket"), value: (row) => row.reference ?? "—" },
  ];
  if (takesOff) {
    charges.push({
      key: "actions",
      header: t("bookings.actions"),
      value: () => "",
      render: (row) => remove("charges", row.id, row.description),
    });
    payments.push({
      key: "actions",
      header: t("bookings.actions"),
      value: () => "",
      render: (row) =>
        remove(
          "payments",
          row.id,
          t("bookings.paymentOf", { amount: money(row.amount, currency) }),
        ),
    });
  }
  const addButton = (kind: Line["kind"], label: string) =>
    open ? (
      <Button variant="primary" onClick={() => add(kind)}>
        {label}
      </Button>
    ) : null;

  return (
    <>
      <Panel
        title={t("bookings.room", { guest: data.guest, room: data.room })}
        action={
          <span className="flex flex-wrap items-center gap-near">
            <Badge tone={isOff(status) ? "neutral" : "action"}>{t(STATUS[status])}</Badge>
            {canManage && status !== "confirmed" ? (
              <Button busy={busy} onClick={() => setUndoing(true)}>
                {t(UNDO[status])}
              </Button>
            ) : null}
            {status === "confirmed" && data.checkIn <= data.today ? (
              <Button busy={busy} onClick={() => setMissing(true)}>
                {t("bookings.markAsNoShow")}
              </Button>
            ) : null}
            {status === "checked_in" ? (
              <>
                {early ? (
                  <Button busy={busy} onClick={() => setShortening(true)}>
                    {t("bookings.leavingEarly")}
                  </Button>
                ) : null}
                <Button busy={busy} onClick={extend}>
                  {t("bookings.extendStay")}
                </Button>
                <Button
                  variant="primary"
                  busy={busy}
                  disabled={balance !== 0 || data.price === null}
                  onClick={() => setLeaving(true)}
                >
                  {t("bookings.checkOut")}
                </Button>
              </>
            ) : null}
          </span>
        }
      >
        <p className="text-muted">
          {day(data.checkIn)} {t("bookings.to")} {day(data.checkOut)}
        </p>
        <dl className="mt-item grid grid-cols-2 gap-group tabular-nums sm:grid-cols-4">
          {[
            [
              t("bookings.nights", { nights: data.nights, price: money(data.price, currency) }),
              data.nights * (data.price ?? 0),
            ],
            [t("bookings.total"), data.total],
            [t("bookings.paid"), data.paid],
            [
              balance === 0
                ? t("bookings.paidInFull")
                : refund
                  ? t("bookings.toGiveBack")
                  : t("bookings.toPay"),
              Math.abs(balance),
            ],
          ].map(([label, value]) => (
            <div key={label}>
              <dt className="text-small text-muted">{label}</dt>
              <dd className="font-display text-heading font-semibold">
                {money(Number(value), currency)}
              </dd>
            </div>
          ))}
        </dl>
      </Panel>
      <Panel title={t("bookings.charges")} action={addButton("charges", t("bookings.addCharge"))}>
        <Table
          caption={t("bookings.charges")}
          columns={charges}
          rows={data.charges}
          rowKey={(row) => row.id}
          empty={t("bookings.onlyTheNightsSoFar")}
        />
      </Panel>
      <Panel
        title={t("bookings.payments")}
        action={refund && !canManage ? null : addButton("payments", paymentLabel)}
      >
        {open && refund && !canManage ? (
          <p className="mb-item text-muted">{t("bookings.aManagerRecordsTheMoney")}</p>
        ) : null}
        <Table
          caption={t("bookings.payments")}
          columns={payments}
          rows={data.payments}
          rowKey={(row) => row.id}
          empty={t("bookings.nothingPaidYet")}
        />
      </Panel>
      {removing ? (
        <ConfirmModal
          title={t("bookings.remove2", { label: removing.label })}
          description={t("bookings.itIsTakenOffThe")}
          confirm={t("bookings.remove3")}
          onClose={() => setRemoving(undefined)}
          onConfirm={() => {
            setRemoving(undefined);
            run({
              path: `${base}/${removing.kind}/${removing.id}`,
              method: "DELETE",
              done: t("bookings.removedFromTheAccount"),
            });
          }}
        />
      ) : null}
      {shortening ? (
        <ConfirmModal
          title={t("bookings.leavesEarly", { guest: data.guest })}
          description={t("bookings.theStayEndsTodayOne")}
          confirm={t("bookings.endStayToday")}
          onClose={() => setShortening(false)}
          onConfirm={() => {
            setShortening(false);
            run({ path: `${base}/leave-today`, method: "POST", done: t("bookings.stayEndsToday") });
          }}
        />
      ) : null}
      {missing ? (
        <ConfirmModal
          title={t("bookings.didNotArrive", { guest: data.guest })}
          description={t("bookings.theRoomIsFreeAgain")}
          confirm={t("bookings.markAsNoShow")}
          onClose={() => setMissing(false)}
          onConfirm={() => {
            setMissing(false);
            run({ path: `${base}/no-show`, method: "POST", done: t("bookings.markedAsNoShow") });
          }}
        />
      ) : null}
      {undoing && status !== "confirmed" ? (
        <ConfirmModal
          title={`${t(UNDO[status])}?`}
          description={t("bookings.theBookingOfGoesBack", { guest: data.guest })}
          confirm={t(UNDO[status])}
          onClose={() => setUndoing(false)}
          onConfirm={() => {
            setUndoing(false);
            run({ path: `${base}/undo`, method: "POST", done: t("bookings.takenBack") });
          }}
        />
      ) : null}
      {leaving ? (
        <ConfirmModal
          title={t("bookings.checkOut2", { guest: data.guest })}
          description={t("bookings.theAccountIsClosedAnd")}
          confirm={t("bookings.checkOut")}
          onClose={() => setLeaving(false)}
          onConfirm={() => {
            setLeaving(false);
            run({ path: `${base}/check-out`, method: "POST", done: t("bookings.checkedOut") });
          }}
        />
      ) : null}
    </>
  );
};

const AccountPage = () => {
  const t = useT();
  const { hotelId, bookingId } = useParams<{ hotelId: string; bookingId: string }>();
  return (
    <HotelScreen<Account>
      source={`bookings/${encodeURIComponent(bookingId)}/account`}
      outside={{
        hotelId,
        title: t("bookings.bookings"),
        top: (account) => (
          <Breadcrumbs
            linkComponent={Link}
            items={[
              { label: t("bookings.bookings"), href: "/bookings" },
              { label: t("bookings.room", { guest: account.guest, room: account.room }) },
            ]}
          />
        ),
      }}
    >
      {(screen) => <AccountView bookingId={bookingId} {...screen} />}
    </HotelScreen>
  );
};

export default AccountPage;

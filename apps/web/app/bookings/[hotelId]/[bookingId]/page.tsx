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
  checked_in: "Undo check-in",
  checked_out: "Reopen stay",
  cancelled: "Undo cancellation",
  no_show: "Undo no-show",
} as const;

type Line = { kind: "charges" | "payments"; id: string; label: string };

const AccountView = ({
  bookingId,
  data,
  busy,
  run,
  ask,
}: Screen<Account> & { bookingId: string }) => {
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
      title: "Extend stay",
      fields: (send) => (
        <FieldsForm
          submit="Extend stay"
          busy={busy}
          onSubmit={({ checkOut }) =>
            send({
              path: `${base}/extend`,
              method: "POST",
              body: { checkOut },
              done: "Stay extended",
            })
          }
        >
          <TextField
            label="New check-out"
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
      label={`Amount (${currency})`}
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
  const paymentLabel = refund ? "Record refund" : "Add payment";

  const add = (kind: Line["kind"]) =>
    ask({
      title: kind === "charges" ? "Add charge" : paymentLabel,
      fields: (send) => (
        <FieldsForm
          submit={kind === "charges" ? "Add charge" : paymentLabel}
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
              done: kind === "charges" ? "Charge added" : "Account updated",
            })
          }
        >
          {kind === "charges" ? (
            <>
              <TextField
                label="Description"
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
      label={`Remove ${label}`}
      disabled={busy}
      onClick={() => setRemoving({ kind, id, label })}
    />
  );
  const amount = <T extends { amount: number }>(): Column<T> => ({
    key: "amount",
    header: "Amount",
    value: (row) => row.amount,
    render: (row) => money(row.amount, currency),
  });

  const charges: Column<Charge>[] = [
    { key: "description", header: "Description", value: (row) => row.description },
    amount<Charge>(),
  ];
  const payments: Column<Payment>[] = [
    { key: "method", header: "Paid with", value: (row) => METHODS[row.method] },
    amount<Payment>(),
    { key: "reference", header: "Ticket", value: (row) => row.reference ?? "—" },
  ];
  if (takesOff) {
    charges.push({
      key: "actions",
      header: "Actions",
      value: () => "",
      render: (row) => remove("charges", row.id, row.description),
    });
    payments.push({
      key: "actions",
      header: "Actions",
      value: () => "",
      render: (row) => remove("payments", row.id, `payment of ${money(row.amount, currency)}`),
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
        title={`${data.guest}, room ${data.room}`}
        action={
          <span className="flex flex-wrap items-center gap-near">
            <Badge tone={isOff(status) ? "neutral" : "action"}>{STATUS[status]}</Badge>
            {canManage && status !== "confirmed" ? (
              <Button busy={busy} onClick={() => setUndoing(true)}>
                {UNDO[status]}
              </Button>
            ) : null}
            {status === "confirmed" && data.checkIn <= data.today ? (
              <Button busy={busy} onClick={() => setMissing(true)}>
                Mark as no-show
              </Button>
            ) : null}
            {status === "checked_in" ? (
              <>
                {early ? (
                  <Button busy={busy} onClick={() => setShortening(true)}>
                    Leaving early
                  </Button>
                ) : null}
                <Button busy={busy} onClick={extend}>
                  Extend stay
                </Button>
                <Button
                  variant="primary"
                  busy={busy}
                  disabled={balance !== 0 || data.price === null}
                  onClick={() => setLeaving(true)}
                >
                  Check out
                </Button>
              </>
            ) : null}
          </span>
        }
      >
        <p className="text-muted">
          {day(data.checkIn)} to {day(data.checkOut)}
        </p>
        <dl className="mt-item grid grid-cols-2 gap-group tabular-nums sm:grid-cols-4">
          {[
            [
              `Nights (${data.nights} × ${money(data.price, currency)})`,
              data.nights * (data.price ?? 0),
            ],
            ["Total", data.total],
            ["Paid", data.paid],
            [
              balance === 0 ? "Paid in full" : refund ? "To give back" : "To pay",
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
      <Panel title="Charges" action={addButton("charges", "Add charge")}>
        <Table
          caption="Charges"
          columns={charges}
          rows={data.charges}
          rowKey={(row) => row.id}
          empty="Only the nights so far."
        />
      </Panel>
      <Panel
        title="Payments"
        action={refund && !canManage ? null : addButton("payments", paymentLabel)}
      >
        {open && refund && !canManage ? (
          <p className="mb-item text-muted">A manager records the money given back.</p>
        ) : null}
        <Table
          caption="Payments"
          columns={payments}
          rows={data.payments}
          rowKey={(row) => row.id}
          empty="Nothing paid yet."
        />
      </Panel>
      {removing ? (
        <ConfirmModal
          title={`Remove ${removing.label}?`}
          description="It is taken off the account."
          confirm="Remove"
          onClose={() => setRemoving(undefined)}
          onConfirm={() => {
            setRemoving(undefined);
            run({
              path: `${base}/${removing.kind}/${removing.id}`,
              method: "DELETE",
              done: "Removed from the account",
            });
          }}
        />
      ) : null}
      {shortening ? (
        <ConfirmModal
          title={`${data.guest} leaves early?`}
          description="The stay ends today, one night at least. The nights left are not charged and the room is free for them."
          confirm="End stay today"
          onClose={() => setShortening(false)}
          onConfirm={() => {
            setShortening(false);
            run({ path: `${base}/leave-today`, method: "POST", done: "Stay ends today" });
          }}
        />
      ) : null}
      {missing ? (
        <ConfirmModal
          title={`${data.guest} did not arrive?`}
          description="The room is free again and no night is charged. A fee can still be added to the account."
          confirm="Mark as no-show"
          onClose={() => setMissing(false)}
          onConfirm={() => {
            setMissing(false);
            run({ path: `${base}/no-show`, method: "POST", done: "Marked as no-show" });
          }}
        />
      ) : null}
      {undoing && status !== "confirmed" ? (
        <ConfirmModal
          title={`${UNDO[status]}?`}
          description={`The booking of ${data.guest} goes back one step.`}
          confirm={UNDO[status]}
          onClose={() => setUndoing(false)}
          onConfirm={() => {
            setUndoing(false);
            run({ path: `${base}/undo`, method: "POST", done: "Taken back" });
          }}
        />
      ) : null}
      {leaving ? (
        <ConfirmModal
          title={`Check out ${data.guest}?`}
          description="The account is closed and cannot be changed afterwards."
          confirm="Check out"
          onClose={() => setLeaving(false)}
          onConfirm={() => {
            setLeaving(false);
            run({ path: `${base}/check-out`, method: "POST", done: "Checked out" });
          }}
        />
      ) : null}
    </>
  );
};

const AccountPage = () => {
  const { hotelId, bookingId } = useParams<{ hotelId: string; bookingId: string }>();
  return (
    <HotelScreen<Account>
      source={`bookings/${encodeURIComponent(bookingId)}/account`}
      outside={{
        hotelId,
        title: "Bookings",
        top: (account) => (
          <Breadcrumbs
            linkComponent={Link}
            items={[
              { label: "Bookings", href: "/bookings" },
              { label: `${account.guest}, room ${account.room}` },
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

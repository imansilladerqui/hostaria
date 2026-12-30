import { describe, expect, it } from "vitest";
import { ChannelRejectedError } from "./channelClient.js";
import { ChannexClient } from "./channexClient.js";

const answering = (status: number, body: unknown) => {
  const calls: { url: string; init: RequestInit }[] = [];
  const request = (async (url: string, init: RequestInit) => {
    calls.push({ url, init });
    return new Response(JSON.stringify(body), { status });
  }) as typeof fetch;
  return {
    calls,
    client: new ChannexClient("clave-falsa", "https://channex.test/api/v1", request),
  };
};

describe("cliente de Channex", () => {
  it("manda la clave en su cabecera y los precios en euros con decimales", async () => {
    const { calls, client } = answering(200, {});
    await client.pushAri(
      "prop",
      [],
      [{ ratePlanId: "plan", from: "2027-01-01", to: "2027-01-02", amountCents: 9950, minStay: 2 }],
    );
    expect(calls).toHaveLength(1);
    expect(calls[0]?.url).toBe("https://channex.test/api/v1/restrictions");
    expect(calls[0]?.init.headers).toMatchObject({ "user-api-key": "clave-falsa" });
    expect(String(calls[0]?.init.body)).toContain('"rate":"99.50"');
  });

  it("lee las reservas pendientes", async () => {
    const { client } = answering(200, {
      data: [
        {
          id: "rev-1",
          attributes: {
            ota_name: "Booking.com",
            ota_reservation_code: "123",
            status: "new",
            inserted_at: "2027-01-01T10:00:00.000000",
            currency: "EUR",
            customer: { name: "Ana", surname: "Pérez", mail: "" },
            rooms: [
              {
                room_type_id: "tipo",
                rate_plan_id: "plan",
                checkin_date: "2027-02-01",
                checkout_date: "2027-02-03",
                occupancy: { adults: 2, children: 0 },
                amount: "180.50",
              },
            ],
          },
        },
      ],
    });
    const [revision] = await client.pendingRevisions("prop");
    expect(revision).toMatchObject({ guestName: "Ana Pérez", guestEmail: null });
    expect(revision?.rooms[0]?.amountCents).toBe(18_050);
  });

  it("un 422 no se reintenta; un 429 sí", async () => {
    await expect(answering(422, { errors: {} }).client.acknowledge("x")).rejects.toThrow(
      ChannelRejectedError,
    );
    const limited = answering(429, {}).client.acknowledge("x");
    await expect(limited).rejects.not.toThrow(ChannelRejectedError);
  });
});

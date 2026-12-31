-- A guest who checked out no longer holds the room, even on nights the booking still names.
ALTER TABLE "hotels"."bookings" DROP CONSTRAINT "bookings_no_overlap";
--> statement-breakpoint
ALTER TABLE "hotels"."bookings" ADD CONSTRAINT "bookings_no_overlap" EXCLUDE USING gist (
  "room_id" WITH =, daterange("check_in", "check_out") WITH &&
) WHERE ("status" IN ('confirmed', 'checked_in'));
--> statement-breakpoint
-- A payment below zero is a refund.
ALTER TABLE "hotels"."payments" DROP CONSTRAINT "payments_amount";
--> statement-breakpoint
ALTER TABLE "hotels"."payments" ADD CONSTRAINT "payments_amount" CHECK ("amount" <> 0);

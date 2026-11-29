import { TRPCError } from "@trpc/server";
import { desc, eq, sql } from "drizzle-orm";
import { availabilityRequests, bookings, eventPlans, payments, quotes } from "../drizzle/schema";
import { protectedProcedure, router } from "./_core/trpc";
import { getDb } from "./db";

export const accountRouter = router({
  myEvents: protectedProcedure.query(async ({ ctx }) => {
    const db = await getDb();
    if (!db) {
      throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Your events are temporarily unavailable." });
    }

    const latestRequest = db.select({ status: availabilityRequests.status })
      .from(availabilityRequests)
      .where(eq(availabilityRequests.eventPlanId, eventPlans.id))
      .orderBy(desc(availabilityRequests.createdAt), desc(availabilityRequests.id))
      .limit(1).as("latest_request");
    const latestQuote = db.select({
      status: quotes.status, validUntil: quotes.validUntil, depositPaise: quotes.depositPaise,
    }).from(quotes)
      .where(eq(quotes.eventPlanId, eventPlans.id))
      .orderBy(desc(quotes.createdAt), desc(quotes.id))
      .limit(1).as("latest_quote");
    const latestBooking = db.select({
      id: bookings.id, status: bookings.status, paymentMode: payments.mode,
    }).from(bookings)
      .innerJoin(payments, eq(payments.id, bookings.paymentId))
      .where(eq(bookings.eventPlanId, eventPlans.id))
      .orderBy(desc(bookings.createdAt), desc(bookings.id))
      .limit(1).as("latest_booking");

    return db.select({
      id: eventPlans.id, occasion: eventPlans.occasion, city: eventPlans.city,
      date: eventPlans.eventDate, time: eventPlans.eventTime, guestCount: eventPlans.guestCount,
      availability: latestRequest.status,
      quote: { status: latestQuote.status, validUntil: latestQuote.validUntil, depositPaise: latestQuote.depositPaise },
      booking: { id: latestBooking.id, status: latestBooking.status, paymentMode: latestBooking.paymentMode },
    }).from(eventPlans)
      .leftJoinLateral(latestRequest, sql`true`)
      .leftJoinLateral(latestQuote, sql`true`)
      .leftJoinLateral(latestBooking, sql`true`)
      .where(eq(eventPlans.userId, ctx.user.id))
      .orderBy(desc(eventPlans.createdAt), desc(eventPlans.id));
  }),
});

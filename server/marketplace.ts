import { TRPCError } from "@trpc/server";
import { and, desc, eq } from "drizzle-orm";
import { nanoid } from "nanoid";
import { z } from "zod";
import { artists, demoCharges as demoFees, venue } from "../shared/demo-catalogue";
import { isIsoDate } from "../shared/dates";
import { availabilityRequests, bookings, eventPlans, payments, quotes } from "../drizzle/schema";
import { getDb } from "./db";
import { withRetry } from "./_core/retry";

type Db = NonNullable<Awaited<ReturnType<typeof getDb>>>;

// Runs a transaction and retries it on serialization failures and deadlocks.
// Keep external calls out of `work`: they cannot be rolled back.
const transact = <T>(db: Db, work: (tx: Parameters<Parameters<Db["transaction"]>[0]>[0]) => Promise<T>) =>
  withRetry(() => db.transaction(work));
import { publicProcedure, router } from "./_core/trpc";

const id = z.string().trim().min(1).max(64);
const draftInput = z.object({
  occasion: z.string().trim().min(1).max(100),
  city: z.string().trim().min(1).max(80),
  eventDate: z.string().trim().refine(isIsoDate, "Event date must be a real date in YYYY-MM-DD format."),
  eventTime: z.string().trim().min(1).max(64).optional(),
  guestCount: z.number().int().min(1).max(10000),
  budgetPaise: z.number().int().min(0).max(2_147_483_647),
  style: z.string().trim().min(1).max(100),
  selectedVenueId: id,
  selectedArtistId: id,
});

function missing(entity: string): never {
  throw new TRPCError({ code: "NOT_FOUND", message: entity + " was not found. Start a new event if the demo was restarted." });
}

function conflict(message: string): never {
  throw new TRPCError({ code: "CONFLICT", message });
}

function assertOwner(plan: { userId: number | null }, userId?: number) {
  if (plan.userId !== null && plan.userId !== userId) missing("Event");
}

function feesFor(venueId: string | null, artistId: string | null) {
  const artist = artists.find(entry => entry.id === artistId);
  if (venueId !== venue.id || !artist) missing("Catalogue selection");
  const venueFeePaise = venue.price * 100;
  const artistFeePaise = artist.price * 100;
  const productionFeePaise = demoFees.productionFee * 100;
  const platformFeePaise = demoFees.platformFee * 100;
  return {
    venueFeePaise, artistFeePaise, productionFeePaise, platformFeePaise,
    taxPaise: demoFees.taxes * 100,
    depositPaise: Math.round((venueFeePaise + artistFeePaise + productionFeePaise + platformFeePaise) / 2),
  };
}

function quoteFor(venueId: string | null, artistId: string | null) {
  return {
    ...feesFor(venueId, artistId),
    quoteId: "quote_" + nanoid(16), status: "sent" as const,
    validUntil: new Date(Date.now() + 8 * 24 * 60 * 60 * 1000),
  };
}

type PaymentStatus = "succeeded" | "failed" | "cancelled";
type PaymentResult = { paymentId: string; bookingId: string | null; status: PaymentStatus; persisted: boolean };
type DemoPlan = z.infer<typeof draftInput> & {
  userId: number | null;
  request?: { requestId: string; expiresAt: Date };
  quote?: ReturnType<typeof quoteFor>;
  attempts: Map<PaymentStatus, PaymentResult>;
};

// Keep the no-database preview bounded. Its opaque IDs belong to this server process.
const demoPlans = new Map<string, DemoPlan>();
function getDemoPlan(eventPlanId: string, userId?: number) {
  const plan = demoPlans.get(eventPlanId);
  if (!plan) missing("Event");
  assertOwner(plan, userId);
  return plan;
}
function demoPlanForQuote(quoteId: string, userId?: number) {
  for (const plan of demoPlans.values()) {
    if (plan.quote?.quoteId === quoteId) {
      assertOwner(plan, userId);
      return plan;
    }
  }
  return missing("Quote");
}

type Database = NonNullable<Awaited<ReturnType<typeof getDb>>>;
type Transaction = Parameters<Parameters<Database["transaction"]>[0]>[0];
async function lockPlan(tx: Transaction, eventPlanId: string, userId?: number) {
  const [plan] = await tx.select().from(eventPlans).where(eq(eventPlans.id, eventPlanId)).limit(1).for("update");
  if (!plan) missing("Event");
  assertOwner(plan, userId);
  return plan;
}
function checkSelection(plan: { selectedVenueId: string | null; selectedArtistId: string | null }, input: { venueId: string; artistId: string }) {
  if (plan.selectedVenueId !== input.venueId || plan.selectedArtistId !== input.artistId)
    conflict("The event selections have changed. Create a new draft.");
  if (artists.find(artist => artist.id === input.artistId)?.availability === "Unavailable")
    conflict("This artist is unavailable in the demo.");
}
function verifyRequest(request: { expiresAt: Date | null; status?: string } | undefined) {
  if (!request || !request.expiresAt || request.expiresAt.getTime() <= Date.now() ||
      (request.status && !["available", "pending"].includes(request.status)))
    conflict("Request availability again before creating a quote.");
}
function verifyPayable(quote: { status: string; validUntil: Date }) {
  if (quote.status !== "sent" || quote.validUntil.getTime() <= Date.now())
    conflict("This quote is no longer payable. Request a fresh quote.");
}

export const marketplaceRouter = router({
  createDraft: publicProcedure.input(draftInput).mutation(async ({ input, ctx }) => {
    feesFor(input.selectedVenueId, input.selectedArtistId);
    const eventPlanId = "evt_" + nanoid(16);
    const userId = ctx.user?.id ?? null;
    const db = await getDb();
    if (db) {
      await db.insert(eventPlans).values({ ...input, id: eventPlanId, userId });
    } else {
      if (demoPlans.size >= 2048) demoPlans.delete(demoPlans.keys().next().value!);
      demoPlans.set(eventPlanId, { ...input, userId, attempts: new Map() });
    }
    return { eventPlanId, persisted: Boolean(db), status: "draft" as const };
  }),

  requestAvailability: publicProcedure.input(z.object({ eventPlanId: id, venueId: id, artistId: id }))
    .mutation(async ({ input, ctx }) => {
      const requestId = "req_" + nanoid(16);
      const expiresAt = new Date(Date.now() + 30 * 60 * 1000);
      const db = await getDb();
      if (!db) {
        const plan = getDemoPlan(input.eventPlanId, ctx.user?.id);
        checkSelection(plan, input);
        if (plan.quote && plan.quote.validUntil.getTime() > Date.now() || plan.attempts.has("succeeded"))
          conflict("This event already has a quote.");
        if (!plan.request || plan.request.expiresAt.getTime() <= Date.now()) plan.request = { requestId, expiresAt };
        return { requestId: plan.request.requestId, persisted: false, status: "pending" as const };
      }
      return transact(db, async tx => {
        const plan = await lockPlan(tx, input.eventPlanId, ctx.user?.id);
        checkSelection(plan, input);
        if (!["draft", "requested"].includes(plan.status)) conflict("This event is no longer accepting requests.");
        const [previous] = await tx.select().from(availabilityRequests).where(eq(availabilityRequests.eventPlanId, plan.id))
          .orderBy(desc(availabilityRequests.createdAt)).limit(1);
        if (previous?.expiresAt && previous.expiresAt > new Date() && ["pending", "available"].includes(previous.status))
          return { requestId: previous.id, persisted: true, status: "pending" as const };
        await tx.insert(availabilityRequests).values({ id: requestId, eventPlanId: plan.id, expiresAt, status: "pending" });
        await tx.update(eventPlans).set({ status: "requested" }).where(eq(eventPlans.id, plan.id));
        return { requestId, persisted: true, status: "pending" as const };
      });
    }),

  createQuote: publicProcedure.input(z.object({ eventPlanId: id })).mutation(async ({ input, ctx }) => {
    const db = await getDb();
    if (!db) {
      const plan = getDemoPlan(input.eventPlanId, ctx.user?.id);
      if (plan.attempts.has("succeeded")) conflict("This event is already confirmed.");
      if (!plan.quote || plan.quote.validUntil.getTime() <= Date.now()) {
        if (!plan.quote) verifyRequest(plan.request);
        plan.quote = quoteFor(plan.selectedVenueId, plan.selectedArtistId);
        plan.attempts.clear();
      }
      return { ...plan.quote, persisted: false };
    }
    return transact(db, async tx => {
      const plan = await lockPlan(tx, input.eventPlanId, ctx.user?.id);
      if (plan.status !== "requested" && plan.status !== "quoted") conflict("Request availability before creating a quote.");
      if (plan.status === "quoted") {
        const [previous] = await tx.select().from(quotes).where(eq(quotes.eventPlanId, plan.id)).orderBy(desc(quotes.createdAt)).limit(1);
        if (previous?.status === "sent" && previous.validUntil > new Date()) {
          const { id: quoteId, eventPlanId: _planId, createdAt: _createdAt, ...values } = previous;
          return { ...values, status: "sent" as const, quoteId, persisted: true };
        }
      } else {
        const [request] = await tx.select().from(availabilityRequests).where(eq(availabilityRequests.eventPlanId, plan.id))
          .orderBy(desc(availabilityRequests.createdAt)).limit(1);
        verifyRequest(request);
      }
      const { quoteId, ...values } = quoteFor(plan.selectedVenueId, plan.selectedArtistId);
      await tx.insert(quotes).values({ ...values, id: quoteId, eventPlanId: plan.id });
      await tx.update(eventPlans).set({ status: "quoted" }).where(eq(eventPlans.id, plan.id));
      return { ...values, quoteId, persisted: true };
    });
  }),

  recordSandboxPayment: publicProcedure.input(z.object({ quoteId: id, outcome: z.enum(["success", "failure", "cancelled"]) }))
    .mutation(async ({ input, ctx }): Promise<PaymentResult> => {
      const status = ({ success: "succeeded", failure: "failed", cancelled: "cancelled" } as const)[input.outcome];
      const db = await getDb();
      if (!db) {
        const plan = demoPlanForQuote(input.quoteId, ctx.user?.id);
        const receipt = plan.attempts.get("succeeded");
        if (receipt) return receipt;
        verifyPayable(plan.quote!);
        const previous = plan.attempts.get(status);
        if (previous) return previous;
        const result = { paymentId: "pay_" + nanoid(16), bookingId: status === "succeeded" ? "book_" + nanoid(16) : null, status, persisted: false };
        plan.attempts.set(status, result);
        return result;
      }
      const [parent] = await db.select({ eventPlanId: quotes.eventPlanId }).from(quotes).where(eq(quotes.id, input.quoteId)).limit(1);
      if (!parent) missing("Quote");
      return transact(db, async tx => {
        const plan = await lockPlan(tx, parent.eventPlanId, ctx.user?.id);
        const [quote] = await tx.select().from(quotes).where(eq(quotes.id, input.quoteId)).limit(1).for("update");
        if (!quote || quote.eventPlanId !== plan.id) missing("Quote");
        const [receipt] = await tx.select().from(bookings).where(eq(bookings.quoteId, quote.id)).limit(1);
        if (receipt?.status === "confirmed" || receipt?.status === "completed")
          return { paymentId: receipt.paymentId, bookingId: receipt.id, status: "succeeded", persisted: true };
        if (plan.status !== "quoted") conflict("This event is no longer payable.");
        verifyPayable(quote);
        const idempotencyKey = "sandbox:" + quote.id + ":" + status;
        const [previous] = await tx.select().from(payments).where(eq(payments.idempotencyKey, idempotencyKey)).limit(1);
        if (previous) return { paymentId: previous.id, bookingId: null, status, persisted: true };
        const paymentId = "pay_" + nanoid(16);
        await tx.insert(payments).values({ id: paymentId, quoteId: quote.id, amountPaise: quote.depositPaise, status, idempotencyKey });
        if (status !== "succeeded") return { paymentId, bookingId: null, status, persisted: true };
        const bookingId = "book_" + nanoid(16);
        await tx.insert(bookings).values({ id: bookingId, paymentId, eventPlanId: plan.id, quoteId: quote.id });
        await tx.update(quotes).set({ status: "accepted" }).where(eq(quotes.id, quote.id));
        await tx.update(eventPlans).set({ status: "confirmed" }).where(eq(eventPlans.id, plan.id));
        return { paymentId, bookingId, status, persisted: true };
      });
    }),

  getConfirmation: publicProcedure.input(z.object({ quoteId: id, bookingId: id })).query(async ({ input, ctx }) => {
    const db = await getDb();
    if (!db) {
      const plan = demoPlanForQuote(input.quoteId, ctx.user?.id);
      const receipt = plan.attempts.get("succeeded");
      if (!receipt || receipt.bookingId !== input.bookingId) missing("Booking");
      return { bookingId: input.bookingId, paymentId: receipt.paymentId, status: "confirmed" as const, persisted: false };
    }
    const [receipt] = await db.select({ paymentId: payments.id, userId: eventPlans.userId }).from(bookings)
      .innerJoin(eventPlans, eq(bookings.eventPlanId, eventPlans.id))
      .innerJoin(quotes, and(eq(bookings.quoteId, quotes.id), eq(quotes.eventPlanId, eventPlans.id)))
      .innerJoin(payments, and(eq(bookings.paymentId, payments.id), eq(payments.quoteId, quotes.id)))
      .where(and(eq(bookings.id, input.bookingId), eq(quotes.id, input.quoteId), eq(bookings.status, "confirmed"), eq(payments.status, "succeeded"))).limit(1);
    if (!receipt) missing("Booking");
    assertOwner(receipt, ctx.user?.id);
    return { bookingId: input.bookingId, paymentId: receipt.paymentId, status: "confirmed" as const, persisted: true };
  }),
});

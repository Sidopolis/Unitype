import { TRPCError } from "@trpc/server";
import { and, desc, eq, gt } from "drizzle-orm";
import { nanoid } from "nanoid";
import { z } from "zod";
import {
  artists,
  demoCharges as demoFees,
  venue,
} from "../shared/demo-catalogue";
import { isIsoDate } from "../shared/dates";
import {
  artistsTable,
  availabilityRequests,
  bookings,
  eventPlans,
  payments,
  quotes,
  venues,
} from "../drizzle/schema";
import { getDb } from "./db";
import { withRetry } from "./_core/retry";

type Db = NonNullable<Awaited<ReturnType<typeof getDb>>>;

// Runs a transaction and retries it on serialization failures and deadlocks.
// Keep external calls out of `work`: they cannot be rolled back.
const transact = <T>(
  db: Db,
  work: (tx: Parameters<Parameters<Db["transaction"]>[0]>[0]) => Promise<T>
) => withRetry(() => db.transaction(work));
import { adminProcedure, protectedProcedure, router } from "./_core/trpc";

function isLocalDevelopment() {
  return (
    !process.argv.includes("--production") &&
    (process.env.NODE_ENV === undefined ||
      process.env.NODE_ENV === "development" ||
      process.env.NODE_ENV === "test")
  );
}

async function getMarketplaceDb() {
  const db = await getDb();
  if (!db && !isLocalDevelopment()) {
    throw new TRPCError({
      code: "INTERNAL_SERVER_ERROR",
      message:
        "The marketplace database is required outside local development.",
    });
  }
  return db;
}

function assertLocalSandbox() {
  if (!isLocalDevelopment()) {
    throw new TRPCError({
      code: "FORBIDDEN",
      message: "Sandbox payments are available only in local development.",
    });
  }
}

const id = z.string().trim().min(1).max(64);
const draftInput = z.object({
  occasion: z.string().trim().min(1).max(100),
  city: z.string().trim().min(1).max(80),
  eventDate: z
    .string()
    .trim()
    .refine(isIsoDate, "Event date must be a real date in YYYY-MM-DD format."),
  eventTime: z.string().trim().min(1).max(64).optional(),
  guestCount: z.number().int().min(1).max(10000),
  budgetPaise: z.number().int().min(0).max(2_147_483_647),
  style: z.string().trim().min(1).max(100),
  selectedVenueId: id,
  selectedArtistId: id,
});

function missing(entity: string): never {
  throw new TRPCError({
    code: "NOT_FOUND",
    message:
      entity + " was not found. Start a new event if the demo was restarted.",
  });
}

function conflict(message: string): never {
  throw new TRPCError({ code: "CONFLICT", message });
}

function assertOwner(plan: { userId: string | null }, userId: string) {
  if (!plan.userId || plan.userId !== userId) missing("Event");
}

// The process-local preview intentionally uses demo prices. Persisted quotes below
// are built only from published catalogue rows in PostgreSQL.
function demoFeesFor(venueId: string | null, artistId: string | null) {
  const artist = artists.find(entry => entry.id === artistId);
  if (venueId !== venue.id || !artist) missing("Catalogue selection");
  const venueFeePaise = venue.price * 100;
  const artistFeePaise = artist.price * 100;
  const productionFeePaise = demoFees.productionFee * 100;
  const platformFeePaise = demoFees.platformFee * 100;
  return {
    venueFeePaise,
    artistFeePaise,
    productionFeePaise,
    platformFeePaise,
    taxPaise: demoFees.taxes * 100,
    depositPaise: Math.round(
      (venueFeePaise + artistFeePaise + productionFeePaise + platformFeePaise) /
        2
    ),
  };
}

function demoQuoteFor(venueId: string | null, artistId: string | null) {
  return {
    ...demoFeesFor(venueId, artistId),
    quoteId: "quote_" + nanoid(16),
    status: "sent" as const,
    validUntil: new Date(Date.now() + 8 * 24 * 60 * 60 * 1000),
  };
}

type PaymentStatus = "succeeded" | "failed" | "cancelled";
type PaymentResult = {
  paymentId: string;
  bookingId: string | null;
  status: PaymentStatus;
  persisted: boolean;
};
type DemoPlan = z.infer<typeof draftInput> & {
  userId: string;
  request?: { requestId: string; expiresAt: Date };
  quote?: ReturnType<typeof demoQuoteFor>;
  attempts: Map<PaymentStatus, PaymentResult>;
};

// Keep the no-database preview bounded. Its opaque IDs belong to this server process.
const demoPlans = new Map<string, DemoPlan>();
function getDemoPlan(eventPlanId: string, userId: string) {
  const plan = demoPlans.get(eventPlanId);
  if (!plan) missing("Event");
  assertOwner(plan, userId);
  return plan;
}
function demoPlanForQuote(quoteId: string, userId: string) {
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
async function lockPlan(tx: Transaction, eventPlanId: string, userId: string) {
  const [plan] = await tx
    .select()
    .from(eventPlans)
    .where(eq(eventPlans.id, eventPlanId))
    .limit(1)
    .for("update");
  if (!plan) missing("Event");
  assertOwner(plan, userId);
  return plan;
}
function checkSelection(
  plan: { selectedVenueId: string | null; selectedArtistId: string | null },
  input: { venueId: string; artistId: string }
) {
  if (
    plan.selectedVenueId !== input.venueId ||
    plan.selectedArtistId !== input.artistId
  )
    conflict("The event selections have changed. Create a new draft.");
}
function checkDemoAvailability(artistId: string) {
  if (
    artists.find(artist => artist.id === artistId)?.availability ===
    "Unavailable"
  )
    conflict("This artist is unavailable in the demo.");
}
export function verifyAvailabilityRequest(
  request: { expiresAt: Date | null; status?: string } | undefined,
  requireAvailable = false
) {
  if (
    !request ||
    !request.expiresAt ||
    request.expiresAt.getTime() <= Date.now() ||
    (requireAvailable
      ? request.status !== "available"
      : request.status && !["available", "pending"].includes(request.status))
  )
    conflict("Request availability again before creating a quote.");
}

export function effectiveAvailabilityStatus(
  status: string,
  expiresAt: Date | null,
  now = Date.now()
) {
  if (
    expiresAt &&
    expiresAt.getTime() <= now &&
    (status === "pending" || status === "available")
  )
    return "expired" as const;
  return status;
}

export function quoteFromCataloguePrices(
  venueFeePaise: number,
  artistFeePaise: number
) {
  const total = venueFeePaise + artistFeePaise;
  if (
    !Number.isSafeInteger(total) ||
    venueFeePaise < 0 ||
    artistFeePaise < 0 ||
    total > 2_147_483_647
  )
    throw new TRPCError({
      code: "INTERNAL_SERVER_ERROR",
      message: "Catalogue prices cannot be quoted safely.",
    });
  return {
    venueFeePaise,
    artistFeePaise,
    // These amounts are zero until the product defines real, disclosed charges.
    productionFeePaise: 0,
    platformFeePaise: 0,
    taxPaise: 0,
    depositPaise: Math.ceil(total / 2),
    quoteId: "quote_" + nanoid(16),
    status: "sent" as const,
    validUntil: new Date(Date.now() + 8 * 24 * 60 * 60 * 1000),
  };
}

async function assertPublishedSelection(
  db: Pick<Db, "select">,
  venueId: string,
  artistId: string
) {
  const [[publishedVenue], [publishedArtist]] = await Promise.all([
    db
      .select({ id: venues.id })
      .from(venues)
      .where(and(eq(venues.id, venueId), eq(venues.status, "published")))
      .limit(1),
    db
      .select({ id: artistsTable.id })
      .from(artistsTable)
      .where(
        and(eq(artistsTable.id, artistId), eq(artistsTable.status, "published"))
      )
      .limit(1),
  ]);
  if (!publishedVenue || !publishedArtist)
    missing("Published catalogue selection");
}
function verifyPayable(quote: { status: string; validUntil: Date }) {
  if (quote.status !== "sent" || quote.validUntil.getTime() <= Date.now())
    conflict("This quote is no longer payable. Request a fresh quote.");
}

export const marketplaceRouter = router({
  createDraft: protectedProcedure
    .input(draftInput)
    .mutation(async ({ input, ctx }) => {
      const eventPlanId = "evt_" + nanoid(16);
      const userId = ctx.user.id;
      const db = await getMarketplaceDb();
      if (db) {
        await assertPublishedSelection(
          db,
          input.selectedVenueId,
          input.selectedArtistId
        );
        await db
          .insert(eventPlans)
          .values({ ...input, id: eventPlanId, userId });
      } else {
        demoFeesFor(input.selectedVenueId, input.selectedArtistId);
        if (demoPlans.size >= 2048)
          demoPlans.delete(demoPlans.keys().next().value!);
        demoPlans.set(eventPlanId, { ...input, userId, attempts: new Map() });
      }
      return { eventPlanId, persisted: Boolean(db), status: "draft" as const };
    }),

  getAvailability: protectedProcedure
    .input(z.object({ eventPlanId: id }))
    .query(async ({ input, ctx }) => {
      const db = await getMarketplaceDb();
      if (!db) {
        const plan = getDemoPlan(input.eventPlanId, ctx.user.id);
        if (!plan.request) return null;
        return {
          requestId: plan.request.requestId,
          status: effectiveAvailabilityStatus(
            "pending",
            plan.request.expiresAt
          ),
          expiresAt: plan.request.expiresAt,
          persisted: false as const,
        };
      }

      const [plan] = await db
        .select({ id: eventPlans.id, userId: eventPlans.userId })
        .from(eventPlans)
        .where(eq(eventPlans.id, input.eventPlanId))
        .limit(1);
      if (!plan) missing("Event");
      assertOwner(plan, ctx.user.id);

      const [request] = await db
        .select({
          requestId: availabilityRequests.id,
          status: availabilityRequests.status,
          expiresAt: availabilityRequests.expiresAt,
        })
        .from(availabilityRequests)
        .where(eq(availabilityRequests.eventPlanId, plan.id))
        .orderBy(desc(availabilityRequests.createdAt))
        .limit(1);
      if (!request) return null;
      return {
        ...request,
        status: effectiveAvailabilityStatus(request.status, request.expiresAt),
        persisted: true as const,
      };
    }),

  requestAvailability: protectedProcedure
    .input(z.object({ eventPlanId: id, venueId: id, artistId: id }))
    .mutation(async ({ input, ctx }) => {
      const requestId = "req_" + nanoid(16);
      const expiresAt = new Date(Date.now() + 30 * 60 * 1000);
      const db = await getMarketplaceDb();
      if (!db) {
        const plan = getDemoPlan(input.eventPlanId, ctx.user.id);
        checkSelection(plan, input);
        checkDemoAvailability(input.artistId);
        if (
          (plan.quote && plan.quote.validUntil.getTime() > Date.now()) ||
          plan.attempts.has("succeeded")
        )
          conflict("This event already has a quote.");
        if (!plan.request || plan.request.expiresAt.getTime() <= Date.now())
          plan.request = { requestId, expiresAt };
        return {
          requestId: plan.request.requestId,
          persisted: false,
          status: "pending" as const,
        };
      }
      return transact(db, async tx => {
        const plan = await lockPlan(tx, input.eventPlanId, ctx.user?.id);
        checkSelection(plan, input);
        await assertPublishedSelection(tx, input.venueId, input.artistId);
        if (!["draft", "requested"].includes(plan.status))
          conflict("This event is no longer accepting requests.");
        const [previous] = await tx
          .select()
          .from(availabilityRequests)
          .where(eq(availabilityRequests.eventPlanId, plan.id))
          .orderBy(desc(availabilityRequests.createdAt))
          .limit(1);
        if (
          previous?.expiresAt &&
          previous.expiresAt > new Date() &&
          ["pending", "available"].includes(previous.status)
        )
          return {
            requestId: previous.id,
            persisted: true,
            status: previous.status as "pending" | "available",
          };
        await tx.insert(availabilityRequests).values({
          id: requestId,
          eventPlanId: plan.id,
          expiresAt,
          status: "pending",
        });
        await tx
          .update(eventPlans)
          .set({ status: "requested" })
          .where(eq(eventPlans.id, plan.id));
        return { requestId, persisted: true, status: "pending" as const };
      });
    }),

  createQuote: protectedProcedure
    .input(z.object({ eventPlanId: id }))
    .mutation(async ({ input, ctx }) => {
      const db = await getMarketplaceDb();
      if (!db) {
        const plan = getDemoPlan(input.eventPlanId, ctx.user.id);
        if (plan.attempts.has("succeeded"))
          conflict("This event is already confirmed.");
        if (!plan.quote || plan.quote.validUntil.getTime() <= Date.now()) {
          if (!plan.quote) verifyAvailabilityRequest(plan.request);
          plan.quote = demoQuoteFor(
            plan.selectedVenueId,
            plan.selectedArtistId
          );
          plan.attempts.clear();
        }
        return { ...plan.quote, persisted: false };
      }
      return transact(db, async tx => {
        const plan = await lockPlan(tx, input.eventPlanId, ctx.user?.id);
        if (plan.status !== "requested" && plan.status !== "quoted")
          conflict("Request availability before creating a quote.");
        if (plan.status === "quoted") {
          const [previous] = await tx
            .select()
            .from(quotes)
            .where(eq(quotes.eventPlanId, plan.id))
            .orderBy(desc(quotes.createdAt))
            .limit(1);
          if (previous?.status === "sent" && previous.validUntil > new Date()) {
            const {
              id: quoteId,
              eventPlanId: _planId,
              createdAt: _createdAt,
              ...values
            } = previous;
            return {
              ...values,
              status: "sent" as const,
              quoteId,
              persisted: true,
            };
          }
        }
        const [request] = await tx
          .select()
          .from(availabilityRequests)
          .where(eq(availabilityRequests.eventPlanId, plan.id))
          .orderBy(desc(availabilityRequests.createdAt))
          .limit(1);
        verifyAvailabilityRequest(request, true);
        if (!plan.selectedVenueId || !plan.selectedArtistId)
          missing("Published catalogue selection");
        const [[selectedVenue], [selectedArtist]] = await Promise.all([
          tx
            .select({ id: venues.id, pricePaise: venues.pricePaise })
            .from(venues)
            .where(
              and(
                eq(venues.id, plan.selectedVenueId),
                eq(venues.status, "published")
              )
            )
            .limit(1),
          tx
            .select({
              id: artistsTable.id,
              pricePaise: artistsTable.pricePaise,
            })
            .from(artistsTable)
            .where(
              and(
                eq(artistsTable.id, plan.selectedArtistId),
                eq(artistsTable.status, "published")
              )
            )
            .limit(1),
        ]);
        if (!selectedVenue || !selectedArtist)
          missing("Published catalogue selection");
        const { quoteId, ...values } = quoteFromCataloguePrices(
          selectedVenue.pricePaise,
          selectedArtist.pricePaise
        );
        await tx
          .insert(quotes)
          .values({ ...values, id: quoteId, eventPlanId: plan.id });
        await tx
          .update(eventPlans)
          .set({ status: "quoted" })
          .where(eq(eventPlans.id, plan.id));
        return { ...values, quoteId, persisted: true };
      });
    }),

  adminListAvailabilityRequests: adminProcedure.query(async () => {
    const db = await getMarketplaceDb();
    if (!db)
      throw new TRPCError({
        code: "INTERNAL_SERVER_ERROR",
        message: "Availability requests require the database.",
      });
    return db
      .select({
        requestId: availabilityRequests.id,
        status: availabilityRequests.status,
        expiresAt: availabilityRequests.expiresAt,
        createdAt: availabilityRequests.createdAt,
        eventPlanId: eventPlans.id,
        occasion: eventPlans.occasion,
        city: eventPlans.city,
        eventDate: eventPlans.eventDate,
        eventTime: eventPlans.eventTime,
        guestCount: eventPlans.guestCount,
        budgetPaise: eventPlans.budgetPaise,
        style: eventPlans.style,
        venueId: venues.id,
        venueName: venues.name,
        artistId: artistsTable.id,
        artistName: artistsTable.name,
      })
      .from(availabilityRequests)
      .innerJoin(
        eventPlans,
        eq(availabilityRequests.eventPlanId, eventPlans.id)
      )
      .leftJoin(venues, eq(eventPlans.selectedVenueId, venues.id))
      .leftJoin(artistsTable, eq(eventPlans.selectedArtistId, artistsTable.id))
      .where(
        and(
          eq(availabilityRequests.status, "pending"),
          gt(availabilityRequests.expiresAt, new Date())
        )
      )
      .orderBy(desc(availabilityRequests.createdAt));
  }),

  setAvailability: adminProcedure
    .input(
      z.object({ requestId: id, status: z.enum(["available", "unavailable"]) })
    )
    .mutation(async ({ input }) => {
      const db = await getMarketplaceDb();
      if (!db)
        throw new TRPCError({
          code: "INTERNAL_SERVER_ERROR",
          message: "Availability updates require the database.",
        });
      return transact(db, async tx => {
        const [request] = await tx
          .select()
          .from(availabilityRequests)
          .where(eq(availabilityRequests.id, input.requestId))
          .limit(1)
          .for("update");
        if (!request) missing("Availability request");
        if (request.status !== "pending")
          conflict("Only pending requests can be reviewed.");
        if (!request.expiresAt || request.expiresAt <= new Date())
          conflict("This availability request has expired.");
        const [updated] = await tx
          .update(availabilityRequests)
          .set({ status: input.status })
          .where(eq(availabilityRequests.id, request.id))
          .returning();
        return updated;
      });
    }),

  recordSandboxPayment: protectedProcedure
    .input(
      z.object({
        quoteId: id,
        outcome: z.enum(["success", "failure", "cancelled"]),
      })
    )
    .mutation(async ({ input, ctx }): Promise<PaymentResult> => {
      assertLocalSandbox();
      const status = (
        {
          success: "succeeded",
          failure: "failed",
          cancelled: "cancelled",
        } as const
      )[input.outcome];
      const db = await getMarketplaceDb();
      if (!db) {
        const plan = demoPlanForQuote(input.quoteId, ctx.user.id);
        const receipt = plan.attempts.get("succeeded");
        if (receipt) return receipt;
        verifyPayable(plan.quote!);
        const previous = plan.attempts.get(status);
        if (previous) return previous;
        const result = {
          paymentId: "pay_" + nanoid(16),
          bookingId: status === "succeeded" ? "book_" + nanoid(16) : null,
          status,
          persisted: false,
        };
        plan.attempts.set(status, result);
        return result;
      }
      const [parent] = await db
        .select({ eventPlanId: quotes.eventPlanId })
        .from(quotes)
        .where(eq(quotes.id, input.quoteId))
        .limit(1);
      if (!parent) missing("Quote");
      return transact(db, async tx => {
        const plan = await lockPlan(tx, parent.eventPlanId, ctx.user?.id);
        const [quote] = await tx
          .select()
          .from(quotes)
          .where(eq(quotes.id, input.quoteId))
          .limit(1)
          .for("update");
        if (!quote || quote.eventPlanId !== plan.id) missing("Quote");
        const [receipt] = await tx
          .select()
          .from(bookings)
          .where(eq(bookings.quoteId, quote.id))
          .limit(1);
        if (receipt?.status === "confirmed" || receipt?.status === "completed")
          return {
            paymentId: receipt.paymentId,
            bookingId: receipt.id,
            status: "succeeded",
            persisted: true,
          };
        if (plan.status !== "quoted")
          conflict("This event is no longer payable.");
        verifyPayable(quote);
        const idempotencyKey = "sandbox:" + quote.id + ":" + status;
        const [previous] = await tx
          .select()
          .from(payments)
          .where(eq(payments.idempotencyKey, idempotencyKey))
          .limit(1);
        if (previous)
          return {
            paymentId: previous.id,
            bookingId: null,
            status,
            persisted: true,
          };
        const paymentId = "pay_" + nanoid(16);
        await tx.insert(payments).values({
          id: paymentId,
          quoteId: quote.id,
          amountPaise: quote.depositPaise,
          status,
          idempotencyKey,
        });
        if (status !== "succeeded")
          return { paymentId, bookingId: null, status, persisted: true };
        const bookingId = "book_" + nanoid(16);
        await tx.insert(bookings).values({
          id: bookingId,
          paymentId,
          eventPlanId: plan.id,
          quoteId: quote.id,
        });
        await tx
          .update(quotes)
          .set({ status: "accepted" })
          .where(eq(quotes.id, quote.id));
        await tx
          .update(eventPlans)
          .set({ status: "confirmed" })
          .where(eq(eventPlans.id, plan.id));
        return { paymentId, bookingId, status, persisted: true };
      });
    }),

  getConfirmation: protectedProcedure
    .input(z.object({ quoteId: id, bookingId: id }))
    .query(async ({ input, ctx }) => {
      const db = await getMarketplaceDb();
      if (!db) {
        const plan = demoPlanForQuote(input.quoteId, ctx.user.id);
        const receipt = plan.attempts.get("succeeded");
        if (!receipt || receipt.bookingId !== input.bookingId)
          missing("Booking");
        return {
          bookingId: input.bookingId,
          paymentId: receipt.paymentId,
          status: "confirmed" as const,
          persisted: false,
        };
      }
      const [receipt] = await db
        .select({ paymentId: payments.id, userId: eventPlans.userId })
        .from(bookings)
        .innerJoin(eventPlans, eq(bookings.eventPlanId, eventPlans.id))
        .innerJoin(
          quotes,
          and(
            eq(bookings.quoteId, quotes.id),
            eq(quotes.eventPlanId, eventPlans.id)
          )
        )
        .innerJoin(
          payments,
          and(
            eq(bookings.paymentId, payments.id),
            eq(payments.quoteId, quotes.id)
          )
        )
        .where(
          and(
            eq(bookings.id, input.bookingId),
            eq(quotes.id, input.quoteId),
            eq(bookings.status, "confirmed"),
            eq(payments.status, "succeeded")
          )
        )
        .limit(1);
      if (!receipt) missing("Booking");
      assertOwner(receipt, ctx.user?.id);
      return {
        bookingId: input.bookingId,
        paymentId: receipt.paymentId,
        status: "confirmed" as const,
        persisted: true,
      };
    }),
});

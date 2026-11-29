import { afterEach, describe, expect, it, vi } from "vitest";
import type { TrpcContext } from "./_core/context";
import {
  marketplaceRouter,
  effectiveAvailabilityStatus,
  quoteFromCataloguePrices,
  verifyAvailabilityRequest,
} from "./marketplace";

vi.mock("./db", () => ({ getDb: async () => null }));

const guest = marketplaceRouter.createCaller({ user: null } as TrpcContext);
const owner = marketplaceRouter.createCaller({
  user: { id: "user-7" },
} as TrpcContext);
const stranger = marketplaceRouter.createCaller({
  user: { id: "user-8" },
} as TrpcContext);
const nonAdmin = marketplaceRouter.createCaller({
  user: { id: "user-7", role: "user" },
} as TrpcContext);
const event = {
  occasion: "Birthday",
  city: "Jaipur",
  eventDate: "2026-11-22",
  eventTime: "18:30–21:30",
  guestCount: 25,
  budgetPaise: 4500000,
  style: "Acoustic",
  selectedVenueId: "amber-courtyard",
  selectedArtistId: "the-pink-room",
};

async function quoteEvent() {
  const { eventPlanId } = await owner.createDraft(event);
  const request = {
    eventPlanId,
    venueId: event.selectedVenueId,
    artistId: event.selectedArtistId,
  };
  const first = await owner.requestAvailability(request);
  expect(await owner.requestAvailability(request)).toEqual(first);
  return owner.createQuote({ eventPlanId });
}

afterEach(() => vi.useRealTimers());

async function withNodeEnv<T>(value: string, action: () => Promise<T>) {
  const previous = process.env.NODE_ENV;
  process.env.NODE_ENV = value;
  try {
    return await action();
  } finally {
    if (previous === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = previous;
  }
}

describe("marketplace sandbox journey", () => {
  it("returns the owner's latest availability state and hides it from other users", async () => {
    vi.useFakeTimers();
    const { eventPlanId } = await owner.createDraft(event);
    await expect(owner.getAvailability({ eventPlanId })).resolves.toBeNull();
    await expect(guest.getAvailability({ eventPlanId })).rejects.toMatchObject({
      code: "UNAUTHORIZED",
    });
    await expect(
      stranger.getAvailability({ eventPlanId })
    ).rejects.toMatchObject({
      code: "NOT_FOUND",
    });

    const request = await owner.requestAvailability({
      eventPlanId,
      venueId: event.selectedVenueId,
      artistId: event.selectedArtistId,
    });
    const pending = await owner.getAvailability({ eventPlanId });
    expect(pending).toMatchObject({
      requestId: request.requestId,
      status: "pending",
      persisted: false,
    });
    vi.setSystemTime(pending!.expiresAt!.getTime() + 1);
    await expect(owner.getAvailability({ eventPlanId })).resolves.toMatchObject(
      {
        requestId: request.requestId,
        status: "expired",
        persisted: false,
      }
    );
  });

  it("preserves unavailable and exposes expired availability states", () => {
    const expiredAt = new Date(Date.now() - 1);
    expect(effectiveAvailabilityStatus("unavailable", expiredAt)).toBe(
      "unavailable"
    );
    expect(effectiveAvailabilityStatus("available", expiredAt)).toBe("expired");
  });

  it("requires an admin to review or resolve availability requests", async () => {
    await expect(
      nonAdmin.adminListAvailabilityRequests()
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(
      nonAdmin.setAvailability({ requestId: "req-1", status: "available" })
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
  });

  it("only quotes approved requests and uses catalogue prices without invented charges", () => {
    const expiresAt = new Date(Date.now() + 60_000);
    expect(() =>
      verifyAvailabilityRequest({ status: "pending", expiresAt }, true)
    ).toThrowError();
    expect(() =>
      verifyAvailabilityRequest({ status: "unavailable", expiresAt }, true)
    ).toThrowError();
    expect(() =>
      verifyAvailabilityRequest({ status: "available", expiresAt }, true)
    ).not.toThrow();
    const quote = quoteFromCataloguePrices(12_500_00, 16_500_00);
    expect(quote).toMatchObject({
      venueFeePaise: 12_500_00,
      artistFeePaise: 16_500_00,
      productionFeePaise: 0,
      platformFeePaise: 0,
      taxPaise: 0,
      depositPaise: 14_500_00,
    });
  });

  it("checks plan ownership, selections and availability before quoting", async () => {
    await expect(guest.createDraft(event)).rejects.toMatchObject({
      code: "UNAUTHORIZED",
    });
    const { eventPlanId } = await owner.createDraft(event);
    const request = {
      eventPlanId,
      venueId: event.selectedVenueId,
      artistId: event.selectedArtistId,
    };
    await expect(guest.requestAvailability(request)).rejects.toMatchObject({
      code: "UNAUTHORIZED",
    });
    await expect(stranger.requestAvailability(request)).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
    await expect(
      owner.requestAvailability({ ...request, artistId: "aarav-mehta" })
    ).rejects.toMatchObject({ code: "CONFLICT" });
    await expect(owner.createQuote({ eventPlanId })).rejects.toMatchObject({
      code: "CONFLICT",
    });
    await expect(stranger.createQuote({ eventPlanId })).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
  });

  it("uses the selected artist's fees and requires a matching successful receipt", async () => {
    const quote = await quoteEvent();
    expect(quote.artistFeePaise).toBe(1650000);
    expect(quote.depositPaise).toBe(1863500);
    await expect(
      guest.recordSandboxPayment({ quoteId: quote.quoteId, outcome: "success" })
    ).rejects.toMatchObject({ code: "UNAUTHORIZED" });
    await expect(
      stranger.recordSandboxPayment({
        quoteId: quote.quoteId,
        outcome: "success",
      })
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(
      owner.getConfirmation({ quoteId: quote.quoteId, bookingId: "missing" })
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
    for (const outcome of ["failure", "cancelled"] as const) {
      const result = await owner.recordSandboxPayment({
        quoteId: quote.quoteId,
        outcome,
      });
      expect(result.bookingId).toBeNull();
      expect(
        await owner.recordSandboxPayment({ quoteId: quote.quoteId, outcome })
      ).toEqual(result);
    }
    const pay = () =>
      owner.recordSandboxPayment({
        quoteId: quote.quoteId,
        outcome: "success",
      });
    const [a, b] = await Promise.all([pay(), pay()]);
    expect(b).toEqual(a);
    expect(a.bookingId).toBeTruthy();
    await expect(
      stranger.getConfirmation({
        quoteId: quote.quoteId,
        bookingId: a.bookingId!,
      })
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(
      guest.getConfirmation({ quoteId: quote.quoteId, bookingId: a.bookingId! })
    ).rejects.toMatchObject({ code: "UNAUTHORIZED" });
    expect(
      await owner.getConfirmation({
        quoteId: quote.quoteId,
        bookingId: a.bookingId!,
      })
    ).toMatchObject({
      paymentId: a.paymentId,
      persisted: false,
      status: "confirmed",
    });
  });

  it("rejects expired quotes and never issues a receipt for unknown quotes", async () => {
    vi.useFakeTimers();
    const quote = await quoteEvent();
    vi.setSystemTime(quote.validUntil.getTime() + 1);
    await expect(
      owner.recordSandboxPayment({ quoteId: quote.quoteId, outcome: "success" })
    ).rejects.toMatchObject({ code: "CONFLICT" });
    await expect(
      owner.recordSandboxPayment({ quoteId: "missing", outcome: "success" })
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
  });

  it("fails closed when the database is missing outside local development", async () => {
    await withNodeEnv("production", async () => {
      await expect(owner.createDraft(event)).rejects.toMatchObject({
        code: "INTERNAL_SERVER_ERROR",
      });
    });
  });

  it("does not allow sandbox payments in production", async () => {
    const quote = await quoteEvent();
    await withNodeEnv("production", async () => {
      await expect(
        owner.recordSandboxPayment({
          quoteId: quote.quoteId,
          outcome: "success",
        })
      ).rejects.toMatchObject({ code: "FORBIDDEN" });
    });
  });
});

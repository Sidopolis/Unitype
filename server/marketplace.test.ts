import { afterEach, describe, expect, it, vi } from "vitest";
import type { TrpcContext } from "./_core/context";
import { marketplaceRouter } from "./marketplace";

vi.mock("./db", () => ({ getDb: async () => null }));

const guest = marketplaceRouter.createCaller({ user: null } as TrpcContext);
const event = {
  occasion: "Birthday", city: "Jaipur", eventDate: "2026-11-22", eventTime: "18:30–21:30",
  guestCount: 25, budgetPaise: 4500000, style: "Acoustic",
  selectedVenueId: "amber-courtyard", selectedArtistId: "the-pink-room",
};

async function quoteEvent() {
  const { eventPlanId } = await guest.createDraft(event);
  const request = { eventPlanId, venueId: event.selectedVenueId, artistId: event.selectedArtistId };
  const first = await guest.requestAvailability(request);
  expect(await guest.requestAvailability(request)).toEqual(first);
  return guest.createQuote({ eventPlanId });
}

afterEach(() => vi.useRealTimers());

describe("marketplace sandbox journey", () => {
  it("checks plan ownership, selections and availability before quoting", async () => {
    const owner = marketplaceRouter.createCaller({ user: { id: "user-7" } } as TrpcContext);
    const { eventPlanId } = await owner.createDraft(event);
    const request = { eventPlanId, venueId: event.selectedVenueId, artistId: event.selectedArtistId };
    await expect(guest.requestAvailability(request)).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(owner.requestAvailability({ ...request, artistId: "aarav-mehta" })).rejects.toMatchObject({ code: "CONFLICT" });
    await expect(owner.createQuote({ eventPlanId })).rejects.toMatchObject({ code: "CONFLICT" });
    await expect(guest.createQuote({ eventPlanId: "missing" })).rejects.toMatchObject({ code: "NOT_FOUND" });
  });

  it("uses the selected artist's fees and requires a matching successful receipt", async () => {
    const quote = await quoteEvent();
    expect(quote.artistFeePaise).toBe(1650000);
    expect(quote.depositPaise).toBe(1863500);
    await expect(guest.getConfirmation({ quoteId: quote.quoteId, bookingId: "missing" })).rejects.toMatchObject({ code: "NOT_FOUND" });
    for (const outcome of ["failure", "cancelled"] as const) {
      const result = await guest.recordSandboxPayment({ quoteId: quote.quoteId, outcome });
      expect(result.bookingId).toBeNull();
      expect(await guest.recordSandboxPayment({ quoteId: quote.quoteId, outcome })).toEqual(result);
    }
    const pay = () => guest.recordSandboxPayment({ quoteId: quote.quoteId, outcome: "success" });
    const [a, b] = await Promise.all([pay(), pay()]);
    expect(b).toEqual(a);
    expect(a.bookingId).toBeTruthy();
    expect(await guest.getConfirmation({ quoteId: quote.quoteId, bookingId: a.bookingId! })).toMatchObject({ paymentId: a.paymentId, persisted: false, status: "confirmed" });
  });

  it("rejects expired quotes and never issues a receipt for unknown quotes", async () => {
    vi.useFakeTimers();
    const quote = await quoteEvent();
    vi.setSystemTime(quote.validUntil.getTime() + 1);
    await expect(guest.recordSandboxPayment({ quoteId: quote.quoteId, outcome: "success" })).rejects.toMatchObject({ code: "CONFLICT" });
    await expect(guest.recordSandboxPayment({ quoteId: "missing", outcome: "success" })).rejects.toMatchObject({ code: "NOT_FOUND" });
  });
});


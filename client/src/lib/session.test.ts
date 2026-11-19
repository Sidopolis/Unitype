import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  accessibleBookingStage, bookingIdentity, defaultBrief, emptyBooking, readBooking, sessionKeys,
  writeBooking, writeBriefSession, writeIdSession, type BookingProgress,
} from "./session";

const identity = bookingIdentity(defaultBrief, "amber-courtyard", "the-pink-room");
const confirmed: BookingProgress = {
  eventPlanId: "plan", available: true, accepted: true, bookingId: "booking",
  quote: { quoteId: "quote", validUntil: "2026-11-28T00:00:00Z", venueFeePaise: 100,
    artistFeePaise: 100, productionFeePaise: 0, platformFeePaise: 0, taxPaise: 0, depositPaise: 100 },
};

describe("booking progress", () => {
  beforeEach(() => {
    const values = new Map<string, string>();
    vi.stubGlobal("sessionStorage", {
      getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, value: string) => values.set(key, value),
      removeItem: (key: string) => values.delete(key),
    });
  });
  afterEach(() => vi.unstubAllGlobals());

  it("requires availability, a reviewed quote and a successful receipt for later routes", () => {
    expect(accessibleBookingStage("confirmation", emptyBooking())).toBe("availability");
    expect(accessibleBookingStage("payment", { ...confirmed, accepted: false, bookingId: null })).toBe("quote");
    expect(accessibleBookingStage("confirmation", { ...confirmed, bookingId: null })).toBe("payment");
    expect(accessibleBookingStage("confirmation", confirmed)).toBe("confirmation");
  });

  it("restores the same booking after refresh and invalidates it when the event changes", () => {
    writeBriefSession(defaultBrief);
    writeBooking(identity, confirmed);
    writeBriefSession({ ...defaultBrief });
    expect(readBooking(identity)).toEqual(confirmed);
    writeBriefSession({ ...defaultBrief, time: "17:00–20:00" });
    expect(readBooking(identity)).toEqual(emptyBooking());
  });

  it("invalidates pricing and availability even when an artist selection is changed back", () => {
    writeIdSession(sessionKeys.artist, "the-pink-room");
    writeBooking(identity, confirmed);
    writeIdSession(sessionKeys.artist, "aarav-mehta");
    writeIdSession(sessionKeys.artist, "the-pink-room");
    expect(readBooking(identity)).toEqual(emptyBooking());
  });
});

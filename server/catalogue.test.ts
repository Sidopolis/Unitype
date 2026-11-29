import { describe, expect, it, vi } from "vitest";
import { venues } from "../drizzle/schema";
import type { TrpcContext } from "./_core/context";
import { createCatalogueRouter } from "./catalogue";

type Row = Record<string, unknown>;

function fakeDatabase(seed: { venues?: Row[]; artists?: Row[] } = {}) {
  const state = {
    venues: (seed.venues ?? []).map((row) => ({ ...row })),
    artists: (seed.artists ?? []).map((row) => ({ ...row })),
    whereCalls: 0,
  };
  const recordsFor = (table: unknown) => table === venues ? state.venues : state.artists;
  const project = (row: Row, selection?: Record<string, unknown>) => selection
    ? Object.fromEntries(Object.keys(selection).map((key) => [key, row[key]]))
    : { ...row };

  const db = {
    select: vi.fn((selection?: Record<string, unknown>) => ({
      from: vi.fn((table: unknown) => {
        const records = recordsFor(table);
        return {
          where: vi.fn((condition: { queryChunks?: Array<{ name?: string; value?: unknown }> }) => {
            state.whereCalls += 1;
            const chunks = condition.queryChunks ?? [];
            const field = chunks.find((chunk) => typeof chunk.name === "string")?.name;
            const expected = chunks.find((chunk) => typeof chunk.value === "string")?.value;
            const filtered = field === "id"
              ? records.filter((row) => row.id === expected)
              : records.filter((row) => row[field ?? "status"] === expected);
            return {
              orderBy: vi.fn(async () => filtered.map((row) => project(row, selection))),
              then: (resolve: (value: Row[]) => unknown) => resolve(filtered.map((row) => project(row, selection))),
            };
          }),
          orderBy: vi.fn(async () => records.map((row) => project(row, selection))),
        };
      }),
    })),
    insert: vi.fn((table: unknown) => ({
      values: vi.fn((values: Row) => ({
        returning: vi.fn(async () => {
          const created = { ...values, createdAt: new Date() };
          recordsFor(table).push(created);
          return [created];
        }),
      })),
    })),
    update: vi.fn((table: unknown) => ({
      set: vi.fn((values: Row) => ({
          where: vi.fn((condition: { queryChunks?: Array<{ name?: string; value?: unknown }> }) => {
            const chunks = condition.queryChunks ?? [];
            const field = chunks.find((chunk) => typeof chunk.name === "string")?.name;
            const expected = chunks.find((chunk) => typeof chunk.value === "string")?.value;
            const record = recordsFor(table).find((row) => row[field ?? "id"] === expected);
            return {
          returning: vi.fn(async () => {
            if (!record) return [];
            Object.assign(record, values);
            return [{ ...record }];
            }),
          };
        }),
      })),
    })),
  };

  return { db, state };
}

function caller(db: unknown, role: "admin" | "user" | null) {
  const catalogue = createCatalogueRouter(async () => db as never);
  return catalogue.createCaller({
    user: role ? { id: "test-user", role } : null,
  } as TrpcContext);
}

const venue = {
  id: "amber-courtyard",
  name: "Amber Courtyard",
  city: "Jaipur",
  area: "C-Scheme",
  type: "Rooftop venue",
  capacity: 40,
  pricePaise: 1_800_000,
  availabilityMode: "partner" as const,
};

const artist = {
  id: "aarav-mehta",
  name: "Aarav Mehta",
  city: "Jaipur",
  genre: "Acoustic / Indie",
  lineup: "Solo + acoustic guitar",
  pricePaise: 1_250_000,
};

describe("catalogue router", () => {
  it("returns only published listings and only public catalogue fields", async () => {
    const { db, state } = fakeDatabase({
      venues: [
        { ...venue, description: "Garden venue", imageUrl: "https://img.example/venue.jpg", amenities: ["Stage"], rules: ["No fireworks"], minimumHours: 3, status: "published", createdAt: new Date() },
        { ...venue, id: "hidden-venue", status: "draft", createdAt: new Date() },
      ],
      artists: [
        { ...artist, description: "Acoustic performer", imageUrl: "https://img.example/artist.jpg", role: "Vocalist", languages: ["Hindi", "English"], performanceDurationMinutes: 90, technicalNeeds: "Two mics", travelRadiusKm: 40, previewAudioUrl: "https://audio.example/preview.mp3", previewAttribution: "Aarav Mehta", previewSource: "https://artist.example/music", previewRightsConfirmed: true, status: "published", createdAt: new Date() },
        { ...artist, id: "hidden-artist", status: "paused", createdAt: new Date() },
      ],
    });

    const result = await caller(db, null).list();

    expect(result.venues).toEqual([{ ...venue, description: "Garden venue", imageUrl: "https://img.example/venue.jpg", amenities: ["Stage"], rules: ["No fireworks"], minimumHours: 3 }]);
    expect(result.artists).toEqual([{ ...artist, description: "Acoustic performer", imageUrl: "https://img.example/artist.jpg", role: "Vocalist", languages: ["Hindi", "English"], performanceDurationMinutes: 90, technicalNeeds: "Two mics", travelRadiusKm: 40, previewAudioUrl: "https://audio.example/preview.mp3", previewAttribution: "Aarav Mehta", previewSource: "https://artist.example/music", previewRightsConfirmed: true }]);
    expect(state.whereCalls).toBe(2);
  });

  it("allows public catalogue reads but restricts all management operations to admins", async () => {
    const { db } = fakeDatabase();
    const guest = caller(db, null);
    const regularUser = caller(db, "user");

    await expect(guest.createVenue(venue)).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(regularUser.createArtist(artist)).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(guest.setVenueStatus({ id: venue.id, status: "published" })).rejects.toMatchObject({ code: "FORBIDDEN" });
  });

  it("creates listings as drafts and lets admins edit and publish them", async () => {
    const { db } = fakeDatabase();
    const admin = caller(db, "admin");

    const createdVenue = await admin.createVenue(venue);
    expect(createdVenue).toMatchObject({ ...venue, status: "draft" });
    const editedVenue = await admin.updateVenue({ id: venue.id, name: "Amber Courtyard Jaipur" });
    expect(editedVenue.name).toBe("Amber Courtyard Jaipur");
    expect((await admin.setVenueStatus({ id: venue.id, status: "published" })).status).toBe("published");

    const createdArtist = await admin.createArtist(artist);
    expect(createdArtist).toMatchObject({ ...artist, status: "draft" });
    expect((await admin.setArtistStatus({ id: artist.id, status: "published" })).status).toBe("published");
    expect(await admin.adminList()).toMatchObject({
      venues: [expect.objectContaining({ id: venue.id, status: "published" })],
      artists: [expect.objectContaining({ id: artist.id, status: "published" })],
    });
  });

  it("validates catalogue IDs, positive venue capacity, and non-empty updates", async () => {
    const { db } = fakeDatabase();
    const admin = caller(db, "admin");

    await expect(admin.createVenue({ ...venue, id: "Invalid ID" })).rejects.toMatchObject({ code: "BAD_REQUEST" });
    await expect(admin.createVenue({ ...venue, capacity: 0 })).rejects.toMatchObject({ code: "BAD_REQUEST" });
    await expect(admin.createVenue({ ...venue, imageUrl: "http://images.example/venue.jpg" } as never)).rejects.toMatchObject({ code: "BAD_REQUEST" });
    await expect(admin.updateArtist({ id: artist.id })).rejects.toMatchObject({ code: "BAD_REQUEST" });
    await expect(admin.createArtist({ ...artist, previewAudioUrl: "https://example.test/audio.mp3" } as never))
      .rejects.toMatchObject({ code: "BAD_REQUEST" });
    await expect(admin.createArtist({ ...artist, imageUrl: "http://images.example/artist.jpg" } as never)).rejects.toMatchObject({ code: "BAD_REQUEST" });
  });

  it("saves profile fields and requires rights, attribution, and source before publishing audio", async () => {
    const { db } = fakeDatabase();
    const admin = caller(db, "admin");
    const created = await admin.createArtist({
      ...artist,
      description: "Warm acoustic set",
      imageUrl: "https://images.example/aarav.jpg",
      role: "Singer-songwriter",
      languages: ["Hindi", "English"],
      performanceDurationMinutes: 90,
      technicalNeeds: "One vocal microphone",
      travelRadiusKm: 40,
      previewAudioUrl: "https://audio.example/aarav.mp3",
      previewRightsConfirmed: true,
    });
    expect(created).toMatchObject({
      description: "Warm acoustic set",
      imageUrl: "https://images.example/aarav.jpg",
      languages: ["Hindi", "English"],
      previewAudioUrl: "https://audio.example/aarav.mp3",
    });
    await expect(admin.setArtistStatus({ id: artist.id, status: "published" })).rejects.toMatchObject({ code: "BAD_REQUEST" });
    await admin.updateArtist({
      id: artist.id,
      previewAttribution: "Aarav Mehta",
      previewSource: "https://artist.example/preview",
    });
    expect((await admin.setArtistStatus({ id: artist.id, status: "published" })).status).toBe("published");
  });

  it("does not allow clearing rights while an audio URL remains saved", async () => {
    const { db } = fakeDatabase({ artists: [{ ...artist, previewAudioUrl: "https://audio.example/preview.mp3", previewRightsConfirmed: true, previewAttribution: "Aarav", previewSource: "source", status: "draft" }] });
    const admin = caller(db, "admin");
    await expect(admin.updateArtist({ id: artist.id, previewRightsConfirmed: false })).rejects.toMatchObject({ code: "BAD_REQUEST" });
  });

  it("fails closed when the PostgreSQL catalogue is unavailable", async () => {
    const unavailable = caller(null, null);
    await expect(unavailable.list()).rejects.toMatchObject({ code: "INTERNAL_SERVER_ERROR" });
  });
});

import { TRPCError } from "@trpc/server";
import { asc, eq } from "drizzle-orm";
import { z } from "zod";
import { artistsTable, venues } from "../drizzle/schema";
import { adminProcedure, publicProcedure, router } from "./_core/trpc";
import { getDb } from "./db";

type CatalogueDb = NonNullable<Awaited<ReturnType<typeof getDb>>>;
type CatalogueDbProvider = () => Promise<CatalogueDb | null>;

const maxPostgresInteger = 2_147_483_647;
const recordId = z.string().trim().min(1).max(64).regex(/^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/);
const publishStatus = z.enum(["draft", "published", "paused"]);
const nonEmptyText = (max: number) => z.string().trim().min(1).max(max);
const pricePaise = z.number().int().min(0).max(maxPostgresInteger);
const httpsUrl = z.string().trim().url().refine((value) => new URL(value).protocol === "https:", "URL must use HTTPS");
const nullableHttpsUrl = httpsUrl.nullable().optional();
const nullableText = (max: number) => z.string().trim().max(max).nullable().optional();
const nullableTextArray = z.array(z.string().trim().min(1).max(200)).max(40).nullable().optional();
const positiveIntegerOrNull = z.number().int().min(1).max(maxPostgresInteger).nullable().optional();
const nonNegativeIntegerOrNull = z.number().int().min(0).max(maxPostgresInteger).nullable().optional();

const venueFields = {
  name: nonEmptyText(160),
  city: nonEmptyText(80),
  area: nonEmptyText(120),
  type: nonEmptyText(80),
  capacity: z.number().int().min(1).max(maxPostgresInteger),
  description: nullableText(10_000),
  imageUrl: nullableHttpsUrl,
  amenities: nullableTextArray,
  rules: nullableTextArray,
  minimumHours: positiveIntegerOrNull,
  pricePaise,
  availabilityMode: z.enum(["instant", "partner", "manual"]),
};

const artistFields = {
  name: nonEmptyText(160),
  city: nonEmptyText(80),
  genre: nonEmptyText(100),
  lineup: nonEmptyText(160),
  description: nullableText(10_000),
  imageUrl: nullableHttpsUrl,
  role: nullableText(300),
  languages: nullableTextArray,
  performanceDurationMinutes: positiveIntegerOrNull,
  technicalNeeds: nullableText(10_000),
  travelRadiusKm: nonNegativeIntegerOrNull,
  previewAudioUrl: nullableHttpsUrl,
  previewAttribution: nullableText(2_000),
  previewSource: nullableText(2_000),
  previewRightsConfirmed: z.boolean().optional(),
  pricePaise,
};

const venueFieldsSchema = z.object(venueFields);
const createVenueInput = z.object({ id: recordId, ...venueFields }).strict();
const updateVenueInput = z.object({ id: recordId, ...venueFieldsSchema.partial().shape }).strict().refine((value) => Object.keys(value).some((key) => key !== "id"), {
  message: "Provide at least one venue field to update",
});

const artistFieldsSchema = z.object(artistFields);
function addAudioRightsIssue(value: { previewAudioUrl?: string | null; previewRightsConfirmed?: boolean }, context: z.RefinementCtx) {
  if (value.previewAudioUrl && value.previewRightsConfirmed !== true) {
    context.addIssue({ code: z.ZodIssueCode.custom, path: ["previewRightsConfirmed"], message: "Confirm audio rights before adding a preview URL." });
  }
}

const createArtistInput = z.object({ id: recordId, ...artistFields }).strict().superRefine(addAudioRightsIssue);
const updateArtistInput = z.object({ id: recordId, ...artistFieldsSchema.partial().shape }).strict().refine((value) => Object.keys(value).some((key) => key !== "id"), {
  message: "Provide at least one artist field to update",
}).superRefine(addAudioRightsIssue);

async function withDatabase<T>(
  dbProvider: CatalogueDbProvider,
  operation: string,
  action: (db: CatalogueDb) => Promise<T>,
): Promise<T> {
  try {
    const db = await dbProvider();
    if (!db) {
      throw new TRPCError({
        code: "INTERNAL_SERVER_ERROR",
        message: "The catalogue is temporarily unavailable.",
      });
    }
    return await action(db);
  } catch (error) {
    if (error instanceof TRPCError) throw error;
    const databaseCode = (error as { code?: string } | null)?.code;
    if (databaseCode === "23505") {
      throw new TRPCError({ code: "CONFLICT", message: "A catalogue item with that ID already exists." });
    }
    console.error(`[Catalogue] ${operation} failed`, error);
    throw new TRPCError({
      code: "INTERNAL_SERVER_ERROR",
      message: "The catalogue is temporarily unavailable.",
    });
  }
}

function throwNotFound(kind: string): never {
  throw new TRPCError({ code: "NOT_FOUND", message: `${kind} was not found.` });
}

export function createCatalogueRouter(dbProvider: CatalogueDbProvider = getDb) {
  return router({
    list: publicProcedure.query(() => withDatabase(dbProvider, "public list", async (db) => {
      const [venueRows, artistRows] = await Promise.all([
        db.select({
          id: venues.id,
          name: venues.name,
          city: venues.city,
          area: venues.area,
          type: venues.type,
          capacity: venues.capacity,
          description: venues.description,
          imageUrl: venues.imageUrl,
          amenities: venues.amenities,
          rules: venues.rules,
          minimumHours: venues.minimumHours,
          pricePaise: venues.pricePaise,
          availabilityMode: venues.availabilityMode,
        })
          .from(venues)
          .where(eq(venues.status, "published"))
          .orderBy(asc(venues.name)),
        db.select({
          id: artistsTable.id,
          name: artistsTable.name,
          city: artistsTable.city,
          genre: artistsTable.genre,
          lineup: artistsTable.lineup,
          description: artistsTable.description,
          imageUrl: artistsTable.imageUrl,
          role: artistsTable.role,
          languages: artistsTable.languages,
          performanceDurationMinutes: artistsTable.performanceDurationMinutes,
          technicalNeeds: artistsTable.technicalNeeds,
          travelRadiusKm: artistsTable.travelRadiusKm,
          previewAudioUrl: artistsTable.previewAudioUrl,
          previewAttribution: artistsTable.previewAttribution,
          previewSource: artistsTable.previewSource,
          previewRightsConfirmed: artistsTable.previewRightsConfirmed,
          pricePaise: artistsTable.pricePaise,
        })
          .from(artistsTable)
          .where(eq(artistsTable.status, "published"))
          .orderBy(asc(artistsTable.name)),
      ]);
      return { venues: venueRows, artists: artistRows };
    })),

    adminList: adminProcedure.query(() => withDatabase(dbProvider, "admin list", async (db) => {
      const [venueRows, artistRows] = await Promise.all([
        db.select().from(venues).orderBy(asc(venues.name)),
        db.select().from(artistsTable).orderBy(asc(artistsTable.name)),
      ]);
      return { venues: venueRows, artists: artistRows };
    })),

    createVenue: adminProcedure.input(createVenueInput).mutation(({ input }) =>
      withDatabase(dbProvider, "create venue", async (db) => {
        const [created] = await db.insert(venues).values({ ...input, status: "draft" }).returning();
        return created;
      }),
    ),

    updateVenue: adminProcedure.input(updateVenueInput).mutation(({ input }) =>
      withDatabase(dbProvider, "update venue", async (db) => {
        const { id, ...values } = input;
        const [updated] = await db.update(venues).set(values).where(eq(venues.id, id)).returning();
        if (!updated) return throwNotFound("Venue");
        return updated;
      }),
    ),

    setVenueStatus: adminProcedure.input(z.object({ id: recordId, status: publishStatus }).strict()).mutation(({ input }) =>
      withDatabase(dbProvider, "set venue status", async (db) => {
        const [updated] = await db.update(venues).set({ status: input.status }).where(eq(venues.id, input.id)).returning();
        if (!updated) return throwNotFound("Venue");
        return updated;
      }),
    ),

    createArtist: adminProcedure.input(createArtistInput).mutation(({ input }) =>
      withDatabase(dbProvider, "create artist", async (db) => {
        const [created] = await db.insert(artistsTable).values({ ...input, status: "draft" }).returning();
        return created;
      }),
    ),

    updateArtist: adminProcedure.input(updateArtistInput).mutation(({ input }) =>
      withDatabase(dbProvider, "update artist", async (db) => {
        const { id, ...values } = input;
        const [existing] = await db.select().from(artistsTable).where(eq(artistsTable.id, id));
        if (!existing) return throwNotFound("Artist");
        const candidate = { ...existing, ...values };
        assertArtistPreviewPolicy(candidate, candidate.status === "published");
        const [updated] = await db.update(artistsTable).set(values).where(eq(artistsTable.id, id)).returning();
        if (!updated) return throwNotFound("Artist");
        return updated;
      }),
    ),

    setArtistStatus: adminProcedure.input(z.object({ id: recordId, status: publishStatus }).strict()).mutation(({ input }) =>
      withDatabase(dbProvider, "set artist status", async (db) => {
        const [existing] = await db.select().from(artistsTable).where(eq(artistsTable.id, input.id));
        if (!existing) return throwNotFound("Artist");
        assertArtistPreviewPolicy({ ...existing, status: input.status }, input.status === "published");
        const [updated] = await db.update(artistsTable).set({ status: input.status }).where(eq(artistsTable.id, input.id)).returning();
        if (!updated) return throwNotFound("Artist");
        return updated;
      }),
    ),
  });
}

export const catalogueRouter = createCatalogueRouter();

function assertArtistPreviewPolicy(
  artist: { previewAudioUrl: string | null; previewRightsConfirmed: boolean; previewAttribution: string | null; previewSource: string | null; status?: string },
  publishing: boolean,
) {
  if (artist.previewAudioUrl && !artist.previewRightsConfirmed) {
    throw new TRPCError({ code: "BAD_REQUEST", message: "Confirm audio rights before saving an audio preview URL." });
  }
  if (publishing && artist.previewAudioUrl && (!artist.previewAttribution?.trim() || !artist.previewSource?.trim())) {
    throw new TRPCError({ code: "BAD_REQUEST", message: "Add audio attribution and source before publishing this artist preview." });
  }
}

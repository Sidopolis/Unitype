import { boolean, date, integer, pgEnum, pgTable, serial, text, timestamp, varchar } from "drizzle-orm/pg-core";
import { user } from "./auth-schema";

// PostgreSQL enums must have unique names across the schema.
export const userRole = pgEnum("user_role", ["user", "admin"]);
export const venueAvailabilityMode = pgEnum("venue_availability_mode", ["instant", "partner", "manual"]);
export const publishStatus = pgEnum("publish_status", ["draft", "published", "paused"]);
export const eventPlanStatus = pgEnum("event_plan_status", ["draft", "requested", "quoted", "confirmed", "cancelled"]);
export const availabilityStatus = pgEnum("availability_status", [
  "draft",
  "submitted",
  "pending",
  "available",
  "unavailable",
  "expired",
  "error",
]);
export const quoteStatus = pgEnum("quote_status", ["draft", "sent", "accepted", "expired", "rejected"]);
export const paymentMode = pgEnum("payment_mode", ["sandbox", "production"]);
export const paymentStatus = pgEnum("payment_status", ["pending", "succeeded", "failed", "cancelled", "refunded"]);
export const bookingStatus = pgEnum("booking_status", ["confirmed", "cancel_requested", "cancelled", "completed"]);

export const users = pgTable("users", {
  id: serial("id").primaryKey(),
  openId: varchar("openId", { length: 64 }).notNull().unique(),
  name: text("name"),
  email: varchar("email", { length: 320 }),
  loginMethod: varchar("loginMethod", { length: 64 }),
  role: userRole("role").default("user").notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt")
    .defaultNow()
    .$onUpdate(() => new Date())
    .notNull(),
  lastSignedIn: timestamp("lastSignedIn").defaultNow().notNull(),
});

export const venues = pgTable("venues", {
  id: varchar("id", { length: 64 }).primaryKey(),
  name: varchar("name", { length: 160 }).notNull(),
  city: varchar("city", { length: 80 }).notNull(),
  area: varchar("area", { length: 120 }).notNull(),
  type: varchar("type", { length: 80 }).notNull(),
  capacity: integer("capacity").notNull(),
  description: text("description"),
  imageUrl: text("imageUrl"),
  amenities: text("amenities").array(),
  rules: text("rules").array(),
  minimumHours: integer("minimumHours"),
  pricePaise: integer("pricePaise").notNull(),
  availabilityMode: venueAvailabilityMode("availabilityMode").default("partner").notNull(),
  status: publishStatus("status").default("published").notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});

export const artistsTable = pgTable("artists", {
  id: varchar("id", { length: 64 }).primaryKey(),
  name: varchar("name", { length: 160 }).notNull(),
  city: varchar("city", { length: 80 }).notNull(),
  genre: varchar("genre", { length: 100 }).notNull(),
  lineup: varchar("lineup", { length: 160 }).notNull(),
  description: text("description"),
  imageUrl: text("imageUrl"),
  role: text("role"),
  languages: text("languages").array(),
  performanceDurationMinutes: integer("performanceDurationMinutes"),
  technicalNeeds: text("technicalNeeds"),
  travelRadiusKm: integer("travelRadiusKm"),
  previewAudioUrl: text("previewAudioUrl"),
  previewAttribution: text("previewAttribution"),
  previewSource: text("previewSource"),
  previewRightsConfirmed: boolean("previewRightsConfirmed").default(false).notNull(),
  pricePaise: integer("pricePaise").notNull(),
  status: publishStatus("status").default("published").notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});

export const eventPlans = pgTable("eventPlans", {
  id: varchar("id", { length: 64 }).primaryKey(),
  userId: text("userId").references(() => user.id, { onDelete: "set null" }),
  occasion: varchar("occasion", { length: 100 }).notNull(),
  city: varchar("city", { length: 80 }).notNull(),
  eventDate: date("eventDate", { mode: "string" }).notNull(),
  eventTime: varchar("eventTime", { length: 64 }),
  guestCount: integer("guestCount").notNull(),
  budgetPaise: integer("budgetPaise").notNull(),
  style: varchar("style", { length: 100 }).notNull(),
  selectedVenueId: varchar("selectedVenueId", { length: 64 }),
  selectedArtistId: varchar("selectedArtistId", { length: 64 }),
  status: eventPlanStatus("status").default("draft").notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});

export const availabilityRequests = pgTable("availabilityRequests", {
  id: varchar("id", { length: 64 }).primaryKey(),
  eventPlanId: varchar("eventPlanId", { length: 64 }).notNull().references(() => eventPlans.id),
  status: availabilityStatus("status").default("draft").notNull(),
  expiresAt: timestamp("expiresAt"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});

export const quotes = pgTable("quotes", {
  id: varchar("id", { length: 64 }).primaryKey(),
  eventPlanId: varchar("eventPlanId", { length: 64 }).notNull().references(() => eventPlans.id),
  venueFeePaise: integer("venueFeePaise").notNull(),
  artistFeePaise: integer("artistFeePaise").notNull(),
  productionFeePaise: integer("productionFeePaise").notNull(),
  platformFeePaise: integer("platformFeePaise").notNull(),
  taxPaise: integer("taxPaise").notNull(),
  depositPaise: integer("depositPaise").notNull(),
  validUntil: timestamp("validUntil").notNull(),
  status: quoteStatus("status").default("sent").notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});

export const payments = pgTable("payments", {
  id: varchar("id", { length: 64 }).primaryKey(),
  quoteId: varchar("quoteId", { length: 64 }).notNull().references(() => quotes.id),
  amountPaise: integer("amountPaise").notNull(),
  mode: paymentMode("mode").default("sandbox").notNull(),
  status: paymentStatus("status").default("pending").notNull(),
  idempotencyKey: varchar("idempotencyKey", { length: 120 }).notNull().unique(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});

export const bookings = pgTable("bookings", {
  id: varchar("id", { length: 64 }).primaryKey(),
  eventPlanId: varchar("eventPlanId", { length: 64 }).notNull().references(() => eventPlans.id),
  quoteId: varchar("quoteId", { length: 64 }).notNull().unique().references(() => quotes.id),
  paymentId: varchar("paymentId", { length: 64 }).notNull().references(() => payments.id),
  status: bookingStatus("status").default("confirmed").notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});

export type User = typeof users.$inferSelect;
export type InsertUser = typeof users.$inferInsert;

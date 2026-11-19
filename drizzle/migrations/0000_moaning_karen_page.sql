CREATE TYPE "public"."availability_status" AS ENUM('draft', 'submitted', 'pending', 'available', 'unavailable', 'expired', 'error');--> statement-breakpoint
CREATE TYPE "public"."booking_status" AS ENUM('confirmed', 'cancel_requested', 'cancelled', 'completed');--> statement-breakpoint
CREATE TYPE "public"."event_plan_status" AS ENUM('draft', 'requested', 'quoted', 'confirmed', 'cancelled');--> statement-breakpoint
CREATE TYPE "public"."payment_mode" AS ENUM('sandbox', 'production');--> statement-breakpoint
CREATE TYPE "public"."payment_status" AS ENUM('pending', 'succeeded', 'failed', 'cancelled', 'refunded');--> statement-breakpoint
CREATE TYPE "public"."publish_status" AS ENUM('draft', 'published', 'paused');--> statement-breakpoint
CREATE TYPE "public"."quote_status" AS ENUM('draft', 'sent', 'accepted', 'expired', 'rejected');--> statement-breakpoint
CREATE TYPE "public"."user_role" AS ENUM('user', 'admin');--> statement-breakpoint
CREATE TYPE "public"."venue_availability_mode" AS ENUM('instant', 'partner', 'manual');--> statement-breakpoint
CREATE TABLE "artists" (
	"id" varchar(64) PRIMARY KEY NOT NULL,
	"name" varchar(160) NOT NULL,
	"city" varchar(80) NOT NULL,
	"genre" varchar(100) NOT NULL,
	"lineup" varchar(160) NOT NULL,
	"pricePaise" integer NOT NULL,
	"status" "publish_status" DEFAULT 'published' NOT NULL,
	"createdAt" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "availabilityRequests" (
	"id" varchar(64) PRIMARY KEY NOT NULL,
	"eventPlanId" varchar(64) NOT NULL,
	"status" "availability_status" DEFAULT 'draft' NOT NULL,
	"expiresAt" timestamp,
	"createdAt" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "bookings" (
	"id" varchar(64) PRIMARY KEY NOT NULL,
	"eventPlanId" varchar(64) NOT NULL,
	"quoteId" varchar(64) NOT NULL,
	"paymentId" varchar(64) NOT NULL,
	"status" "booking_status" DEFAULT 'confirmed' NOT NULL,
	"createdAt" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "bookings_quoteId_unique" UNIQUE("quoteId")
);
--> statement-breakpoint
CREATE TABLE "eventPlans" (
	"id" varchar(64) PRIMARY KEY NOT NULL,
	"userId" integer,
	"occasion" varchar(100) NOT NULL,
	"city" varchar(80) NOT NULL,
	"eventDate" varchar(32) NOT NULL,
	"eventTime" varchar(64),
	"guestCount" integer NOT NULL,
	"budgetPaise" integer NOT NULL,
	"style" varchar(100) NOT NULL,
	"selectedVenueId" varchar(64),
	"selectedArtistId" varchar(64),
	"status" "event_plan_status" DEFAULT 'draft' NOT NULL,
	"createdAt" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "payments" (
	"id" varchar(64) PRIMARY KEY NOT NULL,
	"quoteId" varchar(64) NOT NULL,
	"amountPaise" integer NOT NULL,
	"mode" "payment_mode" DEFAULT 'sandbox' NOT NULL,
	"status" "payment_status" DEFAULT 'pending' NOT NULL,
	"idempotencyKey" varchar(120) NOT NULL,
	"createdAt" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "payments_idempotencyKey_unique" UNIQUE("idempotencyKey")
);
--> statement-breakpoint
CREATE TABLE "quotes" (
	"id" varchar(64) PRIMARY KEY NOT NULL,
	"eventPlanId" varchar(64) NOT NULL,
	"venueFeePaise" integer NOT NULL,
	"artistFeePaise" integer NOT NULL,
	"productionFeePaise" integer NOT NULL,
	"platformFeePaise" integer NOT NULL,
	"taxPaise" integer NOT NULL,
	"depositPaise" integer NOT NULL,
	"validUntil" timestamp NOT NULL,
	"status" "quote_status" DEFAULT 'sent' NOT NULL,
	"createdAt" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "users" (
	"id" serial PRIMARY KEY NOT NULL,
	"openId" varchar(64) NOT NULL,
	"name" text,
	"email" varchar(320),
	"loginMethod" varchar(64),
	"role" "user_role" DEFAULT 'user' NOT NULL,
	"createdAt" timestamp DEFAULT now() NOT NULL,
	"updatedAt" timestamp DEFAULT now() NOT NULL,
	"lastSignedIn" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "users_openId_unique" UNIQUE("openId")
);
--> statement-breakpoint
CREATE TABLE "venues" (
	"id" varchar(64) PRIMARY KEY NOT NULL,
	"name" varchar(160) NOT NULL,
	"city" varchar(80) NOT NULL,
	"area" varchar(120) NOT NULL,
	"type" varchar(80) NOT NULL,
	"capacity" integer NOT NULL,
	"pricePaise" integer NOT NULL,
	"availabilityMode" "venue_availability_mode" DEFAULT 'partner' NOT NULL,
	"status" "publish_status" DEFAULT 'published' NOT NULL,
	"createdAt" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "availabilityRequests" ADD CONSTRAINT "availabilityRequests_eventPlanId_eventPlans_id_fk" FOREIGN KEY ("eventPlanId") REFERENCES "public"."eventPlans"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bookings" ADD CONSTRAINT "bookings_eventPlanId_eventPlans_id_fk" FOREIGN KEY ("eventPlanId") REFERENCES "public"."eventPlans"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bookings" ADD CONSTRAINT "bookings_quoteId_quotes_id_fk" FOREIGN KEY ("quoteId") REFERENCES "public"."quotes"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bookings" ADD CONSTRAINT "bookings_paymentId_payments_id_fk" FOREIGN KEY ("paymentId") REFERENCES "public"."payments"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payments" ADD CONSTRAINT "payments_quoteId_quotes_id_fk" FOREIGN KEY ("quoteId") REFERENCES "public"."quotes"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "quotes" ADD CONSTRAINT "quotes_eventPlanId_eventPlans_id_fk" FOREIGN KEY ("eventPlanId") REFERENCES "public"."eventPlans"("id") ON DELETE no action ON UPDATE no action;
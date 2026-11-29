ALTER TABLE "artists" ADD COLUMN "description" text;--> statement-breakpoint
ALTER TABLE "artists" ADD COLUMN "imageUrl" text;--> statement-breakpoint
ALTER TABLE "artists" ADD COLUMN "role" text;--> statement-breakpoint
ALTER TABLE "artists" ADD COLUMN "languages" text[];--> statement-breakpoint
ALTER TABLE "artists" ADD COLUMN "performanceDurationMinutes" integer;--> statement-breakpoint
ALTER TABLE "artists" ADD COLUMN "technicalNeeds" text;--> statement-breakpoint
ALTER TABLE "artists" ADD COLUMN "travelRadiusKm" integer;--> statement-breakpoint
ALTER TABLE "artists" ADD COLUMN "previewAudioUrl" text;--> statement-breakpoint
ALTER TABLE "artists" ADD COLUMN "previewAttribution" text;--> statement-breakpoint
ALTER TABLE "artists" ADD COLUMN "previewSource" text;--> statement-breakpoint
ALTER TABLE "artists" ADD COLUMN "previewRightsConfirmed" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "venues" ADD COLUMN "description" text;--> statement-breakpoint
ALTER TABLE "venues" ADD COLUMN "imageUrl" text;--> statement-breakpoint
ALTER TABLE "venues" ADD COLUMN "amenities" text[];--> statement-breakpoint
ALTER TABLE "venues" ADD COLUMN "rules" text[];--> statement-breakpoint
ALTER TABLE "venues" ADD COLUMN "minimumHours" integer;
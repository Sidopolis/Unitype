ALTER TABLE `eventPlans` ADD `eventTime` varchar(64);--> statement-breakpoint
ALTER TABLE `bookings` ADD CONSTRAINT `bookings_quoteId_unique` UNIQUE(`quoteId`);--> statement-breakpoint
ALTER TABLE `availabilityRequests` ADD CONSTRAINT `availabilityRequests_eventPlanId_eventPlans_id_fk` FOREIGN KEY (`eventPlanId`) REFERENCES `eventPlans`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `bookings` ADD CONSTRAINT `bookings_eventPlanId_eventPlans_id_fk` FOREIGN KEY (`eventPlanId`) REFERENCES `eventPlans`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `bookings` ADD CONSTRAINT `bookings_quoteId_quotes_id_fk` FOREIGN KEY (`quoteId`) REFERENCES `quotes`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `bookings` ADD CONSTRAINT `bookings_paymentId_payments_id_fk` FOREIGN KEY (`paymentId`) REFERENCES `payments`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `payments` ADD CONSTRAINT `payments_quoteId_quotes_id_fk` FOREIGN KEY (`quoteId`) REFERENCES `quotes`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `quotes` ADD CONSTRAINT `quotes_eventPlanId_eventPlans_id_fk` FOREIGN KEY (`eventPlanId`) REFERENCES `eventPlans`(`id`) ON DELETE no action ON UPDATE no action;
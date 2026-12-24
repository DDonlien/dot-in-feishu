CREATE TABLE `media_jobs` (
	`id` text PRIMARY KEY NOT NULL,
	`scope` text NOT NULL,
	`state` text NOT NULL,
	`meta` text NOT NULL,
	`size` integer NOT NULL,
	`expires` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `media_jobs_expiry` ON `media_jobs` (`expires`);--> statement-breakpoint
CREATE TABLE `media_parts` (
	`id` text PRIMARY KEY NOT NULL,
	`job` text NOT NULL,
	`body` text NOT NULL,
	`expires` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `media_parts_job` ON `media_parts` (`job`);--> statement-breakpoint
CREATE INDEX `media_parts_expiry` ON `media_parts` (`expires`);
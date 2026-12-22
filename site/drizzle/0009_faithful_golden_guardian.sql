CREATE TABLE `topic_jobs` (
	`id` text PRIMARY KEY NOT NULL,
	`intent` text NOT NULL,
	`result` text,
	`created` integer NOT NULL,
	`root_at` integer,
	`reply_at` integer,
	`locked` integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE INDEX `topic_jobs_age` ON `topic_jobs` (`created`);

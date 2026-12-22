CREATE TABLE `progress` (
	`id` text PRIMARY KEY NOT NULL,
	`scope` text NOT NULL,
	`source` text NOT NULL,
	`stage` text NOT NULL,
	`reaction` text,
	`reply` text,
	`created` integer NOT NULL,
	`received` integer NOT NULL,
	`transport` text NOT NULL,
	`delivered` integer,
	`started` integer,
	`sending` integer,
	`sent` integer,
	`locked` integer DEFAULT 0 NOT NULL,
	`problem` text
);
--> statement-breakpoint
CREATE INDEX `feedback_scope` ON `progress` (`scope`,`stage`);--> statement-breakpoint
CREATE INDEX `progress_age` ON `progress` (`received`);
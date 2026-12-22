CREATE TABLE `pending_reactions` (
	`id` text PRIMARY KEY NOT NULL,
	`scope` text NOT NULL,
	`state` text NOT NULL,
	`reaction` text,
	`created` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `pending_reactions_age` ON `pending_reactions` (`created`);

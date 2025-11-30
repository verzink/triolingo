CREATE TABLE `pattern_hits` (
	`pattern_id` integer NOT NULL,
	`session_id` text NOT NULL,
	`count` integer NOT NULL,
	`examples` text NOT NULL,
	PRIMARY KEY(`pattern_id`, `session_id`),
	FOREIGN KEY (`pattern_id`) REFERENCES `patterns`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`session_id`) REFERENCES `sessions`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `pattern_hits_session_id_idx` ON `pattern_hits` (`session_id`);--> statement-breakpoint
CREATE TABLE `pattern_uses` (
	`pattern_id` integer NOT NULL,
	`session_id` text NOT NULL,
	`correct_uses` integer NOT NULL,
	`example` text NOT NULL,
	PRIMARY KEY(`pattern_id`, `session_id`),
	FOREIGN KEY (`pattern_id`) REFERENCES `patterns`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`session_id`) REFERENCES `sessions`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `pattern_uses_session_id_idx` ON `pattern_uses` (`session_id`);--> statement-breakpoint
CREATE TABLE `patterns` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`language` text NOT NULL,
	`title` text NOT NULL,
	`rule` text NOT NULL,
	`category` text NOT NULL,
	`explanation` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `patterns_language_idx` ON `patterns` (`language`);
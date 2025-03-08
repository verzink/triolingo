CREATE TABLE `memories` (
	`id` integer PRIMARY KEY NOT NULL,
	`session_id` text,
	`language` text NOT NULL,
	`kind` text NOT NULL,
	`text` text NOT NULL,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`session_id`) REFERENCES `sessions`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `memories_session_id_idx` ON `memories` (`session_id`);--> statement-breakpoint
CREATE TABLE `sessions` (
	`id` text PRIMARY KEY NOT NULL,
	`language` text NOT NULL,
	`status` text NOT NULL,
	`started_at` integer NOT NULL,
	`ended_at` integer,
	`settings` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `sessions_language_started_at_idx` ON `sessions` (`language`,`started_at`);--> statement-breakpoint
CREATE TABLE `settings` (
	`id` integer PRIMARY KEY NOT NULL,
	`data` text NOT NULL,
	`updated_at` integer NOT NULL,
	CONSTRAINT "settings_single_row" CHECK(id = 1)
);
--> statement-breakpoint
CREATE TABLE `turns` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`session_id` text NOT NULL,
	`speaker` text NOT NULL,
	`text` text NOT NULL,
	`at_ms` integer NOT NULL,
	`start_ms` integer,
	`end_ms` integer,
	`trigger` text,
	`interrupted` integer DEFAULT false NOT NULL,
	FOREIGN KEY (`session_id`) REFERENCES `sessions`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `turns_session_id_idx` ON `turns` (`session_id`);
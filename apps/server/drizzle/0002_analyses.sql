CREATE TABLE `analyses` (
	`session_id` text PRIMARY KEY NOT NULL,
	`status` text NOT NULL,
	`queued_at` integer NOT NULL,
	`speaking_ms` integer,
	`metrics` text,
	`review` text,
	`words` text,
	FOREIGN KEY (`session_id`) REFERENCES `sessions`(`id`) ON UPDATE no action ON DELETE cascade
);

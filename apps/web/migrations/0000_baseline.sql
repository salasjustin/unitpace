CREATE TABLE `account` (
	`id` text PRIMARY KEY NOT NULL,
	`account_id` text NOT NULL,
	`provider_id` text NOT NULL,
	`user_id` text NOT NULL,
	`access_token` text,
	`refresh_token` text,
	`id_token` text,
	`access_token_expires_at` integer,
	`refresh_token_expires_at` integer,
	`scope` text,
	`password` text,
	`created_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `account_userId_idx` ON `account` (`user_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `account_providerId_accountId_uidx` ON `account` (`provider_id`,`account_id`);--> statement-breakpoint
CREATE TABLE `activity` (
	`id` text PRIMARY KEY NOT NULL,
	`agent_code` text NOT NULL,
	`activity_date` text NOT NULL,
	`funnel_step` text,
	`activity_type_id` text,
	`purpose` text,
	`recorded_by` text NOT NULL,
	`client_id` text,
	`helped_by` text,
	`supersedes_id` text,
	`removal` integer DEFAULT false NOT NULL,
	`recorded_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	FOREIGN KEY (`agent_code`) REFERENCES `agent`(`agent_code`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`activity_type_id`) REFERENCES `activity_type`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`client_id`) REFERENCES `client`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`helped_by`) REFERENCES `agent`(`agent_code`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`supersedes_id`) REFERENCES `activity`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "activity_funnel_step_or_activity_type" CHECK(("activity"."funnel_step" is null) <> ("activity"."activity_type_id" is null))
);
--> statement-breakpoint
CREATE INDEX `activity_agentCode_activityDate_idx` ON `activity` (`agent_code`,`activity_date`);--> statement-breakpoint
CREATE INDEX `activity_clientId_idx` ON `activity` (`client_id`);--> statement-breakpoint
CREATE INDEX `activity_activityTypeId_idx` ON `activity` (`activity_type_id`);--> statement-breakpoint
CREATE INDEX `activity_helpedBy_idx` ON `activity` (`helped_by`);--> statement-breakpoint
CREATE UNIQUE INDEX `activity_supersedesId_uidx` ON `activity` (`supersedes_id`);--> statement-breakpoint
CREATE TABLE `activity_type` (
	`id` text PRIMARY KEY NOT NULL,
	`category_id` text NOT NULL,
	`name` text NOT NULL,
	`recorded_by` text NOT NULL,
	`sort_order` integer NOT NULL,
	`default_points` integer,
	FOREIGN KEY (`category_id`) REFERENCES `category`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `activity_type_categoryId_idx` ON `activity_type` (`category_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `activity_type_categoryId_name_uidx` ON `activity_type` (`category_id`,"name" collate nocase);--> statement-breakpoint
CREATE TABLE `activity_variant` (
	`id` text PRIMARY KEY NOT NULL,
	`activity_type_id` text NOT NULL,
	`axis` text,
	`name` text NOT NULL,
	`sort_order` integer NOT NULL,
	`default_points` integer,
	FOREIGN KEY (`activity_type_id`) REFERENCES `activity_type`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `activity_variant_activityTypeId_idx` ON `activity_variant` (`activity_type_id`);--> statement-breakpoint
CREATE TABLE `activity_variant_choice` (
	`activity_id` text NOT NULL,
	`variant_id` text NOT NULL,
	PRIMARY KEY(`activity_id`, `variant_id`),
	FOREIGN KEY (`activity_id`) REFERENCES `activity`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`variant_id`) REFERENCES `activity_variant`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `agent` (
	`agent_code` text PRIMARY KEY NOT NULL,
	`name` text,
	`reports_to` text,
	`appointment_date` text,
	`termination_date` text,
	`broke_away_at` text,
	`promoted_at` text,
	FOREIGN KEY (`reports_to`) REFERENCES `agent`(`agent_code`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `agent_reportsTo_idx` ON `agent` (`reports_to`);--> statement-breakpoint
CREATE TABLE `carrier_snapshot` (
	`id` text PRIMARY KEY NOT NULL,
	`report_type` text NOT NULL,
	`puller_code` text NOT NULL,
	`puller_name` text NOT NULL,
	`branch` text NOT NULL,
	`coverage_from` text NOT NULL,
	`coverage_to` text NOT NULL,
	`imported_by` text NOT NULL,
	`imported_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	FOREIGN KEY (`imported_by`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `carrier_snapshot_reportType_pullerCode_coverageTo_uidx` ON `carrier_snapshot` (`report_type`,`puller_code`,`coverage_to`);--> statement-breakpoint
CREATE TABLE `category` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`sort_order` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `category_name_uidx` ON `category` ("name" collate nocase);--> statement-breakpoint
CREATE TABLE `challenge` (
	`id` text PRIMARY KEY NOT NULL,
	`title` text NOT NULL,
	`start_date` text NOT NULL,
	`end_date` text NOT NULL,
	`goal_points` integer,
	`prize` text,
	`first_days_from_coded` integer
);
--> statement-breakpoint
CREATE TABLE `challenge_group` (
	`id` text PRIMARY KEY NOT NULL,
	`challenge_id` text NOT NULL,
	`name` text NOT NULL,
	`sort_order` integer NOT NULL,
	FOREIGN KEY (`challenge_id`) REFERENCES `challenge`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `challenge_group_challengeId_idx` ON `challenge_group` (`challenge_id`);--> statement-breakpoint
CREATE TABLE `challenge_member` (
	`challenge_id` text NOT NULL,
	`agent_code` text NOT NULL,
	PRIMARY KEY(`challenge_id`, `agent_code`),
	FOREIGN KEY (`challenge_id`) REFERENCES `challenge`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`agent_code`) REFERENCES `agent`(`agent_code`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `challenge_member_agentCode_idx` ON `challenge_member` (`agent_code`);--> statement-breakpoint
CREATE TABLE `challenge_row` (
	`id` text PRIMARY KEY NOT NULL,
	`challenge_id` text NOT NULL,
	`funnel_step` text,
	`activity_type_id` text,
	`variant_id` text,
	`points_each` integer NOT NULL,
	`for_every_n` integer,
	`daily_cap` integer,
	`total_cap` integer,
	`sort_order` integer NOT NULL,
	`group_id` text,
	FOREIGN KEY (`challenge_id`) REFERENCES `challenge`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`activity_type_id`) REFERENCES `activity_type`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`variant_id`) REFERENCES `activity_variant`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`group_id`) REFERENCES `challenge_group`(`id`) ON UPDATE no action ON DELETE set null,
	CONSTRAINT "challenge_row_funnel_step_or_activity_type" CHECK(("challenge_row"."funnel_step" is null) <> ("challenge_row"."activity_type_id" is null)),
	CONSTRAINT "challenge_row_variant_narrows_an_activity" CHECK("challenge_row"."variant_id" is null or "challenge_row"."activity_type_id" is not null),
	CONSTRAINT "challenge_row_for_every_n_positive" CHECK("challenge_row"."for_every_n" is null or "challenge_row"."for_every_n" > 0)
);
--> statement-breakpoint
CREATE INDEX `challenge_row_challengeId_idx` ON `challenge_row` (`challenge_id`);--> statement-breakpoint
CREATE TABLE `challenge_row_client` (
	`row_id` text PRIMARY KEY NOT NULL,
	`occupation_id` text,
	`reached_step` text,
	`never_step` text,
	`idle_days` integer,
	FOREIGN KEY (`row_id`) REFERENCES `challenge_row`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`occupation_id`) REFERENCES `occupation`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `challenge_row_rule` (
	`row_id` text PRIMARY KEY NOT NULL,
	`count_days` integer DEFAULT false NOT NULL,
	`min_api` integer,
	FOREIGN KEY (`row_id`) REFERENCES `challenge_row`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `challenge_row_variant` (
	`row_id` text NOT NULL,
	`variant_id` text NOT NULL,
	PRIMARY KEY(`row_id`, `variant_id`),
	FOREIGN KEY (`row_id`) REFERENCES `challenge_row`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`variant_id`) REFERENCES `activity_variant`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `client` (
	`id` text PRIMARY KEY NOT NULL,
	`agent_code` text NOT NULL,
	`alias` text NOT NULL,
	`occupation_id` text,
	`occupation_other` text,
	`warmth` text,
	`referrer_alias` text,
	`scheduled_on` text,
	`created_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	FOREIGN KEY (`agent_code`) REFERENCES `agent`(`agent_code`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`occupation_id`) REFERENCES `occupation`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "client_occupation_from_the_list_or_typed" CHECK("client"."occupation_id" is null or "client"."occupation_other" is null)
);
--> statement-breakpoint
CREATE INDEX `client_agentCode_idx` ON `client` (`agent_code`);--> statement-breakpoint
CREATE TABLE `dismissed_occupation` (
	`id` text PRIMARY KEY NOT NULL,
	`value` text NOT NULL,
	`dismissed_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `dismissed_occupation_value_uidx` ON `dismissed_occupation` ("value" collate nocase);--> statement-breakpoint
CREATE TABLE `join_link` (
	`agent_code` text PRIMARY KEY NOT NULL,
	`token` text NOT NULL,
	`created_on` text NOT NULL,
	FOREIGN KEY (`agent_code`) REFERENCES `agent`(`agent_code`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `join_link_token_unique` ON `join_link` (`token`);--> statement-breakpoint
CREATE TABLE `journey_item` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`funnel_group` text NOT NULL,
	`kind` text NOT NULL,
	`note` text,
	`sort_order` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `journey_item_funnelGroup_idx` ON `journey_item` (`funnel_group`);--> statement-breakpoint
CREATE TABLE `journey_item_route` (
	`item_id` text NOT NULL,
	`route` text NOT NULL,
	PRIMARY KEY(`item_id`, `route`),
	FOREIGN KEY (`item_id`) REFERENCES `journey_item`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `nap_row` (
	`policy_number` text NOT NULL,
	`transaction_date` text NOT NULL,
	`account_type` text NOT NULL,
	`contract_type_code` text NOT NULL,
	`agent_code` text NOT NULL,
	`agent_name` text NOT NULL,
	`api` real NOT NULL,
	`cc_credit` integer NOT NULL,
	`snapshot_id` text NOT NULL,
	PRIMARY KEY(`policy_number`, `transaction_date`),
	FOREIGN KEY (`snapshot_id`) REFERENCES `carrier_snapshot`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `nap_row_agentCode_idx` ON `nap_row` (`agent_code`);--> statement-breakpoint
CREATE INDEX `nap_row_transactionDate_idx` ON `nap_row` (`transaction_date`);--> statement-breakpoint
CREATE TABLE `occupation` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`sort_order` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `occupation_name_uidx` ON `occupation` ("name" collate nocase);--> statement-breakpoint
CREATE TABLE `persistency_entry` (
	`agent_code` text NOT NULL,
	`month` text NOT NULL,
	`rate` real NOT NULL,
	`entered_by` text NOT NULL,
	`entered_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	PRIMARY KEY(`agent_code`, `month`),
	FOREIGN KEY (`agent_code`) REFERENCES `agent`(`agent_code`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`entered_by`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `persistency_entry_month_idx` ON `persistency_entry` (`month`);--> statement-breakpoint
CREATE TABLE `plan` (
	`nap_code` text PRIMARY KEY NOT NULL,
	`full_name` text NOT NULL,
	`short_name` text,
	`type` text,
	`currency` text,
	`retired_at` text
);
--> statement-breakpoint
CREATE TABLE `policy_detail` (
	`policy_number` text PRIMARY KEY NOT NULL,
	`modal_premium` real NOT NULL,
	`sum_assured` real NOT NULL,
	`snapshot_id` text NOT NULL,
	FOREIGN KEY (`snapshot_id`) REFERENCES `carrier_snapshot`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `recruit` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text,
	`invited_by` text NOT NULL,
	`via` text NOT NULL,
	`facebook` text,
	`signed_up_on` text NOT NULL,
	`exam_route` text,
	`agent_code` text,
	`name` text,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`invited_by`) REFERENCES `agent`(`agent_code`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `recruit_user_id_unique` ON `recruit` (`user_id`);--> statement-breakpoint
CREATE INDEX `recruit_invitedBy_idx` ON `recruit` (`invited_by`);--> statement-breakpoint
CREATE UNIQUE INDEX `recruit_agentCode_uidx` ON `recruit` (`agent_code`);--> statement-breakpoint
CREATE TABLE `recruit_item` (
	`recruit_id` text NOT NULL,
	`item_id` text NOT NULL,
	`done_on` text NOT NULL,
	`receipt_number` text,
	`via` text,
	PRIMARY KEY(`recruit_id`, `item_id`),
	FOREIGN KEY (`recruit_id`) REFERENCES `recruit`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`item_id`) REFERENCES `journey_item`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `recruit_session` (
	`id` text PRIMARY KEY NOT NULL,
	`item_id` text NOT NULL,
	`held_on` text NOT NULL,
	`starts_at` text,
	`place` text,
	`meeting_link` text,
	`created_on` text NOT NULL,
	FOREIGN KEY (`item_id`) REFERENCES `journey_item`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `recruit_session_itemId_idx` ON `recruit_session` (`item_id`);--> statement-breakpoint
CREATE TABLE `recruit_session_member` (
	`session_id` text NOT NULL,
	`recruit_id` text NOT NULL,
	PRIMARY KEY(`session_id`, `recruit_id`),
	FOREIGN KEY (`session_id`) REFERENCES `recruit_session`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`recruit_id`) REFERENCES `recruit`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `recruit_session_member_recruitId_idx` ON `recruit_session_member` (`recruit_id`);--> statement-breakpoint
CREATE TABLE `sales_target` (
	`effective_month` text PRIMARY KEY NOT NULL,
	`team_monthly` real NOT NULL,
	`per_agent_monthly` real NOT NULL
);
--> statement-breakpoint
CREATE TABLE `session` (
	`id` text PRIMARY KEY NOT NULL,
	`expires_at` integer NOT NULL,
	`token` text NOT NULL,
	`created_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	`updated_at` integer NOT NULL,
	`ip_address` text,
	`user_agent` text,
	`user_id` text NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `session_token_unique` ON `session` (`token`);--> statement-breakpoint
CREATE INDEX `session_userId_idx` ON `session` (`user_id`);--> statement-breakpoint
CREATE TABLE `snapshot_agent` (
	`snapshot_id` text NOT NULL,
	`agent_code` text NOT NULL,
	PRIMARY KEY(`snapshot_id`, `agent_code`),
	FOREIGN KEY (`snapshot_id`) REFERENCES `carrier_snapshot`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `user` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`email` text NOT NULL,
	`email_verified` integer DEFAULT false NOT NULL,
	`image` text,
	`created_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	`updated_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	`role` text NOT NULL,
	`status` text NOT NULL,
	`mobile` text,
	`agent_code` text
);
--> statement-breakpoint
CREATE UNIQUE INDEX `user_email_unique` ON `user` (`email`);--> statement-breakpoint
CREATE UNIQUE INDEX `user_agent_code_unique` ON `user` (`agent_code`);--> statement-breakpoint
CREATE TABLE `verification` (
	`id` text PRIMARY KEY NOT NULL,
	`identifier` text NOT NULL,
	`value` text NOT NULL,
	`expires_at` integer NOT NULL,
	`created_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	`updated_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL
);
--> statement-breakpoint
CREATE INDEX `verification_identifier_idx` ON `verification` (`identifier`);
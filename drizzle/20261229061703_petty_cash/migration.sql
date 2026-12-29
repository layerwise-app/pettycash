CREATE TABLE `approval` (
	`id` text PRIMARY KEY,
	`company_id` text NOT NULL,
	`claim_id` text NOT NULL,
	`expense_id` text NOT NULL,
	`member_id` text NOT NULL,
	`for_id` text,
	`step` text NOT NULL,
	`decision` text NOT NULL,
	`note` text NOT NULL,
	`amount` integer NOT NULL,
	`currency` text NOT NULL,
	`at` integer NOT NULL,
	CONSTRAINT `fk_approval_company_id_company_id_fk` FOREIGN KEY (`company_id`) REFERENCES `company`(`id`)
);
--> statement-breakpoint
CREATE TABLE `category` (
	`id` text PRIMARY KEY,
	`company_id` text NOT NULL,
	`name` text NOT NULL,
	`account` text NOT NULL,
	`asks` text,
	`active` integer NOT NULL,
	`sort` integer NOT NULL,
	CONSTRAINT `fk_category_company_id_company_id_fk` FOREIGN KEY (`company_id`) REFERENCES `company`(`id`)
);
--> statement-breakpoint
CREATE TABLE `change` (
	`id` text PRIMARY KEY,
	`company_id` text NOT NULL,
	`entity` text NOT NULL,
	`entity_id` text NOT NULL,
	`seq` integer NOT NULL,
	`expense_id` text,
	`member_id` text NOT NULL,
	`kind` text NOT NULL,
	`before` text,
	`after` text,
	`at` integer NOT NULL,
	CONSTRAINT `fk_change_company_id_company_id_fk` FOREIGN KEY (`company_id`) REFERENCES `company`(`id`)
);
--> statement-breakpoint
CREATE TABLE `claim` (
	`id` text PRIMARY KEY,
	`company_id` text NOT NULL,
	`member_id` text NOT NULL,
	`no` integer NOT NULL,
	`sent_at` integer NOT NULL,
	CONSTRAINT `fk_claim_company_id_company_id_fk` FOREIGN KEY (`company_id`) REFERENCES `company`(`id`),
	CONSTRAINT `fk_claim_member_id_member_id_fk` FOREIGN KEY (`member_id`) REFERENCES `member`(`id`)
);
--> statement-breakpoint
CREATE TABLE `comment` (
	`id` text PRIMARY KEY,
	`company_id` text NOT NULL,
	`claim_id` text NOT NULL,
	`expense_id` text,
	`member_id` text NOT NULL,
	`body` text NOT NULL,
	`at` integer NOT NULL,
	CONSTRAINT `fk_comment_company_id_company_id_fk` FOREIGN KEY (`company_id`) REFERENCES `company`(`id`)
);
--> statement-breakpoint
CREATE TABLE `company` (
	`id` text PRIMARY KEY,
	`name` text NOT NULL,
	`currency` text NOT NULL,
	`time_zone` text NOT NULL,
	`distance_unit` text NOT NULL,
	`owner_limit` integer NOT NULL,
	`next_claim_no` integer NOT NULL,
	`next_export_no` integer NOT NULL,
	`csv_columns` text NOT NULL,
	`version` integer NOT NULL,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `email` (
	`id` text PRIMARY KEY,
	`day` text NOT NULL,
	`kind` text NOT NULL,
	`once` text UNIQUE,
	`status` text NOT NULL,
	`at` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `expense` (
	`id` text PRIMARY KEY,
	`company_id` text NOT NULL,
	`member_id` text NOT NULL,
	`claim_id` text,
	`date` text NOT NULL,
	`shop` text NOT NULL,
	`purpose` text NOT NULL,
	`category_id` text NOT NULL,
	`currency` text NOT NULL,
	`amount` integer NOT NULL,
	`home_amount` integer,
	`rate_micros` integer,
	`rate_date` text,
	`rate_by` text,
	`splits` text NOT NULL,
	`people` integer NOT NULL,
	`nights` integer NOT NULL,
	`days` integer NOT NULL,
	`from_place` text NOT NULL,
	`to_place` text NOT NULL,
	`distance_tenths` integer NOT NULL,
	`receipt_id` text,
	`statement` text NOT NULL,
	`reason` text NOT NULL,
	`flags` text NOT NULL,
	`share_group` text,
	`corrects_id` text,
	`step` text NOT NULL,
	`step_since` integer NOT NULL,
	`owner_ok` integer NOT NULL,
	`return_reason` text NOT NULL,
	`returned_by` text,
	`account` text NOT NULL,
	`export_id` text,
	`rev` integer NOT NULL,
	`created_at` integer NOT NULL,
	CONSTRAINT `fk_expense_company_id_company_id_fk` FOREIGN KEY (`company_id`) REFERENCES `company`(`id`),
	CONSTRAINT `fk_expense_member_id_member_id_fk` FOREIGN KEY (`member_id`) REFERENCES `member`(`id`),
	CONSTRAINT `fk_expense_claim_id_claim_id_fk` FOREIGN KEY (`claim_id`) REFERENCES `claim`(`id`),
	CONSTRAINT `fk_expense_receipt_id_receipt_id_fk` FOREIGN KEY (`receipt_id`) REFERENCES `receipt`(`id`)
);
--> statement-breakpoint
CREATE TABLE `export` (
	`id` text PRIMARY KEY,
	`company_id` text NOT NULL,
	`no` integer NOT NULL,
	`status` text NOT NULL,
	`created_by` text NOT NULL,
	`created_at` integer NOT NULL,
	`exported_at` integer,
	`paid_on` text,
	`paid_by` text,
	`rev` integer NOT NULL,
	CONSTRAINT `fk_export_company_id_company_id_fk` FOREIGN KEY (`company_id`) REFERENCES `company`(`id`)
);
--> statement-breakpoint
CREATE TABLE `invitation` (
	`id` text PRIMARY KEY,
	`company_id` text NOT NULL,
	`email` text NOT NULL,
	`role` text NOT NULL,
	`manager_id` text,
	`token_hash` text NOT NULL UNIQUE,
	`invited_by` text NOT NULL,
	`expires_at` integer NOT NULL,
	`used_at` integer,
	`canceled_at` integer,
	`created_at` integer NOT NULL,
	CONSTRAINT `fk_invitation_company_id_company_id_fk` FOREIGN KEY (`company_id`) REFERENCES `company`(`id`)
);
--> statement-breakpoint
CREATE TABLE `member` (
	`id` text PRIMARY KEY,
	`company_id` text NOT NULL,
	`user_id` text,
	`name` text NOT NULL,
	`email` text NOT NULL,
	`role` text NOT NULL,
	`manager_id` text,
	`active` integer NOT NULL,
	`away_until` text,
	`stand_in_id` text,
	`opened_at` integer NOT NULL,
	`created_at` integer NOT NULL,
	CONSTRAINT `fk_member_company_id_company_id_fk` FOREIGN KEY (`company_id`) REFERENCES `company`(`id`),
	CONSTRAINT `fk_member_user_id_user_id_fk` FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON DELETE SET NULL
);
--> statement-breakpoint
CREATE TABLE `project` (
	`id` text PRIMARY KEY,
	`company_id` text NOT NULL,
	`name` text NOT NULL,
	`active` integer NOT NULL,
	`sort` integer NOT NULL,
	CONSTRAINT `fk_project_company_id_company_id_fk` FOREIGN KEY (`company_id`) REFERENCES `company`(`id`)
);
--> statement-breakpoint
CREATE TABLE `rate` (
	`id` text PRIMARY KEY,
	`company_id` text NOT NULL,
	`kind` text NOT NULL,
	`code` text NOT NULL,
	`from_date` text NOT NULL,
	`micros` integer NOT NULL,
	`typed_by` text NOT NULL,
	`at` integer NOT NULL,
	CONSTRAINT `fk_rate_company_id_company_id_fk` FOREIGN KEY (`company_id`) REFERENCES `company`(`id`)
);
--> statement-breakpoint
CREATE TABLE `receipt` (
	`id` text PRIMARY KEY,
	`company_id` text NOT NULL,
	`member_id` text NOT NULL,
	`hash` text NOT NULL,
	`type` text NOT NULL,
	`size` integer NOT NULL,
	`key` text NOT NULL,
	`name` text NOT NULL,
	`created_at` integer NOT NULL,
	CONSTRAINT `fk_receipt_company_id_company_id_fk` FOREIGN KEY (`company_id`) REFERENCES `company`(`id`),
	CONSTRAINT `fk_receipt_member_id_member_id_fk` FOREIGN KEY (`member_id`) REFERENCES `member`(`id`)
);
--> statement-breakpoint
CREATE TABLE `rule` (
	`id` text PRIMARY KEY,
	`company_id` text NOT NULL,
	`words` text NOT NULL,
	`kind` text NOT NULL,
	`category_id` text,
	`limit_amount` integer NOT NULL,
	`active` integer NOT NULL,
	`sort` integer NOT NULL,
	CONSTRAINT `fk_rule_company_id_company_id_fk` FOREIGN KEY (`company_id`) REFERENCES `company`(`id`)
);
--> statement-breakpoint
CREATE INDEX `approval_company` ON `approval` (`company_id`);--> statement-breakpoint
CREATE INDEX `category_company` ON `category` (`company_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `change_entity_seq` ON `change` (`entity`,`entity_id`,`seq`);--> statement-breakpoint
CREATE INDEX `change_company` ON `change` (`company_id`,`at`);--> statement-breakpoint
CREATE UNIQUE INDEX `claim_company_no` ON `claim` (`company_id`,`no`);--> statement-breakpoint
CREATE INDEX `comment_company` ON `comment` (`company_id`);--> statement-breakpoint
CREATE INDEX `email_day` ON `email` (`day`);--> statement-breakpoint
CREATE INDEX `expense_company_date` ON `expense` (`company_id`,`date`);--> statement-breakpoint
CREATE INDEX `expense_claim` ON `expense` (`claim_id`);--> statement-breakpoint
CREATE INDEX `expense_receipt` ON `expense` (`receipt_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `export_company_no` ON `export` (`company_id`,`no`);--> statement-breakpoint
CREATE INDEX `invitation_company` ON `invitation` (`company_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `member_company_user` ON `member` (`company_id`,`user_id`);--> statement-breakpoint
CREATE INDEX `member_user` ON `member` (`user_id`);--> statement-breakpoint
CREATE INDEX `project_company` ON `project` (`company_id`);--> statement-breakpoint
CREATE INDEX `rate_company` ON `rate` (`company_id`);--> statement-breakpoint
CREATE INDEX `receipt_company` ON `receipt` (`company_id`);--> statement-breakpoint
CREATE INDEX `rule_company` ON `rule` (`company_id`);
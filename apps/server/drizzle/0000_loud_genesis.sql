CREATE TYPE "public"."composition_source" AS ENUM('agent', 'preset', 'closed');--> statement-breakpoint
CREATE TYPE "public"."edition_state" AS ENUM('pending', 'live', 'binding', 'published');--> statement-breakpoint
CREATE TYPE "public"."fragment_type" AS ENUM('word', 'sentence', 'handwriting');--> statement-breakpoint
CREATE TYPE "public"."moderation_state" AS ENUM('pending', 'pass', 'reject');--> statement-breakpoint
CREATE TYPE "public"."report_status" AS ENUM('open', 'closed');--> statement-breakpoint
CREATE TYPE "public"."site_status" AS ENUM('active', 'revoked');--> statement-breakpoint
CREATE TABLE "binding_runs" (
	"id" serial PRIMARY KEY NOT NULL,
	"edition_date" text NOT NULL,
	"step" text NOT NULL,
	"status" text NOT NULL,
	"input" jsonb,
	"output" jsonb,
	"model" text,
	"tokens" integer,
	"at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "compositions" (
	"id" serial PRIMARY KEY NOT NULL,
	"edition_date" text NOT NULL,
	"revision" integer NOT NULL,
	"doc" jsonb NOT NULL,
	"lint" jsonb,
	"fingerprint" jsonb,
	"chosen" boolean DEFAULT false NOT NULL,
	"at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "editions" (
	"date" text PRIMARY KEY NOT NULL,
	"no" integer NOT NULL,
	"state" "edition_state" DEFAULT 'pending' NOT NULL,
	"sunrise_at" timestamp with time zone NOT NULL,
	"sunset_at" timestamp with time zone NOT NULL,
	"hard_deadline_at" timestamp with time zone NOT NULL,
	"revision" integer DEFAULT 0 NOT NULL,
	"seed" text NOT NULL,
	"question_text" text,
	"spec_path" text,
	"composition_source" "composition_source",
	"published_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "fragments" (
	"id" text PRIMARY KEY NOT NULL,
	"edition_date" text NOT NULL,
	"type" "fragment_type" NOT NULL,
	"text" text DEFAULT '' NOT NULL,
	"cells" jsonb,
	"device_id" text NOT NULL,
	"site_id" text NOT NULL,
	"moderation" "moderation_state" DEFAULT 'pending' NOT NULL,
	"received_at" timestamp with time zone NOT NULL,
	"deleted_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "ops_actions" (
	"id" serial PRIMARY KEY NOT NULL,
	"kind" text NOT NULL,
	"target" jsonb NOT NULL,
	"note" text,
	"at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "placements" (
	"edition_date" text NOT NULL,
	"revision" integer NOT NULL,
	"fragment_id" text NOT NULL,
	"layer_id" text NOT NULL,
	"bbox" integer[] NOT NULL,
	CONSTRAINT "placements_edition_date_revision_fragment_id_layer_id_pk" PRIMARY KEY("edition_date","revision","fragment_id","layer_id")
);
--> statement-breakpoint
CREATE TABLE "rate_limits" (
	"key" text PRIMARY KEY NOT NULL,
	"points" integer DEFAULT 0 NOT NULL,
	"expire" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "reports" (
	"id" text PRIMARY KEY NOT NULL,
	"edition_date" text NOT NULL,
	"layer" text,
	"fragment_id" text,
	"reason" text NOT NULL,
	"device_id" text,
	"status" "report_status" DEFAULT 'open' NOT NULL,
	"at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "sites" (
	"id" text PRIMARY KEY NOT NULL,
	"key_public" text NOT NULL,
	"name" text NOT NULL,
	"allowed_origins" text[] DEFAULT '{}'::text[] NOT NULL,
	"show_name" boolean DEFAULT false NOT NULL,
	"status" "site_status" DEFAULT 'active' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "sites_key_public_unique" UNIQUE("key_public")
);
--> statement-breakpoint
CREATE INDEX "fragments_edition_idx" ON "fragments" USING btree ("edition_date","moderation");--> statement-breakpoint
CREATE INDEX "fragments_device_idx" ON "fragments" USING btree ("edition_date","device_id");--> statement-breakpoint
CREATE UNIQUE INDEX "fragments_word_once" ON "fragments" USING btree ("edition_date","device_id","text") WHERE "fragments"."type" = 'word' and "fragments"."deleted_at" is null;
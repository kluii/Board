CREATE TABLE IF NOT EXISTS "board_activities" (
	"id" text PRIMARY KEY NOT NULL,
	"board_id" text NOT NULL,
	"actor_id" text,
	"action" text NOT NULL,
	"summary" text NOT NULL,
	"via_mcp" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "board_activities_board_id_boards_id_fk" FOREIGN KEY ("board_id") REFERENCES "public"."boards"("id") ON DELETE cascade ON UPDATE no action,
	CONSTRAINT "board_activities_actor_id_user_id_fk" FOREIGN KEY ("actor_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "board_activities_board_created_idx" ON "board_activities" USING btree ("board_id","created_at");

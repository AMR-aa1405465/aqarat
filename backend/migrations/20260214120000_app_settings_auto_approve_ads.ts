import type { Knex } from "knex";

export async function up(knex: Knex): Promise<void> {
  await knex.schema.createTable("app_settings", (table) => {
    table.increments("id").primary();
    // If true, new ads/pins go live immediately. If false, they require manager approval.
    table.boolean("auto_approve_ads").notNullable().defaultTo(false);
    table.timestamps(true, true);
  });

  // Single-row settings table (id = 1).
  await knex("app_settings").insert({ auto_approve_ads: false });
}

export async function down(knex: Knex): Promise<void> {
  await knex.schema.dropTableIfExists("app_settings");
}


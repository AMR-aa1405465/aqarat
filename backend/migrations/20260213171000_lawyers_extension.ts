import type { Knex } from "knex";

export async function up(knex: Knex): Promise<void> {
  await knex.schema.alterTable("lawyers", (table) => {
    table.string("extension").nullable();
  });
}

export async function down(knex: Knex): Promise<void> {
  await knex.schema.alterTable("lawyers", (table) => {
    table.dropColumn("extension");
  });
}

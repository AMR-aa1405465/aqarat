import type { Knex } from "knex";

export async function up(knex: Knex): Promise<void> {
  await knex.schema.table("locations", (table) => {
    table.text("districts_geojson").nullable();
  });
}

export async function down(knex: Knex): Promise<void> {
  await knex.schema.table("locations", (table) => {
    table.dropColumn("districts_geojson");
  });
}


import type { Knex } from "knex";

export async function up(knex: Knex): Promise<void> {
  await knex.schema.table("locations", (table) => {
    table.string("geofence_border_color").nullable(); // hex like #0A0A0A
    table.integer("geofence_border_weight").nullable(); // leaflet stroke weight
  });
}

export async function down(knex: Knex): Promise<void> {
  await knex.schema.table("locations", (table) => {
    table.dropColumn("geofence_border_color");
    table.dropColumn("geofence_border_weight");
  });
}


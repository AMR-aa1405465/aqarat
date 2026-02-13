import type { Knex } from "knex";

export async function up(knex: Knex): Promise<void> {
  await knex.schema.table("locations", (table) => {
    table.string("geofence_street_border_color").nullable();
    table.integer("geofence_street_border_weight").nullable();
    table.string("geofence_street_border_dash").nullable(); // e.g. "6 6" or "2 6"

    table.string("geofence_satellite_border_color").nullable();
    table.integer("geofence_satellite_border_weight").nullable();
    table.string("geofence_satellite_border_dash").nullable();
  });
}

export async function down(knex: Knex): Promise<void> {
  await knex.schema.table("locations", (table) => {
    table.dropColumn("geofence_street_border_color");
    table.dropColumn("geofence_street_border_weight");
    table.dropColumn("geofence_street_border_dash");
    table.dropColumn("geofence_satellite_border_color");
    table.dropColumn("geofence_satellite_border_weight");
    table.dropColumn("geofence_satellite_border_dash");
  });
}


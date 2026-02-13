import type { Knex } from "knex";

export async function up(knex: Knex): Promise<void> {
  // 1. Create new table with updated enum
  await knex.schema.createTable("locations_new", (table) => {
    table.increments("id").primary();
    table.string("name_en").notNullable();
    table.string("name_ar").notNullable();
    table.enum("type", ["map", "image", "pdf", "svg"]).notNullable(); // Added 'pdf' and 'svg'
    table.double("map_center_lat").nullable();
    table.double("map_center_lng").nullable();
    table.integer("map_zoom").nullable();
    table.text("geofence_geojson").nullable();
    table.string("image_url").nullable();
    table.timestamps(true, true);
  });

  // 2. Copy data from old table to new table
  const rows = await knex("locations").select("*");
  if (rows.length > 0) {
    await knex("locations_new").insert(rows);
  }

  // 3. Drop old table
  // We need to disable foreign key constraints temporarily because 'pins' table references 'locations'
  await knex.raw("PRAGMA foreign_keys = OFF");
  await knex.schema.dropTable("locations");
  
  // 4. Rename new table to old table name
  await knex.schema.renameTable("locations_new", "locations");
  await knex.raw("PRAGMA foreign_keys = ON");
}

export async function down(knex: Knex): Promise<void> {
  // Revert changes
  await knex.schema.createTable("locations_old", (table) => {
    table.increments("id").primary();
    table.string("name_en").notNullable();
    table.string("name_ar").notNullable();
    table.enum("type", ["map", "image"]).notNullable(); // Reverted to original
    table.double("map_center_lat").nullable();
    table.double("map_center_lng").nullable();
    table.integer("map_zoom").nullable();
    table.text("geofence_geojson").nullable();
    table.string("image_url").nullable();
    table.timestamps(true, true);
  });

  // Copy data back, filtering out 'pdf' and 'svg' types if any (or they will fail)
  const rows = await knex("locations").whereIn("type", ["map", "image"]).select("*");
  if (rows.length > 0) {
    await knex("locations_old").insert(rows);
  }

  await knex.raw("PRAGMA foreign_keys = OFF");
  await knex.schema.dropTable("locations");
  await knex.schema.renameTable("locations_old", "locations");
  await knex.raw("PRAGMA foreign_keys = ON");
}

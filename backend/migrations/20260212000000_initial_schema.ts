import type { Knex } from "knex";

export async function up(knex: Knex): Promise<void> {
  await knex.schema.createTable("locations", (table) => {
    table.increments("id").primary();
    table.string("name_en").notNullable();
    table.string("name_ar").notNullable();
    table.enum("type", ["map", "image"]).notNullable();
    table.double("map_center_lat").nullable();
    table.double("map_center_lng").nullable();
    table.integer("map_zoom").nullable();
    table.text("geofence_geojson").nullable(); // Store as JSON string
    table.string("image_url").nullable();
    table.timestamps(true, true);
  });

  await knex.schema.createTable("pins", (table) => {
    table.increments("id").primary();
    table
      .integer("location_id")
      .unsigned()
      .references("id")
      .inTable("locations")
      .onDelete("CASCADE");
    table.enum("mode", ["map", "image"]).notNullable();
    table.double("lat").nullable();
    table.double("lng").nullable();
    table.double("x_norm").nullable();
    table.double("y_norm").nullable();
    table.string("title").nullable();
    table.string("developer_name").notNullable();
    table.text("offers_text").nullable();
    table.string("owner_auth_hash").notNullable();
    table.string("owner_phone_e164").notNullable();
    table
      .enum("status", ["active", "hidden", "pending"])
      .defaultTo("active")
      .notNullable();
    table.timestamps(true, true);
  });

  await knex.schema.createTable("properties", (table) => {
    table.increments("id").primary();
    table
      .integer("pin_id")
      .unsigned()
      .references("id")
      .inTable("pins")
      .onDelete("CASCADE");
    table
      .enum("property_type", [
        "apartment",
        "duplex",
        "villa",
        "penthouse",
        "other",
      ])
      .notNullable();
    table.integer("price").notNullable();
    table.string("currency").defaultTo("QAR").notNullable();
    table.double("size_sqm").notNullable();
    table.string("level").notNullable();
    table.integer("bedrooms").notNullable();
    table.integer("bathrooms").nullable();
    table
      .enum("finished_status", ["finished", "unfinished", "semi"])
      .notNullable();
    table.boolean("installment_available").defaultTo(false).notNullable();
    table.text("notes").nullable();
    table.timestamps(true, true);
  });

  await knex.schema.createTable("managers", (table) => {
    table.increments("id").primary();
    table.string("username").unique().notNullable();
    table.string("password_hash").notNullable();
    table.timestamps(true, true);
  });
}

export async function down(knex: Knex): Promise<void> {
  await knex.schema.dropTableIfExists("managers");
  await knex.schema.dropTableIfExists("properties");
  await knex.schema.dropTableIfExists("pins");
  await knex.schema.dropTableIfExists("locations");
}

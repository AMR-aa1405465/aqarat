import type { Knex } from "knex";

export async function up(knex: Knex): Promise<void> {
  await knex.schema.createTable("lawyers", (table) => {
    table.increments("id").primary();
    table.string("name").notNullable();
    table.string("phone_e164").notNullable();
    table.string("office_number").nullable();
    table.string("pin_hash").notNullable(); // 8-digit PIN hashed with argon2
    table.timestamps(true, true);
  });
}

export async function down(knex: Knex): Promise<void> {
  await knex.schema.dropTableIfExists("lawyers");
}

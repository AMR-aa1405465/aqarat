import type { Knex } from "knex";

const CHARS = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ";

function randomAlphanumeric(length: number): string {
  let s = "";
  for (let i = 0; i < length; i++) {
    s += CHARS[Math.floor(Math.random() * CHARS.length)];
  }
  return s;
}

export async function up(knex: Knex): Promise<void> {
  await knex.schema.alterTable("pins", (table) => {
    table.string("ad_number", 10).nullable().unique();
  });

  // Backfill existing pins with unique 10-char alphanumeric
  const rows = await knex("pins").select("id");
  const seen = new Set<string>();
  for (const row of rows) {
    let ad: string;
    do {
      ad = randomAlphanumeric(10);
    } while (seen.has(ad));
    seen.add(ad);
    await knex("pins").where({ id: row.id }).update({ ad_number: ad });
  }
}

export async function down(knex: Knex): Promise<void> {
  await knex.schema.alterTable("pins", (table) => {
    table.dropColumn("ad_number");
  });
}

import type { Knex } from 'knex';

const PROPERTY_TYPES = ['land', 'apartment', 'duplex', 'villa', 'penthouse', 'other'] as const;
const FINISHED_STATUS = [
  'not_finished',
  'half_finished',
  'three_quarter_finished',
  'super_lux',
  'ultra_super_lux',
] as const;

export async function up(knex: Knex): Promise<void> {
  const isSqlite = knex.client.config.client === 'sqlite3';

  if (isSqlite) {
    // SQLite: recreate table to change CHECK on property_type
    await knex.schema.raw(`
      CREATE TABLE properties_new (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        pin_id INTEGER NOT NULL REFERENCES pins(id) ON DELETE CASCADE,
        property_type TEXT NOT NULL CHECK(property_type IN (${PROPERTY_TYPES.map((v) => `'${v}'`).join(',')})),
        price INTEGER NOT NULL,
        currency TEXT NOT NULL DEFAULT 'QAR',
        size_sqm REAL NOT NULL,
        level TEXT NOT NULL,
        bedrooms INTEGER NOT NULL,
        bathrooms INTEGER,
        finished_status TEXT NOT NULL CHECK(finished_status IN (${FINISHED_STATUS.map((v) => `'${v}'`).join(',')})),
        installment_available INTEGER NOT NULL DEFAULT 0,
        notes TEXT,
        created_at datetime,
        updated_at datetime,
        price_on_ask INTEGER NOT NULL DEFAULT 0
      )
    `);

    await knex.schema.raw(`
      INSERT INTO properties_new (id, pin_id, property_type, price, currency, size_sqm, level, bedrooms, bathrooms, finished_status, installment_available, notes, created_at, updated_at, price_on_ask)
      SELECT id, pin_id, property_type, price, currency, size_sqm, level, bedrooms, bathrooms, finished_status, installment_available, notes, created_at, updated_at, price_on_ask
      FROM properties
    `);

    await knex.schema.dropTable('properties');
    await knex.schema.raw('ALTER TABLE properties_new RENAME TO properties');

    // Recreate indexes (see 20260214001000_add_filter_indexes.ts)
    await knex.schema.alterTable('properties', (table) => {
      table.index(['pin_id'], 'properties_pin_id_idx');
      table.index(['pin_id', 'price'], 'properties_pin_price_idx');
      table.index(['pin_id', 'bedrooms'], 'properties_pin_bedrooms_idx');
      table.index(['pin_id', 'finished_status'], 'properties_pin_finished_status_idx');
      table.index(['pin_id', 'property_type'], 'properties_pin_property_type_idx');
      table.index(['pin_id', 'installment_available'], 'properties_pin_installment_idx');
    });
    return;
  }

  // Non-sqlite: best-effort CHECK update (if used)
  try {
    await knex.raw(`ALTER TABLE properties DROP CONSTRAINT IF EXISTS properties_property_type_check`);
    await knex.raw(`
      ALTER TABLE properties ADD CONSTRAINT properties_property_type_check
      CHECK (property_type IN (${PROPERTY_TYPES.map((v) => `'${v}'`).join(',')}));
    `);
  } catch {
    // Ignore if constraint name differs or if column is an enum type
  }
}

export async function down(knex: Knex): Promise<void> {
  const isSqlite = knex.client.config.client === 'sqlite3';
  const OLD_PROPERTY_TYPES = ['apartment', 'duplex', 'villa', 'penthouse', 'other'] as const;

  if (isSqlite) {
    // Note: if rows exist with property_type='land', down migration would fail to reinsert.
    // We keep it strict on purpose.
    await knex.schema.alterTable('properties', (table) => {
      table.dropIndex(['pin_id', 'installment_available'], 'properties_pin_installment_idx');
      table.dropIndex(['pin_id', 'property_type'], 'properties_pin_property_type_idx');
      table.dropIndex(['pin_id', 'finished_status'], 'properties_pin_finished_status_idx');
      table.dropIndex(['pin_id', 'bedrooms'], 'properties_pin_bedrooms_idx');
      table.dropIndex(['pin_id', 'price'], 'properties_pin_price_idx');
      table.dropIndex(['pin_id'], 'properties_pin_id_idx');
    });

    await knex.schema.raw(`
      CREATE TABLE properties_old (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        pin_id INTEGER NOT NULL REFERENCES pins(id) ON DELETE CASCADE,
        property_type TEXT NOT NULL CHECK(property_type IN (${OLD_PROPERTY_TYPES.map((v) => `'${v}'`).join(',')})),
        price INTEGER NOT NULL,
        currency TEXT NOT NULL DEFAULT 'QAR',
        size_sqm REAL NOT NULL,
        level TEXT NOT NULL,
        bedrooms INTEGER NOT NULL,
        bathrooms INTEGER,
        finished_status TEXT NOT NULL CHECK(finished_status IN (${FINISHED_STATUS.map((v) => `'${v}'`).join(',')})),
        installment_available INTEGER NOT NULL DEFAULT 0,
        notes TEXT,
        created_at datetime,
        updated_at datetime,
        price_on_ask INTEGER NOT NULL DEFAULT 0
      )
    `);

    await knex.schema.raw(`
      INSERT INTO properties_old (id, pin_id, property_type, price, currency, size_sqm, level, bedrooms, bathrooms, finished_status, installment_available, notes, created_at, updated_at, price_on_ask)
      SELECT id, pin_id, property_type, price, currency, size_sqm, level, bedrooms, bathrooms, finished_status, installment_available, notes, created_at, updated_at, price_on_ask
      FROM properties
    `);

    await knex.schema.dropTable('properties');
    await knex.schema.raw('ALTER TABLE properties_old RENAME TO properties');

    await knex.schema.alterTable('properties', (table) => {
      table.index(['pin_id'], 'properties_pin_id_idx');
      table.index(['pin_id', 'price'], 'properties_pin_price_idx');
      table.index(['pin_id', 'bedrooms'], 'properties_pin_bedrooms_idx');
      table.index(['pin_id', 'finished_status'], 'properties_pin_finished_status_idx');
      table.index(['pin_id', 'property_type'], 'properties_pin_property_type_idx');
      table.index(['pin_id', 'installment_available'], 'properties_pin_installment_idx');
    });
    return;
  }

  try {
    await knex.raw(`ALTER TABLE properties DROP CONSTRAINT IF EXISTS properties_property_type_check`);
    await knex.raw(`
      ALTER TABLE properties ADD CONSTRAINT properties_property_type_check
      CHECK (property_type IN (${OLD_PROPERTY_TYPES.map((v) => `'${v}'`).join(',')}));
    `);
  } catch {
    // Ignore
  }
}


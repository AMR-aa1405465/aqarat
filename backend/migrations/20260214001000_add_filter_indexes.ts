import type { Knex } from 'knex';

export async function up(knex: Knex): Promise<void> {
  await knex.schema.alterTable('pins', (table) => {
    table.index(['location_id', 'status'], 'pins_location_status_idx');
    table.index(['location_id', 'status', 'developer_name'], 'pins_location_status_developer_idx');
  });

  await knex.schema.alterTable('properties', (table) => {
    table.index(['pin_id'], 'properties_pin_id_idx');
    table.index(['pin_id', 'price'], 'properties_pin_price_idx');
    table.index(['pin_id', 'bedrooms'], 'properties_pin_bedrooms_idx');
    table.index(['pin_id', 'finished_status'], 'properties_pin_finished_status_idx');
    table.index(['pin_id', 'property_type'], 'properties_pin_property_type_idx');
    table.index(['pin_id', 'installment_available'], 'properties_pin_installment_idx');
  });
}

export async function down(knex: Knex): Promise<void> {
  await knex.schema.alterTable('properties', (table) => {
    table.dropIndex(['pin_id', 'installment_available'], 'properties_pin_installment_idx');
    table.dropIndex(['pin_id', 'property_type'], 'properties_pin_property_type_idx');
    table.dropIndex(['pin_id', 'finished_status'], 'properties_pin_finished_status_idx');
    table.dropIndex(['pin_id', 'bedrooms'], 'properties_pin_bedrooms_idx');
    table.dropIndex(['pin_id', 'price'], 'properties_pin_price_idx');
    table.dropIndex(['pin_id'], 'properties_pin_id_idx');
  });

  await knex.schema.alterTable('pins', (table) => {
    table.dropIndex(['location_id', 'status', 'developer_name'], 'pins_location_status_developer_idx');
    table.dropIndex(['location_id', 'status'], 'pins_location_status_idx');
  });
}

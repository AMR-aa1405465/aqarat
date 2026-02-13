import type { Knex } from 'knex';

export async function up(knex: Knex): Promise<void> {
  await knex.schema.alterTable('pins', (table) => {
    table.string('whatsapp_phone_e164').nullable();
  });
}

export async function down(knex: Knex): Promise<void> {
  await knex.schema.alterTable('pins', (table) => {
    table.dropColumn('whatsapp_phone_e164');
  });
}

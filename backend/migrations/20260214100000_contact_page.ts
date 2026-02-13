import type { Knex } from "knex";

const DEFAULT_WHY_EN = "We built this website to help you discover properties and connect with property lawyers in one place.";
const DEFAULT_WHY_AR = "أنشأنا هذا الموقع لمساعدتك في اكتشاف العقارات والتواصل مع محامي العقارات في مكان واحد.";
const DEFAULT_DEV_EN = "For any violation or problem you are facing, please contact the developer.";
const DEFAULT_DEV_AR = "لأي مخالفة أو مشكلة تواجهها، يرجى التواصل مع المطور.";
const DEFAULT_TAB_EN = "Contact us";
const DEFAULT_TAB_AR = "اتصل بنا";

export async function up(knex: Knex): Promise<void> {
  await knex.schema.createTable("contact_page", (table) => {
    table.increments("id").primary();
    table.text("why_we_built_en").nullable();
    table.text("why_we_built_ar").nullable();
    table.text("developer_about_en").nullable();
    table.text("developer_about_ar").nullable();
    table.string("developer_contact_phone").nullable();
    table.string("tab_label_en").nullable();
    table.string("tab_label_ar").nullable();
    table.timestamps(true, true);
  });

  await knex("contact_page").insert({
    why_we_built_en: DEFAULT_WHY_EN,
    why_we_built_ar: DEFAULT_WHY_AR,
    developer_about_en: DEFAULT_DEV_EN,
    developer_about_ar: DEFAULT_DEV_AR,
    developer_contact_phone: null,
    tab_label_en: DEFAULT_TAB_EN,
    tab_label_ar: DEFAULT_TAB_AR,
  });
}

export async function down(knex: Knex): Promise<void> {
  await knex.schema.dropTableIfExists("contact_page");
}

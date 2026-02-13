import express from 'express';
import db from '../db/knex';
const router = express.Router();
router.get('/', async (_req, res) => {
    const row = await db('contact_page').first();
    if (!row) {
        return res.json({
            why_we_built_en: '',
            why_we_built_ar: '',
            developer_about_en: '',
            developer_about_ar: '',
            developer_contact_phone: null,
            tab_label_en: 'Contact us',
            tab_label_ar: 'اتصل بنا',
        });
    }
    res.json({
        why_we_built_en: row.why_we_built_en ?? '',
        why_we_built_ar: row.why_we_built_ar ?? '',
        developer_about_en: row.developer_about_en ?? '',
        developer_about_ar: row.developer_about_ar ?? '',
        developer_contact_phone: row.developer_contact_phone ?? null,
        tab_label_en: row.tab_label_en ?? 'Contact us',
        tab_label_ar: row.tab_label_ar ?? 'اتصل بنا',
    });
});
export default router;

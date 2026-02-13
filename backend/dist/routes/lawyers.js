import express from 'express';
import db from '../db/knex';
import argon2 from 'argon2';
import { z } from 'zod';
import rateLimit from 'express-rate-limit';
const router = express.Router();
const createLawyerLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 15,
    message: { error: 'Too many requests, please try again later' },
    standardHeaders: true,
    legacyHeaders: false,
});
const CreateLawyerSchema = z.object({
    name: z.string().min(1).max(200),
    phone_e164: z.string().min(8).max(20).regex(/^\+?[0-9]+$/, 'Phone must be digits with optional +'),
    office_number: z.string().max(100).nullable().optional(),
    extension: z.string().max(20).nullable().optional(),
    pin: z.string().length(8).regex(/^[0-9]{8}$/, 'PIN must be exactly 8 digits'),
});
// Normalize to E.164 (ensure leading +)
function toE164(phone) {
    const digits = phone.replace(/\D/g, '');
    return digits ? `+${digits}` : phone;
}
router.get('/', async (_req, res) => {
    try {
        const rows = await db('lawyers')
            .select('id', 'name', 'phone_e164', 'office_number', 'extension', 'created_at', 'updated_at')
            .orderBy('name');
        res.json(rows);
    }
    catch (err) {
        console.error('Lawyers list error:', err);
        res.status(500).json({ error: 'Failed to list lawyers' });
    }
});
router.post('/', createLawyerLimiter, async (req, res) => {
    try {
        const raw = { ...req.body, phone_e164: req.body.phone_e164 ? toE164(req.body.phone_e164) : req.body.phone_e164 };
        const data = CreateLawyerSchema.parse(raw);
        const pinHash = await argon2.hash(data.pin, { type: argon2.argon2id });
        await db('lawyers').insert({
            name: data.name,
            phone_e164: data.phone_e164,
            office_number: data.office_number || null,
            extension: data.extension?.trim() || null,
            pin_hash: pinHash,
        });
        const [created] = await db('lawyers')
            .select('id', 'name', 'phone_e164', 'office_number', 'extension', 'created_at', 'updated_at')
            .where({ phone_e164: data.phone_e164 })
            .orderBy('id', 'desc')
            .limit(1);
        res.status(201).json(created);
    }
    catch (err) {
        if (err.name === 'ZodError') {
            return res.status(400).json({ error: 'Validation error' });
        }
        console.error('Create lawyer error:', err);
        res.status(500).json({ error: 'Failed to create lawyer' });
    }
});
export default router;

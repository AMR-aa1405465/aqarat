import express from 'express';
import db from '../db/knex';
import { OwnerPinUpdateSchema, PinSchema, PinUpdateSchema, PropertySchema, PropertyUpdateSchema } from './validation';
import { ownerAuth, managerAuth } from '../auth/middleware';
import { normalizePhone, getOwnerSecret } from '../auth/utils';
import { isPointInGeoFence, isPointInImageBounds } from '../geo/validation';
import { createOwnerToken } from '../auth/jwt';
import argon2 from 'argon2';
import rateLimit from 'express-rate-limit';
import { ZodError } from 'zod';
import { stripLinksFromText } from '../utils/textSanitizer';

const router = express.Router();

const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 5,
  message: { error: 'Too many attempts, please try again later' },
  standardHeaders: true,
  legacyHeaders: false,
});

const createPinLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 20,
  message: { error: 'Too many create-pin requests, please try again later' },
  standardHeaders: true,
  legacyHeaders: false,
});

const AD_NUMBER_CHARS = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ';
function generateAdNumber(): string {
  let s = '';
  for (let i = 0; i < 10; i++) {
    s += AD_NUMBER_CHARS[Math.floor(Math.random() * AD_NUMBER_CHARS.length)];
  }
  return s;
}

async function generateUniqueAdNumber(trx: any): Promise<string> {
  for (let attempt = 0; attempt < 20; attempt++) {
    const ad = generateAdNumber();
    const existing = await trx('pins').where({ ad_number: ad }).first();
    if (!existing) return ad;
  }
  throw new Error('Could not generate unique ad_number');
}

async function getAutoApproveAds(): Promise<boolean> {
  // Prefer DB setting. Fallback to env for backward compatibility / before migrations.
  try {
    const row: any = await db('app_settings').first();
    if (!row) {
      // Create a default row if missing (manual approval).
      await db('app_settings').insert({ auto_approve_ads: false });
      const created: any = await db('app_settings').first();
      return Boolean(created?.auto_approve_ads);
    }
    return Boolean(row.auto_approve_ads);
  } catch {
    // MODERATION_ENABLED=true => manual approval => auto_approve_ads=false
    return process.env.MODERATION_ENABLED !== 'true';
  }
}

// Public: Get pins for a location with filters
router.get('/location/:locationId', async (req, res) => {
  const { locationId } = req.params;
  const { 
    property_type, 
    installment_available, 
    bedrooms_min, 
    bedrooms_max, 
    price_min, 
    price_max, 
    size_min, 
    size_max, 
    finished_status, 
    developer_q 
  } = req.query;

  let query = db('pins')
    .select('pins.*')
    .count('properties.id as matching_count')
    .select(db.raw('MIN(properties.price) as min_price'))
    .select(db.raw("(SELECT property_type FROM properties p2 WHERE p2.pin_id = pins.id ORDER BY p2.price ASC LIMIT 1) as min_price_type"))
    .leftJoin('properties', 'pins.id', 'properties.pin_id')
    .where('pins.location_id', locationId)
    .where('pins.status', 'active')
    .groupBy('pins.id');

  // Apply filters to properties
  if (property_type) query = query.whereIn('properties.property_type', Array.isArray(property_type) ? property_type : [property_type]);
  if (installment_available !== undefined) query = query.where('properties.installment_available', installment_available === 'true');
  if (bedrooms_min) query = query.where('properties.bedrooms', '>=', bedrooms_min);
  if (bedrooms_max) query = query.where('properties.bedrooms', '<=', bedrooms_max);
  if (price_min) query = query.where('properties.price', '>=', price_min);
  if (price_max) query = query.where('properties.price', '<=', price_max);
  if (size_min) query = query.where('properties.size_sqm', '>=', size_min);
  if (size_max) query = query.where('properties.size_sqm', '<=', size_max);
  if (finished_status) query = query.where('properties.finished_status', finished_status);
  if (developer_q) query = query.where('pins.developer_name', 'like', `%${developer_q}%`);

  const pins = await query.having('matching_count', '>', 0);
  res.json(pins);
});

// Public: Get unique developer names for a location (exclude empty values)
router.get('/location/:locationId/developers', async (req, res) => {
  const { locationId } = req.params;

  const rows = await db('pins')
    .select('developer_name')
    .where('location_id', locationId)
    .where('status', 'active')
    .whereNotNull('developer_name')
    .whereRaw("TRIM(developer_name) <> ''")
    .orderBy('developer_name', 'asc');

  const seen = new Set<string>();
  const developers: string[] = [];
  for (const row of rows) {
    const name = String(row.developer_name || '').trim();
    if (!name) continue;
    const key = name.toLocaleLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    developers.push(name);
  }

  res.json(developers);
});

// Public: Get filter bounds for a location (active pins only)
router.get('/location/:locationId/filter-bounds', async (req, res) => {
  const { locationId } = req.params;

  const [priceRow, bedroomsRow] = await Promise.all([
    db('properties')
      .join('pins', 'properties.pin_id', 'pins.id')
      .where('pins.location_id', locationId)
      .where('pins.status', 'active')
      .where('properties.price', '>', 0)
      .where(function () {
        this.where('properties.price_on_ask', false).orWhereNull('properties.price_on_ask');
      })
      .min({ min_price: 'properties.price' })
      .max({ max_price: 'properties.price' })
      .first(),
    db('properties')
      .join('pins', 'properties.pin_id', 'pins.id')
      .where('pins.location_id', locationId)
      .where('pins.status', 'active')
      .min({ min_bedrooms: 'properties.bedrooms' })
      .max({ max_bedrooms: 'properties.bedrooms' })
      .first(),
  ]);

  const toNumberOrNull = (value: any): number | null => {
    const num = Number(value);
    return Number.isFinite(num) ? num : null;
  };

  res.json({
    price_min: toNumberOrNull((priceRow as any)?.min_price),
    price_max: toNumberOrNull((priceRow as any)?.max_price),
    bedrooms_min: toNumberOrNull((bedroomsRow as any)?.min_bedrooms),
    bedrooms_max: toNumberOrNull((bedroomsRow as any)?.max_bedrooms),
  });
});

// Manager: list all pins (with location info) - must be before /:id
router.get('/manager/pins', managerAuth, async (req, res) => {
  const pins = await db('pins')
    .select('pins.*', 'locations.name_en as location_name_en', 'locations.name_ar as location_name_ar', 'locations.type as location_type')
    .leftJoin('locations', 'pins.location_id', 'locations.id')
    .orderBy('pins.location_id')
    .orderBy('pins.id');
  res.json(pins);
});

// Manager: delete any pin - must be before /:id
router.delete('/manager/:pinId', managerAuth, async (req, res) => {
  const pinId = req.params.pinId;
  const deleted = await db('pins').where({ id: pinId }).delete();
  if (!deleted) return res.status(404).json({ error: 'Pin not found' });
  res.json({ success: true });
});

// Manager: update any pin (developer_name, title, status, whatsapp_phone_e164)
router.put('/manager/:pinId', managerAuth, async (req, res) => {
  const pinId = req.params.pinId;
  const data = PinUpdateSchema.parse(req.body);
  const existing = await db('pins').where({ id: pinId }).first();
  if (!existing) return res.status(404).json({ error: 'Pin not found' });
  const updatePayload: any = {};
  if (data.title !== undefined) updatePayload.title = data.title;
  if (data.developer_name !== undefined) updatePayload.developer_name = data.developer_name.trim() || '';
  if (data.status !== undefined) updatePayload.status = data.status;
  if (data.whatsapp_phone_e164 !== undefined) updatePayload.whatsapp_phone_e164 = data.whatsapp_phone_e164 && String(data.whatsapp_phone_e164).trim() ? normalizePhone(String(data.whatsapp_phone_e164).trim()) || data.whatsapp_phone_e164 : null;
  await db('pins').where({ id: pinId }).update(updatePayload);
  res.json({ success: true });
});

router.get('/:id', async (req, res) => {
  const pin = await db('pins').where({ id: req.params.id }).first();
  if (!pin) return res.status(404).json({ error: 'Pin not found' });
  
  const properties = await db('properties')
    .where({ pin_id: pin.id })
    .orderBy('price', 'asc');

  const { owner_auth_hash, ...pinSafe } = pin as any;
  res.json({ ...pinSafe, properties });
});

// Create Pin (Public)
router.post('/', createPinLimiter, async (req, res) => {
  try {
    const data = PinSchema.parse(req.body);
    const location = await db('locations').where({ id: data.location_id }).first();
    if (!location) return res.status(400).json({ error: 'Invalid location' });

    // Validate geofence
    if (location.type === 'map') {
      if (data.lat == null || data.lng == null || !location.geofence_geojson || !isPointInGeoFence(data.lat as number, data.lng as number, location.geofence_geojson)) {
        return res.status(400).json({ error: 'Pin must be inside geofence' });
      }
    } else {
      if (data.x_norm == null || data.y_norm == null || !isPointInImageBounds(data.x_norm as number, data.y_norm as number)) {
        return res.status(400).json({ error: 'Pin must be inside image bounds' });
      }
    }

    const normalizedPhone = normalizePhone(data.phone);
    if (!normalizedPhone) return res.status(400).json({ error: 'Invalid phone number' });

    const ownerAuthHash = await argon2.hash(getOwnerSecret(normalizedPhone, data.pin));

    const { properties, phone, pin, whatsapp_phone_e164: rawWhatsapp, ...pinData } = data as any;
    const developerName = (pinData as any).developer_name?.trim() || '';
    const whatsappE164 = rawWhatsapp && typeof rawWhatsapp === 'string' && rawWhatsapp.trim() ? (normalizePhone(rawWhatsapp.trim()) || rawWhatsapp.trim()) : null;
    const offersTextSanitized = stripLinksFromText((pinData as any).offers_text);
    const autoApproveAds = await getAutoApproveAds();
    const createdStatus = autoApproveAds ? 'active' : 'pending';

    const [pinId] = await db.transaction(async trx => {
      const ad_number = await generateUniqueAdNumber(trx);
      const [id] = await trx('pins')
        .insert({
          ...pinData,
          developer_name: developerName,
          offers_text: offersTextSanitized,
          owner_auth_hash: ownerAuthHash,
          owner_phone_e164: normalizedPhone,
          whatsapp_phone_e164: whatsappE164,
          status: createdStatus,
          ad_number,
        })
        .returning('id');

      const pinIdValue = id.id || id;

      await trx('properties').insert(
        properties.map((p: any) => ({
          ...p,
          // Remove links from user-provided offers/features text.
          notes: stripLinksFromText(p.notes),
          pin_id: pinIdValue,
        })),
      );

      return [pinIdValue];
    });

    res.status(201).json({ id: pinId, status: createdStatus });
  } catch (err: any) {
    if (err instanceof ZodError) {
      const msg = err.issues.map(i => `${i.path.join('.')}: ${i.message}`).join(', ');
      return res.status(400).json({ error: msg || 'Invalid payload' });
    }
    console.error(err);
    return res.status(500).json({ error: 'Error creating pin' });
  }
});

// Owner Auth
router.post('/:id/owner-auth', authLimiter, async (req, res) => {
  const { phone, pin } = req.body;
  const normalizedPhone = normalizePhone(phone);
  if (!normalizedPhone) return res.status(401).json({ error: 'Invalid credentials' });

  const pinRecord = await db('pins').where({ id: req.params.id }).first();
  if (!pinRecord) return res.status(401).json({ error: 'Invalid credentials' });

  const isValid = await argon2.verify(pinRecord.owner_auth_hash, getOwnerSecret(normalizedPhone, pin));
  if (!isValid) return res.status(401).json({ error: 'Invalid credentials' });

  const token = await createOwnerToken({ pinId: pinRecord.id, phone: normalizedPhone });
  res.json({ token });
});

// Owner Actions
router.put('/:id', ownerAuth, async (req, res) => {
  const data = OwnerPinUpdateSchema.parse(req.body);
  const payload: any = { ...data };
  if (Object.prototype.hasOwnProperty.call(payload, 'offers_text')) {
    payload.offers_text = stripLinksFromText(payload.offers_text);
  }
  await db('pins').where({ id: req.params.id }).update(payload);
  res.json({ success: true });
});

router.delete('/:id', ownerAuth, async (req, res) => {
  await db('pins').where({ id: req.params.id }).delete();
  res.json({ success: true });
});

// Property CRUD (Owner)
router.post('/:id/properties', ownerAuth, async (req, res) => {
  const data = PropertySchema.parse(req.body);
  const [propId] = await db('properties')
    .insert({ ...data, notes: stripLinksFromText((data as any).notes), pin_id: req.params.id })
    .returning('id');
  res.status(201).json({ id: propId.id || propId });
});

router.put('/:id/properties/:propertyId', ownerAuth, async (req, res) => {
  const data = PropertyUpdateSchema.parse(req.body);
  const payload: any = { ...data };
  if (Object.prototype.hasOwnProperty.call(payload, 'notes')) {
    payload.notes = stripLinksFromText(payload.notes);
  }
  await db('properties').where({ id: req.params.propertyId, pin_id: req.params.id }).update(payload);
  res.json({ success: true });
});

router.delete('/:id/properties/:propertyId', ownerAuth, async (req, res) => {
  await db('properties').where({ id: req.params.propertyId, pin_id: req.params.id }).delete();
  res.json({ success: true });
});

// Manager Moderation
router.get('/pending', managerAuth, async (req, res) => {
  const pins = await db('pins').where({ status: 'pending' });
  res.json(pins);
});

router.put('/:id/status', managerAuth, async (req, res) => {
  const { status } = req.body;
  if (!['active', 'hidden', 'pending'].includes(status)) return res.status(400).json({ error: 'Invalid status' });
  await db('pins').where({ id: req.params.id }).update({ status });
  res.json({ success: true });
});

export default router;

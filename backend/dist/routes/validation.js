import { z } from 'zod';
export const LocationSchema = z.object({
    name_en: z.string().min(1),
    name_ar: z.string().min(1),
    type: z.enum(['map', 'image', 'pdf', 'svg']),
    map_center_lat: z.number().nullable().optional(),
    map_center_lng: z.number().nullable().optional(),
    map_zoom: z.number().nullable().optional(),
    geofence_geojson: z.string().nullable().optional(),
    districts_geojson: z.string().nullable().optional(),
    geofence_border_color: z
        .string()
        .regex(/^#([0-9a-fA-F]{6})$/, 'geofence_border_color must be a hex color like #RRGGBB')
        .nullable()
        .optional(),
    geofence_border_weight: z.number().int().min(1).max(20).nullable().optional(),
    geofence_street_border_color: z
        .string()
        .regex(/^#([0-9a-fA-F]{6})$/, 'geofence_street_border_color must be a hex color like #RRGGBB')
        .nullable()
        .optional(),
    geofence_street_border_weight: z.number().int().min(1).max(20).nullable().optional(),
    geofence_street_border_dash: z
        .union([
        z.string().max(32).regex(/^\d+( \d+)*$/, 'geofence_street_border_dash must be a string like "6 6"'),
        z.literal(''),
    ])
        .nullable()
        .optional(),
    geofence_satellite_border_color: z
        .string()
        .regex(/^#([0-9a-fA-F]{6})$/, 'geofence_satellite_border_color must be a hex color like #RRGGBB')
        .nullable()
        .optional(),
    geofence_satellite_border_weight: z.number().int().min(1).max(20).nullable().optional(),
    geofence_satellite_border_dash: z
        .union([
        z.string().max(32).regex(/^\d+( \d+)*$/, 'geofence_satellite_border_dash must be a string like "6 6"'),
        z.literal(''),
    ])
        .nullable()
        .optional(),
    image_url: z.string().nullable().optional(),
});
const PropertySchemaBase = z.object({
    property_type: z.enum(['land', 'apartment', 'duplex', 'villa', 'penthouse', 'other']),
    price: z.number().int().nonnegative(),
    price_on_ask: z.boolean().optional().default(false),
    currency: z.string().default('QAR'),
    size_sqm: z.number().positive(),
    level: z.string(),
    bedrooms: z.number().int().nonnegative(),
    bathrooms: z.number().int().nonnegative().nullable().optional(),
    finished_status: z.enum(['not_finished', 'half_finished', 'three_quarter_finished', 'super_lux', 'ultra_super_lux']),
    installment_available: z.boolean().default(false),
    notes: z.string().nullable().optional(),
});
export const PropertySchema = PropertySchemaBase.refine((data) => data.price_on_ask === true || data.price >= 0, {
    message: 'Either price must be a non-negative number or price_on_ask must be true',
    path: ['price'],
});
export const PropertyUpdateSchema = PropertySchemaBase.partial();
export const PinSchema = z.object({
    location_id: z.number().int().positive(),
    mode: z.enum(['map', 'image']),
    lat: z.number().nullable().optional(),
    lng: z.number().nullable().optional(),
    x_norm: z.number().nullable().optional(),
    y_norm: z.number().nullable().optional(),
    title: z.string().nullable().optional(),
    developer_name: z.string().optional().default(''),
    offers_text: z.string().nullable().optional(),
    whatsapp_phone_e164: z.string().nullable().optional(),
    phone: z.string().min(5),
    pin: z.string().length(4).regex(/^\d+$/),
    properties: z.array(PropertySchema).min(1),
});
export const PinUpdateSchema = z.object({
    title: z.string().nullable().optional(),
    developer_name: z.string().optional(),
    offers_text: z.string().nullable().optional(),
    whatsapp_phone_e164: z.string().nullable().optional(),
    status: z.enum(['active', 'hidden', 'pending']).optional(),
});
export const OwnerPinUpdateSchema = z.object({
    title: z.string().nullable().optional(),
    developer_name: z.string().optional(),
    offers_text: z.string().nullable().optional(),
    whatsapp_phone_e164: z.string().nullable().optional(),
});
export const ManagerLoginSchema = z.object({
    username: z.string().min(1).max(100),
    password: z.string().min(1).max(200),
});

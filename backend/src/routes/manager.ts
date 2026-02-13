import express from 'express';
import db from '../db/knex';
import argon2 from 'argon2';
import { createManagerToken } from '../auth/jwt';
import { managerAuth } from '../auth/middleware';
import rateLimit from 'express-rate-limit';
import { ManagerLoginSchema } from './validation';

const router = express.Router();
const MANAGER_SESSION_COOKIE = 'manager_session';
const MAX_LOGIN_ATTEMPTS = 10;
const LOCK_MINUTES = 15;
const loginAttempts = new Map<string, { count: number; lockedUntil: number }>();

const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 10,
  message: { error: 'Too many login attempts, please try again later' },
  standardHeaders: true,
  legacyHeaders: false,
});

function shouldUseSecureCookie() {
  return process.env.NODE_ENV === 'production' || process.env.HTTPS_ENABLED === 'true';
}

function loginIdentity(req: express.Request, username: string) {
  return `${req.ip}:${username.toLowerCase()}`;
}

function logSecurityEvent(event: string, data: Record<string, unknown>) {
  console.warn(
    JSON.stringify({
      level: 'warn',
      type: 'security_event',
      event,
      at: new Date().toISOString(),
      ...data,
    }),
  );
}

async function delayForFailedAttempts(count: number) {
  if (count < 3) return;
  const delayMs = Math.min(4000, 250 * 2 ** (count - 3));
  await new Promise((resolve) => setTimeout(resolve, delayMs));
}

router.post('/login', loginLimiter, async (req, res) => {
  const parsed = ManagerLoginSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'Invalid login payload' });
  }
  const { username, password } = parsed.data;
  const identity = loginIdentity(req, username);
  const state = loginAttempts.get(identity);
  const now = Date.now();

  if (state?.lockedUntil && state.lockedUntil > now) {
    logSecurityEvent('manager_login_locked', {
      username,
      ip: req.ip,
      userAgent: req.headers['user-agent'] || '',
      retryAfterSeconds: Math.ceil((state.lockedUntil - now) / 1000),
    });
    return res.status(429).json({ error: 'Too many failed attempts. Try again later.' });
  }

  const manager = await db('managers').where({ username }).first();
  if (!manager) {
    const count = (state?.count || 0) + 1;
    const lockedUntil = count >= MAX_LOGIN_ATTEMPTS ? now + LOCK_MINUTES * 60 * 1000 : 0;
    loginAttempts.set(identity, { count, lockedUntil });
    await delayForFailedAttempts(count);
    logSecurityEvent('manager_login_failed', {
      username,
      ip: req.ip,
      userAgent: req.headers['user-agent'] || '',
      reason: 'unknown_user',
      attempts: count,
    });
    return res.status(401).json({ error: 'Invalid credentials' });
  }

  const isValid = await argon2.verify(manager.password_hash, password);
  if (!isValid) {
    const count = (state?.count || 0) + 1;
    const lockedUntil = count >= MAX_LOGIN_ATTEMPTS ? now + LOCK_MINUTES * 60 * 1000 : 0;
    loginAttempts.set(identity, { count, lockedUntil });
    await delayForFailedAttempts(count);
    logSecurityEvent('manager_login_failed', {
      username,
      ip: req.ip,
      userAgent: req.headers['user-agent'] || '',
      reason: 'bad_password',
      attempts: count,
    });
    return res.status(401).json({ error: 'Invalid credentials' });
  }

  loginAttempts.delete(identity);
  const token = await createManagerToken({ id: manager.id, username: manager.username });
  res.cookie(MANAGER_SESSION_COOKIE, token, {
    httpOnly: true,
    secure: shouldUseSecureCookie(),
    sameSite: 'lax',
    maxAge: 8 * 60 * 60 * 1000,
    path: '/',
  });
  res.json({ success: true });
});

router.get('/session', managerAuth, async (req, res) => {
  const manager = (req as any).manager;
  res.json({ manager: { id: manager.id, username: manager.username } });
});

router.post('/logout', (_req, res) => {
  res.clearCookie(MANAGER_SESSION_COOKIE, {
    httpOnly: true,
    secure: shouldUseSecureCookie(),
    sameSite: 'lax',
    path: '/',
  });
  res.json({ success: true });
});

router.get('/contact-page', managerAuth, async (_req, res) => {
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

router.put('/contact-page', managerAuth, async (req, res) => {
  const {
    why_we_built_en,
    why_we_built_ar,
    developer_about_en,
    developer_about_ar,
    developer_contact_phone,
    tab_label_en,
    tab_label_ar,
  } = req.body;

  const payload: Record<string, unknown> = {};
  if (typeof why_we_built_en === 'string') payload.why_we_built_en = why_we_built_en;
  if (typeof why_we_built_ar === 'string') payload.why_we_built_ar = why_we_built_ar;
  if (typeof developer_about_en === 'string') payload.developer_about_en = developer_about_en;
  if (typeof developer_about_ar === 'string') payload.developer_about_ar = developer_about_ar;
  if (developer_contact_phone === null || developer_contact_phone === undefined || typeof developer_contact_phone === 'string') {
    payload.developer_contact_phone = developer_contact_phone ?? null;
  }
  if (typeof tab_label_en === 'string') payload.tab_label_en = tab_label_en;
  if (typeof tab_label_ar === 'string') payload.tab_label_ar = tab_label_ar;

  const row = await db('contact_page').first();
  if (!row) {
    await db('contact_page').insert({
      ...payload,
      why_we_built_en: (payload.why_we_built_en as string) ?? '',
      why_we_built_ar: (payload.why_we_built_ar as string) ?? '',
      developer_about_en: (payload.developer_about_en as string) ?? '',
      developer_about_ar: (payload.developer_about_ar as string) ?? '',
      developer_contact_phone: payload.developer_contact_phone ?? null,
      tab_label_en: (payload.tab_label_en as string) ?? 'Contact us',
      tab_label_ar: (payload.tab_label_ar as string) ?? 'اتصل بنا',
    });
  } else {
    await db('contact_page').where({ id: row.id }).update(payload);
  }
  res.json({ success: true });
});

async function ensureAppSettingsRow() {
  try {
    const row = await db('app_settings').first();
    if (row) return row;
    await db('app_settings').insert({ auto_approve_ads: false });
    return await db('app_settings').first();
  } catch {
    // If migrations haven't been run yet, just behave as if manual approval is enabled.
    return null;
  }
}

// Manager: get settings
router.get('/settings', managerAuth, async (_req, res) => {
  const row: any = await ensureAppSettingsRow();
  res.json({
    auto_approve_ads: Boolean(row?.auto_approve_ads),
  });
});

// Manager: update settings
router.put('/settings', managerAuth, async (req, res) => {
  const { auto_approve_ads } = req.body || {};
  if (typeof auto_approve_ads !== 'boolean') {
    return res.status(400).json({ error: 'auto_approve_ads must be a boolean' });
  }
  const row: any = await ensureAppSettingsRow();
  if (!row?.id) {
    return res.status(500).json({ error: 'Settings unavailable' });
  }
  await db('app_settings').where({ id: row.id }).update({ auto_approve_ads });
  res.json({ success: true, auto_approve_ads });
});

export default router;

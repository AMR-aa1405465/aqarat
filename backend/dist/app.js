import express from 'express';
import cors from 'cors';
import morgan from 'morgan';
import path from 'path';
import { fileURLToPath } from 'url';
import crypto from 'crypto';
import rateLimit from 'express-rate-limit';
import helmet from 'helmet';
import locationRoutes from './routes/locations';
import pinRoutes from './routes/pins';
import managerRoutes from './routes/manager';
import lawyerRoutes from './routes/lawyers';
import contactPageRoutes from './routes/contactPage';
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const app = express();
const allowedOrigins = (process.env.ALLOWED_ORIGINS || 'http://localhost:5173')
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);
if (process.env.TRUST_PROXY === 'true') {
    app.set('trust proxy', 1);
}
app.use((req, res, next) => {
    const requestId = req.headers['x-request-id']?.toString() || crypto.randomUUID();
    req.requestId = requestId;
    res.setHeader('X-Request-Id', requestId);
    next();
});
morgan.token('requestId', (req) => req.requestId || '-');
app.use(morgan(':method :url :status :response-time ms req_id=:requestId'));
app.use(cors({
    origin(origin, callback) {
        if (!origin || allowedOrigins.includes(origin)) {
            return callback(null, true);
        }
        return callback(new Error('Origin not allowed by CORS'));
    },
    credentials: true,
}));
app.use(helmet({
    contentSecurityPolicy: {
        useDefaults: true,
        directives: {
            defaultSrc: ["'self'"],
            scriptSrc: ["'self'"],
            styleSrc: ["'self'", "'unsafe-inline'"],
            imgSrc: ["'self'", 'data:', 'blob:'],
            fontSrc: ["'self'", 'data:'],
            connectSrc: ["'self'", ...allowedOrigins],
            objectSrc: ["'none'"],
        },
        reportOnly: true,
    },
    hsts: process.env.HTTPS_ENABLED === 'true' ? undefined : false,
}));
app.use(rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 500,
    message: { error: 'Too many requests, please try again later' },
    standardHeaders: true,
    legacyHeaders: false,
}));
app.use(express.json());
app.use((req, res, next) => {
    if (['GET', 'HEAD', 'OPTIONS'].includes(req.method))
        return next();
    const cookieHeader = req.headers.cookie || '';
    const hasManagerCookie = cookieHeader.includes('manager_session=');
    if (!hasManagerCookie)
        return next();
    const origin = req.headers.origin;
    const referer = req.headers.referer;
    const host = req.headers.host;
    const isAllowedOrigin = origin ? allowedOrigins.includes(origin) : false;
    let refererHostOk = false;
    if (referer) {
        try {
            refererHostOk = new URL(referer).host === host;
        }
        catch {
            refererHostOk = false;
        }
    }
    if (origin && isAllowedOrigin)
        return next();
    if (!origin && refererHostOk)
        return next();
    return res.status(403).json({ error: 'CSRF check failed' });
});
// Serve uploads
app.use('/uploads', express.static(path.join(__dirname, '../uploads'), {
    // Filenames are unique (timestamp/random) so long caching is safe and speeds repeat views.
    maxAge: '30d',
    immutable: true,
    setHeaders: (res, filePath) => {
        res.setHeader('X-Content-Type-Options', 'nosniff');
        if (filePath.endsWith('.svg') || filePath.endsWith('.pdf')) {
            res.setHeader('Content-Security-Policy', "default-src 'none'; sandbox");
        }
    },
}));
// Routes
app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok', ts: new Date().toISOString() });
});
app.use('/api/locations', locationRoutes);
app.use('/api/pins', pinRoutes);
app.use('/api/manager', managerRoutes);
app.use('/api/lawyers', lawyerRoutes);
app.use('/api/contact-page', contactPageRoutes);
// Error handler
app.use((err, req, res, next) => {
    console.error(JSON.stringify({
        level: 'error',
        requestId: req.requestId,
        message: err?.message || 'Unhandled error',
        stack: err?.stack,
    }));
    if (err.name === 'ZodError') {
        return res.status(400).json({ error: 'Validation error' });
    }
    res.status(500).json({ error: 'Internal server error' });
});
export default app;

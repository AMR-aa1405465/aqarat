import 'dotenv/config';
import fs from 'fs';
import https from 'https';
import app from './app';
const PORT = Number(process.env.PORT || 3456);
function requireEnv(name) {
    const value = process.env[name];
    if (!value || !value.trim()) {
        throw new Error(`Missing required environment variable: ${name}`);
    }
    return value;
}
requireEnv('MANAGER_JWT_SECRET');
requireEnv('OWNER_JWT_SECRET');
const httpsEnabled = process.env.HTTPS_ENABLED === 'true';
if (httpsEnabled) {
    const keyPath = requireEnv('HTTPS_KEY_PATH');
    const certPath = requireEnv('HTTPS_CERT_PATH');
    const key = fs.readFileSync(keyPath, 'utf8');
    const cert = fs.readFileSync(certPath, 'utf8');
    https.createServer({ key, cert }, app).listen(PORT, () => {
        console.log(`HTTPS server running on https://localhost:${PORT}`);
    });
}
else {
    app.listen(PORT, () => {
        console.log(`Server running on http://localhost:${PORT}`);
    });
}

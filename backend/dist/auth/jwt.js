import { SignJWT, jwtVerify } from 'jose';
function requiredSecret(name) {
    const raw = process.env[name];
    if (!raw || raw.trim().length < 32) {
        throw new Error(`${name} must be set to a strong secret (at least 32 characters)`);
    }
    return new TextEncoder().encode(raw);
}
const MANAGER_SECRET = requiredSecret('MANAGER_JWT_SECRET');
const OWNER_SECRET = requiredSecret('OWNER_JWT_SECRET');
export async function createManagerToken(payload) {
    return await new SignJWT({ ...payload, role: 'manager' })
        .setProtectedHeader({ alg: 'HS256' })
        .setIssuedAt()
        .setExpirationTime('8h')
        .sign(MANAGER_SECRET);
}
export async function verifyManagerToken(token) {
    try {
        const { payload } = await jwtVerify(token, MANAGER_SECRET);
        return payload;
    }
    catch (e) {
        return null;
    }
}
export async function createOwnerToken(payload) {
    return await new SignJWT({ ...payload, role: 'owner' })
        .setProtectedHeader({ alg: 'HS256' })
        .setIssuedAt()
        .setExpirationTime('15m')
        .sign(OWNER_SECRET);
}
export async function verifyOwnerToken(token) {
    try {
        const { payload } = await jwtVerify(token, OWNER_SECRET);
        return payload;
    }
    catch (e) {
        return null;
    }
}

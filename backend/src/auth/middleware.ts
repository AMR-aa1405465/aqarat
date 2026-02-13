import { Request, Response, NextFunction } from 'express';
import { verifyManagerToken, verifyOwnerToken } from './jwt';

function readCookie(req: Request, name: string): string | null {
  const header = req.headers.cookie;
  if (!header) return null;
  const parts = header.split(';');
  for (const part of parts) {
    const [key, ...rest] = part.trim().split('=');
    if (key === name) {
      return decodeURIComponent(rest.join('='));
    }
  }
  return null;
}

export async function managerAuth(req: Request, res: Response, next: NextFunction) {
  const authHeader = req.headers.authorization;
  const bearerToken = authHeader?.startsWith('Bearer ') ? authHeader.split(' ')[1] : null;
  const cookieToken = readCookie(req, 'manager_session');
  const token = bearerToken || cookieToken;

  if (!token) {
    return res.status(401).json({ error: 'Unauthorized' });
  }

  const payload = await verifyManagerToken(token);

  if (!payload || payload.role !== 'manager') {
    return res.status(401).json({ error: 'Unauthorized' });
  }

  (req as any).manager = payload;
  next();
}

export async function ownerAuth(req: Request, res: Response, next: NextFunction) {
  const authHeader = req.headers.authorization;
  if (!authHeader?.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Unauthorized' });
  }

  const token = authHeader.split(' ')[1];
  const payload = await verifyOwnerToken(token);

  if (!payload || payload.role !== 'owner') {
    return res.status(401).json({ error: 'Unauthorized' });
  }

  // Ensure owner is accessing the correct pin
  const pinId = parseInt(req.params.id || req.params.pinId);
  if (pinId && payload.pinId !== pinId) {
    return res.status(403).json({ error: 'Forbidden' });
  }

  (req as any).owner = payload;
  next();
}

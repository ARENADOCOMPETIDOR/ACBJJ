import type { VercelRequest, VercelResponse } from '@vercel/node';
import { serveAvatar } from '../../_lib/avatar-service.js';

export default async function handler(req: VercelRequest, res: VercelResponse) {
  const targetId = (req.query?.id || req.query?.uid || '') as string;
  if (targetId) {
    (req as any).params = { ...((req as any).params || {}), id: targetId, uid: targetId };
  }
  await serveAvatar(req, res, 'student');
}

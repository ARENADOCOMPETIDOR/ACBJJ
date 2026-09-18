import type { VercelRequest, VercelResponse } from '@vercel/node';
import { serveAvatar } from '../../_lib/avatar-service.js';

export default async function handler(req: VercelRequest, res: VercelResponse) {
  const uid = req.query?.uid as string;
  if (uid) {
    (req.params as any) = { ...(req.params || {}), id: uid, uid };
  }
  await serveAvatar(req, res, 'user');
}

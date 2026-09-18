import type { VercelRequest, VercelResponse } from '@vercel/node';
import { serveAvatar } from '../../_lib/avatar-service.js';

export default async function handler(req: VercelRequest, res: VercelResponse) {
  const id = req.query?.id as string;
  if (id) {
    (req.params as any) = { ...(req.params || {}), id };
  }
  await serveAvatar(req, res, 'student');
}

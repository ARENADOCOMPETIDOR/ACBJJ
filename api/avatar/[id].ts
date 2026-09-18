import type { VercelRequest, VercelResponse } from '@vercel/node';
import { serveAvatar } from '../_lib/avatar-service.js';

export default async function handler(req: VercelRequest, res: VercelResponse) {
  await serveAvatar(req, res);
}

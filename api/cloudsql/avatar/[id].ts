import type { VercelRequest, VercelResponse } from '@vercel/node';
import avatarHandler from '../../avatar/[id].js';

export default async function handler(req: VercelRequest, res: VercelResponse) {
  return avatarHandler(req, res);
}

import type { VercelRequest, VercelResponse } from '@vercel/node';
import contractLogoHandler from '../contract-logo.js';

export default async function handler(req: VercelRequest, res: VercelResponse) {
  req.query = req.query || {};
  req.query.image = 'true';
  return contractLogoHandler(req, res);
}

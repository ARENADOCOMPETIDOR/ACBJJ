import type { VercelRequest, VercelResponse } from '@vercel/node';
import { db, schema, isDatabaseUrlConfigured } from '../_lib/db.js';
import { eq, or } from 'drizzle-orm';

export default async function handler(req: VercelRequest, res: VercelResponse) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET,OPTIONS');

  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

  try {
    const rawId = req.query?.id as string;
    if (!rawId) {
      return res.status(400).send('ID required');
    }

    const cleanId = String(rawId).trim();
    let foto: string | null = null;

    if (isDatabaseUrlConfigured) {
      // 1. Check in users table by id or uid
      const parsedNumeric = parseInt(cleanId, 10);
      const userConds = [eq(schema.users.uid, cleanId)];
      if (!isNaN(parsedNumeric)) userConds.push(eq(schema.users.id, parsedNumeric));

      const userRows = await db.select({
        fotoPerfil: schema.users.fotoPerfil,
        rawUser: schema.users.rawUser,
      }).from(schema.users).where(or(...userConds)).limit(1).catch(() => []);

      if (userRows.length > 0) {
        foto = userRows[0].fotoPerfil || (userRows[0].rawUser as any)?.fotoPerfil || null;
      }

      // 2. Check in alunos table by id or userId
      if (!foto) {
        const alunoRows = await db.select({
          fotoPerfil: schema.alunos.fotoPerfil,
          rawStudent: schema.alunos.rawStudent,
        }).from(schema.alunos).where(or(
          eq(schema.alunos.id, cleanId),
          eq(schema.alunos.userId, cleanId)
        )).limit(1).catch(() => []);

        if (alunoRows.length > 0) {
          foto = alunoRows[0].fotoPerfil || (alunoRows[0].rawStudent as any)?.fotoPerfil || null;
        }
      }

      // 3. Check in carteirinhas by alunoId, userId, or codigo
      if (!foto) {
        const cartRows = await db.select({
          fotoPerfil: schema.carteirinhas.fotoPerfil,
          rawCarteirinha: schema.carteirinhas.rawCarteirinha,
        }).from(schema.carteirinhas).where(or(
          eq(schema.carteirinhas.alunoId, cleanId),
          eq(schema.carteirinhas.userId, cleanId),
          eq(schema.carteirinhas.codigo, cleanId)
        )).limit(1).catch(() => []);

        if (cartRows.length > 0) {
          foto = cartRows[0].fotoPerfil || (cartRows[0].rawCarteirinha as any)?.fotoPerfil || null;
        }
      }
    }

    if (foto) {
      const match = foto.match(/^data:([^;]+);base64,(.+)$/);
      if (match) {
        const mime = match[1];
        const buffer = Buffer.from(match[2], 'base64');
        res.setHeader('Content-Type', mime);
        res.setHeader('Cache-Control', 'public, max-age=86400, stale-while-revalidate=604800');
        res.setHeader('Content-Length', buffer.length);
        return res.end(buffer);
      }
      if (foto.startsWith('http://') || foto.startsWith('https://') || foto.startsWith('/')) {
        res.setHeader('Cache-Control', 'public, max-age=86400, stale-while-revalidate=604800');
        return res.redirect(foto);
      }
    }

    const defaultSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" fill="#cbd5e1"><circle cx="50" cy="50" r="50" fill="#f1f5f9"/><circle cx="50" cy="40" r="20" fill="#94a3b8"/><path d="M 20 85 C 20 68 35 65 50 65 C 65 65 80 68 80 85 Z" fill="#94a3b8"/></svg>`;
    res.setHeader('Content-Type', 'image/svg+xml');
    res.setHeader('Cache-Control', 'public, max-age=86400, stale-while-revalidate=604800');
    return res.send(defaultSvg);
  } catch (err: any) {
    console.error('[Avatar Error]:', err);
    return res.status(500).send('Error serving avatar');
  }
}

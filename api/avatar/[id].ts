import type { VercelRequest, VercelResponse } from '@vercel/node';
import { db, schema, isDatabaseUrlConfigured } from '../_lib/db.js';
import { eq, or } from 'drizzle-orm';
import { INITIAL_USERS, INITIAL_STUDENTS } from '../_lib/initial-data.js';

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
      try {
        // 1. Check in users table by id or uid - ONLY fotoPerfil column
        const parsedNumeric = parseInt(cleanId, 10);
        const userConds = [eq(schema.users.uid, cleanId)];
        if (!isNaN(parsedNumeric)) userConds.push(eq(schema.users.id, parsedNumeric));

        const userRows = await Promise.race([
          db.select({ fotoPerfil: schema.users.fotoPerfil }).from(schema.users).where(or(...userConds)).limit(1),
          new Promise<any[]>((_, reject) => setTimeout(() => reject(new Error('Timeout')), 2000))
        ]).catch(() => []);

        if (userRows.length > 0 && userRows[0].fotoPerfil) {
          foto = userRows[0].fotoPerfil;
        }

        // 2. Check in alunos table by id or userId - ONLY fotoPerfil column
        if (!foto) {
          const alunoConds = [eq(schema.alunos.id, cleanId), eq(schema.alunos.userId, cleanId)];
          const alunoRows = await Promise.race([
            db.select({ fotoPerfil: schema.alunos.fotoPerfil }).from(schema.alunos).where(or(...alunoConds)).limit(1),
            new Promise<any[]>((_, reject) => setTimeout(() => reject(new Error('Timeout')), 2000))
          ]).catch(() => []);

          if (alunoRows.length > 0 && alunoRows[0].fotoPerfil) {
            foto = alunoRows[0].fotoPerfil;
          }
        }

        // 3. Check in carteirinhas by entityId, userId, or credentialId - ONLY fotoPerfil column
        if (!foto) {
          const cartConds = [
            eq(schema.carteirinhas.entityId, cleanId),
            eq(schema.carteirinhas.userId, cleanId),
            eq(schema.carteirinhas.credentialId, cleanId),
          ];
          const cartRows = await Promise.race([
            db.select({ fotoPerfil: schema.carteirinhas.fotoPerfil }).from(schema.carteirinhas).where(or(...cartConds)).limit(1),
            new Promise<any[]>((_, reject) => setTimeout(() => reject(new Error('Timeout')), 2000))
          ]).catch(() => []);

          if (cartRows.length > 0 && cartRows[0].fotoPerfil) {
            foto = cartRows[0].fotoPerfil;
          }
        }
      } catch (dbErr) {
        console.warn('[Avatar Handler DB Query]:', dbErr);
      }
    }

    if (!foto) {
      const initUser = INITIAL_USERS.find((u: any) => String(u.id) === cleanId || u.uid === cleanId);
      if (initUser && initUser.fotoPerfil) {
        foto = initUser.fotoPerfil;
      }
      if (!foto) {
        const initStudent = INITIAL_STUDENTS.find((s: any) => String(s.id) === cleanId || s.userId === cleanId);
        if (initStudent && initStudent.fotoPerfil) {
          foto = initStudent.fotoPerfil;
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
      if (foto.startsWith('http://') || foto.startsWith('https://')) {
        res.setHeader('Cache-Control', 'public, max-age=86400, stale-while-revalidate=604800');
        return res.redirect(302, foto);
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

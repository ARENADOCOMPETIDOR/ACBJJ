import type { VercelRequest, VercelResponse } from '@vercel/node';
import { db } from '../_lib/db.js';
import * as schema from '../_lib/schema.js';
import { eq } from 'drizzle-orm';
import { findChampionshipByUrlKey, renderChampionshipOgHtml } from '../_lib/championship-slug.js';

export default async function handler(req: VercelRequest, res: VercelResponse) {
  try {
    const champId = String(req.query?.id || (req as any).params?.id || '').trim();
    if (!champId) return res.status(400).send('ID do campeonato não fornecido');

    const host = (req.headers['x-forwarded-host'] as string) || req.headers.host || 'www.arenadocompetidor.com.br';
    const proto = (req.headers['x-forwarded-proto'] as string) || 'https';
    const baseUrl = `${proto}://${host}`;

    // Compatibilidade: aceita tanto o ID interno ch-... quanto o slug público (ex.: combate-sul).
    let records: any[] = await db
      .select()
      .from(schema.campeonatos)
      .where(eq(schema.campeonatos.id, champId))
      .limit(1);

    if (records.length === 0) {
      records = await db.select().from(schema.campeonatos);
    }

    const c: any = findChampionshipByUrlKey(champId, records);
    if (!c) return res.status(404).send('Campeonato não encontrado');

    // Validação de isolamento do Shield contra vazamento entre campeonatos
    try {
      const { validateNoChampionshipLeakage } = await import('../_lib/championship-share-shield.js');
      validateNoChampionshipLeakage({
        requestedKey: champId,
        resolvedChamp: c,
        allChamps: records,
      });
    } catch (shieldErr) {
      console.warn('[Championship OG] Shield audit notice:', shieldErr);
    }

    const accountKey = c.campeonatoAdminId || 'admin_geral';
    let shareConfig: any = undefined;

    try {
      const cfgRows = await db
        .select()
        .from(schema.systemConfigs)
        .where(eq(schema.systemConfigs.key, `share_config_${accountKey}`))
        .limit(1);
      if (cfgRows.length > 0 && cfgRows[0].value) {
        shareConfig = cfgRows[0].value;
      }
    } catch (err) {
      console.warn('[Championship OG] Configuração de compartilhamento indisponível:', err);
    }

    const html = renderChampionshipOgHtml({
      champ: c,
      allChamps: records,
      baseUrl,
      shareConfig,
    });

    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-store, max-age=0, must-revalidate');

    if (req.method === 'HEAD') {
      return res.status(200).end();
    }

    return res.status(200).send(html);
  } catch (err: any) {
    console.error('[Championship OG Function] Error:', err);
    return res.status(500).send('Erro ao gerar preview do campeonato');
  }
}
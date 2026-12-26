import { eq } from 'drizzle-orm';
import { db, pool, isD1Driver } from './db.js';
import * as schema from './schema.js';

type LiveStreamRecord = {
  id: string;
  titulo?: string;
  descricao?: string;
  streamUrl?: string;
  meetUrl?: string;
  embedUrl?: string;
  status?: string;
  [key: string]: any;
};

/**
 * Grava a transmissão sem perder mensagens que tenham sido incluídas
 * atomicamente por outra requisição enquanto esta atualização era preparada.
 */
export async function saveLiveStreamRecord(stream: LiveStreamRecord): Promise<void> {
  const full = { ...stream, id: String(stream.id) };
  const values = [
    String(full.id),
    String(full.titulo || ''),
    String(full.descricao || ''),
    String(full.embedUrl || full.streamUrl || full.meetUrl || ''),
    String(full.status || 'agendada'),
    JSON.stringify(full),
  ];

  if (isD1Driver()) {
    await pool.query(
      `INSERT INTO live_streams (id, titulo, descricao, stream_url, status, raw_live)
       VALUES (?, ?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET
         titulo = excluded.titulo,
         descricao = excluded.descricao,
         stream_url = excluded.stream_url,
         status = excluded.status,
         raw_live = json_set(
           COALESCE(excluded.raw_live, '{}'),
           '$.arenaSfuRoom',
           json_set(
             COALESCE(json_extract(excluded.raw_live, '$.arenaSfuRoom'), '{}'),
             '$.chatMessages',
             json(COALESCE(
               json_extract(live_streams.raw_live, '$.arenaSfuRoom.chatMessages'),
               json_extract(excluded.raw_live, '$.arenaSfuRoom.chatMessages'),
               '[]'
             ))
           )
         )`,
      values,
    );
    return;
  }

  await db.insert(schema.liveStreams).values({
    id: String(full.id),
    titulo: String(full.titulo || ''),
    descricao: String(full.descricao || ''),
    streamUrl: String(full.embedUrl || full.streamUrl || full.meetUrl || ''),
    status: String(full.status || 'agendada'),
    rawLive: full,
  }).onConflictDoUpdate({
    target: schema.liveStreams.id,
    set: {
      titulo: String(full.titulo || ''),
      descricao: String(full.descricao || ''),
      streamUrl: String(full.embedUrl || full.streamUrl || full.meetUrl || ''),
      status: String(full.status || 'agendada'),
      rawLive: full,
    },
  });
}

/**
 * Anexa uma mensagem com uma única instrução SQL, evitando read-modify-write
 * concorrente entre mensagens, presença e relatórios de consumo.
 */
export async function appendLiveChatMessage(streamId: string, message: Record<string, any>): Promise<void> {
  const id = String(streamId);
  if (isD1Driver()) {
    const result = await pool.query(
      `WITH appended AS (
         SELECT id,
           json_insert(
             CASE
               WHEN json_type(raw_live, '$.arenaSfuRoom.chatMessages') = 'array'
                 THEN json_extract(raw_live, '$.arenaSfuRoom.chatMessages')
               ELSE '[]'
             END,
             '$[#]',
             json(?)
           ) AS messages
         FROM live_streams
         WHERE id = ?
       ),
       trimmed AS (
         SELECT id,
           CASE
             WHEN json_array_length(messages) > 300 THEN json_remove(messages, '$[0]')
             ELSE messages
           END AS messages
         FROM appended
       )
       UPDATE live_streams
       SET raw_live = json_set(
         COALESCE(raw_live, '{}'),
         '$.arenaSfuRoom',
         json_set(
           COALESCE(json_extract(raw_live, '$.arenaSfuRoom'), '{}'),
           '$.chatMessages',
           json((SELECT messages FROM trimmed WHERE trimmed.id = live_streams.id))
         )
       )
       WHERE id IN (SELECT id FROM trimmed)`,
      [JSON.stringify(message), id],
    );
    if (Number(result?.rowCount || 0) < 1) {
      throw new Error('A transmissão não está mais gravada no banco de dados.');
    }
    return;
  }

  const rows = await db.select().from(schema.liveStreams).where(eq(schema.liveStreams.id, id)).limit(1);
  if (!rows.length) throw new Error('A transmissão não está mais gravada no banco de dados.');
  const row = rows[0] as any;
  const stream = { ...((row.rawLive as any) || {}), id: String(row.id) };
  const room = stream.arenaSfuRoom && typeof stream.arenaSfuRoom === 'object' ? stream.arenaSfuRoom : {};
  const messages = Array.isArray(room.chatMessages) ? room.chatMessages : [];
  stream.arenaSfuRoom = { ...room, chatMessages: [...messages, message].slice(-300) };
  await saveLiveStreamRecord(stream);
}

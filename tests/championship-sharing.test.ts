import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { buildChampionshipSlug, findChampionshipByUrlKey } from '../src/utils/championshipSlug.js';

// Helper de formatação de link e texto de compartilhamento (mesma lógica usada no ModalShareCampeonato)
function buildShareUrl(
  origin: string,
  champ: { id: string; title: string },
  allChampionships: { id: string; title: string }[] = [champ],
): string {
  const slug = buildChampionshipSlug(champ, allChampionships);
  return `${origin}/campeonato/${encodeURIComponent(slug)}`;
}

function buildWhatsAppMessage(champ: {
  id: string;
  title: string;
  subtitle?: string;
  date?: string;
  horario?: string;
  location?: string;
  city?: string;
  price?: number;
  modalidades?: string[];
}, shareUrl: string): string {
  const lines = [
    `🥋 *${champ.title.toUpperCase()}*`,
    champ.subtitle ? `_${champ.subtitle}_\n` : '',
    champ.date ? `📅 *Data:* ${champ.date}${champ.horario ? ` às ${champ.horario}` : ''}` : '',
    champ.location ? `📍 *Local:* ${champ.location}${champ.city ? ` - ${champ.city}` : ''}` : '',
    champ.modalidades && champ.modalidades.length > 0
      ? `🥋 *Modalidades:* ${champ.modalidades.join(', ')}`
      : '',
    champ.price !== undefined
      ? `💰 *Inscrição:* R$ ${Number(champ.price).toFixed(2).replace('.', ',')}`
      : '',
    '',
    '🔥 *Garanta sua vaga na arena oficial ACBJJ Pro:*',
    shareUrl,
  ].filter(Boolean);

  return lines.join('\n');
}

// Helper de extração de ID a partir de URL / Path / SearchParams (mesma lógica usada no App.tsx)
function extractChampionshipIdFromUrl(pathname: string, search: string): string | null {
  if (pathname.startsWith('/campeonato/')) {
    const raw = decodeURIComponent(pathname.replace('/campeonato/', ''));
    const id = raw.split('?')[0].split('#')[0].replace(/\/+$/, '').trim();
    if (id) return id;
  }
  if (pathname.startsWith('/evento/')) {
    const raw = decodeURIComponent(pathname.replace('/evento/', ''));
    const id = raw.split('?')[0].split('#')[0].replace(/\/+$/, '').trim();
    if (id) return id;
  }
  if (pathname.startsWith('/confronto/')) {
    const raw = decodeURIComponent(pathname.replace('/confronto/', ''));
    const id = raw.split('?')[0].split('#')[0].replace(/\/+$/, '').trim();
    if (id) return id;
  }
  const params = new URLSearchParams(search);
  const p = params.get('campeonato') || params.get('campeonatoId') || params.get('c') || params.get('evento');
  if (p) return p.trim();
  return null;
}

console.log('======================================================================');
console.log('--- TESTES: SISTEMA DE COMPARTILHAMENTO DE CAMPEONATOS (ACBJJ) ---');
console.log('======================================================================');

describe('Sistema de Compartilhamento de Campeonatos', () => {
  it('1. Deve gerar URL pública legível a partir do nome do campeonato', () => {
    const origin = 'https://arenadocompetidor.com.br';
    const champ = { id: 'ch-1741234567', title: 'Combate Sul' };
    const url = buildShareUrl(origin, champ);
    assert.equal(url, 'https://arenadocompetidor.com.br/campeonato/combate-sul');
    assert.equal(champ.id, 'ch-1741234567');
    console.log('✅ [PASS] 1. URL pública legível gerada sem expor o ID interno.');
  });

  it('2. Deve normalizar acentos e múltiplos espaços/pontuação no slug', () => {
    const champ = { id: 'ch-2', title: 'Copa   São Luís — Etapa #1' };
    assert.equal(buildChampionshipSlug(champ), 'copa-sao-luis-etapa-1');
    console.log('✅ [PASS] 2. Slug normalizado corretamente.');
  });

  it('3. Deve manter unicidade quando dois campeonatos possuem o mesmo nome', () => {
    const champs = [
      { id: 'ch-2', title: 'Combate Sul' },
      { id: 'ch-1', title: 'Combate Sul' },
    ];
    assert.equal(buildChampionshipSlug(champs[1], champs), 'combate-sul');
    assert.equal(buildChampionshipSlug(champs[0], champs), 'combate-sul-2');
    console.log('✅ [PASS] 3. Colisão de nomes resolvida sem expor o ID.');
  });

  it('4. Deve formatar a mensagem de WhatsApp com todos os detalhes e o link oficial', () => {
    const champ = {
      id: 'ch-1',
      title: 'Copa ACBJJ Pro 2026',
      subtitle: 'Etapa Regional São Paulo',
      date: '15/12/2026',
      horario: '09:00',
      location: 'Ginásio do Ibirapuera',
      city: 'São Paulo - SP',
      price: 150.0,
      modalidades: ['Gi', 'No-Gi'],
    };
    const shareUrl = 'https://arenadocompetidor.com.br/campeonato/copa-acbjj-pro-2026';
    const msg = buildWhatsAppMessage(champ, shareUrl);

    assert.ok(msg.includes('COPA ACBJJ PRO 2026'));
    assert.ok(msg.includes('15/12/2026 às 09:00'));
    assert.ok(msg.includes('Ginásio do Ibirapuera - São Paulo - SP'));
    assert.ok(msg.includes('R$ 150,00'));
    assert.ok(msg.includes(shareUrl));
    console.log('✅ [PASS] 2. Mensagem para WhatsApp formatada com dados oficiais.');
  });

  it('5. Deve resolver tanto slug público quanto ID interno para o mesmo campeonato', () => {
    const champs = [
      { id: 'ch-1791030256427', title: 'COMBATE SUL' },
      { id: 'ch-1791225105031', title: 'COPA REGIONAL JJ' },
    ];
    assert.equal(findChampionshipByUrlKey('combate-sul', champs)?.id, 'ch-1791030256427');
    assert.equal(findChampionshipByUrlKey('ch-1791030256427', champs)?.title, 'COMBATE SUL');
    console.log('✅ [PASS] 5. Slug público e ID interno resolvem o mesmo campeonato.');
  });

  it('6. Deve extrair o identificador compartilhado corretamente via pathname /campeonato/:id', () => {
    const id = extractChampionshipIdFromUrl('/campeonato/copa-sul-2026', '');
    assert.equal(id, 'copa-sul-2026');

    const idWithSlash = extractChampionshipIdFromUrl('/campeonato/ch-999/', '');
    assert.equal(idWithSlash, 'ch-999');
    console.log('✅ [PASS] 3. Rota /campeonato/:id extraída com precisão.');
  });

  it('7. Deve extrair ID/slug via query string (?campeonato= ou ?c=)', () => {
    const idQuery = extractChampionshipIdFromUrl('/', '?campeonato=ch-456');
    assert.equal(idQuery, 'ch-456');

    const idCQuery = extractChampionshipIdFromUrl('/', '?c=ch-789');
    assert.equal(idCQuery, 'ch-789');
    console.log('✅ [PASS] 4. Query params ?campeonato e ?c extraídos com sucesso.');
  });

  it('8. Deve retornar null quando a URL não contém campeonato compartilhado', () => {
    const noId = extractChampionshipIdFromUrl('/', '');
    assert.equal(noId, null);

    const normalTab = extractChampionshipIdFromUrl('/dashboard', '?tab=alunos');
    assert.equal(normalTab, null);
    console.log('✅ [PASS] 5. URLs sem campeonato retornam null sem interferir na navegação.');
  });

  it('9. Deve formatar o Contato WhatsApp rigorosamente no padrão (99) 9 9999-9999', async () => {
    const { formatWhatsApp } = await import('../src/utils/formatters.js');

    // Teste com o número exato da imagem enviada pelo usuário: "98987888702"
    assert.equal(formatWhatsApp('98987888702'), '(98) 9 8788-8702');

    // Teste com DDI colado: "+5598987888702"
    assert.equal(formatWhatsApp('+5598987888702'), '(98) 9 8788-8702');

    // Teste progressivo durante digitação
    assert.equal(formatWhatsApp('98'), '(98');
    assert.equal(formatWhatsApp('989'), '(98) 9');
    assert.equal(formatWhatsApp('9898788'), '(98) 9 8788');
    assert.equal(formatWhatsApp('98987888702'), '(98) 9 8788-8702');

    console.log('✅ [PASS] 6. Contato WhatsApp formatado perfeitamente no padrão (99) 9 9999-9999.');
  });
});

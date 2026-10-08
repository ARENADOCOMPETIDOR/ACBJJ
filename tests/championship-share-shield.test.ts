import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildChampionshipPreviewUrl,
  buildChampionshipAccessUrl,
  buildChampionshipAssetUrl,
  assertNoRedirectLoop,
  validateBannerContract,
  validateNoChampionshipLeakage,
  validateChampionshipShareContract,
  validateVercelRoutingContract,
  CHAMPIONSHIP_SHARE_CONSTANTS,
  CHAMPIONSHIP_SHARE_PROTECTED_FILES,
} from '../api/_lib/championship-share-shield.js';
import {
  buildChampionshipSlug,
  findChampionshipByUrlKey,
  resolveChampionshipBanner,
  buildChampionshipOgData,
  renderChampionshipOgHtml,
} from '../api/_lib/championship-slug.js';
import fs from 'node:fs';
import path from 'node:path';

console.log('======================================================================');
console.log('--- SUÍTE OFICIAL DE PROTEÇÃO: SHIELD DO COMPARTILHAMENTO ACBJJ ---');
console.log('======================================================================');

describe('Championship Share Shield - Camada de Proteção e Contrato Canônico', () => {
  const baseUrl = 'https://www.arenadocompetidor.com.br';

  // 1. Um campeonato gera seu próprio slug
  it('1. Um campeonato gera seu próprio slug determinístico a partir do seu nome', () => {
    const champAlpha = { id: 'champ-101', title: 'Torneio Metropolitano de Luta' };
    const slug = buildChampionshipSlug(champAlpha);
    assert.equal(slug, 'torneio-metropolitano-de-luta');
    const previewUrl = buildChampionshipPreviewUrl(champAlpha, baseUrl);
    assert.equal(previewUrl, `${baseUrl}/campeonato/torneio-metropolitano-de-luta`);
    console.log('✅ [PASS] 1. Campeonato gera seu próprio slug determinístico.');
  });

  // 2. Dois campeonatos diferentes geram URLs diferentes
  it('2. Dois campeonatos diferentes geram URLs de preview e acesso estritamente diferentes', () => {
    const champA = { id: 'champ-201', title: 'Copa Estadual de Submission' };
    const champB = { id: 'champ-202', title: 'Grand Slam Interestadual' };
    const list = [champA, champB];

    const previewA = buildChampionshipPreviewUrl(champA, baseUrl, list);
    const previewB = buildChampionshipPreviewUrl(champB, baseUrl, list);
    assert.notEqual(previewA, previewB, 'URLs de preview de campeonatos distintos devem ser diferentes');

    const accessA = buildChampionshipAccessUrl(champA, baseUrl, list);
    const accessB = buildChampionshipAccessUrl(champB, baseUrl, list);
    assert.notEqual(accessA, accessB, 'URLs de acesso de campeonatos distintos devem ser diferentes');
    console.log('✅ [PASS] 2. Dois campeonatos distintos geram URLs diferentes.');
  });

  // 3. Campeonato A nunca usa banner de B
  it('3. Campeonato A nunca recebe ou utiliza o banner do Campeonato B', () => {
    const champA = {
      id: 'champ-301',
      title: 'Etapa Litoral Norte',
      banner: 'https://images.unsplash.com/photo-banner-a.jpg',
    };
    const champB = {
      id: 'champ-302',
      title: 'Etapa Serra Gaucha',
      banner: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
    };

    const bannerA = resolveChampionshipBanner(champA);
    const bannerB = resolveChampionshipBanner(champB);

    assert.equal(bannerA, champA.banner);
    assert.equal(bannerB, champB.banner);
    assert.notEqual(bannerA, bannerB);

    // Validação de isolamento: atribuir banner de B ao campeonato A deve disparar violação
    const ogDataA = buildChampionshipOgData({ champ: champA, baseUrl });
    const ogDataB = buildChampionshipOgData({ champ: champB, baseUrl });

    assert.ok(ogDataA.imageUrl.includes('etapa-litoral-norte'));
    assert.ok(ogDataB.imageUrl.includes('etapa-serra-gaucha'));
    assert.notEqual(ogDataA.imageUrl, ogDataB.imageUrl);
    console.log('✅ [PASS] 3. Campeonato A nunca utiliza o banner do Campeonato B.');
  });

  // 4. og:url pertence ao campeonato correto
  it('4. og:url reflete estritamente o slug e identidade do campeonato resolvido', () => {
    const champ = { id: 'champ-401', title: 'Circuito Nacional Master 2026' };
    const ogData = buildChampionshipOgData({ champ, baseUrl });

    assert.equal(ogData.canonicalUrl, `${baseUrl}/campeonato/circuito-nacional-master-2026`);
    assert.ok(ogData.metaTagsHtml.includes(`property="og:url" content="${baseUrl}/campeonato/circuito-nacional-master-2026"`));
    console.log('✅ [PASS] 4. og:url pertence estritamente ao campeonato correto.');
  });

  // 5. og:image pertence ao campeonato correto
  it('5. og:image é gerada a partir do banner oficial daquele mesmo campeonato', () => {
    const champ = {
      id: 'champ-501',
      title: 'Desafio Sul-Americano de Luta Livre',
      banner: 'https://cdn.example.com/banners/desafio-sul-americano.webp',
    };
    const ogData = buildChampionshipOgData({ champ, baseUrl });

    assert.ok(ogData.imageUrl.startsWith(`${baseUrl}/campeonato-assets/desafio-sul-americano-de-luta-livre`));
    assert.ok(ogData.metaTagsHtml.includes(`property="og:image" content="${ogData.imageUrl}"`));
    console.log('✅ [PASS] 5. og:image pertence ao campeonato correto.');
  });

  // 6. Preview URL e Access URL são diferentes (anti-loop)
  it('6. Preview URL e Access URL são obrigatoriamente diferentes', () => {
    const champ = { id: 'champ-601', title: 'Open Capital 2026' };
    const previewUrl = buildChampionshipPreviewUrl(champ, baseUrl);
    const accessUrl = buildChampionshipAccessUrl(champ, baseUrl);

    assert.notEqual(previewUrl, accessUrl, 'Preview URL e Access URL não podem ser idênticas');
    assert.equal(previewUrl, `${baseUrl}/campeonato/open-capital-2026`);
    assert.equal(accessUrl, `${baseUrl}/confronto?campeonato=open-capital-2026`);

    // Validação da função anti-loop do Shield
    assert.doesNotThrow(() => {
      assertNoRedirectLoop(previewUrl, accessUrl);
    });
    console.log('✅ [PASS] 6. Preview URL e Access URL são obrigatoriamente diferentes.');
  });

  // 7. Access URL não aponta para /api/championship-og/...
  it('7. Access URL não aponta para o endpoint interno /api/championship-og/...', () => {
    const champ = { id: 'champ-701', title: 'Super Fight Interior' };
    const accessUrl = buildChampionshipAccessUrl(champ, baseUrl);

    assert.ok(!accessUrl.includes('/api/championship-og/'));
    assert.throws(
      () => {
        assertNoRedirectLoop('https://example.com/campeonato/foo', 'https://example.com/api/championship-og/foo');
      },
      /access URL points to OG endpoint/,
      'Deve rejeitar Access URL que aponte para o endpoint OG'
    );
    console.log('✅ [PASS] 7. Access URL não aponta para o endpoint OG.');
  });

  // 8. Access URL não aponta novamente para /campeonato/:slug (prevenção de loop)
  it('8. Access URL não aponta de volta para /campeonato/:slug, prevenindo ciclo de preview', () => {
    const champ = { id: 'champ-801', title: 'Troféu Ouro Preto' };
    const accessUrl = buildChampionshipAccessUrl(champ, baseUrl);

    const pathOnly = accessUrl.replace(baseUrl, '');
    assert.ok(!pathOnly.startsWith('/campeonato/'));
    assert.ok(pathOnly.startsWith('/confronto'));

    // O shield deve detectar tentativa de apontar para a rota de preview
    assert.throws(
      () => {
        assertNoRedirectLoop('https://example.com/campeonato/slug-1', 'https://example.com/campeonato/slug-1');
      },
      /preview URL equals access URL/
    );
    assert.throws(
      () => {
        assertNoRedirectLoop('https://example.com/campeonato/slug-1', 'https://example.com/campeonato/slug-outro');
      },
      /loop detected in access URL/
    );
    console.log('✅ [PASS] 8. Prevenção de loop entre preview e rota de acesso.');
  });

  // 9. Campeonato sem banner utiliza somente o fallback oficial /jiujitsu.png
  it('9. Campeonato sem nenhum banner utiliza exclusivamente o fallback oficial /jiujitsu.png', () => {
    const champSemBanner = { id: 'champ-901', title: 'Torneio Amador Iniciantes' };
    const ogData = buildChampionshipOgData({ champ: champSemBanner, baseUrl });

    assert.equal(ogData.imageUrl, `${baseUrl}/jiujitsu.png`);
    assert.equal(ogData.imageType, 'image/png');

    const check = validateBannerContract(champSemBanner, ogData.imageUrl, baseUrl);
    assert.equal(check.hasOfficialBanner, false);
    assert.equal(check.usesFallback, true);
    console.log('✅ [PASS] 9. Campeonato sem banner usa o fallback oficial /jiujitsu.png.');
  });

  // 10. Campeonato com banner real NUNCA utiliza o fallback
  it('10. Campeonato com banner oficial válido NUNCA deve utilizar o fallback /jiujitsu.png', () => {
    const champComBanner = {
      id: 'champ-1001',
      title: 'Campeonato Internacional de Graduados',
      banner: 'https://storage.example.com/flyers/banner-oficial-hd.jpg',
    };
    const ogData = buildChampionshipOgData({ champ: champComBanner, baseUrl });

    assert.ok(!ogData.imageUrl.includes('/jiujitsu.png'), 'Nunca deve usar /jiujitsu.png quando houver banner válido');
    assert.ok(ogData.imageUrl.includes('/campeonato-assets/'));

    const check = validateBannerContract(champComBanner, ogData.imageUrl, baseUrl);
    assert.equal(check.hasOfficialBanner, true);
    assert.equal(check.usesFallback, false);

    // Se alguém tentar forçar /jiujitsu.png para um campeonato com banner, o Shield DEVE FALHAR
    assert.throws(
      () => {
        validateBannerContract(champComBanner, `${baseUrl}/jiujitsu.png`, baseUrl);
      },
      /fallback image used despite valid banner/,
      'O Shield deve barrar regressão que utilize /jiujitsu.png quando há banner oficial'
    );
    console.log('✅ [PASS] 10. Campeonato com banner real nunca regride para fallback.');
  });

  // 11. Alteração de um campeonato não modifica a URL ou imagem de outro
  it('11. Alteração de um campeonato não altera URL ou imagem de outros campeonatos', () => {
    const champOriginal1 = { id: 'c-1', title: 'Torneio A', banner: 'https://cdn.example.com/a.jpg' };
    const champOriginal2 = { id: 'c-2', title: 'Torneio B', banner: 'https://cdn.example.com/b.jpg' };
    const listBefore = [champOriginal1, champOriginal2];

    const ogBefore2 = buildChampionshipOgData({ champ: champOriginal2, allChamps: listBefore, baseUrl });

    // Modifica apenas o Torneio A
    const champModificado1 = { id: 'c-1', title: 'Torneio A Modificado', banner: 'https://cdn.example.com/a-novo.jpg' };
    const listAfter = [champModificado1, champOriginal2];

    const ogAfter2 = buildChampionshipOgData({ champ: champOriginal2, allChamps: listAfter, baseUrl });

    assert.equal(ogBefore2.canonicalUrl, ogAfter2.canonicalUrl);
    assert.equal(ogBefore2.imageUrl, ogAfter2.imageUrl);
    assert.equal(ogBefore2.safeTitle, ogAfter2.safeTitle);
    console.log('✅ [PASS] 11. Alteração de um campeonato não afeta dados de outros.');
  });

  // 12. Links existentes por ID continuam funcionando
  it('12. Links legados por ID continuam funcionando perfeitamente via findChampionshipByUrlKey', () => {
    const list = [
      { id: 'ch-9876543210', title: 'Copa Regional dos Vales' },
      { id: 'ch-1122334455', title: 'Open Vale do Paranhana' },
    ];

    const foundById = findChampionshipByUrlKey('ch-9876543210', list);
    assert.ok(foundById);
    assert.equal(foundById?.id, 'ch-9876543210');
    assert.equal(foundById?.title, 'Copa Regional dos Vales');
    console.log('✅ [PASS] 12. Resolução por ID legado funciona com precisão.');
  });

  // 13. Links novos por slug continuam funcionando
  it('13. Links novos por slug público funcionam perfeitamente via findChampionshipByUrlKey', () => {
    const list = [
      { id: 'ch-9876543210', title: 'Copa Regional dos Vales' },
      { id: 'ch-1122334455', title: 'Open Vale do Paranhana' },
    ];

    const foundBySlug = findChampionshipByUrlKey('copa-regional-dos-vales', list);
    assert.ok(foundBySlug);
    assert.equal(foundBySlug?.id, 'ch-9876543210');
    assert.equal(foundBySlug?.title, 'Copa Regional dos Vales');
    console.log('✅ [PASS] 13. Resolução por slug público funciona perfeitamente.');
  });

  // 14. Colisões de slug continuam funcionando com sufixo numérico
  it('14. Colisões de slug preservam a unicidade através de sufixos sem expor IDs', () => {
    const champs = [
      { id: 'ch-uuid-1', title: 'Torneio de Inverno' },
      { id: 'ch-uuid-2', title: 'Torneio de Inverno' },
    ];

    const slug1 = buildChampionshipSlug(champs[0], champs);
    const slug2 = buildChampionshipSlug(champs[1], champs);

    assert.notEqual(slug1, slug2);
    assert.equal(slug1, 'torneio-de-inverno');
    assert.equal(slug2, 'torneio-de-inverno-2');
    console.log('✅ [PASS] 14. Colisões de slug tratadas com sufixos canônicos.');
  });

  // 15. O fluxo não depende de "campeonato ativo"
  it('15. O fluxo não depende de qualquer variável de "campeonato ativo"', () => {
    const champInativo = {
      id: 'ch-inativo-1',
      title: 'Torneio Inativo ou Passado',
      status: 'Encerrado',
      banner: 'https://example.com/banner-inativo.png',
    };

    const ogData = buildChampionshipOgData({ champ: champInativo, baseUrl });
    assert.ok(ogData.canonicalUrl.includes('torneio-inativo-ou-passado'));
    assert.ok(ogData.champTitle.includes('Torneio Inativo ou Passado'));
    assert.ok(ogData.imageUrl.includes('torneio-inativo-ou-passado'));
    console.log('✅ [PASS] 15. Fluxo não depende de campeonato ativo.');
  });

  // 16. O fluxo não depende do primeiro item da lista
  it('16. O fluxo resolve estritamente o item solicitado e nunca faz fallback para o primeiro da lista', () => {
    const list = [
      { id: 'c-first', title: 'Primeiro da Lista' },
      { id: 'c-middle', title: 'Campeonato Intermediário' },
      { id: 'c-last', title: 'Último da Lista' },
    ];

    const resolved = findChampionshipByUrlKey('campeonato-intermediario', list);
    assert.equal(resolved?.id, 'c-middle');
    assert.notEqual(resolved?.id, list[0].id);

    const ogData = buildChampionshipOgData({ champ: resolved, allChamps: list, baseUrl });
    assert.ok(ogData.canonicalUrl.includes('campeonato-intermediario'));
    assert.ok(!ogData.canonicalUrl.includes('primeiro-da-lista'));
    console.log('✅ [PASS] 16. Fluxo não faz fallback para o primeiro da lista.');
  });

  // 17. Detecção de vazamento entre campeonatos
  it('17. Shield detecta e bloqueia qualquer vazamento cruzado de dados entre campeonatos', () => {
    const champA = { id: 'c-1', title: 'Torneio Alfa', banner: 'https://cdn.example.com/a.jpg' };
    const champB = { id: 'c-2', title: 'Torneio Beta', banner: 'https://cdn.example.com/b.jpg' };
    const list = [champA, champB];

    // Violação 1: slug de A + dados de B
    assert.throws(
      () => {
        validateNoChampionshipLeakage({
          requestedKey: 'torneio-alfa',
          resolvedChamp: champB,
          allChamps: list,
        });
      },
      /preview resolves to a different championship/
    );

    // Violação 2: URL de A com champB
    assert.throws(
      () => {
        validateNoChampionshipLeakage({
          resolvedChamp: champB,
          previewUrl: `${baseUrl}/campeonato/torneio-alfa`,
          allChamps: list,
        });
      },
      /preview resolves to a different championship/
    );

    // Violação 3: Imagem de A com champB
    assert.throws(
      () => {
        validateNoChampionshipLeakage({
          resolvedChamp: champB,
          imageUrl: `${baseUrl}/campeonato-assets/torneio-alfa`,
          allChamps: list,
        });
      },
      /image asset mismatch/
    );
    console.log('✅ [PASS] 17. Vazamento cruzado detectado e bloqueado com erro explícito.');
  });

  // 18. Contrato integral do Shield: validação unificada
  it('18. validateChampionshipShareContract valida o contrato completo sem erros', () => {
    const champ = {
      id: 'c-unificado-1',
      title: 'Grand Prix Interestadual',
      banner: 'https://cdn.example.com/gp.jpg',
    };

    const previewUrl = buildChampionshipPreviewUrl(champ, baseUrl);
    const accessUrl = buildChampionshipAccessUrl(champ, baseUrl);
    const imageUrl = buildChampionshipAssetUrl(champ, baseUrl);

    const result = validateChampionshipShareContract({
      champ,
      baseUrl,
      previewUrl,
      accessUrl,
      imageUrl,
    });

    assert.equal(result.valid, true);
    assert.equal(result.hasOfficialBanner, true);
    assert.equal(result.usesFallbackImage, false);
    assert.equal(result.errors.length, 0);
    console.log('✅ [PASS] 18. validateChampionshipShareContract aprova contrato íntegro.');
  });

  // 19. Validação do vercel.json de acordo com o contrato
  it('19. vercel.json cumpre integralmente o contrato de roteamento sem quebrar crawler ou SPA', () => {
    const vercelJsonPath = path.resolve(process.cwd(), 'vercel.json');
    assert.ok(fs.existsSync(vercelJsonPath), 'vercel.json deve existir na raiz');

    const content = JSON.parse(fs.readFileSync(vercelJsonPath, 'utf8'));
    const routes = content.rewrites || content.routes || [];

    const check = validateVercelRoutingContract(routes);
    assert.ok(check.hasPreviewOgRoute, 'vercel.json deve conter rota /campeonato/:id direcionando para /api/championship-og/:id');
    assert.ok(check.hasAssetsRoute, 'vercel.json deve conter rota /campeonato-assets/:id');
    assert.ok(check.hasSpaFallback, 'vercel.json deve conter fallback SPA para rotas humanas');
    assert.ok(check.isCompliant, 'vercel.json está 100% conforme ao contrato do Shield');
    console.log('✅ [PASS] 19. vercel.json está conforme ao contrato de roteamento.');
  });

  // 20. Validação de que não existem campeonatos hardcoded no Shield
  it('20. Arquivo do Shield é 100% genérico e não contém campeonatos hardcoded', () => {
    const shieldPath = path.resolve(process.cwd(), 'api/_lib/championship-share-shield.ts');
    const shieldContent = fs.readFileSync(shieldPath, 'utf8');

    // Nomes proibidos por instrução de governança
    const forbidden = ['Combate Sul', 'COPA TESTE', 'Copa ACBJJ', 'ch-1741234567'];
    for (const term of forbidden) {
      assert.ok(
        !shieldContent.includes(term),
        `Shield não pode conter menção hardcoded a "${term}"`
      );
    }
    console.log('✅ [PASS] 20. Shield é 100% agnóstico e sem hardcodes.');
  });

  // 21. HTML Open Graph gerado contém link de acesso direto seguro
  it('21. renderChampionshipOgHtml gera botão "Acessar Inscrições Oficiais" apontando para a SPA', () => {
    const champ = {
      id: 'c-render-1',
      title: 'Torneio Regional da Serra',
      banner: 'https://cdn.example.com/serra.jpg',
    };

    const html = renderChampionshipOgHtml({ champ, baseUrl });
    assert.ok(html.includes('Acessar Inscrições Oficiais'));

    const buttonMatch = html.match(/<a\s+href="([^"]+)"[^>]*>Acessar Inscrições Oficiais<\/a>/);
    assert.ok(buttonMatch, 'Botão "Acessar Inscrições Oficiais" deve estar presente no HTML');
    const buttonHref = buttonMatch[1];

    assert.ok(buttonHref.includes('/confronto?campeonato=torneio-regional-da-serra'), 'Botão deve apontar para a rota de acesso à SPA');
    assert.ok(!buttonHref.startsWith(`${baseUrl}/campeonato/`), 'Botão NÃO PODE apontar para a rota de preview /campeonato/:slug');
    assert.ok(!buttonHref.includes('/api/championship-og/'), 'Botão NÃO PODE apontar para o endpoint de OG');
    console.log('✅ [PASS] 21. Botão do card OG entra na SPA sem loop.');
  });
});

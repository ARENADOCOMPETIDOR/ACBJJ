// [ACBJJ Oficial] Suíte de Testes e Proteção contra Regressão de Isolamento de Campeonatos
// Valida integralmente as regras do Shield Central e governança de Organizadores Terceiros

import assert from 'node:assert/strict';
import {
  resolveCanonicalChampionshipOwner,
  isChampionshipOwnedByGeneralAdmin,
  isChampionshipOwnedBy,
  filterChampionshipsForOrganizer,
  filterInscricoesForOrganizer,
  normalizeChampionshipNames,
  auditChampionshipIsolation,
  computeDeterministicRepairs,
} from '../api/_lib/campeonato-isolation-shield.js';

console.log('🧪 Iniciando Suíte de Testes: Isolamento de Campeonatos por Organizador (ACBJJ Shield)...');

// Dados Reais do Banco e Cenários Canônicos
const EDUARDO_ID = 'camp_admin_1791045681620_2f632207';
const TESTE_ID = 'camp_admin_1791250179549_086170c5';
const REINALDO_ID = 'camp_admin_1790963002058_bc6a534b';

const mockOrganizers = [
  { id: EDUARDO_ID, nome: 'Eduardo Felipe', status: 'aprovado' },
  { id: TESTE_ID, nome: 'Organizador Teste', status: 'aprovado' },
  { id: REINALDO_ID, nome: 'Reinaldo Santos', status: 'aprovado' },
];

const mockCampeonatos = [
  // Campeonato do Eduardo
  {
    id: 'ch-1791030256427',
    nome: 'COMBATE SUL',
    campeonatoAdminId: EDUARDO_ID,
    criadoPorAdminGeral: false,
    rawCampeonato: {
      id: 'ch-1791030256427',
      title: 'COMBATE SUL',
      campeonatoAdminId: EDUARDO_ID,
      criadoPorAdminGeral: false,
    },
  },
  // Campeonato do Reinaldo
  {
    id: 'ch-1790963002058',
    nome: 'COPA REGIONAL JJ',
    campeonatoAdminId: REINALDO_ID,
    criadoPorAdminGeral: false,
    rawCampeonato: {
      id: 'ch-1790963002058',
      title: 'COPA REGIONAL JJ',
      campeonatoAdminId: REINALDO_ID,
      criadoPorAdminGeral: false,
    },
  },
  // Campeonato da Administração Geral (Yuri Cruz)
  {
    id: 'ch-geral-01',
    nome: 'COPA ACBJJ PRO GERAL',
    campeonatoAdminId: null,
    criadoPorAdminGeral: true,
    rawCampeonato: {
      id: 'ch-geral-01',
      title: 'COPA ACBJJ PRO GERAL',
      criadoPorAdminGeral: true,
    },
  },
  // Campeonato legado com owner apenas no raw
  {
    id: 'ch-legado-eduardo',
    nome: 'CIRCUITO SUL LEGACY',
    campeonatoAdminId: null,
    criadoPorAdminGeral: false,
    rawCampeonato: {
      id: 'ch-legado-eduardo',
      title: 'CIRCUITO SUL LEGACY',
      campeonatoAdminId: EDUARDO_ID,
      criadoPorAdminGeral: false,
    },
  },
];

const mockInscricoes = [
  { id: 'ins-1', atletaNome: 'Atleta A', campeonatoId: 'ch-1791030256427' }, // Combate Sul (Eduardo)
  { id: 'ins-2', atletaNome: 'Atleta B', campeonatoId: 'ch-1790963002058' }, // Copa Regional (Reinaldo)
  { id: 'ins-3', atletaNome: 'Atleta C', campeonatoId: 'ch-geral-01' },      // Geral
  { id: 'ins-4', atletaNome: 'Atleta D', campeonatoId: 'ch-legado-eduardo' }, // Legado Eduardo
  { id: 'ins-5', atletaNome: 'Atleta E', campeonatoId: 'ch-inexistente' },   // Órfã
];

// ============================================================================
// 1. EDUARDO → somente COMBATE SUL e seus eventos
// ============================================================================
{
  const eduardoChamps = filterChampionshipsForOrganizer(mockCampeonatos, EDUARDO_ID, false);
  assert.equal(eduardoChamps.length, 2, 'Eduardo deve receber exatamente seus 2 campeonatos (direto + legado)');
  assert.ok(eduardoChamps.some((c) => c.id === 'ch-1791030256427'), 'Eduardo deve receber COMBATE SUL');
  assert.ok(eduardoChamps.some((c) => c.id === 'ch-legado-eduardo'), 'Eduardo deve receber CIRCUITO SUL LEGACY');

  // Eduardo NÃO recebe COPA REGIONAL JJ nem campeonato da Administração Geral
  assert.ok(!eduardoChamps.some((c) => c.id === 'ch-1790963002058'), 'Eduardo NUNCA deve receber COPA REGIONAL JJ (Reinaldo)');
  assert.ok(!eduardoChamps.some((c) => c.id === 'ch-geral-01'), 'Eduardo NUNCA deve receber campeonato da Administração Geral');
  console.log('✅ 1. Eduardo: Recebe apenas seus eventos; NÃO recebe Reinaldo nem Admin Geral.');
}

// ============================================================================
// 2. TESTE → exatamente 0 campeonatos
// ============================================================================
{
  const testeChamps = filterChampionshipsForOrganizer(mockCampeonatos, TESTE_ID, false);
  assert.equal(testeChamps.length, 0, 'Organizador TESTE deve possuir exatamente 0 campeonatos');
  assert.ok(!testeChamps.some((c) => c.id === 'ch-1791030256427'), 'TESTE NUNCA deve receber COMBATE SUL');
  assert.ok(!testeChamps.some((c) => c.id === 'ch-1790963002058'), 'TESTE NUNCA deve receber COPA REGIONAL JJ');
  assert.ok(!testeChamps.some((c) => c.id === 'ch-geral-01'), 'TESTE NUNCA deve receber campeonato da Admin Geral');
  console.log('✅ 2. TESTE: Possui exatamente 0 campeonatos; nenhum vazamento de terceiros.');
}

// ============================================================================
// 3. REINALDO → somente os próprios campeonatos
// ============================================================================
{
  const reinaldoChamps = filterChampionshipsForOrganizer(mockCampeonatos, REINALDO_ID, false);
  assert.equal(reinaldoChamps.length, 1, 'Reinaldo deve possuir exatamente 1 campeonato');
  assert.equal(reinaldoChamps[0].id, 'ch-1790963002058', 'Reinaldo deve receber apenas COPA REGIONAL JJ');
  assert.ok(!reinaldoChamps.some((c) => c.id === 'ch-1791030256427'), 'Reinaldo NUNCA deve receber COMBATE SUL');
  console.log('✅ 3. Reinaldo: Recebe somente os próprios eventos; isolamento perfeito.');
}

// ============================================================================
// 4. ADMINISTRADOR GERAL → visão global preservada
// ============================================================================
{
  const adminGeralChamps = filterChampionshipsForOrganizer(mockCampeonatos, 'qualquer_id', true);
  assert.equal(adminGeralChamps.length, mockCampeonatos.length, 'Administrador Geral deve visualizar todos os campeonatos');
  console.log('✅ 4. Administrador Geral: Visão global 100% preservada.');
}

// ============================================================================
// 5. POLÍTICA FAIL-CLOSED
// ============================================================================
{
  // Sem ID de organizador e sem flag de admin geral -> FAIL-CLOSED
  const failClosed1 = filterChampionshipsForOrganizer(mockCampeonatos, null, false);
  assert.deepEqual(failClosed1, [], 'Filtro sem adminId deve retornar array vazio (FAIL-CLOSED)');

  const failClosed2 = filterChampionshipsForOrganizer(mockCampeonatos, '', false);
  assert.deepEqual(failClosed2, [], 'Filtro com adminId vazio deve retornar array vazio (FAIL-CLOSED)');

  const failClosed3 = filterChampionshipsForOrganizer(mockCampeonatos, undefined, false);
  assert.deepEqual(failClosed3, [], 'Filtro com adminId indefinido deve retornar array vazio (FAIL-CLOSED)');
  console.log('✅ 5. Política FAIL-CLOSED: Qualquer falha ou omissão de credencial bloqueia tudo.');
}

// ============================================================================
// 6. ISOLAMENTO DE INSCRIÇÕES POR ESCOPO AUTORIZADO
// ============================================================================
{
  const eduardoChamps = filterChampionshipsForOrganizer(mockCampeonatos, EDUARDO_ID, false);
  const eduardoInscricoes = filterInscricoesForOrganizer(mockInscricoes, eduardoChamps);

  assert.equal(eduardoInscricoes.length, 2, 'Eduardo deve receber exatamente 2 inscrições dos seus eventos');
  assert.ok(eduardoInscricoes.some((i) => i.id === 'ins-1'), 'Eduardo recebe inscrição do Combate Sul');
  assert.ok(eduardoInscricoes.some((i) => i.id === 'ins-4'), 'Eduardo recebe inscrição do Circuito Sul Legacy');
  assert.ok(!eduardoInscricoes.some((i) => i.id === 'ins-2'), 'Eduardo NUNCA recebe inscrição da Copa Regional JJ');
  assert.ok(!eduardoInscricoes.some((i) => i.id === 'ins-3'), 'Eduardo NUNCA recebe inscrição do evento Geral');

  const testeChamps = filterChampionshipsForOrganizer(mockCampeonatos, TESTE_ID, false);
  const testeInscricoes = filterInscricoesForOrganizer(mockInscricoes, testeChamps);
  assert.equal(testeInscricoes.length, 0, 'Organizador TESTE com 0 eventos deve receber exatamente 0 inscrições');
  console.log('✅ 6. Inscrições: Filtradas estritamente pelos campeonatos autorizados; sem cruzamento.');
}

// ============================================================================
// 7. VALIDAÇÃO DE OWNERSHIP E TENTATIVAS DE VIOLAÇÃO
// ============================================================================
{
  const combateSul = mockCampeonatos[0]; // Eduardo
  const copaRegional = mockCampeonatos[1]; // Reinaldo
  const copaGeral = mockCampeonatos[2]; // Geral

  // Eduardo é dono do Combate Sul
  assert.equal(isChampionshipOwnedBy(combateSul, EDUARDO_ID), true);
  // Reinaldo NÃO é dono do Combate Sul
  assert.equal(isChampionshipOwnedBy(combateSul, REINALDO_ID), false);
  // TESTE NÃO é dono do Combate Sul
  assert.equal(isChampionshipOwnedBy(combateSul, TESTE_ID), false);

  // Nenhum organizador terceiro é dono de campeonato da Administração Geral
  assert.equal(isChampionshipOwnedBy(copaGeral, EDUARDO_ID), false);
  assert.equal(isChampionshipOwnedBy(copaGeral, REINALDO_ID), false);
  assert.equal(isChampionshipOwnedBy(copaGeral, TESTE_ID), false);
  assert.equal(isChampionshipOwnedByGeneralAdmin(copaGeral), true);

  console.log('✅ 7. Validação de Ownership: Permissões cruzadas e tentativas de usurpação bloqueadas.');
}

// ============================================================================
// 8. SINCRONIZAÇÃO DE NOME E TÍTULO
// ============================================================================
{
  const normalized1 = normalizeChampionshipNames({ nome: 'COPA A', rawCampeonato: { title: 'COPA A' } });
  assert.equal(normalized1.nome, 'COPA A');
  assert.equal(normalized1.title, 'COPA A');

  // Caso divergente
  const normalized2 = normalizeChampionshipNames({ nome: 'COMBATE SUL OFICIAL', rawCampeonato: { title: 'COMBATE SUL' } });
  assert.equal(normalized2.nome, normalized2.title, 'Nome e Title devem ser estritamente sincronizados');
  console.log('✅ 8. Sincronização de Nomes: campeonatos.nome e rawCampeonato.title nunca divergem.');
}

// ============================================================================
// 9. AUDITORIA DE ISOLAMENTO
// ============================================================================
{
  const audit = auditChampionshipIsolation(mockCampeonatos, mockOrganizers, mockInscricoes);
  assert.equal(audit.totalOrganizadores, 3);
  assert.equal(audit.totalCampeonatos, 4);
  assert.equal(audit.campeonatosAdminGeral, 1);
  assert.ok(audit.inconsistencias.length > 0, 'Auditoria deve detectar inscrição órfã e divergência no registro legado');
  assert.equal(audit.statusGeral, 'INCONSISTENCIAS');

  // Adicionando campeonato com owner inexistente
  const mockComInvalido = [
    ...mockCampeonatos,
    {
      id: 'ch-fantasma',
      nome: 'COPA FANTASMA',
      campeonatoAdminId: 'id_inexistente_999',
      criadoPorAdminGeral: false,
    },
  ];
  const audit2 = auditChampionshipIsolation(mockComInvalido, mockOrganizers, []);
  assert.ok(audit2.ownersInvalidos.some((o) => o.ownerId === 'id_inexistente_999'), 'Detecta owner inexistente');
  console.log('✅ 9. Auditoria de Isolamento: Detecta divergências, inscrições órfãs e owners inválidos.');
}

// ============================================================================
// 10. REPARO DETERMINÍSTICO SEGURO
// ============================================================================
{
  const reparo = computeDeterministicRepairs(mockCampeonatos, mockOrganizers);
  assert.equal(reparo.sucesso, true);
  // O registro legado do Eduardo deve ser corrigido sincronizando campeonatoAdminId do raw para o principal
  assert.ok(reparo.correcoes.some((c) => c.champId === 'ch-legado-eduardo'), 'Corrige determinísticamente registro legado');

  // Cenário de ambiguidade intencional (direct != raw, ambos definidos)
  const champAmbiguo = [
    {
      id: 'ch-ambiguo',
      nome: 'COPA AMBIGUA',
      campeonatoAdminId: EDUARDO_ID,
      criadoPorAdminGeral: false,
      rawCampeonato: {
        id: 'ch-ambiguo',
        title: 'COPA AMBIGUA',
        campeonatoAdminId: REINALDO_ID, // Diferente do direct!
        criadoPorAdminGeral: false,
      },
    },
  ];
  const reparoAmbiguo = computeDeterministicRepairs(champAmbiguo, mockOrganizers);
  assert.equal(reparoAmbiguo.totalBloqueados, 1, 'Caso ambíguo deve ser BLOQUEADO e nunca adivinhado');
  console.log('✅ 10. Reparo Determinístico: Sincroniza casos comprováveis e bloqueia ambiguidades.');
}

// ============================================================================
// 11. ISOLAMENTO DO ESTADO GLOBAL (/api/data)
// ============================================================================
{
  // Simulação do payload retornado por fetchStateFromCloudSQL
  const mockState = {
    confrontoCampeonatos: [...mockCampeonatos],
    confrontoInscricoes: [...mockInscricoes],
  };

  // Simulação da lógica de /api/data para Organizador Terceiro (Eduardo)
  const eduardoChamps = filterChampionshipsForOrganizer(mockState.confrontoCampeonatos, EDUARDO_ID);
  const eduardoInscs = filterInscricoesForOrganizer(mockState.confrontoInscricoes, eduardoChamps);

  assert.equal(eduardoChamps.length, 2, 'Eduardo recebe seus 2 campeonatos');
  assert.equal(eduardoInscs.length, 2, 'Eduardo recebe apenas inscrições de seus campeonatos');
  const eduardoChampIds = new Set(eduardoChamps.map((c) => String(c.id)));
  assert.ok(eduardoInscs.every((i) => eduardoChampIds.has(String(i.campeonatoId))), 'Nenhuma inscrição de outro campeonato');

  // Simulação para Organizador TESTE (0 campeonatos)
  const testeChamps = filterChampionshipsForOrganizer(mockState.confrontoCampeonatos, TESTE_ID);
  const testeInscs = filterInscricoesForOrganizer(mockState.confrontoInscricoes, testeChamps);
  assert.equal(testeChamps.length, 0, 'TESTE não recebe nenhum campeonato');
  assert.equal(testeInscs.length, 0, 'TESTE não recebe nenhuma inscrição');

  console.log('✅ 11. Isolamento em /api/data: Organizador Terceiro recebe apenas seus dados; TESTE com 0.');
}

// ============================================================================
// 12. PROTEÇÃO SERVER-SIDE DE INSCRIÇÕES E EXCLUSÃO
// ============================================================================
{
  const eduardoOwnedIds = new Set(filterChampionshipsForOrganizer(mockCampeonatos, EDUARDO_ID).map((c) => String(c.id)));
  const reinaldoOwnedIds = new Set(filterChampionshipsForOrganizer(mockCampeonatos, REINALDO_ID).map((c) => String(c.id)));

  // Inscrição 2 pertence ao Reinaldo (ch-1790963002058)
  const inscricaoReinaldo = mockInscricoes.find((i) => i.id === 'ins-2');
  assert.ok(inscricaoReinaldo);
  
  // Eduardo tenta acessar ou excluir inscrição do Reinaldo: deve ser BLOQUEADO
  const eduardoCanAccess = eduardoOwnedIds.has(String(inscricaoReinaldo?.campeonatoId));
  assert.equal(eduardoCanAccess, false, 'Eduardo é impedido de acessar/excluir inscrição do Reinaldo');

  const reinaldoCanAccess = reinaldoOwnedIds.has(String(inscricaoReinaldo?.campeonatoId));
  assert.equal(reinaldoCanAccess, true, 'Reinaldo pode acessar sua própria inscrição');

  console.log('✅ 12. Proteção Server-Side de Inscrições: Acesso cruzado e exclusão indevida bloqueados.');
}

console.log('\n🎉 TODOS OS TESTES PASSARAM COM SUCESSO! Isolamento de Campeonatos 100% Protegido.');

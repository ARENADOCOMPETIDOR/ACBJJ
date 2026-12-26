import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { hasPublicChampionshipLive } from '../src/utils/liveStreamProviderUtils.js';

const appSource = readFileSync('src/App.tsx', 'utf8');
const loginSource = readFileSync('src/components/LoginScreen.tsx', 'utf8');
const publicRouteSource = readFileSync('api/_lib/db-routes.ts', 'utf8');

const publicChampionshipLive = {
  id: 'stream-campeonato-1',
  status: 'ao_vivo',
  isCampeonato: true,
  campeonatoId: 'camp-1',
  publicoAlvo: 'todos',
  visibilidade: 'publica',
};

describe('Destaque AO VIVO do botão Campeonatos', () => {
  it('conecta a consulta pública ao botão e à caixa AO VIVO da tela de login', () => {
    assert.ok(appSource.includes('hasActiveChampionshipLive={hasPublicChampionshipLive(liveStreams)}'));
    assert.ok(loginSource.includes('acbjj-championship-live-button'));
    assert.ok(loginSource.includes('AO VIVO'));
    assert.ok(loginSource.includes('ArrowUp'));
  });

  it('usa os mesmos padrões públicos aplicados pelo endpoint', () => {
    assert.ok(publicRouteSource.includes("String(stream.publicoAlvo || 'todos')"));
    assert.ok(publicRouteSource.includes("stream.visibilidade || (audience === 'todos' ? 'publica' : 'privada')"));
  });

  it('ativa o destaque para uma transmissão pública vinculada a campeonato e ao vivo', () => {
    assert.equal(hasPublicChampionshipLive([publicChampionshipLive]), true);
  });

  it('não ativa o destaque para transmissão sem vínculo com campeonato', () => {
    assert.equal(hasPublicChampionshipLive([{ ...publicChampionshipLive, isCampeonato: false, campeonatoId: '' }]), false);
  });

  it('não ativa o destaque quando a transmissão está encerrada', () => {
    assert.equal(hasPublicChampionshipLive([{ ...publicChampionshipLive, status: 'encerrada' }]), false);
  });

  it('ativa o destaque para registro legado público quando o endpoint aplica os padrões públicos', () => {
    const legacyPublicStream = { ...publicChampionshipLive, publicoAlvo: undefined, visibilidade: undefined };
    assert.equal(hasPublicChampionshipLive([legacyPublicStream]), true);
  });

  it('mantém validação estrita de vínculo e status para evitar falso AO VIVO', () => {
    assert.equal(hasPublicChampionshipLive([{ ...publicChampionshipLive, isCampeonato: 'true' as unknown as boolean }]), false);
    assert.equal(hasPublicChampionshipLive([{ ...publicChampionshipLive, status: ' AO_VIVO ' }]), false);
  });

  it('não ativa o destaque para uma transmissão privada ou restrita', () => {
    assert.equal(hasPublicChampionshipLive([{ ...publicChampionshipLive, visibilidade: 'privada' }]), false);
    assert.equal(hasPublicChampionshipLive([{ ...publicChampionshipLive, publicoAlvo: 'professores' }]), false);
  });
});

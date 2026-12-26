import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { hasPublicChampionshipLive } from '../src/utils/liveStreamProviderUtils.js';

const publicChampionshipLive = {
  id: 'stream-campeonato-1',
  status: 'ao_vivo',
  isCampeonato: true,
  campeonatoId: 'camp-1',
  publicoAlvo: 'todos',
  visibilidade: 'publica',
};

describe('Destaque AO VIVO do botão Campeonatos', () => {
  it('ativa o destaque para uma transmissão pública vinculada a campeonato e ao vivo', () => {
    assert.equal(hasPublicChampionshipLive([publicChampionshipLive]), true);
  });

  it('não ativa o destaque para transmissão sem vínculo com campeonato', () => {
    assert.equal(hasPublicChampionshipLive([{ ...publicChampionshipLive, isCampeonato: false, campeonatoId: '' }]), false);
  });

  it('não ativa o destaque quando a transmissão está encerrada', () => {
    assert.equal(hasPublicChampionshipLive([{ ...publicChampionshipLive, status: 'encerrada' }]), false);
  });

  it('não ativa o destaque para uma transmissão privada ou restrita', () => {
    assert.equal(hasPublicChampionshipLive([{ ...publicChampionshipLive, visibilidade: 'privada' }]), false);
    assert.equal(hasPublicChampionshipLive([{ ...publicChampionshipLive, publicoAlvo: 'professores' }]), false);
  });
});

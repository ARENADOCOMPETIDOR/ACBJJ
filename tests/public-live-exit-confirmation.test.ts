import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const source = readFileSync('src/components/ArenaPublicLivePage.tsx', 'utf8');

describe('Confirmação de saída do telespectador', () => {
  it('o botão Sair abre a confirmação em vez de navegar imediatamente', () => {
    assert.ok(source.includes('onClick={()=>setShowExitConfirmation(true)}'));
  });

  it('apresenta pergunta, opção para continuar e ação explícita para sair', () => {
    assert.ok(source.includes('Sair da transmissão?'));
    assert.ok(source.includes('Continuar assistindo'));
    assert.ok(source.includes('Sair agora'));
    assert.ok(source.includes('role="alertdialog"'));
  });

  it('somente a ação de confirmação navega para fora da transmissão', () => {
    assert.ok(source.includes("onClick={()=>window.location.replace('/')}"));
  });
});

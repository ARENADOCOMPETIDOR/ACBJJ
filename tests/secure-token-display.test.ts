import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

describe('Proteção e Criptografia Visual do Token de Organizador', () => {
  const componentPath = path.resolve('src/components/SecureEncryptedTokenDisplay.tsx');
  const authModalPath = path.resolve('src/components/ModalCampeonatoAdminAuth.tsx');
  const routesPath = path.resolve('api/_lib/campeonato-admin-routes.ts');

  it('1. Arquivo SecureEncryptedTokenDisplay.tsx existe e está implementado', () => {
    assert.ok(fs.existsSync(componentPath), 'Arquivo SecureEncryptedTokenDisplay.tsx deve existir');
    const content = fs.readFileSync(componentPath, 'utf-8');
    assert.ok(content.includes('userSelect: \'none\''), 'Deve configurar userSelect: none');
    assert.ok(content.includes('WebkitUserSelect: \'none\''), 'Deve configurar WebkitUserSelect: none');
    assert.ok(content.includes('MozUserSelect: \'none\''), 'Deve configurar MozUserSelect: none');
    assert.ok(content.includes('msUserSelect: \'none\''), 'Deve configurar msUserSelect: none');
  });

  it('2. Bloqueio estrito de eventos interativos (cópia, corte, contextmenu, drag)', () => {
    const content = fs.readFileSync(componentPath, 'utf-8');
    assert.ok(content.includes('onCopy='), 'Deve interceptar onCopy');
    assert.ok(content.includes('onCut='), 'Deve interceptar onCut');
    assert.ok(content.includes('onPaste='), 'Deve interceptar onPaste');
    assert.ok(content.includes('onContextMenu='), 'Deve interceptar onContextMenu');
    assert.ok(content.includes('onDragStart='), 'Deve interceptar onDragStart');
    assert.ok(content.includes('tabIndex={-1}'), 'Deve ter tabIndex -1 para não ser focável por teclado');
  });

  it('3. Não possui nenhum botão de copiar associado ao token', () => {
    const content = fs.readFileSync(componentPath, 'utf-8');
    const copyButtonRegex = /<button[^>]*>.*(copiar|copy).*<\/button>/i;
    assert.equal(copyButtonRegex.test(content), false, 'Não deve conter botão de cópia');
  });

  it('4. Respeita prefers-reduced-motion desativando animações quando solicitado', () => {
    const content = fs.readFileSync(componentPath, 'utf-8');
    assert.ok(content.includes('prefers-reduced-motion'), 'Deve monitorar mediaQuery de prefers-reduced-motion');
    assert.ok(content.includes('reducedMotion'), 'Deve controlar estado de reducedMotion');
  });

  it('5. ModalCampeonatoAdminAuth utiliza SecureEncryptedTokenDisplay preservando fluxo funcional', () => {
    assert.ok(fs.existsSync(authModalPath), 'ModalCampeonatoAdminAuth.tsx deve existir');
    const authContent = fs.readFileSync(authModalPath, 'utf-8');

    assert.ok(
      authContent.includes('<SecureEncryptedTokenDisplay token={resetTokenInput} />'),
      'Deve renderizar SecureEncryptedTokenDisplay com o token real'
    );
    assert.ok(
      authContent.includes('type="hidden"'),
      'Deve manter input hidden para semântica e preservação funcional do formulário'
    );
    assert.ok(
      authContent.includes('resetToken: resetTokenInput.trim()'),
      'Deve continuar enviando resetTokenInput original para o backend'
    );
  });

  it('6. Governança e fluxo de aprovação administrativa do Organizador preservados no backend', () => {
    assert.ok(fs.existsSync(routesPath), 'campeonato-admin-routes.ts deve existir');
    const routesContent = fs.readFileSync(routesPath, 'utf-8');

    // Confirma que o backend mantém o fluxo:
    // CPF -> forgot-password -> reset-password -> aguardando_aprovacao
    assert.ok(routesContent.includes('/campeonato-admins/forgot-password'), 'Rota forgot-password deve existir');
    assert.ok(routesContent.includes('/campeonato-admins/reset-password'), 'Rota reset-password deve existir');
    assert.ok(
      routesContent.includes('resetStatus: \'aguardando_aprovacao\''),
      'Backend deve manter status aguardando_aprovacao para autorização pelo Administrador Geral'
    );
  });
});

import { mergeCanonicalSessionUser } from '../src/utils/sessionProfile.js';

function assert(condition: boolean, message: string): void {
  if (!condition) throw new Error(message);
  console.log('PASS:', message);
}

// Reproduz a sessão legado: UID antigo correto, mas ID/papel locais obsoletos.
// A URL da foto já coincide com o fallback canônico, cenário que antes impedia a atualização.
const legacySession = {
  id: 1,
  uid: '1',
  tipo: 'aluno',
  nome: 'Perfil antigo',
  fotoPerfil: '/api/avatar/349',
  token: 'token-de-sessao-preservado',
};
const canonicalAdmin = {
  id: 349,
  uid: '1',
  tipo: 'admin',
  nome: 'Administrador',
  aprovado: true,
};
const repairedSession = mergeCanonicalSessionUser(legacySession, canonicalAdmin);

assert(repairedSession.id === 349, 'ID da sessão antiga é substituído pelo ID canônico do banco');
assert(repairedSession.tipo === 'admin', 'Papel da sessão antiga é atualizado para Administrador');
assert(repairedSession.uid === '1', 'UID canônico é preservado');
assert(repairedSession.token === legacySession.token, 'A atualização do perfil não substitui o token da sessão');
assert(repairedSession.fotoPerfil === '/api/avatar/349', 'A foto canônica é preservada mesmo quando já era igual');

// Também atualiza mudanças legítimas de papel para contas não administrativas.
const legacyProfessor = {
  id: 88,
  uid: 'uid-88',
  tipo: 'aluno',
  token: 'token-professor',
};
const canonicalProfessor = {
  id: 88,
  uid: 'uid-88',
  tipo: 'professor',
  nome: 'Professor',
};
const repairedProfessor = mergeCanonicalSessionUser(legacyProfessor, canonicalProfessor);
assert(repairedProfessor.tipo === 'professor', 'Papel de perfis comuns também acompanha o banco');
assert(repairedProfessor.token === 'token-professor', 'O token de perfis comuns também é mantido');

assert(mergeCanonicalSessionUser(legacySession, null) === legacySession, 'Perfil ausente não altera a sessão');
console.log('Todos os testes de sincronização de perfil passaram.');

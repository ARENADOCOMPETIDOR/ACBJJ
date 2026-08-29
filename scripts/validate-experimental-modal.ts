import { getTurmaOperationalResponsible, formatPersonName, cleanProfessorBaseName } from '../src/utils/professorUtils';
import { User, ClassUnit } from '../src/types';

interface TestResult {
  id: number;
  scenario: string;
  passed: boolean;
  details: string;
}

const results: TestResult[] = [];

function recordTest(id: number, scenario: string, passed: boolean, details: string) {
  results.push({ id, scenario, passed, details });
  console.log(`${passed ? '✅ [PASSOU]' : '❌ [FALHOU]'} CENÁRIO ${id}: ${scenario}`);
  console.log(`   Detalhes: ${details}\n`);
}

async function runValidation() {
  console.log('========================================================================');
  console.log('[VALIDAÇÃO FUNCIONAL] DESTAQUE DO PROFESSOR/INSTRUTOR - AULA EXPERIMENTAL');
  console.log('========================================================================\n');

  const users: User[] = [
    {
      id: 349,
      uid: '1',
      nome: 'YURI CRUZ',
      email: 'admin@admin.com',
      tipo: 'admin',
      tratamento: 'Professor',
      status: 'ativo',
      perfil: 'Administrador',
      isSuperAdmin: true,
    } as unknown as User,
    {
      id: 385,
      uid: 'usr-paula-marini',
      nome: 'PAULA MARINE ',
      email: 'paula.marine@acbjj.com',
      tipo: 'instrutor',
      tratamento: 'Instrutora',
      genero: 'Feminino',
      status: 'ativo',
      perfil: 'Instrutor',
      professorSupervisorId: 349,
    } as unknown as User,
    {
      id: 400,
      uid: 'usr-carlos-silva',
      nome: 'CARLOS SILVA',
      email: 'carlos@acbjj.com',
      tipo: 'professor',
      genero: 'Masculino',
      status: 'ativo',
      perfil: 'Professor',
    } as unknown as User,
    {
      id: 401,
      uid: 'usr-mariana-souza',
      nome: 'MARIANA SOUZA',
      email: 'mariana@acbjj.com',
      tipo: 'instrutor',
      genero: 'Feminino',
      status: 'ativo',
      perfil: 'Instrutor',
      professorSupervisorId: 349,
    } as unknown as User,
  ];

  // CENÁRIO 1: Turma do Meio Dia (Paula Marini com supervisão do Yuri)
  const turmaMeioDia: ClassUnit = {
    id: '101',
    nome: 'TREINO DE MEIO DIA',
    horario: '12:00',
    diaSemana: 'Segunda a Sexta',
    professorId: 349,
    professorNome: 'PROFESSOR YURI CRUZ',
    instrutorId: 385,
    instrutorNome: 'PAULA MARINE ',
  };

  const resp1 = getTurmaOperationalResponsible(turmaMeioDia, users);
  const pass1 = resp1?.label === 'Instrutora Paula Marine' && resp1?.cargo === 'instrutor';
  recordTest(1, 'Turma da Paula com supervisão do Yuri exibe Instrutora Paula Marine (Prioridade Instrutor)', pass1, 
    `Resultado: "${resp1?.label}", Cargo: "${resp1?.cargo}"`);

  // CENÁRIO 2: Turma Noturna do Professor Yuri Cruz (sem instrutor)
  const turmaNoturna: ClassUnit = {
    id: '102',
    nome: 'TREINO NOTURNO COMPETIÇÃO',
    horario: '19:00',
    diaSemana: 'Segunda, Quarta, Sexta',
    professorId: 349,
    professorNome: 'YURI CRUZ',
  };

  const resp2 = getTurmaOperationalResponsible(turmaNoturna, users);
  const pass2 = resp2?.label === 'Professor Yuri Cruz' && resp2?.cargo === 'professor';
  recordTest(2, 'Turma do Yuri sem instrutor exibe Professor Yuri Cruz', pass2, 
    `Resultado: "${resp2?.label}", Cargo: "${resp2?.cargo}"`);

  // CENÁRIO 3: Turma de outro Professor genérico (Carlos Silva)
  const turmaCarlos: ClassUnit = {
    id: '103',
    nome: 'JIU-JITSU FUNDAMENTOS',
    horario: '08:00',
    diaSemana: 'Terça e Quinta',
    professorId: 400,
    professorNome: 'CARLOS SILVA',
  };

  const resp3 = getTurmaOperationalResponsible(turmaCarlos, users);
  const pass3 = resp3?.label === 'Professor Carlos Silva' && resp3?.cargo === 'professor';
  recordTest(3, 'Turma de outro professor genérico exibe Professor Carlos Silva', pass3, 
    `Resultado: "${resp3?.label}", Cargo: "${resp3?.cargo}"`);

  // CENÁRIO 4: Turma de outra Instrutora genérica (Mariana Souza)
  const turmaMariana: ClassUnit = {
    id: '104',
    nome: 'JIU-JITSU KIDS',
    horario: '17:00',
    diaSemana: 'Segunda e Quarta',
    instrutorId: 401,
    instrutorNome: 'MARIANA SOUZA',
  };

  const resp4 = getTurmaOperationalResponsible(turmaMariana, users);
  const pass4 = resp4?.label === 'Instrutora Mariana Souza' && resp4?.cargo === 'instrutor';
  recordTest(4, 'Turma de outra instrutora exibe Instrutora Mariana Souza', pass4, 
    `Resultado: "${resp4?.label}", Cargo: "${resp4?.cargo}"`);

  // CENÁRIO 5: Turma sem usuário no array de usuários, resolvendo por string limpa
  const turmaTextoPuro: ClassUnit = {
    id: '105',
    nome: 'DEFESA PESSOAL',
    horario: '10:00',
    diaSemana: 'Sábado',
    instrutorNome: 'INSTRUTOR ROBERTO ALVES',
  };

  const resp5 = getTurmaOperationalResponsible(turmaTextoPuro, []);
  const pass5 = resp5?.label === 'Instrutor Roberto Alves' && resp5?.cargo === 'instrutor';
  recordTest(5, 'Turma com texto puro "INSTRUTOR ROBERTO ALVES" normaliza para Instrutor Roberto Alves', pass5, 
    `Resultado: "${resp5?.label}"`);

  // CENÁRIO 6: Turma sem nenhum responsável
  const turmaVazia: ClassUnit = {
    id: '106',
    nome: 'AULA LIVRE',
    horario: '06:00',
    diaSemana: 'Domingo',
  };

  const resp6 = getTurmaOperationalResponsible(turmaVazia, users);
  const pass6 = resp6 === null;
  recordTest(6, 'Turma sem nenhum responsável retorna null (evita dados fictícios)', pass6, 
    `Resultado: ${resp6 === null ? 'null (correto)' : JSON.stringify(resp6)}`);

  // CENÁRIO 7: Formatação de nomes em Title Case
  const nome1 = formatPersonName('PAULA MARINI');
  const nome2 = formatPersonName('YURI CRUZ');
  const nome3 = formatPersonName('CARLOS EDUARDO DE SOUZA E SILVA');
  const pass7 = nome1 === 'Paula Marini' && nome2 === 'Yuri Cruz' && nome3 === 'Carlos Eduardo de Souza e Silva';
  recordTest(7, 'Helper formatPersonName converte All Caps para Title Case preservando conectivos', pass7, 
    `Nomes: "${nome1}", "${nome2}", "${nome3}"`);

  // CENÁRIO 8: Limpeza de títulos duplicados
  const clean1 = cleanProfessorBaseName('Professor Yuri Cruz');
  const clean2 = cleanProfessorBaseName('Mestre Yuri Cruz');
  const clean3 = cleanProfessorBaseName('Instrutora Paula Marini');
  const pass8 = clean1 === 'Yuri Cruz' && clean2 === 'Yuri Cruz' && clean3 === 'Paula Marini';
  recordTest(8, 'Helper cleanProfessorBaseName remove prefixos honoríficos duplicados', pass8, 
    `Limpas: "${clean1}", "${clean2}", "${clean3}"`);

  const allPassed = results.every(r => r.passed);
  console.log('========================================================================');
  console.log(`RESULTADO GERAL: ${results.filter(r => r.passed).length}/${results.length} TESTES PASSARAM`);
  console.log('========================================================================');

  if (!allPassed) {
    process.exit(1);
  }
}

runValidation();

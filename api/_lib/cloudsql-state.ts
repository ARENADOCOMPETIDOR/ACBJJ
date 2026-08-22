import { db, ensureSchema, isDatabaseUrlConfigured } from './db.js';
import * as schema from './schema.js';
import {
  INITIAL_USERS,
  INITIAL_STUDENTS,
  INITIAL_PROFESSORS,
  INITIAL_TURMAS,
  INITIAL_TRAINING_SCHEDULES,
  INITIAL_GRADE,
  INITIAL_NEWS,
  INITIAL_VIDEOS,
  INITIAL_CAROUSEL_FOTOS,
  INITIAL_LIVE_STREAMS,
  INITIAL_REWARDS,
} from './initial-data.js';
import { CONTRATOS_INICIAIS } from '../../src/data/contratosOficiais.js';

export const defaultState: Record<string, any> = {
  usuarios: INITIAL_USERS,
  alunos: INITIAL_STUDENTS,
  professores: INITIAL_PROFESSORS,
  turmas: INITIAL_TURMAS,
  trainingSchedules: INITIAL_TRAINING_SCHEDULES,
  grade: INITIAL_GRADE,
  noticias: INITIAL_NEWS,
  videos: INITIAL_VIDEOS,
  carouselFotos: INITIAL_CAROUSEL_FOTOS,
  liveStreams: [],
  contratosOficiais: CONTRATOS_INICIAIS,
  recompensas: INITIAL_REWARDS,
  gratificacoesRecompensas: INITIAL_REWARDS,
  resgatesRecompensas: [],
  metasAlunos: [],
  aulasExperimentais: [],

  checkinsPendentes: [],
  checkinsConfirmados: [],
  professorCheckins: [],
  justificativasFaltas: [],
  carteirinhasMap: {},
  notificacoes: [],
  publicidades: [],
  confrontoCampeonatos: [],
  confrontoInscricoes: [],
  certificados: [],
  provasEnviadas: [],
  evaluationCycles: [],
  studentEvaluations: [],
  evaluationSettings: {
    notaMinima: '7.0',
    frequenciaMinima: '75',
    criterios: [],
  },
  mensalidades: [],
  contratoAceites: [],
  studentDocuments: [],
  registroPresencas: [],
  presencas: [],
};

export async function fetchStateFromCloudSQL(): Promise<Record<string, any>> {
  if (!isDatabaseUrlConfigured) {
    return { ...defaultState };
  }

  try {
    await ensureSchema();

    const [
      usersRows,
      alunosRows,
      professoresRows,
      turmasRows,
      schedulesRows,
      aulasRows,
      checkinsRows,
      justificativasRows,
      carteirinhasRows,
      notificacoesRows,
      publicidadesRows,
      noticiasRows,
      videosRows,
      liveStreamsRows,
      campeonatosRows,
      inscricoesRows,
      certificadosRows,
      provasRows,
      cyclesRows,
      evalsRows,
      settingsRows,
      mensalidadesRows,
      contratosRows,
      aceitesRows,
      studentDocsRows,
      configsRows,
      presencasRows,
      recompensasRows,
      resgatesRows,
      metasRows,
    ] = await Promise.all([
      db.select().from(schema.users).catch(() => []),
      db.select().from(schema.alunos).catch(() => []),
      db.select().from(schema.professores).catch(() => []),
      db.select().from(schema.turmas).catch(() => []),
      db.select().from(schema.trainingSchedules).catch(() => []),
      db.select().from(schema.aulasExperimentais).catch(() => []),
      db.select().from(schema.checkins).catch(() => []),
      db.select().from(schema.justificativasFaltas).catch(() => []),
      db.select().from(schema.carteirinhas).catch(() => []),
      db.select().from(schema.notificacoes).catch(() => []),
      db.select().from(schema.publicidades).catch(() => []),
      db.select().from(schema.noticias).catch(() => []),
      db.select().from(schema.videos).catch(() => []),
      db.select().from(schema.liveStreams).catch(() => []),
      db.select().from(schema.campeonatos).catch(() => []),
      db.select().from(schema.campeonatoInscricoes).catch(() => []),
      db.select().from(schema.certificados).catch(() => []),
      db.select().from(schema.provasEnviadas).catch(() => []),
      db.select().from(schema.evaluationCycles).catch(() => []),
      db.select().from(schema.studentEvaluations).catch(() => []),
      db.select().from(schema.evaluationSettings).catch(() => []),
      db.select().from(schema.mensalidadesAlunos).catch(() => []),
      db.select().from(schema.contratosOficiais).catch(() => []),
      db.select().from(schema.contratoAceites).catch(() => []),
      db.select().from(schema.studentDocuments).catch(() => []),
      db.select().from(schema.systemConfigs).catch(() => []),
      db.select().from(schema.presencas).catch(() => []),
      db.select().from(schema.gratificacoesRecompensas).catch(() => []),
      db.select().from(schema.resgatesRecompensas).catch(() => []),
      db.select().from(schema.metasAlunos).catch(() => []),
    ]);


    const state: Record<string, any> = { ...defaultState };

    // Dynamic system_configs overlay first
    if (configsRows && configsRows.length > 0) {
      for (const row of configsRows) {
        if (row.key && row.value !== undefined) {
          state[row.key] = row.value;
        }
      }
    }

    if (usersRows && usersRows.length > 0) {
      state.usuarios = usersRows.map((r: any) => r.rawUser || {
        id: r.id,
        nome: r.name,
        email: r.email,
        tipo: r.tipo,
        cpf: r.cpf,
        fotoPerfil: r.fotoPerfil,
      });
    }

    if (alunosRows && alunosRows.length > 0) {
      state.alunos = alunosRows.map((r: any) => r.rawStudent || {
        id: r.id,
        nome: r.nome,
        cpf: r.cpf,
        email: r.email,
        status: r.status,
        faixa: r.faixa,
        graus: r.graus,
      });
    }

    // --- RECONCILIAÇÃO AUTOMÁTICA USERS × ALUNOS (AUTO-HEALING) ---
    // Invariante: Todo usuário com tipo = 'aluno' DEVE possuir uma ficha correspondente em state.alunos
    if (state.usuarios && state.usuarios.length > 0) {
      if (!state.alunos) state.alunos = [];

      for (const u of state.usuarios) {
        if (u.tipo === 'aluno') {
          const uId = u.id !== undefined && u.id !== null ? Number(u.id) : null;
          const uUid = u.uid ? String(u.uid) : '';
          const uCpfClean = u.cpf ? String(u.cpf).replace(/\D/g, '') : '';
          const uEmailClean = u.email ? String(u.email).trim().toLowerCase() : '';

          let matchedStudentIndex = state.alunos.findIndex((a: any) => {
            if (uId !== null && a.usuarioId != null && Number(a.usuarioId) === uId) return true;
            if (uId !== null && (Number(a.id) === uId || String(a.id) === String(uId))) return true;
            if (uUid && a.userId && String(a.userId) === uUid) return true;
            if (uUid && String(a.id) === uUid) return true;
            if (uCpfClean && uCpfClean.length === 11 && a.cpf && String(a.cpf).replace(/\D/g, '') === uCpfClean) return true;
            if (uEmailClean && !uEmailClean.endsWith('@arena.com') && a.email && String(a.email).trim().toLowerCase() === uEmailClean) return true;
            return false;
          });

          const isUserActive = u.aprovado === true || u.status === 'ativo';

          if (matchedStudentIndex >= 0) {
            // Sincronizar dados essenciais
            const existingSt = state.alunos[matchedStudentIndex];
            state.alunos[matchedStudentIndex] = {
              ...existingSt,
              usuarioId: uId !== null ? uId : existingSt.usuarioId,
              nome: existingSt.nome || u.nome || 'Aluno Arena',
              cpf: existingSt.cpf || u.cpf || null,
              email: existingSt.email || u.email || null,
              whatsapp: existingSt.whatsapp || u.whatsapp || null,
              telefone: existingSt.telefone || existingSt.whatsapp || u.whatsapp || null,
              faixa: existingSt.faixa || u.faixa || 'Branca',
              turma: existingSt.turma || u.turma || '',
              turmaId: existingSt.turmaId || (u.turmaId ? String(u.turmaId) : ''),
              dataInicioTreino: existingSt.dataInicioTreino || u.dataInicioTreino || u.dataCadastro || '',
              professorResponsavelId: existingSt.professorResponsavelId !== undefined ? existingSt.professorResponsavelId : u.professorResponsavelId,
              professorResponsavelNome: existingSt.professorResponsavelNome || u.professorResponsavelNome || '',
              tipo: 'aluno',
              ativo: existingSt.ativo !== undefined ? existingSt.ativo : isUserActive,
              status: existingSt.status || (isUserActive ? 'ativo' : 'pendente'),
            };
          } else {
            // Criar ficha faltante para o usuário aluno (ex: Eduardo Felipe ID 378 migrado de perfil)
            const syntheticStudentId = uId !== null ? uId : `aluno-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
            const newStudentObj: any = {
              id: syntheticStudentId,
              usuarioId: uId !== null ? uId : syntheticStudentId,
              userId: uUid || String(syntheticStudentId),
              nome: u.nome || 'Aluno Arena',
              cpf: u.cpf || null,
              email: u.email || null,
              whatsapp: u.whatsapp || u.telefone || null,
              telefone: u.whatsapp || u.telefone || null,
              faixa: u.faixa || 'Branca',
              graduacao: u.faixa || 'Branca',
              turma: u.turma || '',
              turmaId: u.turmaId ? String(u.turmaId) : '',
              dataNascimento: u.dataNascimento || null,
              idade: 18,
              endereco: u.endereco || '',
              tipoSangue: u.tipoSangue || '',
              alergico: u.alergico || 'Nenhum',
              fotoPerfil: u.fotoPerfil || u.foto || '',
              ativo: isUserActive,
              status: isUserActive ? 'ativo' : 'pendente',
              checkins: [],
              pontosCompeticao: 0,
              notaAvaliacao: null,
              mediaGeral: 0,
              medalhasOuro: 0,
              medalhasPrata: 0,
              medalhasBronze: 0,
              presencas: 0,
              historicoGraduacoes: [],
              dataCadastro: u.dataCadastro || new Date().toISOString().split('T')[0],
              dataInicioTreino: u.dataInicioTreino || u.dataCadastro || new Date().toISOString().split('T')[0],
              tipo: 'aluno',
              professorResponsavelId: u.professorResponsavelId || null,
              professorResponsavelNome: u.professorResponsavelNome || '',
              contatoEmergenciaNome: u.contatoEmergenciaNome || '',
              contatoEmergenciaTelefone: u.contatoEmergenciaTelefone || '',
            };

            state.alunos.push(newStudentObj);

            // Persistir de forma assíncrona na tabela schema.alunos para curar o banco de dados
            if (isDatabaseUrlConfigured) {
              const sId = String(syntheticStudentId);
              const cleanCpfDigits = u.cpf ? String(u.cpf).replace(/\D/g, '') : null;
              db.insert(schema.alunos)
                .values({
                  id: sId,
                  userId: uUid || String(syntheticStudentId),
                  nome: u.nome || 'Aluno Arena',
                  cpf: cleanCpfDigits || u.cpf || null,
                  email: u.email || null,
                  telefone: u.whatsapp || u.telefone || null,
                  faixa: u.faixa || 'Branca',
                  status: isUserActive ? 'ativo' : 'pendente',
                  professorResponsavel: u.professorResponsavelNome || null,
                  rawStudent: newStudentObj,
                })
                .onConflictDoUpdate({
                  target: schema.alunos.id,
                  set: {
                    nome: u.nome || 'Aluno Arena',
                    cpf: cleanCpfDigits || u.cpf || null,
                    email: u.email || null,
                    telefone: u.whatsapp || u.telefone || null,
                    faixa: u.faixa || 'Branca',
                    status: isUserActive ? 'ativo' : 'pendente',
                    professorResponsavel: u.professorResponsavelNome || null,
                    rawStudent: newStudentObj,
                    updatedAt: new Date(),
                  }
                })
                .catch((err) => console.warn('[CloudSQL Auto-Healing Alunos Insert Warning]:', err));
            }
          }
        }
      }
    }

    if (professoresRows && professoresRows.length > 0) {
      state.professores = professoresRows.map((r: any) => r.rawProfessor || {
        id: r.id,
        nome: r.nome,
        email: r.email,
        telefone: r.telefone,
        faixa: r.faixa,
        grau: r.grau,
      });
    }

    if (turmasRows && turmasRows.length > 0) {
      state.turmas = turmasRows.map((r: any) => r.rawTurma || {
        id: r.id,
        nome: r.nome,
        modulo: r.modulo,
        horario: r.horario,
        dias: r.dias,
        professor: r.professor,
      });
    }

    if (schedulesRows && schedulesRows.length > 0) {
      state.trainingSchedules = schedulesRows.map((r: any) => r.rawSchedule || {
        id: r.id,
        turmaId: r.turmaId,
        diaSemana: r.diaSemana,
        horarioInicio: r.horarioInicio,
        horarioFim: r.horarioFim,
        disciplina: r.disciplina,
        professor: r.professor,
      });
    }

    if (aulasRows) {
      state.aulasExperimentais = aulasRows.map((r: any) => r.rawAula || {
        id: r.id,
        nome: r.nome,
        email: r.email,
        telefone: r.telefone,
        turma: r.turmaId,
        dataAula: r.data,
        status: r.status,
      });
    } else {
      state.aulasExperimentais = [];
    }

    if (checkinsRows && checkinsRows.length > 0) {
      const pendentes: any[] = [];
      const confirmados: any[] = [];
      const profCheckins: any[] = [];
      for (const r of checkinsRows) {
        const raw = (r.rawCheckin as any) || {};
        const isProfOrInstr =
          r.tipoCheckin === 'professor' ||
          r.tipoCheckin === 'instrutor' ||
          raw.tipoCheckin === 'professor' ||
          raw.tipoCheckin === 'instrutor' ||
          raw.cargo === 'professor' ||
          raw.cargo === 'instrutor' ||
          (r.userId && !r.alunoId && r.tipoCheckin !== 'aluno');

        const currentStatus = r.status || raw.status || (isProfOrInstr ? 'PENDENTE' : 'pendente');
        const resolvedCargo = raw.cargo || (r.tipoCheckin === 'instrutor' || raw.tipoCheckin === 'instrutor' ? 'instrutor' : 'professor');

        const item = {
          ...raw,
          id: r.id,
          userId: r.userId || raw.userId,
          usuarioId: r.userId || raw.usuarioId || raw.userId,
          professorId: r.professorId || raw.professorId,
          alunoId: r.alunoId || raw.alunoId,
          turmaId: r.turmaId || raw.turmaId,
          dataHora: r.dataHora || raw.dataHora,
          status: currentStatus,
          tipoCheckin: r.tipoCheckin || raw.tipoCheckin || (isProfOrInstr ? resolvedCargo : 'aluno'),
          cargo: resolvedCargo,
          nome: raw.nome || raw.alunoNome || 'Usuário Arena',
          data: raw.data || (r.dataHora ? (r.dataHora.includes('T') ? r.dataHora.split('T')[0] : r.dataHora.split(' ')[0]) : ''),
          hora: raw.hora || (r.dataHora ? (r.dataHora.includes('T') ? r.dataHora.split('T')[1]?.substring(0, 8) : r.dataHora.split(' ')[1]?.substring(0, 8)) : ''),
          timestamp: raw.timestamp || Date.now(),
        };

        if (isProfOrInstr) {
          const upperStatus = String(item.status).toUpperCase();
          item.status = (upperStatus === 'CONFIRMADO' || upperStatus === 'CONFIRMADA')
            ? 'CONFIRMADO'
            : ((upperStatus === 'REJEITADO' || upperStatus === 'REJEITADA' || upperStatus === 'FALTA') ? 'REJEITADO' : 'PENDENTE');
          profCheckins.push(item);
        } else {
          const lowerStatus = String(item.status).toLowerCase();
          item.status = (lowerStatus === 'confirmado' || lowerStatus === 'confirmada')
            ? 'confirmado'
            : ((lowerStatus === 'rejeitado' || lowerStatus === 'falta') ? 'falta' : 'pendente');
          if (item.status === 'pendente') {
            pendentes.push(item);
          } else {
            confirmados.push(item);
          }
        }
      }
      state.checkinsPendentes = pendentes;
      state.checkinsConfirmados = confirmados;
      state.professorCheckins = profCheckins;
    }

    if (justificativasRows && justificativasRows.length > 0) {
      state.justificativasFaltas = justificativasRows.map((r: any) => r.rawJustificativa || {
        id: r.id,
        alunoId: r.alunoId,
        dataFalta: r.dataFalta,
        motivo: r.motivo,
        status: r.status,
      });
    }

    if (carteirinhasRows && carteirinhasRows.length > 0) {
      const carteirinhasMap: Record<string, any> = {};
      for (const r of carteirinhasRows) {
        const item = r.rawCarteirinha || {
          id: r.id,
          credentialId: r.credentialId,
          authCode: r.authCode,
          userId: r.userId,
          userNome: r.userNome,
          status: r.status,
          validade: r.validade,
        };
        carteirinhasMap[r.userId || r.id] = item;
      }
      state.carteirinhasMap = carteirinhasMap;
    }

    if (notificacoesRows && notificacoesRows.length > 0) {
      state.notificacoes = notificacoesRows.map((r: any) => r.rawNotificacao || {
        id: r.id,
        texto: r.texto,
        data: r.data,
        para: r.para,
        de: r.de,
        lida: r.lida,
        arquivada: r.arquivada,
      });
    }

    if (publicidadesRows && publicidadesRows.length > 0) {
      state.publicidades = publicidadesRows.map((r: any) => r.rawPublicidade || {
        id: r.id,
        titulo: r.titulo,
        imagemUrl: r.imagemUrl,
        linkUrl: r.linkUrl,
        posicao: r.posicao,
        ordem: r.ordem,
        ativo: r.ativo,
      });
    }

    if (noticiasRows && noticiasRows.length > 0) {
      state.noticias = noticiasRows.map((r: any) => r.rawNoticia || {
        id: r.id,
        titulo: r.titulo,
        resumo: r.resumo,
        conteudo: r.conteudo,
        imagemUrl: r.imagemUrl,
        data: r.data,
      });
    }

    if (videosRows && videosRows.length > 0) {
      state.videos = videosRows.map((r: any) => r.rawVideo || {
        id: r.id,
        titulo: r.titulo,
        descricao: r.descricao,
        videoUrl: r.videoUrl,
        thumbUrl: r.thumbUrl,
        categoria: r.categoria,
      });
    }

    if (liveStreamsRows) {
      state.liveStreams = liveStreamsRows.map((r: any) => r.rawLive || {
        id: r.id,
        titulo: r.titulo,
        descricao: r.descricao,
        streamUrl: r.streamUrl,
        status: r.status,
      });
    } else {
      state.liveStreams = [];
    }

    if (campeonatosRows && campeonatosRows.length > 0) {
      state.confrontoCampeonatos = campeonatosRows.map((r: any) => r.rawCampeonato || {
        id: r.id,
        nome: r.nome,
        data: r.data,
        local: r.local,
        status: r.status,
      });
    }

    if (inscricoesRows && inscricoesRows.length > 0) {
      state.confrontoInscricoes = inscricoesRows.map((r: any) => r.rawInscricao || {
        id: r.id,
        campeonatoId: r.campeonatoId,
        atletaId: r.atletaId,
        atletaNome: r.atletaNome,
        statusPagamento: r.statusPagamento,
      });
    }

    if (certificadosRows && certificadosRows.length > 0) {
      state.certificados = certificadosRows.map((r: any) => r.rawCertificado || {
        id: r.id,
        alunoId: r.alunoId,
        userNome: r.userNome,
        curso: r.curso,
        dataEmissao: r.dataEmissao,
        codigoValidacao: r.codigoValidacao,
        status: r.status,
      });
    }

    if (provasRows && provasRows.length > 0) {
      state.provasEnviadas = provasRows.map((r: any) => r.rawProva || {
        id: r.id,
        alunoId: r.alunoId,
        userNome: r.userNome,
        modulo: r.modulo,
        status: r.status,
      });
    }

    if (cyclesRows && cyclesRows.length > 0) {
      state.evaluationCycles = cyclesRows.map((r: any) => r.rawCycle || {
        id: r.id,
        nome: r.nome,
        semestre: r.semestre,
        status: r.status,
      });
    }

    if (evalsRows && evalsRows.length > 0) {
      state.studentEvaluations = evalsRows.map((r: any) => r.rawEvaluation || {
        id: r.id,
        alunoId: r.alunoId,
        cicloId: r.cicloId,
        mediaFinal: r.mediaFinal,
        aprovado: r.aprovado,
      });
    }

    if (settingsRows && settingsRows.length > 0 && settingsRows[0]) {
      state.evaluationSettings = settingsRows[0].rawSettings || {
        notaMinima: settingsRows[0].notaMinima,
        frequenciaMinima: settingsRows[0].frequenciaMinima,
        criterios: settingsRows[0].criterios,
      };
    }

    if (mensalidadesRows && mensalidadesRows.length > 0) {
      state.mensalidades = mensalidadesRows.map((r: any) => r.rawMensalidade || {
        id: r.id,
        alunoId: r.alunoId,
        alunoNome: r.alunoNome,
        valor: r.valor,
        competencia: r.competencia,
        dataVencimento: r.dataVencimento,
        status: r.status,
      });
    }

    if (contratosRows && contratosRows.length > 0) {
      state.contratosOficiais = contratosRows.map((r: any) => r.rawContrato || {
        id: r.id,
        titulo: r.titulo,
        versao: r.versao,
        ativo: r.ativo,
      });
    }

    if (aceitesRows && aceitesRows.length > 0) {
      state.contratoAceites = aceitesRows.map((r: any) => r.rawAceite || {
        id: r.id,
        contratoId: r.contratoId,
        userId: r.userId,
        dataAceite: r.dataAceite,
      });
    }

    if (studentDocsRows && studentDocsRows.length > 0) {
      state.studentDocuments = studentDocsRows.map((r: any) => r.rawDocument || {
        id: r.id,
        alunoId: r.alunoId,
        alunoNome: r.alunoNome,
        titulo: r.titulo,
        tipoDocumento: r.tipoDocumento,
        status: r.status,
      });
    }

    if (presencasRows && presencasRows.length > 0) {
      const presList = presencasRows.map((r: any) => {
        const raw = (r.rawPresenca as any) || {};
        const colStatus = r.status ? String(r.status).trim().toLowerCase() : '';
        const rawStatus = raw.status ? String(raw.status).trim().toLowerCase() : '';
        // Relational status column in Cloud SQL is the authoritative source of truth
        const effectiveStatus = colStatus || rawStatus || 'confirmada';

        return {
          ...raw,
          id: r.id || raw.id,
          userId: r.userId !== null && r.userId !== undefined ? String(r.userId) : (raw.userId ? String(raw.userId) : undefined),
          uid: r.uid !== null && r.uid !== undefined ? String(r.uid) : raw.uid,
          alunoId: r.alunoId !== null && r.alunoId !== undefined ? String(r.alunoId) : (raw.alunoId ? String(raw.alunoId) : undefined),
          nome: r.nome || raw.nome || '',
          tipo: r.tipo || raw.tipo || 'aluno',
          cpf: r.cpf || raw.cpf || '',
          carteirinhaCode: r.carteirinhaCode || raw.carteirinhaCode || '',
          data: r.data || raw.data || '',
          horario: r.horario || raw.horario || '',
          timestamp: r.timestamp ? Number(r.timestamp) : (raw.timestamp || 0),
          origem: r.origem || raw.origem || 'leitor',
          status: effectiveStatus,
          faixaCargo: r.faixaCargo || raw.faixaCargo || '',
          turma: r.turma || raw.turma || '',
        };
      });
      state.registroPresencas = presList;
      state.presencas = presList;
    }

    if (recompensasRows && recompensasRows.length > 0) {
      const rewList = recompensasRows.map((r: any) => {
        const raw = (r.rawReward as any) || {};
        return {
          ...raw,
          id: r.id,
          titulo: r.titulo || raw.titulo,
          descricao: r.descricao || raw.descricao,
          nivelRequerido: r.nivelRequerido !== null && r.nivelRequerido !== undefined ? r.nivelRequerido : (raw.nivelRequerido || 1),
          xpRequerido: r.xpRequerido !== null && r.xpRequerido !== undefined ? r.xpRequerido : (raw.xpRequerido || 0),
          categoria: r.categoria || raw.categoria || 'reconhecimento',
          icone: r.icone || raw.icone || '🎁',
          badge: r.badge || raw.badge || '',
          valorEstimado: r.valorEstimado || raw.valorEstimado,
          regrasResgate: r.regrasResgate || raw.regrasResgate,
          limiteEstoque: r.limiteEstoque !== null && r.limiteEstoque !== undefined ? r.limiteEstoque : raw.limiteEstoque,
          ativo: r.ativo !== null && r.ativo !== undefined ? r.ativo : (raw.ativo !== undefined ? raw.ativo : true),
          ordem: r.ordem !== null && r.ordem !== undefined ? r.ordem : (raw.ordem || 0),
          criadoEm: r.createdAt ? new Date(r.createdAt).toISOString() : raw.criadoEm,
          atualizadoEm: r.updatedAt ? new Date(r.updatedAt).toISOString() : raw.atualizadoEm,
        };
      }).sort((a: any, b: any) => (a.ordem || 0) - (b.ordem || 0));

      state.recompensas = rewList;
      state.gratificacoesRecompensas = rewList;
    }

    if (resgatesRows && resgatesRows.length > 0) {
      state.resgatesRecompensas = resgatesRows.map((r: any) => {
        const raw = (r.rawResgate as any) || {};
        return {
          ...raw,
          id: r.id,
          recompensaId: r.recompensaId || raw.recompensaId,
          recompensaTitulo: r.recompensaTitulo || raw.recompensaTitulo,
          alunoId: r.alunoId !== null && r.alunoId !== undefined ? (isNaN(Number(r.alunoId)) ? r.alunoId : Number(r.alunoId)) : raw.alunoId,
          alunoNome: r.alunoNome || raw.alunoNome,
          alunoCpf: r.alunoCpf || raw.alunoCpf,
          dataSolicitacao: r.dataSolicitacao || raw.dataSolicitacao,
          dataAtendimento: r.dataAtendimento || raw.dataAtendimento,
          status: r.status || raw.status || 'solicitado',
          observacoes: r.observacoes || raw.observacoes,
          atendidoPor: r.atendidoPor || raw.atendidoPor,
          createdAt: r.createdAt ? new Date(r.createdAt).toISOString() : raw.createdAt,
          updatedAt: r.updatedAt ? new Date(r.updatedAt).toISOString() : raw.updatedAt,
        };
      });
    }

    if (metasRows && metasRows.length > 0) {
      state.metasAlunos = metasRows.map((r: any) => {
        const raw = (r.rawGoal as any) || {};
        return {
          ...raw,
          id: r.id,
          alunoId: r.alunoId !== null && r.alunoId !== undefined ? (isNaN(Number(r.alunoId)) ? r.alunoId : Number(r.alunoId)) : raw.alunoId,
          alunoNome: r.alunoNome || raw.alunoNome,
          titulo: r.titulo || raw.titulo,
          descricao: r.descricao || raw.descricao,
          tipo: r.tipo || raw.tipo || 'semanal',
          metaAlvo: r.metaAlvo !== null && r.metaAlvo !== undefined ? r.metaAlvo : (raw.metaAlvo || 1),
          progressoAtual: r.progressoAtual !== null && r.progressoAtual !== undefined ? r.progressoAtual : (raw.progressoAtual || 0),
          unidade: r.unidade || raw.unidade || 'treinos',
          dataInicio: r.dataInicio || raw.dataInicio,
          dataLimite: r.dataLimite || raw.dataLimite,
          dataConclusao: r.dataConclusao || raw.dataConclusao,
          status: r.status || raw.status || 'em_andamento',
          recompensaXP: r.recompensaXp !== null && r.recompensaXp !== undefined ? r.recompensaXp : (raw.recompensaXP || 100),
          automatica: r.automatica !== null && r.automatica !== undefined ? r.automatica : Boolean(raw.automatica),
          criadoPor: r.criadoPor || raw.criadoPor || 'sistema',
        };
      });
    }

    return state;

  } catch (err) {
    console.error('Error in fetchStateFromCloudSQL:', err);
    return { ...defaultState };
  }
}

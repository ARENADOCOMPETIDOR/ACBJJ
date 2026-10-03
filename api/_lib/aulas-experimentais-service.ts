import { db, isDatabaseUrlConfigured } from './db.js';
import * as schema from './schema.js';
import { eq, and, sql, desc, or, not } from 'drizzle-orm';
import { isStrictAdmin } from './auth.js';

export function getSaoPauloDateStr(date: Date = new Date()): string {
  return new Intl.DateTimeFormat('pt-BR', {
    timeZone: 'America/Sao_Paulo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  })
    .format(date)
    .split('/')
    .reverse()
    .join('-');
}

export function getSaoPauloDateTimeStr(date: Date = new Date()): string {
  const dateStr = getSaoPauloDateStr(date);
  const timeStr = new Intl.DateTimeFormat('pt-BR', {
    timeZone: 'America/Sao_Paulo',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  }).format(date);
  return `${dateStr} ${timeStr}`;
}

let lastReconciliationDate = '';

/**
 * Rotina de reconciliação leve sob demanda (executada na leitura/requisições):
 * 1. Identifica agendamentos confirmados cuja data já passou das 23:59:59 (data < hoje SP).
 * 2. Se não compareceu (compareceu = false): vira 'cancelado' automaticamente.
 * 3. Soma falta consecutiva no competidor. Se atingir 3 faltas consecutivas sem reversão: banimento automático.
 * 4. Desvincula carteirinhas coringa à meia-noite, voltando-as para 'disponivel'.
 */
export async function reconcileAulasExperimentaisState(): Promise<void> {
  if (!isDatabaseUrlConfigured) return;

  const todayStr = getSaoPauloDateStr();
  const nowIso = new Date().toISOString();

  try {
    // 1. Desvincular todas as carteirinhas coringa vencidas ou cujo dia já virou
    const coringasEmUso = await db
      .select()
      .from(schema.carteirinhasCoringa)
      .where(eq(schema.carteirinhasCoringa.status, 'em_uso'));

    for (const coringa of coringasEmUso) {
      let shouldFree = false;
      if (coringa.expiraEm) {
        // Se expiraEm tiver data anterior a hoje
        const expDate = coringa.expiraEm.split('T')[0];
        if (expDate < todayStr) {
          shouldFree = true;
        }
      }
      if (!shouldFree && coringa.currentAulaId) {
        const aulaRow = await db
          .select()
          .from(schema.aulasExperimentais)
          .where(eq(schema.aulasExperimentais.id, coringa.currentAulaId))
          .limit(1);

        if (aulaRow.length === 0 || aulaRow[0].data! < todayStr || aulaRow[0].status === 'cancelado' || aulaRow[0].status === 'arquivado') {
          shouldFree = true;
        }
      }

      if (shouldFree) {
        await db
          .update(schema.carteirinhasCoringa)
          .set({
            status: 'disponivel',
            currentAulaId: null,
            currentCpf: null,
            currentNome: null,
            currentTurmaNome: null,
            currentHorario: null,
            vinculadoEm: null,
            expiraEm: null,
            updatedAt: new Date(),
          })
          .where(eq(schema.carteirinhasCoringa.id, coringa.id));
      }
    }

    // 2. Localizar agendamentos confirmados que venceram (data < todayStr)
    const aulasVencidas = await db
      .select()
      .from(schema.aulasExperimentais)
      .where(
        and(
          eq(schema.aulasExperimentais.status, 'confirmado'),
          sql`${schema.aulasExperimentais.data} < ${todayStr}`
        )
      );

    for (const aula of aulasVencidas) {
      if (!aula.compareceu) {
        // Não compareceu até as 23:59:59 -> Vira Cancelado automaticamente
        await db
          .update(schema.aulasExperimentais)
          .set({
            status: 'cancelado',
            canceladoEm: nowIso,
            motivoCancelamento: 'Não compareceu até 23:59:59 da data agendada',
            updatedAt: new Date(),
          })
          .where(eq(schema.aulasExperimentais.id, aula.id));

        // Atualizar competidor com falta consecutiva
        if (aula.cpf) {
          const compRow = await db
            .select()
            .from(schema.aulasExperimentaisCompetidores)
            .where(eq(schema.aulasExperimentaisCompetidores.cpf, aula.cpf))
            .limit(1);

          if (compRow.length > 0) {
            const comp = compRow[0];
            const novasFaltas = (comp.faltasConsecutivas || 0) + 1;
            const updates: any = {
              faltasConsecutivas: novasFaltas,
              updatedAt: new Date(),
            };

            // Regra permanente 8: Banimento automático na 3ª falta consecutiva
            if (novasFaltas >= 3) {
              updates.status = 'banido';
              updates.banidoEm = new Date();
              updates.motivoBanimento = 'Banido automaticamente por 3 faltas consecutivas sem comparecimento';

              // Também reflete status banido no agendamento para visualização
              await db
                .update(schema.aulasExperimentais)
                .set({ status: 'banido', updatedAt: new Date() })
                .where(eq(schema.aulasExperimentais.id, aula.id));
            }

            await db
              .update(schema.aulasExperimentaisCompetidores)
              .set(updates)
              .where(eq(schema.aulasExperimentaisCompetidores.cpf, aula.cpf));
          }
        }
      } else {
        // Compareceu -> vira concluído
        await db
          .update(schema.aulasExperimentais)
          .set({
            status: 'concluido',
            updatedAt: new Date(),
          })
          .where(eq(schema.aulasExperimentais.id, aula.id));
      }
    }

    lastReconciliationDate = todayStr;
  } catch (err) {
    console.warn('[reconcileAulasExperimentaisState] Notice:', err);
  }
}

/**
 * Registra novo agendamento público de aula experimental
 */
export async function agendarAulaExperimental(payload: {
  nome: string;
  cpf: string;
  whatsapp: string;
  email?: string | null;
  turmaId?: string | null;
  turmaNome?: string | null;
  horario?: string | null;
  dataAula?: string | null;
  isMenor?: boolean;
  responsavelNome?: string | null;
  responsavelCpf?: string | null;
  responsavelTelefone?: string | null;
  observacoes?: string | null;
}) {
  if (!isDatabaseUrlConfigured) {
    throw new Error('Banco de dados não disponível no momento.');
  }

  await reconcileAulasExperimentaisState();

  const cleanCpf = String(payload.cpf || '').trim().toUpperCase();
  const cleanNome = String(payload.nome || '').trim().toUpperCase();
  const cleanPhone = String(payload.whatsapp || '').trim();
  const todayStr = getSaoPauloDateStr();
  const targetData = payload.dataAula ? String(payload.dataAula).trim() : todayStr;

  // 1. Checa se competidor está banido
  const existingCompetidor = await db
    .select()
    .from(schema.aulasExperimentaisCompetidores)
    .where(eq(schema.aulasExperimentaisCompetidores.cpf, cleanCpf))
    .limit(1);

  if (existingCompetidor.length > 0 && existingCompetidor[0].status === 'banido') {
    const err: any = new Error(
      'Este competidor está temporariamente BLOQUEADO para novos agendamentos devido a 3 faltas consecutivas sem comparecimento. Somente o Administrador Geral (Yuri Cruz) pode autorizar o desbloqueio.'
    );
    err.code = 'COMPETITOR_BANNED';
    err.status = 403;
    throw err;
  }

  // 2. Checa se já tem agendamento ativo (pendente ou confirmado) para a mesma data
  const existingAulas = await db
    .select()
    .from(schema.aulasExperimentais)
    .where(
      and(
        eq(schema.aulasExperimentais.cpf, cleanCpf),
        or(
          eq(schema.aulasExperimentais.status, 'pendente'),
          eq(schema.aulasExperimentais.status, 'confirmado')
        )
      )
    );

  const sameDay = existingAulas.find((a) => a.data === targetData);
  if (sameDay) {
    const err: any = new Error(
      `Você já possui um agendamento de aula experimental (${sameDay.status.toUpperCase()}) para o dia ${targetData}.`
    );
    err.code = 'DUPLICATE_BOOKING';
    err.status = 409;
    throw err;
  }

  // 3. Atualiza ou insere o perfil do competidor experimental (desarquivando se necessário)
  if (existingCompetidor.length > 0) {
    const comp = existingCompetidor[0];
    await db
      .update(schema.aulasExperimentaisCompetidores)
      .set({
        nome: cleanNome,
        whatsapp: cleanPhone,
        email: payload.email?.trim() || comp.email,
        isMenor: Boolean(payload.isMenor),
        responsavelNome: payload.responsavelNome?.trim() || comp.responsavelNome,
        responsavelCpf: payload.responsavelCpf?.trim() || comp.responsavelCpf,
        responsavelTelefone: payload.responsavelTelefone?.trim() || comp.responsavelTelefone,
        status: 'ativo', // Desarquiva automaticamente mantendo o histórico
        updatedAt: new Date(),
      })
      .where(eq(schema.aulasExperimentaisCompetidores.cpf, cleanCpf));
  } else {
    await db.insert(schema.aulasExperimentaisCompetidores).values({
      cpf: cleanCpf,
      nome: cleanNome,
      whatsapp: cleanPhone,
      email: payload.email?.trim() || null,
      isMenor: Boolean(payload.isMenor),
      responsavelNome: payload.responsavelNome?.trim() || null,
      responsavelCpf: payload.responsavelCpf?.trim() || null,
      responsavelTelefone: payload.responsavelTelefone?.trim() || null,
      totalPresencas: 0,
      faltasConsecutivas: 0,
      status: 'ativo',
      datasPresenca: [],
    });
  }

  // 4. Cria agendamento com status 'pendente'
  const aulaId = `exp_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
  const rawAula = {
    id: aulaId,
    nome: cleanNome,
    cpf: cleanCpf,
    whatsapp: cleanPhone,
    telefone: cleanPhone,
    email: payload.email?.trim() || null,
    turma: payload.turmaNome || payload.turmaId || 'Turma Regular',
    turmaId: payload.turmaId || null,
    turmaNome: payload.turmaNome || null,
    horario: payload.horario || null,
    dataAula: targetData,
    data: targetData,
    status: 'pendente',
    isMenor: Boolean(payload.isMenor),
    responsavelNome: payload.responsavelNome || null,
    responsavelCpf: payload.responsavelCpf || null,
    responsavelTelefone: payload.responsavelTelefone || null,
    observacoes: payload.observacoes || null,
    createdAt: new Date().toISOString(),
  };

  await db.insert(schema.aulasExperimentais).values({
    id: aulaId,
    cpf: cleanCpf,
    nome: cleanNome,
    email: payload.email?.trim() || null,
    telefone: cleanPhone,
    turmaId: payload.turmaId || null,
    turmaNome: payload.turmaNome || null,
    horario: payload.horario || null,
    data: targetData,
    status: 'pendente',
    isMenor: Boolean(payload.isMenor),
    responsavelNome: payload.responsavelNome || null,
    responsavelCpf: payload.responsavelCpf || null,
    responsavelTelefone: payload.responsavelTelefone || null,
    observacoes: payload.observacoes || null,
    rawAula,
  });

  return {
    success: true,
    aulaId,
    aula: rawAula,
    message: 'Aula experimental agendada com sucesso! Aguarde a confirmação e vínculo da carteirinha coringa pela recepção.',
  };
}

/**
 * Aprova agendamento e vincula a uma Carteirinha Coringa disponível
 */
export async function aprovarEVincularCoringa(
  aulaId: string,
  coringaId: string,
  adminUser: any
) {
  if (!isDatabaseUrlConfigured) throw new Error('DB indisponível');

  await reconcileAulasExperimentaisState();

  const aulaRows = await db
    .select()
    .from(schema.aulasExperimentais)
    .where(eq(schema.aulasExperimentais.id, aulaId))
    .limit(1);

  if (aulaRows.length === 0) {
    const err: any = new Error('Agendamento de aula experimental não encontrado.');
    err.status = 404;
    throw err;
  }

  const aula = aulaRows[0];

  // Checa carteirinha coringa escolhida
  const coringaRows = await db
    .select()
    .from(schema.carteirinhasCoringa)
    .where(eq(schema.carteirinhasCoringa.id, coringaId))
    .limit(1);

  if (coringaRows.length === 0) {
    const err: any = new Error('Carteirinha coringa informada não existe.');
    err.status = 404;
    throw err;
  }

  const coringa = coringaRows[0];
  if (coringa.status === 'em_uso' && coringa.currentAulaId !== aula.id) {
    const err: any = new Error(
      `A Carteirinha ${coringa.codigo} já está em uso por ${coringa.currentNome || 'outro competidor'}. Selecione uma carteirinha disponível.`
    );
    err.status = 409;
    throw err;
  }

  const targetDate = aula.data || getSaoPauloDateStr();
  const expiraEm = `${targetDate}T23:59:59`;

  // Vincula a carteirinha coringa
  await db
    .update(schema.carteirinhasCoringa)
    .set({
      status: 'em_uso',
      currentAulaId: aula.id,
      currentCpf: aula.cpf,
      currentNome: aula.nome,
      currentTurmaNome: aula.turmaNome || (aula.rawAula as any)?.turma || null,
      currentHorario: aula.horario || (aula.rawAula as any)?.horario || null,
      vinculadoEm: new Date(),
      expiraEm,
      updatedAt: new Date(),
    })
    .where(eq(schema.carteirinhasCoringa.id, coringa.id));

  // Atualiza agendamento para confirmado
  const rawAula = {
    ...((aula.rawAula as any) || {}),
    status: 'confirmado',
    carteirinhaCoringaId: coringa.id,
    carteirinhaCoringaCodigo: coringa.codigo,
    aprovadoPor: adminUser?.name || adminUser?.nome || 'Administrador',
    aprovadoEm: new Date().toISOString(),
  };

  await db
    .update(schema.aulasExperimentais)
    .set({
      status: 'confirmado',
      carteirinhaCoringaId: coringa.id,
      carteirinhaCoringaCodigo: coringa.codigo,
      rawAula,
      updatedAt: new Date(),
    })
    .where(eq(schema.aulasExperimentais.id, aula.id));

  return {
    success: true,
    coringaCodigo: coringa.codigo,
    coringaId: coringa.id,
    message: `Agendamento aprovado com sucesso! Carteirinha ${coringa.codigo} vinculada a ${aula.nome} até 23:59:59 de ${targetDate}.`,
  };
}

/**
 * Reversão manual pelo Professor ou Administrador de um agendamento Cancelado para Concluído
 */
export async function reverterCancelamentoManual(
  aulaId: string,
  adminUser: any,
  motivo?: string
) {
  if (!isDatabaseUrlConfigured) throw new Error('DB indisponível');

  const aulaRows = await db
    .select()
    .from(schema.aulasExperimentais)
    .where(eq(schema.aulasExperimentais.id, aulaId))
    .limit(1);

  if (aulaRows.length === 0) {
    const err: any = new Error('Agendamento não encontrado.');
    err.status = 404;
    throw err;
  }

  const aula = aulaRows[0];
  const nowIso = new Date().toISOString();
  const adminNome = adminUser?.name || adminUser?.nome || 'Professor/Admin';

  const rawAula = {
    ...((aula.rawAula as any) || {}),
    status: 'concluido',
    compareceu: true,
    revertidoEm: nowIso,
    revertidoPor: adminNome,
    motivoReversao: motivo || 'Presença confirmada manualmente pelo professor',
  };

  await db
    .update(schema.aulasExperimentais)
    .set({
      status: 'concluido',
      compareceu: true,
      revertidoEm: nowIso,
      revertidoPor: adminNome,
      rawAula,
      updatedAt: new Date(),
    })
    .where(eq(schema.aulasExperimentais.id, aula.id));

  // Zera faltas consecutivas do competidor, adiciona +1 presença e desbane se aplicável
  if (aula.cpf) {
    const compRows = await db
      .select()
      .from(schema.aulasExperimentaisCompetidores)
      .where(eq(schema.aulasExperimentaisCompetidores.cpf, aula.cpf))
      .limit(1);

    if (compRows.length > 0) {
      const comp = compRows[0];
      const curPresencas = Array.isArray(comp.datasPresenca) ? [...(comp.datasPresenca as string[])] : [];
      const dataAula = aula.data || getSaoPauloDateStr();
      if (!curPresencas.includes(dataAula)) {
        curPresencas.push(dataAula);
      }

      await db
        .update(schema.aulasExperimentaisCompetidores)
        .set({
          totalPresencas: (comp.totalPresencas || 0) + 1,
          faltasConsecutivas: 0, // Regra permanente 8: Reversão manual quebra sequência de faltas!
          status: comp.status === 'banido' ? 'ativo' : comp.status,
          datasPresenca: curPresencas,
          updatedAt: new Date(),
        })
        .where(eq(schema.aulasExperimentaisCompetidores.cpf, aula.cpf));
    }
  }

  // Cria log de atendimento
  const logId = `atend_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`;
  await db.insert(schema.aulasExperimentaisAtendimentos).values({
    id: logId,
    cpf: aula.cpf || 'SEM-CPF',
    aulaId: aula.id,
    nome: aula.nome,
    dataAula: aula.data || getSaoPauloDateStr(),
    horario: aula.horario || null,
    turmaNome: aula.turmaNome || null,
    carteirinhaCoringaId: aula.carteirinhaCoringaId || null,
    status: 'revertido',
    checkinEm: nowIso,
    origem: 'manual_professor',
  });

  return {
    success: true,
    message: `Presença de ${aula.nome} revertida e confirmada com sucesso por ${adminNome}. Sequência de faltas zerada.`,
  };
}

/**
 * Desbane competidor experimental (ESTRITAMENTE restrito ao Admin Geral Yuri Cruz)
 */
export async function desbanirCompetidor(cpf: string, adminUser: any) {
  if (!isDatabaseUrlConfigured) throw new Error('DB indisponível');

  if (!isStrictAdmin(adminUser)) {
    const err: any = new Error('Forbidden: Apenas o Administrador Geral (Yuri Cruz) possui autorização para desbanir competidores.');
    err.status = 403;
    throw err;
  }

  const cleanCpf = String(cpf).trim().toUpperCase();
  const compRows = await db
    .select()
    .from(schema.aulasExperimentaisCompetidores)
    .where(eq(schema.aulasExperimentaisCompetidores.cpf, cleanCpf))
    .limit(1);

  if (compRows.length === 0) {
    const err: any = new Error('Competidor não localizado.');
    err.status = 404;
    throw err;
  }

  const adminNome = adminUser?.name || adminUser?.nome || 'Administrador Geral';
  const now = new Date();

  await db
    .update(schema.aulasExperimentaisCompetidores)
    .set({
      status: 'ativo',
      faltasConsecutivas: 0,
      desbanidoEm: now,
      desbanidoPor: adminNome,
      updatedAt: now,
    })
    .where(eq(schema.aulasExperimentaisCompetidores.cpf, cleanCpf));

  // Como especificado no Requisito 8:
  // "Ao desbanir, o registro volta para a área de Confirmados aguardando nova confirmação (não entra direto como aprovado)"
  // Ou seja, os agendamentos que estavam marcados como 'banido' voltam para 'pendente' ou 'confirmados'
  await db
    .update(schema.aulasExperimentais)
    .set({
      status: 'pendente', // Volta para a fila aguardando nova aprovação/confirmação
      updatedAt: now,
    })
    .where(
      and(
        eq(schema.aulasExperimentais.cpf, cleanCpf),
        eq(schema.aulasExperimentais.status, 'banido')
      )
    );

  return {
    success: true,
    message: `Competidor ${compRows[0].nome} desbanido com sucesso pelo Administrador Geral. Seu cadastro está ativo para nova confirmação.`,
  };
}

/**
 * Move agendamento cancelado ou concluído para Arquivados
 */
export async function arquivarAulaExperimental(aulaId: string, adminUser: any) {
  if (!isDatabaseUrlConfigured) throw new Error('DB indisponível');

  const aulaRows = await db
    .select()
    .from(schema.aulasExperimentais)
    .where(eq(schema.aulasExperimentais.id, aulaId))
    .limit(1);

  if (aulaRows.length === 0) {
    const err: any = new Error('Agendamento não encontrado.');
    err.status = 404;
    throw err;
  }

  const aula = aulaRows[0];
  const nowIso = new Date().toISOString();

  await db
    .update(schema.aulasExperimentais)
    .set({
      status: 'arquivado',
      arquivadoEm: nowIso,
      updatedAt: new Date(),
    })
    .where(eq(schema.aulasExperimentais.id, aula.id));

  // Se a pessoa não tiver outros agendamentos pendentes ou confirmados, marca competidor como arquivado
  if (aula.cpf) {
    const activeRows = await db
      .select()
      .from(schema.aulasExperimentais)
      .where(
        and(
          eq(schema.aulasExperimentais.cpf, aula.cpf),
          or(
            eq(schema.aulasExperimentais.status, 'pendente'),
            eq(schema.aulasExperimentais.status, 'confirmado')
          )
        )
      );

    if (activeRows.length === 0) {
      await db
        .update(schema.aulasExperimentaisCompetidores)
        .set({
          status: 'arquivado',
          arquivadoEm: new Date(),
          updatedAt: new Date(),
        })
        .where(eq(schema.aulasExperimentaisCompetidores.cpf, aula.cpf));
    }
  }

  return {
    success: true,
    message: 'Agendamento arquivado com sucesso.',
  };
}

/**
 * Identifica e processa check-in físico de Carteirinha Coringa no Terminal
 */
export async function processarCheckinTerminalCoringa(rawCode: string) {
  if (!isDatabaseUrlConfigured) throw new Error('DB indisponível');

  await reconcileAulasExperimentaisState();

  const codeClean = String(rawCode || '').trim();
  const codeUpper = codeClean.toUpperCase();

  let extractedNum: number | null = null;
  const numMatch = codeUpper.match(/(?:CORINGA|ACBJJ)[-_/]?0?([1-5])\b/) || codeClean.match(/\/coringa\/0?([1-5])\b/i);
  if (numMatch) {
    extractedNum = parseInt(numMatch[1], 10);
  }

  // Busca carteirinha coringa correspondente
  const coringaRows = await db
    .select()
    .from(schema.carteirinhasCoringa)
    .where(
      or(
        eq(schema.carteirinhasCoringa.id, codeClean.toLowerCase()),
        eq(schema.carteirinhasCoringa.codigo, codeUpper),
        eq(schema.carteirinhasCoringa.authCode, codeUpper),
        eq(schema.carteirinhasCoringa.credentialId, codeUpper),
        eq(schema.carteirinhasCoringa.barcodePayload, codeUpper),
        eq(schema.carteirinhasCoringa.qrPayload, codeClean),
        ...(extractedNum ? [eq(schema.carteirinhasCoringa.numero, extractedNum)] : [])
      )
    )
    .limit(1);

  if (coringaRows.length === 0) {
    return {
      isCoringa: false,
      success: false,
      code: 'NOT_A_CORINGA_CARD',
      message: 'Código não pertence ao espaço de carteirinhas coringa.',
    };
  }

  const coringa = coringaRows[0];
  const todayStr = getSaoPauloDateStr();
  const nowIso = new Date().toISOString();

  // Caso 1: Carteirinha coringa NÃO está em uso
  if (coringa.status !== 'em_uso' || !coringa.currentAulaId) {
    return {
      isCoringa: true,
      success: false,
      code: 'CORINGA_NOT_LINKED',
      coringaNumero: coringa.numero,
      coringaCodigo: coringa.codigo,
      message: 'Esta carteirinha coringa de aula experimental não está vinculada a nenhum competidor no momento.',
    };
  }

  // Caso 2: Carteirinha está em uso. Busca agendamento vinculado
  const aulaRows = await db
    .select()
    .from(schema.aulasExperimentais)
    .where(eq(schema.aulasExperimentais.id, coringa.currentAulaId))
    .limit(1);

  if (aulaRows.length === 0) {
    return {
      isCoringa: true,
      success: false,
      code: 'CORINGA_NOT_LINKED',
      coringaNumero: coringa.numero,
      coringaCodigo: coringa.codigo,
      message: 'Esta carteirinha coringa de aula experimental não está vinculada a nenhum competidor no momento.',
    };
  }

  const aula = aulaRows[0];

  // Se agendamento for de data anterior ou status não for confirmado/concluido
  if (aula.data && aula.data < todayStr) {
    return {
      isCoringa: true,
      success: false,
      code: 'CORINGA_EXPIRED',
      coringaNumero: coringa.numero,
      coringaCodigo: coringa.codigo,
      message: 'O prazo de utilização desta carteirinha coringa expirou às 23:59:59 do dia agendado.',
    };
  }

  // Se já tiver feito check-in hoje
  if (aula.compareceu || aula.status === 'concluido') {
    return {
      isCoringa: true,
      success: false,
      code: 'ALREADY_CHECKED_IN',
      coringaNumero: coringa.numero,
      coringaCodigo: coringa.codigo,
      nome: aula.nome,
      cpf: aula.cpf,
      turma: aula.turmaNome || 'Turma Regular',
      horario: aula.horario || '',
      message: 'PRESENÇA JÁ CONFIRMADA — AULA EXPERIMENTAL',
    };
  }

  // Registra presença com sucesso
  const rawAula = {
    ...((aula.rawAula as any) || {}),
    status: 'concluido',
    compareceu: true,
    checkinEm: nowIso,
    checkinOrigem: 'terminal_coringa',
  };

  await db
    .update(schema.aulasExperimentais)
    .set({
      status: 'concluido',
      compareceu: true,
      checkinEm: nowIso,
      checkinOrigem: 'terminal_coringa',
      rawAula,
      updatedAt: new Date(),
    })
    .where(eq(schema.aulasExperimentais.id, aula.id));

  let totalPresencas = 1;

  if (aula.cpf) {
    const compRows = await db
      .select()
      .from(schema.aulasExperimentaisCompetidores)
      .where(eq(schema.aulasExperimentaisCompetidores.cpf, aula.cpf))
      .limit(1);

    if (compRows.length > 0) {
      const comp = compRows[0];
      const curPresencas = Array.isArray(comp.datasPresenca) ? [...(comp.datasPresenca as string[])] : [];
      if (!curPresencas.includes(todayStr)) {
        curPresencas.push(todayStr);
      }
      totalPresencas = (comp.totalPresencas || 0) + 1;

      await db
        .update(schema.aulasExperimentaisCompetidores)
        .set({
          totalPresencas,
          faltasConsecutivas: 0, // Presença confirmada zera faltas
          datasPresenca: curPresencas,
          updatedAt: new Date(),
        })
        .where(eq(schema.aulasExperimentaisCompetidores.cpf, aula.cpf));
    }
  }

  // Registra log de atendimento
  const logId = `atend_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`;
  await db.insert(schema.aulasExperimentaisAtendimentos).values({
    id: logId,
    cpf: aula.cpf || 'SEM-CPF',
    aulaId: aula.id,
    nome: aula.nome,
    dataAula: todayStr,
    horario: aula.horario || null,
    turmaNome: aula.turmaNome || null,
    carteirinhaCoringaId: coringa.id,
    status: 'concluido',
    checkinEm: nowIso,
    origem: 'terminal_coringa',
  });

  return {
    isCoringa: true,
    success: true,
    code: 'CHECKIN_SUCCESS',
    coringaNumero: coringa.numero,
    coringaCodigo: coringa.codigo,
    nome: aula.nome,
    cpf: aula.cpf,
    turma: aula.turmaNome || (aula.rawAula as any)?.turma || 'Turma Regular',
    horario: aula.horario || (aula.rawAula as any)?.horario || '',
    totalPresencas,
    dataAula: todayStr,
    message: 'Check-in de Aula Experimental confirmado com sucesso!',
  };
}

/**
 * Retorna as 5 carteirinhas coringa com status atualizado
 */
export async function getCarteirinhasCoringaStatus() {
  if (!isDatabaseUrlConfigured) return [];
  await reconcileAulasExperimentaisState();
  return db
    .select()
    .from(schema.carteirinhasCoringa)
    .orderBy(schema.carteirinhasCoringa.numero);
}

/**
 * Retorna listagem geral de competidores de aula experimental
 */
export async function getCompetidoresExperimentais() {
  if (!isDatabaseUrlConfigured) return [];
  await reconcileAulasExperimentaisState();
  return db
    .select()
    .from(schema.aulasExperimentaisCompetidores)
    .orderBy(desc(schema.aulasExperimentaisCompetidores.updatedAt));
}

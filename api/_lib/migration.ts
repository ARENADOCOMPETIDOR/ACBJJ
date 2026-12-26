// [ACBJJ Oficial] Migração e Sincronização Segura de Dados (Isolamento de Contratos e Aceites)
import { db, ensureSchema, isDatabaseConfigured } from './db.js';
import * as schema from './schema.js';
import { eq, not, inArray, like } from 'drizzle-orm';
import { getTurmaBusinessSignature } from './turma-dedup.js';
import { saveOrDeduplicateDocumentFile } from './document-storage-service.js';
import { resolveCanonicalChampionshipOwner, normalizeChampionshipNames } from './campeonato-isolation-shield.js';
import { normalizeExamLifecycle } from './exam-schedule-service.js';

function normalizeList(val: any): any[] {
  if (Array.isArray(val)) return val;
  if (val && typeof val === 'object' && val !== null) return Object.values(val);
  return [];
}

export async function migrateDataToCloudSQL(sourceData: Record<string, any>) {
  const stats: Record<string, number> = {};

  if (!isDatabaseConfigured) {
    console.warn('[Cloud SQL] Cloudflare D1 não está configurado — skipping DB migration');
    return { success: true, stats, note: 'Cloudflare D1 não está configurado' };
  }

  try {
    await ensureSchema();
    // 1. USUÁRIOS
    // NOTE: The users table (schema.users) and users.raw_user are persisted exclusively by dedicated endpoints:
    // - /api/cloudsql/users/save
    // - /api/cloudsql/students/save
    // - /api/cloudsql/register
    // - Specific user/password modification endpoints
    // Generic state updates via /api/update-state send sanitized user arrays (without passwords).
    // Therefore, migrateDataToCloudSQL MUST NOT perform a blind UPSERT into schema.users to avoid overwriting raw_user or wiping out user passwords.
    const usuariosList = normalizeList(sourceData.usuarios || sourceData.users);
    stats.users = usuariosList.length;

    // 2. ALUNOS
    const alunosList = normalizeList(sourceData.alunos);
    let alunoCount = 0;
    if (sourceData.alunos !== undefined && alunosList.length > 0) {
      const existingActiveStudentRows = await db.select({ id: schema.alunos.id }).from(schema.alunos).where(eq(schema.alunos.status, 'ativo')).catch(() => []);
      const activeStudentIds = new Set(existingActiveStudentRows.map((r) => String(r.id)));

      for (const a of alunosList) {
      if (!a) continue;
      try {
        const id = String(a.id || `aluno-${alunoCount + 1}`);
        const userId = a.userId ? String(a.userId) : id;
        const nome = a.nome || 'Aluno Arena';

        const isActive = a.ativo === true || a.status === 'ativo' || a.aprovado === true || activeStudentIds.has(id);
        const status = isActive ? 'ativo' : (a.status || 'pendente');

        const rawStudent = typeof a === 'object' ? {
          ...a,
          ativo: isActive,
          status,
        } : { val: a };

        await db.insert(schema.alunos)
          .values({
            id,
            userId,
            nome,
            cpf: a.cpf || null,
            rg: a.rg || null,
            email: a.email || null,
            telefone: a.telefone || null,
            dataNascimento: a.dataNascimento || null,
            faixa: a.faixa || null,
            graus: typeof a.graus === 'number' && Number.isFinite(a.graus) ? Math.floor(a.graus) : 0,
            status,
            academias: a.academias || a.academia || null,
            professorResponsavel: a.professorResponsavel || null,
            fotoPerfil: a.fotoPerfil || a.foto || null,
            rawStudent,
          })
          .onConflictDoUpdate({
            target: schema.alunos.id,
            set: {
              userId,
              nome,
              cpf: a.cpf || null,
              rg: a.rg || null,
              email: a.email || null,
              telefone: a.telefone || null,
              dataNascimento: a.dataNascimento || null,
              faixa: a.faixa || null,
              graus: typeof a.graus === 'number' && Number.isFinite(a.graus) ? Math.floor(a.graus) : 0,
              status,
              academias: a.academias || a.academia || null,
              professorResponsavel: a.professorResponsavel || null,
              fotoPerfil: a.fotoPerfil || a.foto || null,
              rawStudent,
              updatedAt: new Date(),
            },
          });
        alunoCount++;
      } catch (err) {
        console.error('Error inserting aluno record:', err);
      }
    }
    }
    stats.alunos = alunoCount;

    // 3. PROFESSORES
    const profsList = normalizeList(sourceData.professores);
    let profCount = 0;
    for (const p of profsList) {
      if (!p) continue;
      try {
        const id = String(p.id || `prof-${profCount + 1}`);
        const userId = p.userId ? String(p.userId) : id;
        const nome = p.nome || 'Professor Arena';

        await db.insert(schema.professores)
          .values({
            id,
            userId,
            nome,
            email: p.email || null,
            telefone: p.telefone || null,
            faixa: p.faixa || null,
            grau: typeof p.grau === 'number' && Number.isFinite(p.grau) ? Math.floor(p.grau) : 0,
            bio: p.bio || null,
            fotoPerfil: p.fotoPerfil || p.foto || null,
            rawProfessor: typeof p === 'object' ? p : { val: p },
          })
          .onConflictDoUpdate({
            target: schema.professores.id,
            set: {
              userId,
              nome,
              email: p.email || null,
              telefone: p.telefone || null,
              faixa: p.faixa || null,
              grau: typeof p.grau === 'number' && Number.isFinite(p.grau) ? Math.floor(p.grau) : 0,
              bio: p.bio || null,
              fotoPerfil: p.fotoPerfil || p.foto || null,
              rawProfessor: typeof p === 'object' ? p : { val: p },
            },
          });
        profCount++;
      } catch (err) {
        console.error('Error inserting professor record:', err);
      }
    }
    stats.professores = profCount;

    // 4. TURMAS
    const turmasList = normalizeList(sourceData.turmas);
    let turmaCount = 0;
    if (turmasList.length > 0) {
      // Clean any corrupted sched- rows from schema.turmas
      await db.delete(schema.turmas).where(like(schema.turmas.id, 'sched-%')).catch(() => {});

      const existingDbTurmas = await db.select().from(schema.turmas).catch(() => []);
      const processedSignatures = new Set<string>();

      for (const t of turmasList) {
        if (!t) continue;
        const rawId = String(t.id || '');
        // Regra anti-duplicata: IDs com prefixo 'sched-' são de schedules e nunca devem ser inseridos na tabela turmas
        if (rawId.startsWith('sched-')) continue;

        const sig = getTurmaBusinessSignature({
          nome: t.nome || t.disciplina,
          dias: t.dias || t.diaSemana,
          horario: t.horario,
        });

        if (sig && processedSignatures.has(sig)) {
          continue;
        }

        // Checar se já existe turma no banco com a mesma assinatura de negócio
        const matchDb = existingDbTurmas.find((dbT) => {
          const raw = (dbT.rawTurma as any) || {};
          const dbSig = getTurmaBusinessSignature({
            nome: dbT.nome || raw.nome || raw.disciplina,
            dias: dbT.dias || raw.dias || raw.diaSemana || (dbT as any).diaSemana,
            horario: dbT.horario || raw.horario,
          });
          return dbSig === sig;
        });

        const id = matchDb ? String(matchDb.id) : (rawId || `turma-${turmaCount + 1}`);
        if (sig) processedSignatures.add(sig);

        try {
          await db.insert(schema.turmas)
            .values({
              id,
              nome: t.nome || t.disciplina || 'Turma Arena',
              modulo: t.modulo || null,
              horario: t.horario || null,
              dias: t.dias || null,
              professor: t.professor || null,
              status: t.status || 'ativa',
              rawTurma: typeof t === 'object' ? t : { val: t },
            })
            .onConflictDoUpdate({
              target: schema.turmas.id,
              set: {
                nome: t.nome || t.disciplina || 'Turma Arena',
                modulo: t.modulo || null,
                horario: t.horario || null,
                dias: t.dias || null,
                professor: t.professor || null,
                status: t.status || 'ativa',
                rawTurma: typeof t === 'object' ? t : { val: t },
              },
            });
          turmaCount++;
        } catch (err) {
          console.error('Error inserting turma record:', err);
        }
      }
    }
    // Turmas are managed via dedicated CRUD endpoints (/turmas/save and /turmas/delete).
    // Never prune or delete all turmas during state migration/sync to prevent accidental data loss.
    stats.turmas = turmaCount;

    // 5. TRAINING SCHEDULES
    const schedules = normalizeList(sourceData.trainingSchedules);
    let scheduleCount = 0;
    for (const s of schedules) {
      if (!s) continue;
      try {
        const id = String(s.id || `schedule-${scheduleCount + 1}`);
        await db.insert(schema.trainingSchedules)
          .values({
            id,
            turmaId: s.turmaId ? String(s.turmaId) : null,
            diaSemana: s.diaSemana || null,
            horarioInicio: s.horarioInicio || null,
            horarioFim: s.horarioFim || null,
            disciplina: s.disciplina || null,
            professor: s.professor || null,
            rawSchedule: typeof s === 'object' ? s : { val: s },
          })
          .onConflictDoUpdate({
            target: schema.trainingSchedules.id,
            set: {
              turmaId: s.turmaId ? String(s.turmaId) : null,
              diaSemana: s.diaSemana || null,
              horarioInicio: s.horarioInicio || null,
              horarioFim: s.horarioFim || null,
              disciplina: s.disciplina || null,
              professor: s.professor || null,
              rawSchedule: typeof s === 'object' ? s : { val: s },
            },
          });
        scheduleCount++;
      } catch (err) {
        console.error('Error inserting schedule record:', err);
      }
    }
    // Schedules are managed directly via schedule routes.
    // Never delete all schedules on empty sync to prevent data loss.
    if (sourceData.trainingSchedules !== undefined && schedules.length > 0) {
      const activeSchedIds = schedules.map(s => String(s.id)).filter(Boolean);
      if (activeSchedIds.length > 0) {
        await db.delete(schema.trainingSchedules).where(not(inArray(schema.trainingSchedules.id, activeSchedIds)));
      }
    }
    stats.trainingSchedules = scheduleCount;

    // 6. AULAS EXPERIMENTAIS
    if (sourceData.aulasExperimentais !== undefined) {
      const aulasExp = normalizeList(sourceData.aulasExperimentais);
      let aulaCount = 0;
      const incomingIds = aulasExp.map((a: any) => String(a.id || '')).filter(Boolean);

      try {
        if (incomingIds.length > 0) {
          await db.delete(schema.aulasExperimentais).where(not(inArray(schema.aulasExperimentais.id, incomingIds))).catch(() => {});
        } else {
          await db.delete(schema.aulasExperimentais).catch(() => {});
        }
      } catch (delErr) {
        console.warn('Notice pruning deleted aulas experimentais:', delErr);
      }

      for (const a of aulasExp) {
        if (!a) continue;
        try {
          const id = String(a.id || `aulaexp-${aulaCount + 1}`);
          await db.insert(schema.aulasExperimentais)
            .values({
              id,
              nome: a.nome || 'Visitante',
              email: a.email || null,
              telefone: a.whatsapp || a.telefone || null,
              turmaId: a.turma || a.turmaId ? String(a.turma || a.turmaId) : null,
              data: a.dataAula || a.data || null,
              status: a.status || 'pendente',
              observacoes: a.observacoes || null,
              rawAula: typeof a === 'object' ? a : { val: a },
            })
            .onConflictDoUpdate({
              target: schema.aulasExperimentais.id,
              set: {
                nome: a.nome || 'Visitante',
                email: a.email || null,
                telefone: a.whatsapp || a.telefone || null,
                turmaId: a.turma || a.turmaId ? String(a.turma || a.turmaId) : null,
                data: a.dataAula || a.data || null,
                status: a.status || 'pendente',
                observacoes: a.observacoes || null,
                rawAula: typeof a === 'object' ? a : { val: a },
              },
            });
          aulaCount++;
        } catch (err) {
          console.error('Error inserting aula experimental record:', err);
        }
      }
      stats.aulasExperimentais = aulaCount;
    }

    // 7. CHECKINS
    const allCheckins = [
      ...normalizeList(sourceData.checkinsPendentes).map((c: any) => ({ ...c, status: c.status || 'pendente', tipoCheckin: c.tipoCheckin || 'aluno' })),
      ...normalizeList(sourceData.checkinsConfirmados).map((c: any) => ({ ...c, status: c.status || 'confirmado', tipoCheckin: c.tipoCheckin || 'aluno' })),
      ...normalizeList(sourceData.professorCheckins).map((c: any) => ({ ...c, status: c.status || 'PENDENTE', tipoCheckin: c.tipoCheckin || c.cargo || 'professor' })),
      ...normalizeList(sourceData.checkins),
    ];

    let checkinCount = 0;
    for (const ch of allCheckins) {
      if (!ch) continue;
      try {
        const id = String(
          ch.id ||
          (ch.alunoId && ch.data ? `chk-aluno-${ch.alunoId}-${ch.data}` :
          (ch.usuarioId && ch.data ? `chk-prof-${ch.usuarioId}-${ch.data}` :
          `chk-${checkinCount + 1}`))
        );
        const userId = String(ch.userId || ch.alunoId || ch.usuarioId || ch.professorId || '0');
        const dataHora = ch.dataHora || ch.data || new Date().toISOString();
        const statusVal = String(ch.status || 'confirmado');
        const isInstrutor = ch.cargo === 'instrutor' || ch.tipoCheckin === 'instrutor';
        const tipoCheckinVal = String(ch.tipoCheckin || (ch.usuarioId ? (isInstrutor ? 'instrutor' : 'professor') : 'aluno'));

        // Ensure object rawCheckin contains generated id and status
        const rawObj = typeof ch === 'object' ? { ...ch, id, status: statusVal, tipoCheckin: tipoCheckinVal } : { val: ch, id, status: statusVal };

        await db.insert(schema.checkins)
          .values({
            id,
            userId,
            alunoId: ch.alunoId ? String(ch.alunoId) : null,
            turmaId: ch.turmaId ? String(ch.turmaId) : null,
            professorId: ch.professorId ? String(ch.professorId) : null,
            dataHora,
            status: statusVal,
            tipoCheckin: tipoCheckinVal,
            justificativa: ch.justificativa || null,
            rawCheckin: rawObj,
          })
          .onConflictDoUpdate({
            target: schema.checkins.id,
            set: {
              userId,
              alunoId: ch.alunoId ? String(ch.alunoId) : null,
              turmaId: ch.turmaId ? String(ch.turmaId) : null,
              professorId: ch.professorId ? String(ch.professorId) : null,
              dataHora,
              status: statusVal,
              tipoCheckin: tipoCheckinVal,
              justificativa: ch.justificativa || null,
              rawCheckin: rawObj,
            },
          });
        checkinCount++;
      } catch (err) {
        console.error('Error inserting checkin record:', err);
      }
    }
    stats.checkins = checkinCount;

    // 8. JUSTIFICATIVAS DE FALTAS
    const justifs = normalizeList(sourceData.justificativasFaltas);
    let justifCount = 0;
    for (const j of justifs) {
      if (!j) continue;
      try {
        const id = String(j.id || `justif-${justifCount + 1}`);
        await db.insert(schema.justificativasFaltas)
          .values({
            id,
            alunoId: j.alunoId ? String(j.alunoId) : null,
            dataFalta: j.dataFalta || j.data || null,
            motivo: j.motivo || null,
            status: j.status || 'pendente',
            fotoComprovante: j.fotoComprovante || null,
            rawJustificativa: typeof j === 'object' ? j : { val: j },
          })
          .onConflictDoUpdate({
            target: schema.justificativasFaltas.id,
            set: {
              alunoId: j.alunoId ? String(j.alunoId) : null,
              dataFalta: j.dataFalta || j.data || null,
              motivo: j.motivo || null,
              status: j.status || 'pendente',
              fotoComprovante: j.fotoComprovante || null,
              rawJustificativa: typeof j === 'object' ? j : { val: j },
            },
          });
        justifCount++;
      } catch (err) {
        console.error('Error inserting justificativa record:', err);
      }
    }
    // Justificativas are managed in the dedicated justificativas_faltas table per Rule 10.
    // Never delete all justificativas on empty sync.
    if (sourceData.justificativasFaltas !== undefined && justifs.length > 0) {
      const activeJustifIdList = justifs.map((j) => String(j.id)).filter(Boolean);
      if (activeJustifIdList.length > 0) {
        const activeJustifIds = new Set(activeJustifIdList);
        const existingJustifRows = await db.select({ id: schema.justificativasFaltas.id })
          .from(schema.justificativasFaltas);
        const staleJustifIds = existingJustifRows
          .map((row) => String(row.id))
          .filter((id) => !activeJustifIds.has(id));

        // D1 limits bound SQL variables; delete stale rows in batches.
        for (let offset = 0; offset < staleJustifIds.length; offset += 50) {
          const batch = staleJustifIds.slice(offset, offset + 50);
          if (batch.length > 0) {
            await db.delete(schema.justificativasFaltas)
              .where(inArray(schema.justificativasFaltas.id, batch));
          }
        }
      }
    }
    stats.justificativasFaltas = justifCount;

    // 9. CARTEIRINHAS E CREDENCIAIS
    const credList = normalizeList(sourceData.carteirinhasMap || sourceData.carteirinhas);
    let credCount = 0;
    for (const c of credList) {
      if (!c || !c.credentialId || !c.authCode) continue;
      try {
        const id = String(c.userId || c.id || `cred-${c.credentialId}`);
        const userId = String(c.userId || id);
        const credentialId = String(c.credentialId);
        const authCode = String(c.authCode);

        await db.insert(schema.carteirinhas)
          .values({
            id,
            credentialId,
            authCode,
            userId,
            userNome: c.userNome || 'Titular',
            userTipo: c.userTipo || 'aluno',
            fotoPerfil: c.fotoPerfil || null,
            status: c.status || 'ativo',
            validade: c.validade || 'DEZ/2027',
            registro: c.registro || null,
            qrToken: (c.qrToken && !c.qrToken.includes('arenadocompetidor.ai.studio')) ? c.qrToken : `/verify/card/${credentialId}`,
            rawCarteirinha: typeof c === 'object' ? c : { val: c },
          })
          .onConflictDoUpdate({
            target: schema.carteirinhas.id,
            set: {
              credentialId,
              authCode,
              userId,
              userNome: c.userNome || 'Titular',
              userTipo: c.userTipo || 'aluno',
              fotoPerfil: c.fotoPerfil || null,
              status: c.status || 'ativo',
              validade: c.validade || 'DEZ/2027',
              registro: c.registro || null,
              qrToken: (c.qrToken && !c.qrToken.includes('arenadocompetidor.ai.studio')) ? c.qrToken : `/verify/card/${credentialId}`,
              rawCarteirinha: typeof c === 'object' ? c : { val: c },
              updatedAt: new Date(),
            },
          });
        credCount++;
      } catch (err) {
        console.error('Error inserting carteirinha record:', err);
      }
    }
    stats.carteirinhas = credCount;

    // 10. NOTIFICAÇÕES
    const rawNotifsPayload = sourceData.notificacoes !== undefined 
      ? sourceData.notificacoes 
      : sourceData.arena_notificacoes;

    if (rawNotifsPayload !== undefined) {
      const notifs = normalizeList(rawNotifsPayload);
      const incomingIds = new Set<string>();
      let notifCount = 0;

      for (const n of notifs) {
        if (!n) continue;
        try {
          const id = String(n.id || `notif-${notifCount + 1}`);
          incomingIds.add(id);
          const fullNotif = typeof n === 'object' ? { ...n, id } : { id, val: n };
          await db.insert(schema.notificacoes)
            .values({
              id,
              texto: n.texto || '',
              data: n.data || new Date().toISOString(),
              para: n.para || 'Todos',
              de: n.de || 'Sistema',
              createdById: n.createdById ? String(n.createdById) : null,
              autorId: n.autorId ? String(n.autorId) : null,
              autorNome: n.autorNome || null,
              autorEmail: n.autorEmail || null,
              autorTipo: n.autorTipo || null,
              lida: Boolean(n.lida),
              arquivada: Boolean(n.arquivada),
              categoria: n.categoria || 'Aviso',
              prioridade: n.prioridade || 'Normal',
              status: n.status || (n.arquivada ? 'Arquivada' : 'Enviada'),
              agendadaPara: n.agendadaPara || null,
              rawNotificacao: fullNotif,
            })
            .onConflictDoUpdate({
              target: schema.notificacoes.id,
              set: {
                texto: n.texto || '',
                data: n.data || new Date().toISOString(),
                para: n.para || 'Todos',
                de: n.de || 'Sistema',
                createdById: n.createdById ? String(n.createdById) : null,
                autorId: n.autorId ? String(n.autorId) : null,
                autorNome: n.autorNome || null,
                autorEmail: n.autorEmail || null,
                autorTipo: n.autorTipo || null,
                lida: Boolean(n.lida),
                arquivada: Boolean(n.arquivada),
                categoria: n.categoria || 'Aviso',
                prioridade: n.prioridade || 'Normal',
                status: n.status || (n.arquivada ? 'Arquivada' : 'Enviada'),
                agendadaPara: n.agendadaPara || null,
                rawNotificacao: fullNotif,
              },
            });
          notifCount++;
        } catch (err) {
          console.error('Error inserting notificacao record:', err);
        }
      }

      // Notifications in Cloud SQL are persistent and must NEVER be deleted automatically by state migration.
      // Explicit deletion is handled exclusively by dedicated endpoints (/notificacoes/:id, /notificacoes/delete-batch, /notificacoes/clear-all).

      stats.notificacoes = notifCount;
    }

    // 11. PUBLICIDADES
    if (sourceData.publicidades !== undefined) {
      const pubs = normalizeList(sourceData.publicidades);
      const incomingIds = new Set<string>();
      let pubCount = 0;
      for (const p of pubs) {
        if (!p) continue;
        try {
          const id = String(p.id || `pub-${pubCount + 1}`);
          incomingIds.add(id);
          const parsedOrdem = typeof p.ordem === 'number' && Number.isFinite(p.ordem)
            ? Math.floor(p.ordem)
            : (parseInt(String(p.ordem), 10) || pubCount);

          const isAtivo = p.ativo !== undefined
            ? Boolean(p.ativo)
            : (p.status !== 'arquivada' && p.status !== 'inativa');

          await db.insert(schema.publicidades)
            .values({
              id,
              titulo: p.nomeEmpresa || p.titulo || 'Anúncio Arena',
              imagemUrl: p.imagemUrl || p.imagem || null,
              linkUrl: p.linkUrl || p.link || null,
              posicao: p.posicao || sourceData.publicidadePosicao || 'topo',
              ordem: parsedOrdem,
              ativo: isAtivo,
              rawPublicidade: typeof p === 'object' ? p : { val: p },
            })
            .onConflictDoUpdate({
              target: schema.publicidades.id,
              set: {
                titulo: p.nomeEmpresa || p.titulo || 'Anúncio Arena',
                imagemUrl: p.imagemUrl || p.imagem || null,
                linkUrl: p.linkUrl || p.link || null,
                posicao: p.posicao || sourceData.publicidadePosicao || 'topo',
                ordem: parsedOrdem,
                ativo: isAtivo,
                rawPublicidade: typeof p === 'object' ? p : { val: p },
              },
            });
          pubCount++;
        } catch (err) {
          console.error('Error inserting publicidade record:', err);
        }
      }

      // Delete publicidades missing from the incoming list (persistent removal in Cloud SQL)
      try {
        const existingPubs = await db.select({ id: schema.publicidades.id }).from(schema.publicidades);
        for (const existing of existingPubs) {
          if (!incomingIds.has(existing.id)) {
            await db.delete(schema.publicidades).where(eq(schema.publicidades.id, existing.id));
          }
        }
      } catch (err) {
        console.error('Error deleting removed publicidades from Cloud SQL:', err);
      }

      stats.publicidades = pubCount;
    }

    // 12. NOTÍCIAS, VÍDEOS, LIVES
    const noticiasList = normalizeList(sourceData.noticias);
    let newsCount = 0;
    for (const news of noticiasList) {
      if (!news) continue;
      try {
        const id = String(news.id || `news-${newsCount + 1}`);
        await db.insert(schema.noticias)
          .values({
            id,
            titulo: news.titulo || 'Notícia',
            resumo: news.resumo || null,
            conteudo: news.conteudo || null,
            imagemUrl: news.imagemUrl || news.imagem || null,
            data: news.data || null,
            rawNoticia: typeof news === 'object' ? news : { val: news },
          })
          .onConflictDoUpdate({
            target: schema.noticias.id,
            set: {
              titulo: news.titulo || 'Notícia',
              resumo: news.resumo || null,
              conteudo: news.conteudo || null,
              imagemUrl: news.imagemUrl || news.imagem || null,
              data: news.data || null,
              rawNoticia: typeof news === 'object' ? news : { val: news },
            },
          });
        newsCount++;
      } catch (err) {
        console.error('Error inserting noticia record:', err);
      }
    }
    stats.noticias = newsCount;

    const videosList = normalizeList(sourceData.videos);
    let videoCount = 0;
    for (const v of videosList) {
      if (!v) continue;
      try {
        const id = String(v.id || `video-${videoCount + 1}`);
        await db.insert(schema.videos)
          .values({
            id,
            titulo: v.titulo || 'Vídeo',
            descricao: v.descricao || null,
            videoUrl: v.videoUrl || v.url || null,
            thumbUrl: v.thumbUrl || v.thumb || null,
            categoria: v.categoria || null,
            rawVideo: typeof v === 'object' ? v : { val: v },
          })
          .onConflictDoUpdate({
            target: schema.videos.id,
            set: {
              titulo: v.titulo || 'Vídeo',
              descricao: v.descricao || null,
              videoUrl: v.videoUrl || v.url || null,
              thumbUrl: v.thumbUrl || v.thumb || null,
              categoria: v.categoria || null,
              rawVideo: typeof v === 'object' ? v : { val: v },
            },
          });
        videoCount++;
      } catch (err) {
        console.error('Error inserting video record:', err);
      }
    }
    stats.videos = videoCount;

    if (sourceData.liveStreams !== undefined) {
      const liveList = normalizeList(sourceData.liveStreams);
      let liveCount = 0;

      // Deletion belongs to the dedicated endpoint. A stale full-state snapshot
      // must never prune streams created from another device or tab.
      for (const l of liveList) {
        if (!l) continue;
        try {
          const id = String(l.id || `live-${liveCount + 1}`);
          const existingRows = await db.select({ rawLive: schema.liveStreams.rawLive })
            .from(schema.liveStreams)
            .where(eq(schema.liveStreams.id, id))
            .limit(1);
          const persistedLive = (existingRows[0]?.rawLive || {}) as any;
          const incomingLive = (typeof l === 'object' && l !== null) ? { ...l } : { val: l };

          // arenaSfuRoom is server-owned and must survive every client save.
          if (persistedLive.arenaSfuRoom && typeof persistedLive.arenaSfuRoom === 'object') {
            incomingLive.arenaSfuRoom = persistedLive.arenaSfuRoom;
          } else {
            delete incomingLive.arenaSfuRoom;
          }

          await db.insert(schema.liveStreams)
            .values({
              id,
              titulo: incomingLive.titulo || 'Transmissão Ao Vivo',
              descricao: incomingLive.descricao || null,
              streamUrl: incomingLive.embedUrl || incomingLive.streamUrl || incomingLive.url || null,
              status: incomingLive.status || 'agendado',
              rawLive: incomingLive,
            })
            .onConflictDoUpdate({
              target: schema.liveStreams.id,
              set: {
                titulo: incomingLive.titulo || 'Transmissão Ao Vivo',
                descricao: incomingLive.descricao || null,
                streamUrl: incomingLive.embedUrl || incomingLive.streamUrl || incomingLive.url || null,
                status: incomingLive.status || 'agendado',
                rawLive: incomingLive,
              },
            });
          liveCount++;
        } catch (err) {
          console.error('Error inserting live stream record:', err);
        }
      }
      stats.liveStreams = liveCount;
    }

    // 13. CAMPEONATOS & INSCRIÇÕES
    const champList = normalizeList(sourceData.confrontoCampeonatos || sourceData.campeonatos);
    let champCount = 0;
    for (const c of champList) {
      if (!c) continue;
      try {
        const id = String(c.id || `champ-${champCount + 1}`);
        const existingRows = await db.select().from(schema.campeonatos).where(eq(schema.campeonatos.id, id)).limit(1);
        const existing = existingRows[0];

        // Preserva estritamente ownership existente ou resolve canonicamente do payload
        const existingOwner = existing?.campeonatoAdminId || (existing?.rawCampeonato as any)?.campeonatoAdminId;
        const payloadOwner = c.campeonatoAdminId || c.rawCampeonato?.campeonatoAdminId;
        const finalOwner = existingOwner || payloadOwner || null;

        const isGeral = existing
          ? (existing.criadoPorAdminGeral ?? (existing.rawCampeonato as any)?.criadoPorAdminGeral ?? (finalOwner ? false : true))
          : (c.criadoPorAdminGeral ?? c.rawCampeonato?.criadoPorAdminGeral ?? (finalOwner ? false : true));

        const { nome: nomeCanônico, title: titleCanônico } = normalizeChampionshipNames(c);
        const rawObj = typeof c === 'object' ? { ...c } : { val: c };
        rawObj.nome = nomeCanônico;
        rawObj.title = titleCanônico;
        rawObj.campeonatoAdminId = finalOwner;
        rawObj.criadoPorAdminGeral = isGeral;

        await db.insert(schema.campeonatos)
          .values({
            id,
            nome: nomeCanônico,
            data: c.data || c.date || null,
            local: c.local || c.location || null,
            status: c.status || 'aberto',
            bannerUrl: c.bannerUrl || c.banner || c.imagem || null,
            campeonatoAdminId: finalOwner,
            criadoPorAdminGeral: isGeral,
            rawCampeonato: rawObj,
          })
          .onConflictDoUpdate({
            target: schema.campeonatos.id,
            set: {
              nome: nomeCanônico,
              data: c.data || c.date || null,
              local: c.local || c.location || null,
              status: c.status || 'aberto',
              bannerUrl: c.bannerUrl || c.banner || c.imagem || null,
              campeonatoAdminId: finalOwner,
              criadoPorAdminGeral: isGeral,
              rawCampeonato: rawObj,
            },
          });
        champCount++;
      } catch (err) {
        console.error('Error inserting campeonato record in migration:', err);
      }
    }
    stats.campeonatos = champCount;

    const inscList = normalizeList(sourceData.confrontoInscricoes || sourceData.campeonatoInscricoes);
    let inscCount = 0;
    for (const ins of inscList) {
      if (!ins) continue;
      try {
        const id = String(ins.id || `insc-${inscCount + 1}`);
        await db.insert(schema.campeonatoInscricoes)
          .values({
            id,
            campeonatoId: ins.campeonatoId ? String(ins.campeonatoId) : null,
            atletaId: ins.atletaId || ins.userId ? String(ins.atletaId || ins.userId) : null,
            atletaNome: ins.atletaNome || ins.nome || 'Atleta',
            cpf: ins.cpf || null,
            categoria: ins.categoria || null,
            statusPagamento: ins.statusPagamento || ins.status || 'pendente',
            rawInscricao: typeof ins === 'object' ? ins : { val: ins },
          })
          .onConflictDoUpdate({
            target: schema.campeonatoInscricoes.id,
            set: {
              campeonatoId: ins.campeonatoId ? String(ins.campeonatoId) : null,
              atletaId: ins.atletaId || ins.userId ? String(ins.atletaId || ins.userId) : null,
              atletaNome: ins.atletaNome || ins.nome || 'Atleta',
              cpf: ins.cpf || null,
              categoria: ins.categoria || null,
              statusPagamento: ins.statusPagamento || ins.status || 'pendente',
              rawInscricao: typeof ins === 'object' ? ins : { val: ins },
            },
          });
        inscCount++;
      } catch (err) {
        console.error('Error inserting campeonatoInscricao record:', err);
      }
    }
    stats.campeonatoInscricoes = inscCount;

    // 14. CERTIFICADOS & PROVAS
    const certs = normalizeList(sourceData.certificados);
    let certCount = 0;
    for (const c of certs) {
      if (!c) continue;
      try {
        const id = String(c.id || `cert-${certCount + 1}`);
        await db.insert(schema.certificados)
          .values({
            id,
            alunoId: c.alunoId ? String(c.alunoId) : null,
            userNome: c.userNome || c.nome || 'Aluno',
            curso: c.curso || c.modulo || null,
            dataEmissao: c.dataEmissao || c.data || null,
            codigoValidacao: c.codigoValidacao || c.codigo || null,
            status: c.status || 'emitido',
            rawCertificado: typeof c === 'object' ? c : { val: c },
          })
          .onConflictDoUpdate({
            target: schema.certificados.id,
            set: {
              alunoId: c.alunoId ? String(c.alunoId) : null,
              userNome: c.userNome || c.nome || 'Aluno',
              curso: c.curso || c.modulo || null,
              dataEmissao: c.dataEmissao || c.data || null,
              codigoValidacao: c.codigoValidacao || c.codigo || null,
              status: c.status || 'emitido',
              rawCertificado: typeof c === 'object' ? c : { val: c },
            },
          });
        certCount++;
      } catch (err) {
        console.error('Error inserting certificado record:', err);
      }
    }
    stats.certificados = certCount;

    // 14b. PROVAS ENVIADAS
    const rawExams = normalizeList(sourceData.provasEnviadas || sourceData.arena_provas || sourceData.provas);
    let examCount = 0;
    for (const p of rawExams) {
      if (!p) continue;
      try {
        const id = String(p.id || `exam-${examCount + 1}`);
        const norm = normalizeExamLifecycle(typeof p === 'object' ? p : { val: p }, null, Date.now());
        await db.insert(schema.provasEnviadas)
          .values({
            id,
            alunoId: p.alunoId ? String(p.alunoId) : 'todos',
            userNome: p.enviadoPor || p.userNome || 'Professor',
            modulo: p.tituloProva || p.modulo || 'Prova',
            nota: p.notas ? JSON.stringify(p.notas) : null,
            status: p.tipo || 'objetiva',
            dataLiberacaoProgramada: norm.dataLiberacaoProgramadaISO ? new Date(norm.dataLiberacaoProgramadaISO) : null,
            dataLiberacaoEfetiva: norm.dataLiberacaoEfetivaISO ? new Date(norm.dataLiberacaoEfetivaISO) : null,
            statusLiberacao: norm.statusLiberacao,
            prazoDias: norm.prazoDias,
            dataEncerramento: norm.dataLimiteISO ? new Date(norm.dataLimiteISO) : null,
            rawProva: norm.exam,
          })
          .onConflictDoUpdate({
            target: schema.provasEnviadas.id,
            set: {
              alunoId: p.alunoId ? String(p.alunoId) : 'todos',
              userNome: p.enviadoPor || p.userNome || 'Professor',
              modulo: p.tituloProva || p.modulo || 'Prova',
              nota: p.notas ? JSON.stringify(p.notas) : null,
              status: p.tipo || 'objetiva',
              dataLiberacaoProgramada: norm.dataLiberacaoProgramadaISO ? new Date(norm.dataLiberacaoProgramadaISO) : null,
              dataLiberacaoEfetiva: norm.dataLiberacaoEfetivaISO ? new Date(norm.dataLiberacaoEfetivaISO) : null,
              statusLiberacao: norm.statusLiberacao,
              prazoDias: norm.prazoDias,
              dataEncerramento: norm.dataLimiteISO ? new Date(norm.dataLimiteISO) : null,
              rawProva: norm.exam,
            },
          });
        examCount++;
      } catch (err) {
        console.error('Error inserting exam record:', err);
      }
    }
    stats.provasEnviadas = examCount;

    // 14c. EVALUATION CYCLES
    const rawCycles = normalizeList(sourceData.evaluationCycles || sourceData.avaliacoesCiclos || sourceData.arena_avaliacoes_ciclos);
    let cycleCount = 0;
    for (const cy of rawCycles) {
      if (!cy) continue;
      try {
        const id = String(cy.id || `cycle-${cycleCount + 1}`);
        await db.insert(schema.evaluationCycles)
          .values({
            id,
            nome: cy.nome || 'Ciclo de Avaliação',
            descricao: cy.descricao || null,
            semestre: cy.semestre || null,
            dataInicio: cy.dataInicio || cy.data_inicio || null,
            dataFim: cy.dataFim || cy.data_fim || null,
            status: cy.status || 'ativo',
            encerrado: cy.status === 'encerrado' || cy.encerrado === true,
            criadoPor: cy.criadoPor || cy.criado_por || null,
            rawCycle: typeof cy === 'object' ? cy : { val: cy },
            createdAt: cy.createdAt || new Date().toISOString(),
            updatedAt: new Date().toISOString(),
          })
          .onConflictDoUpdate({
            target: schema.evaluationCycles.id,
            set: {
              nome: cy.nome || 'Ciclo de Avaliação',
              descricao: cy.descricao || null,
              semestre: cy.semestre || null,
              dataInicio: cy.dataInicio || cy.data_inicio || null,
              dataFim: cy.dataFim || cy.data_fim || null,
              status: cy.status || 'ativo',
              encerrado: cy.status === 'encerrado' || cy.encerrado === true,
              criadoPor: cy.criadoPor || cy.criado_por || null,
              rawCycle: typeof cy === 'object' ? cy : { val: cy },
              updatedAt: new Date().toISOString(),
            },
          });
        cycleCount++;
      } catch (err) {
        console.error('Error inserting evaluationCycle record:', err);
      }
    }
    stats.evaluationCycles = cycleCount;

    // 14d. STUDENT EVALUATIONS
    const rawEvals = normalizeList(sourceData.studentEvaluations || sourceData.avaliacoesRegistros || sourceData.arena_avaliacoes_registros);
    let evalCount = 0;
    for (const ev of rawEvals) {
      if (!ev) continue;
      try {
        const id = String(ev.id || `eval-${evalCount + 1}`);
        await db.insert(schema.studentEvaluations)
          .values({
            id,
            alunoId: ev.alunoId ? String(ev.alunoId) : null,
            cicloId: ev.cicloId ? String(ev.cicloId) : null,
            professorId: ev.professorId ? String(ev.professorId) : null,
            professorNome: ev.professorNome || null,
            notas: ev.notas || {},
            mediaFinal: ev.mediaFinal !== undefined ? String(ev.mediaFinal) : '0',
            frequenciaPercent: ev.frequenciaPercent !== undefined ? String(ev.frequenciaPercent) : '0',
            notaTeorica: ev.teoriaConceitosNota !== undefined ? String(ev.teoriaConceitosNota) : null,
            status: ev.aprovado ? 'aprovado' : 'reprovado',
            aprovado: Boolean(ev.aprovado),
            observacoes: ev.observacoes || null,
            dataAvaliacao: ev.dataAvaliacao || new Date().toISOString(),
            rawEvaluation: typeof ev === 'object' ? ev : { val: ev },
            createdAt: ev.createdAt || new Date().toISOString(),
            updatedAt: new Date().toISOString(),
          })
          .onConflictDoUpdate({
            target: schema.studentEvaluations.id,
            set: {
              alunoId: ev.alunoId ? String(ev.alunoId) : null,
              cicloId: ev.cicloId ? String(ev.cicloId) : null,
              professorId: ev.professorId ? String(ev.professorId) : null,
              professorNome: ev.professorNome || null,
              notas: ev.notas || {},
              mediaFinal: ev.mediaFinal !== undefined ? String(ev.mediaFinal) : '0',
              frequenciaPercent: ev.frequenciaPercent !== undefined ? String(ev.frequenciaPercent) : '0',
              notaTeorica: ev.teoriaConceitosNota !== undefined ? String(ev.teoriaConceitosNota) : null,
              status: ev.aprovado ? 'aprovado' : 'reprovado',
              aprovado: Boolean(ev.aprovado),
              observacoes: ev.observacoes || null,
              dataAvaliacao: ev.dataAvaliacao || new Date().toISOString(),
              rawEvaluation: typeof ev === 'object' ? ev : { val: ev },
              updatedAt: new Date().toISOString(),
            },
          });
        evalCount++;
      } catch (err) {
        console.error('Error inserting studentEvaluation record:', err);
      }
    }
    stats.studentEvaluations = evalCount;

    // 14e. EVALUATION SETTINGS
    const rawSettings = sourceData.evaluationSettings || sourceData.avaliacoesConfig || sourceData.arena_avaliacoes_config;
    if (rawSettings && typeof rawSettings === 'object') {
      try {
        await db.insert(schema.evaluationSettings)
          .values({
            id: 'global',
            notaMinima: String(rawSettings.notaMinima ?? 7.0),
            frequenciaMinima: String(rawSettings.frequenciaMinima ?? 75),
            criterios: rawSettings.criterios || [],
            rawSettings,
            updatedAt: new Date().toISOString(),
          })
          .onConflictDoUpdate({
            target: schema.evaluationSettings.id,
            set: {
              notaMinima: String(rawSettings.notaMinima ?? 7.0),
              frequenciaMinima: String(rawSettings.frequenciaMinima ?? 75),
              criterios: rawSettings.criterios || [],
              rawSettings,
              updatedAt: new Date().toISOString(),
            },
          });
        stats.evaluationSettings = 1;
      } catch (err) {
        console.error('Error inserting evaluationSettings record:', err);
      }
    }

    // 14f. MENSALIDADES ALUNOS
    const mensalidadesList = normalizeList(sourceData.mensalidades || sourceData.mensalidadesAlunos);
    let mensalidadeCount = 0;
    for (const m of mensalidadesList) {
      if (!m || !m.alunoId) continue;
      try {
        const id = String(m.id || `m_${Date.now()}_${mensalidadeCount + 1}`);
        await db.insert(schema.mensalidadesAlunos)
          .values({
            id,
            alunoId: String(m.alunoId),
            alunoNome: m.alunoNome || null,
            valor: Number(m.valor) || 0,
            valorOriginal: Number(m.valorOriginal) || Number(m.valor) || 0,
            desconto: Number(m.desconto) || 0,
            competencia: m.competencia || null,
            dataVencimento: m.dataVencimento || null,
            dataPagamento: m.dataPagamento || null,
            status: m.status || 'Pendente',
            metodoPagamento: m.metodoPagamento || null,
            transactionId: m.transactionId || null,
            pixTxid: m.pixTxid || null,
            observacao: m.observacao || null,
            rawMensalidade: typeof m === 'object' ? m : { val: m },
            createdAt: m.createdAt || new Date().toISOString(),
            updatedAt: new Date().toISOString(),
          })
          .onConflictDoUpdate({
            target: schema.mensalidadesAlunos.id,
            set: {
              alunoId: String(m.alunoId),
              alunoNome: m.alunoNome || null,
              valor: Number(m.valor) || 0,
              valorOriginal: Number(m.valorOriginal) || Number(m.valor) || 0,
              desconto: Number(m.desconto) || 0,
              competencia: m.competencia || null,
              dataVencimento: m.dataVencimento || null,
              dataPagamento: m.dataPagamento || null,
              status: m.status || 'Pendente',
              metodoPagamento: m.metodoPagamento || null,
              transactionId: m.transactionId || null,
              pixTxid: m.pixTxid || null,
              observacao: m.observacao || null,
              rawMensalidade: typeof m === 'object' ? m : { val: m },
              updatedAt: new Date().toISOString(),
            },
          });
        mensalidadeCount++;
      } catch (err) {
        console.error('Error inserting mensalidade record:', err);
      }
    }
    stats.mensalidadesAlunos = mensalidadeCount;

    // 15. CONTRATOS OFICIAIS & ACEITES
    if (Array.isArray(sourceData.contratosOficiais) && sourceData.contratosOficiais.length > 0) {
      let contractCount = 0;
      for (const c of sourceData.contratosOficiais) {
        if (!c || typeof c !== 'object') continue;
        try {
          const id = String(c.id || `contract-${contractCount + 1}`);
          await db.insert(schema.contratosOficiais)
            .values({
              id,
              titulo: c.titulo || null,
              versao: c.versao || null,
              ativo: c.status === 'publicado' || c.ativo !== false,
              rawContrato: c,
            })
            .onConflictDoUpdate({
              target: schema.contratosOficiais.id,
              set: {
                titulo: c.titulo || null,
                versao: c.versao || null,
                ativo: c.status === 'publicado' || c.ativo !== false,
                rawContrato: c,
              },
            });
          contractCount++;
        } catch (err) {
          console.error('Error inserting contratosOficiais record:', err);
        }
      }
      stats.contratosOficiais = contractCount;
    }

    if (Array.isArray(sourceData.contratoAceites) && sourceData.contratoAceites.length > 0) {
      console.warn('[Migration] Ignorando contratoAceites na sincronização genérica. Novos aceites devem usar exclusivamente o motor canônico /api/cloudsql/contracts/accept.');
      stats.contratoAceites = 0;
    }

    // 15b. STUDENT DOCUMENTS
    const studentDocsList = normalizeList(sourceData.studentDocuments || sourceData.arena_student_documents);
    if (sourceData.studentDocuments !== undefined || sourceData.arena_student_documents !== undefined) {
      let docCount = 0;
      for (const d of studentDocsList) {
        if (!d || typeof d !== 'object') continue;
        try {
          const id = String(d.id || `doc-${Date.now()}-${docCount + 1}`);

          let finalArquivoUrl = d.arquivoUrl || null;
          let finalHashSHA256 = d.hashSHA256 || null;
          let finalTamanhoBytes = typeof d.tamanhoBytes === 'number' ? d.tamanhoBytes : null;

          // Se vier com Data URL/Base64, extrai e salva no storage canônico (student_document_files)
          if (typeof finalArquivoUrl === 'string' && finalArquivoUrl.startsWith('data:')) {
            try {
              const saved = await saveOrDeduplicateDocumentFile({
                base64: finalArquivoUrl,
                fileName: d.nomeArquivo,
                mimeType: d.mimeType,
                alunoId: d.alunoId != null ? String(d.alunoId) : undefined,
                documentId: id,
              });
              finalArquivoUrl = saved.storageUrl;
              finalHashSHA256 = saved.hashSHA256;
              finalTamanhoBytes = saved.fileSize;
            } catch (fileErr) {
              console.warn('[Migration Doc Storage] Notice saving data URL:', fileErr);
            }
          }

          // Limpa historico de qualquer Base64
          const cleanHistorico = Array.isArray(d.historico)
            ? d.historico.map((h: any) => {
                if (!h || typeof h !== 'object') return h;
                const cleanH = { ...h };
                if (typeof cleanH.arquivoUrl === 'string' && cleanH.arquivoUrl.startsWith('data:')) {
                  cleanH.arquivoUrl = finalArquivoUrl || '/api/cloudsql/documents/file/migrated';
                }
                delete cleanH.base64;
                delete cleanH.dataBase64;
                return cleanH;
              })
            : [];

          // Limpa rawDocument de qualquer Base64
          const cleanRawDoc = { ...d };
          cleanRawDoc.arquivoUrl = finalArquivoUrl;
          cleanRawDoc.hashSHA256 = finalHashSHA256;
          cleanRawDoc.tamanhoBytes = finalTamanhoBytes;
          cleanRawDoc.historico = cleanHistorico;
          delete cleanRawDoc.base64;
          delete cleanRawDoc.dataBase64;
          delete cleanRawDoc.conteudoBase64;

          await db.insert(schema.studentDocuments)
            .values({
              id,
              alunoId: d.alunoId !== undefined && d.alunoId !== null ? String(d.alunoId) : null,
              alunoNome: d.alunoNome || null,
              alunoCpf: d.alunoCpf || null,
              titulo: d.titulo || 'Documento do Aluno',
              tipoDocumento: d.tipoDocumento || d.tipo || null,
              categoria: d.categoria || 'outro',
              status: d.status || 'pendente',
              arquivoUrl: finalArquivoUrl,
              nomeArquivo: d.nomeArquivo || null,
              tamanhoBytes: finalTamanhoBytes,
              dataUpload: d.dataUpload || null,
              dataValidade: d.dataValidade || null,
              observacoes: d.observacoes || null,
              obrigatorio: Boolean(d.obrigatorio),
              criadoPor: d.criadoPor || null,
              aprovadoPor: d.aprovadoPor || null,
              dataAprovacao: d.dataAprovacao || null,
              motivoRejeicao: d.motivoRejeicao || null,
              versao: typeof d.versao === 'number' ? d.versao : 1,
              hashSHA256: finalHashSHA256,
              historico: cleanHistorico,
              rawDocument: cleanRawDoc,
              updatedAt: new Date(),
            })
            .onConflictDoUpdate({
              target: schema.studentDocuments.id,
              set: {
                alunoId: d.alunoId !== undefined && d.alunoId !== null ? String(d.alunoId) : null,
                alunoNome: d.alunoNome || null,
                alunoCpf: d.alunoCpf || null,
                titulo: d.titulo || 'Documento do Aluno',
                tipoDocumento: d.tipoDocumento || d.tipo || null,
                categoria: d.categoria || 'outro',
                status: d.status || 'pendente',
                arquivoUrl: finalArquivoUrl,
                nomeArquivo: d.nomeArquivo || null,
                tamanhoBytes: finalTamanhoBytes,
                dataUpload: d.dataUpload || null,
                dataValidade: d.dataValidade || null,
                observacoes: d.observacoes || null,
                obrigatorio: Boolean(d.obrigatorio),
                criadoPor: d.criadoPor || null,
                aprovadoPor: d.aprovadoPor || null,
                dataAprovacao: d.dataAprovacao || null,
                motivoRejeicao: d.motivoRejeicao || null,
                versao: typeof d.versao === 'number' ? d.versao : 1,
                hashSHA256: finalHashSHA256,
                historico: cleanHistorico,
                rawDocument: cleanRawDoc,
                updatedAt: new Date(),
              },
            });
          docCount++;
        } catch (err) {
          console.error('Error inserting studentDocument record:', err);
        }
      }
      stats.studentDocuments = docCount;

      const activeDocIds = studentDocsList.map(d => String(d.id)).filter(Boolean);
      if (activeDocIds.length > 0) {
        await db.delete(schema.studentDocuments).where(not(inArray(schema.studentDocuments.id, activeDocIds))).catch(e => console.warn('Clean deleted student docs notice:', e));
      } else if (Array.isArray(sourceData.studentDocuments) || Array.isArray(sourceData.arena_student_documents)) {
        await db.delete(schema.studentDocuments).catch(e => console.warn('Clean all student docs notice:', e));
      }

      // Purge any lingering legacy config key from system_configs to prevent stale resurrection
      await db.delete(schema.systemConfigs).where(inArray(schema.systemConfigs.key, ['studentDocuments', 'arena_student_documents'])).catch(() => {});
    }

    // 16. SYSTEM CONFIGS & OTHER CONFIG KEYS
    const knownTableKeys = new Set([
      'usuarios', 'users', 'alunos', 'professores', 'turmas', 'trainingSchedules',
      'aulasExperimentais', 'checkins', 'checkinsPendentes', 'checkinsConfirmados',
      'professorCheckins', 'justificativasFaltas', 'carteirinhas', 'notificacoes',
      'publicidades', 'noticias', 'videos', 'liveStreams', 'campeonatos',
      'confrontoCampeonatos', 'campeonatoInscricoes', 'confrontoInscricoes', 'certificados',
      'provasEnviadas', 'arena_provas', 'provas',
      'evaluationCycles', 'avaliacoesCiclos', 'arena_avaliacoes_ciclos',
      'studentEvaluations', 'avaliacoesRegistros', 'arena_avaliacoes_registros',
      'evaluationSettings', 'avaliacoesConfig', 'arena_avaliacoes_config',
      'studentDocuments', 'arena_student_documents',
      'recompensas', 'gratificacoesRecompensas', 'resgatesRecompensas', 'metasAlunos',
    ]);

    const protectedEmptyKeys = new Set(['contratosOficiais', 'contratoAceites', 'digitalContracts', 'userDigitalDocuments', 'certificados', 'recompensas', 'gratificacoesRecompensas']);


    for (const key of Object.keys(sourceData)) {
      if (!knownTableKeys.has(key) && sourceData[key] !== undefined) {
        // Protect sensitive keys from being overwritten by empty arrays []
        if (protectedEmptyKeys.has(key) && Array.isArray(sourceData[key]) && sourceData[key].length === 0) {
          continue;
        }
        try {
          await db.insert(schema.systemConfigs)
            .values({
              key,
              value: sourceData[key],
              updatedAt: new Date(),
            })
            .onConflictDoUpdate({
              target: schema.systemConfigs.key,
              set: {
                value: sourceData[key],
                updatedAt: new Date(),
              },
            });
        } catch (err) {
          console.error(`Error inserting systemConfig key ${key}:`, err);
        }
      }
    }

    return { success: true, stats };
  } catch (error) {
    console.error('Migration error:', error);
    return { success: false, error: error instanceof Error ? error.message : String(error), stats };
  }
}

/**
 * IMPORTAÇÃO CONTROLADA DE ACEITES LEGADOS (BACKEND / ADMIN ONLY)
 * 
 * Preserva estritamente dados históricos sem inventar dados faltantes,
 * sem transformar registro legado em aceite novo e sem ser invocada por syncState().
 */
export async function importLegacyContractAcceptances(records: any[]): Promise<number> {
  if (!isDatabaseConfigured || !Array.isArray(records) || records.length === 0) return 0;
  let count = 0;
  for (const a of records) {
    if (!a || typeof a !== 'object') continue;
    try {
      const id = String(a.id || `aceite-legacy-${Date.now()}-${count + 1}`);
      const subjectId = a.subjectUserId ? String(a.subjectUserId) : (a.userId ? String(a.userId) : (a.usuarioId ? String(a.usuarioId) : null));
      const actorId = a.actorUserId ? String(a.actorUserId) : (a.legalRepresentativeUserId ? null : subjectId);
      const repId = a.legalRepresentativeUserId ? String(a.legalRepresentativeUserId) : null;
      await db.insert(schema.contratoAceites)
        .values({
          id,
          contratoId: a.documentoId ? String(a.documentoId) : (a.contratoId ? String(a.contratoId) : null),
          userId: subjectId,
          dataAceite: a.dataHora || a.dataAceite || new Date().toISOString(),
          rawAceite: a,
          versao: a.versao || '1.0',
          hashDocumento: a.hashDocumento || a.hashAssinatura || null,
          subjectUserId: subjectId,
          actorUserId: actorId,
          legalRepresentativeUserId: repId,
          representanteRelacao: a.representanteRelacao || (repId ? 'responsavel' : 'proprio_titular'),
          ipAddress: a.ipAddress || a.ip || null,
          userAgent: a.userAgent || a.navegador || a.dispositivo || null,
          origem: a.origem || 'legado',
          status: a.status || 'legado',
        })
        .onConflictDoUpdate({
          target: schema.contratoAceites.id,
          set: {
            contratoId: a.documentoId ? String(a.documentoId) : (a.contratoId ? String(a.contratoId) : null),
            userId: subjectId,
            dataAceite: a.dataHora || a.dataAceite || new Date().toISOString(),
            rawAceite: a,
            versao: a.versao || '1.0',
            hashDocumento: a.hashDocumento || a.hashAssinatura || null,
            subjectUserId: subjectId,
            actorUserId: actorId,
            legalRepresentativeUserId: repId,
            representanteRelacao: a.representanteRelacao || (repId ? 'responsavel' : 'proprio_titular'),
            ipAddress: a.ipAddress || a.ip || null,
            userAgent: a.userAgent || a.navegador || a.dispositivo || null,
            origem: a.origem || 'legado',
            status: a.status || 'legado',
          },
        });
      count++;
    } catch (err) {
      console.error('[Migration] Notice importing legacy contract acceptance:', err);
    }
  }
  return count;
}


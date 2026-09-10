import { JustificativaFalta } from '../types';

/**
 * Retorna a lista de datas válidas de treinos de um aluno (ordenadas cronologicamente), somando:
 * - presenças confirmadas diretamente (aluno.checkins)
 * - faltas justificadas já aprovadas (JustificativaFalta com status 'aprovada'),
 *   que contam como presença justificada
 * 
 * Datas duplicadas (mesmo dia presente nos dois conjuntos) são contadas uma única vez via Set.
 * Aplica os filtros de corte de dados (ex: DATA_CORTE_DADOS_REAIS) e dias
 * ignorados (diasIgnoradosFrequencia) usados na contagem de frequência.
 */
export function getDatasTreinosValidasAluno(
  aluno: {
    id: number | string;
    usuarioId?: number | string;
    checkins?: string[];
    diasIgnoradosFrequencia?: string[];
  },
  justificativasFaltas: JustificativaFalta[] = [],
  dataCorte?: string | null
): string[] {
  if (!aluno) return [];
  const datasValidas = new Set<string>();

  (aluno.checkins || []).forEach((d) => {
    if (d && (!dataCorte || d >= dataCorte) && !aluno.diasIgnoradosFrequencia?.includes(d)) {
      datasValidas.add(d);
    }
  });

  const alunoIdStr = String(aluno.id);
  const alunoIdNum = Number(aluno.id);
  const usuarioIdStr = aluno.usuarioId ? String(aluno.usuarioId) : null;
  const usuarioIdNum = aluno.usuarioId ? Number(aluno.usuarioId) : null;

  (justificativasFaltas || [])
    .filter((j) => {
      if (j.status !== 'aprovada' || !j.data) return false;
      const match =
        String(j.alunoId) === alunoIdStr ||
        Number(j.alunoId) === alunoIdNum ||
        (usuarioIdStr && (String(j.alunoId) === usuarioIdStr || Number(j.alunoId) === usuarioIdNum)) ||
        (j.userId && (String(j.userId) === alunoIdStr || Number(j.userId) === alunoIdNum || (usuarioIdStr && (String(j.userId) === usuarioIdStr || Number(j.userId) === usuarioIdNum))));
      return Boolean(match);
    })
    .forEach((j) => {
      if ((!dataCorte || j.data >= dataCorte) && !aluno.diasIgnoradosFrequencia?.includes(j.data)) {
        datasValidas.add(j.data);
      }
    });

  return Array.from(datasValidas).sort();
}

/**
 * Retorna o total de treinos realizados por um aluno, somando:
 * - presenças confirmadas diretamente (aluno.checkins)
 * - faltas justificadas já aprovadas (JustificativaFalta com status 'aprovada'),
 *   que contam como presença justificada
 * 
 * Datas duplicadas (mesmo dia presente nos dois conjuntos) são contadas uma única vez.
 * Aplica os mesmos filtros de corte de dados (DATA_CORTE_DADOS_REAIS) e dias
 * ignorados (diasIgnoradosFrequencia) já usados hoje na contagem de check-ins.
 */
export function getTotalTreinosAluno(
  aluno: {
    id: number | string;
    usuarioId?: number | string;
    checkins?: string[];
    diasIgnoradosFrequencia?: string[];
  },
  justificativasFaltas: JustificativaFalta[] = [],
  dataCorte?: string | null
): number {
  return getDatasTreinosValidasAluno(aluno, justificativasFaltas, dataCorte).length;
}

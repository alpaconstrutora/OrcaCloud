/**
 * Os TETOS DE TEMPO dos testes leves — a conta, separada da linha de comando (`check-tempo-dos-testes.mjs`) para ter
 * teste (`__tests__/ciTempoDosTestes.test.ts`). REGRA OBRIGATÓRIA #10 do CLAUDE.md.
 *
 * - Por ARQUIVO (20/11/2026): 60 s, a soma dos testes dele. Teste que gera casa/prédio inteiro vai para
 *   TESTES_PESADOS (vite.config.ts).
 * - Por PARTE (14/12/2026): 8 min, do início do relatório ao fim do último arquivo. Os leves rodam em partes paralelas
 *   no CI (#1100: 4 partes de 4–5 min; antes, um job de 13–17 min). O total cresce arquivo a arquivo, sem nenhum
 *   passar de 60 s — foi assim que o job único chegou a 17 min sem ninguém ver. Passou do teto: mais partes.
 */
import { relative } from 'node:path';

export const TETO_DO_ARQUIVO_S = 60;
export const TETO_DA_PARTE_S = 8 * 60;

/**
 * @param {{ startTime: number; testResults: { name: string; startTime: number; endTime: number }[] }} relatorio o JSON do Vitest
 * @param {{ raiz?: string; tetoArquivoS?: number; tetoParteS?: number }} [opcoes]
 */
export function avaliarTempos(relatorio, opcoes = {}) {
  const raiz = opcoes.raiz ?? process.cwd();
  const tetoArquivoS = opcoes.tetoArquivoS ?? TETO_DO_ARQUIVO_S;
  const tetoParteS = opcoes.tetoParteS ?? TETO_DA_PARTE_S;
  const tempos = relatorio.testResults
    .map((r) => ({ nome: relative(raiz, r.name).replaceAll('\\', '/'), s: (r.endTime - r.startTime) / 1000 }))
    .sort((a, b) => b.s - a.s);
  const fim = relatorio.testResults.reduce((m, r) => Math.max(m, r.endTime), relatorio.startTime);
  const parteS = (fim - relatorio.startTime) / 1000;
  return {
    tetoArquivoS,
    tetoParteS,
    total: tempos.length,
    maisLentos: tempos.slice(0, 5),
    arquivosAcima: tempos.filter((t) => t.s > tetoArquivoS),
    parteS,
    parteAcima: parteS > tetoParteS,
  };
}

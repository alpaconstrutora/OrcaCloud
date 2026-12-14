#!/usr/bin/env node
/**
 * Reprova a parte dos testes `leves` que passou de um dos tetos de tempo (a conta e o porquê em
 * `scripts/tempoDosTestes.mjs`; REGRA OBRIGATÓRIA #10 do CLAUDE.md).
 *
 * ── Por que existe (20/11/2026) ───────────────────────────────────────────────
 * A CI chegou a 40–45 min em QUALQUER PR porque testes que geram a casa e o
 * prédio inteiros entraram, um por fase, na suíte que roda sempre. Cada fase
 * acrescentou alguns minutos e ninguém olhou o total: o tempo da CI não tinha
 * dono. Esses testes viraram o projeto `pesados` (`TESTES_PESADOS` em
 * `vite.config.ts`), que no PR só roda quando o PR mexe no que eles importam.
 *
 * Esta trava é o dono que faltava:
 * - ARQUIVO acima de 60 s: um teste pesado NOVO que nasceu fora da lista — movê-lo para TESTES_PESADOS;
 * - PARTE acima de 8 min (14/12/2026): os leves engordaram aos poucos — aumentar o número de partes no ci.yml.
 *
 * Uso (a CI gera o JSON com `--reporter=json --outputFile.json=<arquivo>`):
 *   node scripts/check-tempo-dos-testes.mjs <relatorio.json> [teto_do_arquivo_s] [teto_da_parte_s]
 */
import { readFileSync } from 'node:fs';
import { avaliarTempos } from './tempoDosTestes.mjs';

const [arquivo, tetoArg, tetoParteArg] = process.argv.slice(2);
if (!arquivo) {
  console.error('Uso: node scripts/check-tempo-dos-testes.mjs <relatorio.json> [teto_do_arquivo_s] [teto_da_parte_s]');
  process.exit(2);
}
const r = avaliarTempos(JSON.parse(readFileSync(arquivo, 'utf8')), {
  ...(tetoArg ? { tetoArquivoS: Number(tetoArg) } : {}),
  ...(tetoParteArg ? { tetoParteS: Number(tetoParteArg) } : {}),
});

console.log(`A parte levou ${(r.parteS / 60).toFixed(1)} min (teto ${r.tetoParteS / 60} min), ${r.total} arquivos.`);
console.log(`Os 5 arquivos mais lentos (teto ${r.tetoArquivoS} s):`);
for (const t of r.maisLentos) console.log(`  ${t.s.toFixed(1).padStart(7)} s  ${t.nome}`);

let falhou = false;
if (r.arquivosAcima.length) {
  falhou = true;
  console.error(`\n❌ ${r.arquivosAcima.length} arquivo(s) de teste passaram de ${r.tetoArquivoS} s na suíte que roda em TODO PR:`);
  for (const t of r.arquivosAcima) console.error(`  ${t.s.toFixed(1)} s  ${t.nome}`);
  console.error(
    '\nSe o teste gera casa/prédio inteiro (ou é pesado por natureza), acrescente-o a TESTES_PESADOS em vite.config.ts:' +
      '\nele passa a rodar no PR só quando o PR mexe no que ele importa, e sempre no push em main.' +
      '\nSe não deveria ser lento, o tempo é o sintoma — investigue antes de mover.',
  );
}
if (r.parteAcima) {
  falhou = true;
  console.error(
    `\n❌ Esta parte dos testes leves levou ${(r.parteS / 60).toFixed(1)} min — acima do teto de ${r.tetoParteS / 60} min.` +
      '\nOs leves engordaram: aumente o número de partes em .github/workflows/ci.yml (a lista `matrix.parte` E o' +
      '\n`--shard=…/N`, os dois — `__tests__/ciTempoDosTestes.test.ts` confere). Nunca junte as partes de volta.',
  );
}
if (falhou) process.exit(1);
console.log('\n✅ nenhum arquivo nem a parte acima do teto.');

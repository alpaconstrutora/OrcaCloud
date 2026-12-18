/**
 * F0 do gerador de escadas (16/12/2026): os itens de ESCADA da IT 08 do CBMMG transcritos em
 * `docs/normas/incendio-mg/it08-escadas.txt` são a fonte. Cada linha "E" tem uma regra da IT (em `LEGISLACAO`) com o
 * mesmo artigo, e os números da linha aparecem na expressão (ou na condição) dela.
 */
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { LEGISLACAO } from '../utils/blueprintRegras';

const linhas = readFileSync(join(__dirname, '..', 'docs', 'normas', 'incendio-mg', 'it08-escadas.txt'), 'utf-8')
  .split(/\r?\n/)
  .filter((l) => l.startsWith('E '))
  .map((l) => l.slice(2).split('|').map((x) => x.trim()));

// F5 (16/12/2026): a IT 08 saiu da semente — é lei de MG e mora em `LEGISLACAO` (só vale na planta de MG).
const daIT = LEGISLACAO.find((l) => l.id === 'it08-cbmmg')!.regras.filter((r) => r.escopo === 'ESCADA' && r.fonte === 'IT 08 CBMMG');

describe('IT 08 · escadas: as regras da IT batem com a transcrição', () => {
  it('a transcrição tem os sete itens com número', () => {
    expect(linhas.map((c) => c[0])).toEqual(['5.7.3.1 a', '5.7.3.1 b', '5.7.3.2', '5.4.2.1 a', '5.7.5.1 b', '5.7.5.1 a', '5.7.5.2 a', '5.7.2.1 c']);
  });

  it.each(linhas.map((c) => [c[0], c[1]] as const))('%s: há regra com o artigo e os números %s', (artigo, numeros) => {
    const regras = daIT.filter((r) => r.artigo === artigo);
    expect(regras.length, artigo).toBeGreaterThan(0);
    const texto = regras.map((r) => `${r.expressao} ${r.quando ?? ''}`).join(' ');
    for (const n of numeros.split(/\s+/)) expect(texto, `${artigo}: ${n}`).toMatch(new RegExp(`(^|[^\\d.])${n.replace('.', '\\.')}([^\\d]|$)`));
  });

  it('toda regra da IT 08 de escada vem da transcrição', () => {
    const artigos = new Set(linhas.map((c) => c[0]));
    for (const r of daIT) expect(artigos.has(r.artigo ?? ''), r.id).toBe(true);
  });
});

/**
 * NOME DE CAMADA QUE O AUTOCAD ACEITA (17/12/2026).
 *
 * O DXF da planta sai em R12 (`$ACADVER AC1009`). No R12 o nome de camada tem
 * no máximo 31 caracteres, só letras, algarismos, `$`, `-` e `_`. Uma camada
 * com 32 (`PLANTA-ELETRICA-ILUMINACAO-TEXTO`) fez o AutoCAD 2024 recusar o
 * arquivo INTEIRO: *"Improper table entry name … Invalid or incomplete DXF
 * input -- drawing discarded"* — a tela ficava preta. O leitor do app aceitava,
 * então nenhum teste de ida e volta pegava.
 *
 * A trava olha a FONTE dos nomes (as constantes e as camadas das feições do
 * levantamento) e a tabela LAYER de um DXF gerado de verdade.
 */
import { describe, expect, it } from 'vitest';
import { CAMADAS, gerarDxf, gerarDxfDaTopografia } from '../utils/blueprintDxf';
import { FEICOES } from '../utils/blueprintFeicoes';
import { emptyModel } from '../utils/blueprintKernel';

const NOME_R12 = /^[A-Z0-9$_-]{1,31}$/;

/** Os nomes da tabela LAYER de um DXF ASCII: o código 2 depois de cada `0 LAYER`. */
function camadasDaTabela(dxf: string): string[] {
  const l = dxf.split(/\r?\n/).map((s) => s.trim());
  const nomes: string[] = [];
  for (let i = 0; i + 3 < l.length; i += 2) {
    if (l[i] === '0' && l[i + 1] === 'LAYER' && l[i + 2] === '2') nomes.push(l[i + 3]);
  }
  return nomes;
}

describe('nome de camada do DXF R12', () => {
  it('toda constante de camada cabe no R12 (≤ 31, A–Z 0–9 $ - _)', () => {
    const ruins = Object.values(CAMADAS).filter((n) => !NOME_R12.test(n));
    expect(ruins).toEqual([]);
  });

  it('as camadas das feições do levantamento também', () => {
    const ruins = FEICOES.map((f) => f.camadaDxf).filter((n) => !NOME_R12.test(n));
    expect(ruins).toEqual([]);
  });

  it('a tabela LAYER do DXF da planta só tem nome aceito — e é a lista inteira de camadas', () => {
    const dxf = gerarDxf(emptyModel(), { titulo: 'Casa', revisao: 1, hash: 'p'.repeat(64) });
    const nomes = camadasDaTabela(dxf);
    expect(nomes.length).toBe(Object.values(CAMADAS).length);
    expect(nomes.filter((n) => !NOME_R12.test(n))).toEqual([]);
  });

  it('a tabela LAYER do DXF da topografia, com todas as feições, também', () => {
    const dxf = gerarDxfDaTopografia(
      { curvas: [], pontosCotados: [], feicoes: FEICOES.map((f) => ({ camada: f.camadaDxf, pontos: [{ x: 0, y: 0 }, { x: 1000, y: 0 }] })) },
      [],
      { titulo: 'Lote', versao: 1, aviso: 'teste' },
    );
    const nomes = camadasDaTabela(dxf);
    expect(nomes).toEqual(expect.arrayContaining(FEICOES.map((f) => f.camadaDxf)));
    expect(nomes.filter((n) => !NOME_R12.test(n))).toEqual([]);
  });
});

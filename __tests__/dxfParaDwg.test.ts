/**
 * EXPORTAR DWG (A1b, 18/12/2026 — `docs/planos/2026-12-16-cadcraft-copiar-e-bibliotecas.md`).
 *
 * O DXF que o app exporta (`gerarDxf`) vira DWG no navegador: `readDxfModel` (DXF → modelo) e `writeDwg` (modelo →
 * DWG), os dois copiados em `vendor/cadcraft-dwg/`. Aqui a volta é conferida pelo NOSSO leitor de DWG (A1a): o DWG
 * relido tem de dar ao `lerDxf` exatamente o que o DXF de origem dava. A conferência independente do gravador (o
 * libredwg relendo o DWG do Garden inteiro) e a abertura no AutoCAD ficam fora do repositório — ver o plano.
 *
 * O exportador escreve só quatro entidades: LINE, POLYLINE (aberta e fechada), CIRCLE e TEXT. As quatro estão aqui.
 * Dados sintéticos (o repositório é público).
 */
import { describe, expect, it } from 'vitest';
import { applyBatch, applyCommand, emptyModel, point, type Command } from '../utils/blueprintKernel';
import { gerarDxf } from '../utils/blueprintDxf';
import { lerDxf } from '../utils/dxfLeitor';
import { lerDwgComoDxf } from '../utils/dwgLeitura';
import { dxfParaDwg } from '../utils/dxfParaDwg';
import { readDwg } from '../vendor/cadcraft-dwg/read.js';

const par = (c: number, v: string | number) => `${c}\n${v}\n`;
/** As quatro entidades do exportador, do jeito que ele as escreve (R12, milímetro). */
const DXF_DAS_QUATRO =
  par(0, 'SECTION') + par(2, 'HEADER') + par(9, '$ACADVER') + par(1, 'AC1009') + par(9, '$INSUNITS') + par(70, 4) + par(0, 'ENDSEC') +
  par(0, 'SECTION') + par(2, 'ENTITIES') +
  par(0, 'LINE') + par(8, 'PLANTA-PAREDES') + par(10, '0.0000') + par(20, '0.0000') + par(30, '0.0000') + par(11, '4000.0000') + par(21, '0.0000') + par(31, '0.0000') +
  par(0, 'POLYLINE') + par(8, 'PLANTA-AMBIENTES') + par(66, 1) + par(70, 1) +
  [[75, 75], [3925, 75], [3925, 2925], [75, 2925]].map(([x, y]) => par(0, 'VERTEX') + par(8, 'PLANTA-AMBIENTES') + par(10, `${x}.0000`) + par(20, `${y}.0000`) + par(30, '0.0000')).join('') +
  par(0, 'SEQEND') +
  par(0, 'POLYLINE') + par(8, 'TOPO-CURVAS') + par(66, 1) + par(70, 0) +
  [[0, 5000], [1000, 5200], [2000, 5100]].map(([x, y]) => par(0, 'VERTEX') + par(8, 'TOPO-CURVAS') + par(10, `${x}.0000`) + par(20, `${y}.0000`) + par(30, '0.0000')).join('') +
  par(0, 'SEQEND') +
  par(0, 'CIRCLE') + par(8, 'PLANTA-MALHA-EIXOS') + par(10, '-600.0000') + par(20, '0.0000') + par(30, '0.0000') + par(40, '300.0000') +
  par(0, 'TEXT') + par(8, 'PLANTA-TEXTO') + par(10, '2000.0000') + par(20, '1500.0000') + par(30, '0.0000') + par(40, '150.0000') + par(1, 'Cozinha — área útil 10,97 m²') +
  par(0, 'TEXT') + par(8, 'PLANTA-COTAS') + par(10, '2000.0000') + par(20, '-400.0000') + par(30, '0.0000') + par(40, '100.0000') + par(1, '4,00') + par(50, '90.0000') + par(72, 1) + par(11, '2000.0000') + par(21, '-400.0000') + par(31, '0.0000') +
  par(0, 'ENDSEC') + par(0, 'EOF');

/** O que o `lerDxf` vê de um DXF: por camada, e o conteúdo dos textos. */
function oQueSeLe(dxf: string) {
  const l = lerDxf(dxf);
  return {
    mmPorUnidade: l.mmPorUnidadeDeclarado,
    porCamada: [...l.porCamada].sort((a, b) => a.camada.localeCompare(b.camada)).map((c) => ({ ...c, comprimento: Math.round(c.comprimento) })),
    textos: l.textos.map((t) => t.texto).sort(),
    insercoes: l.insercoes.length,
    recusas: l.recusas.length,
  };
}
const ida = (dxf: string, versao?: 'R2018' | 'R2013') => {
  const { bytes, avisos } = dxfParaDwg(dxf, versao);
  const volta = lerDwgComoDxf(bytes);
  if (volta.tipo !== 'dxf') throw new Error(volta.mensagem);
  return { bytes, avisos, volta };
};

describe('dxfParaDwg: o DWG relido dá o mesmo desenho que o DXF de origem', () => {
  it('as quatro entidades do exportador (linha, polilinha fechada e aberta, círculo, texto acentuado e girado)', () => {
    const { bytes, avisos, volta } = ida(DXF_DAS_QUATRO);
    expect(avisos).toEqual([]);
    // AutoCAD 2018 (o padrão): abre do 2018 em diante.
    expect(new TextDecoder().decode(bytes.slice(0, 6))).toBe('AC1032');
    expect(volta.versao).toBe('AC1032');
    expect(oQueSeLe(volta.dxf)).toEqual(oQueSeLe(DXF_DAS_QUATRO));
    expect(oQueSeLe(volta.dxf).textos).toContain('Cozinha — área útil 10,97 m²');
  });

  it('o DXF de uma planta de verdade do kernel (sala com porta e divisória), em AutoCAD 2013', () => {
    let m = applyCommand(emptyModel(), { type: 'AddLevel', name: 'Térreo', elevationMm: 0, defaultHeightMm: 2800 }).model;
    const t = m.levels[0].id;
    const parede = (ax: number, ay: number, bx: number, by: number): Command => ({ type: 'AddWall', levelId: t, a: point(ax, ay), b: point(bx, by), thicknessMm: 150, heightMm: 2800 });
    m = applyBatch(m, [parede(0, 0, 4000, 0), parede(4000, 0, 4000, 3000), parede(4000, 3000, 0, 3000), parede(0, 3000, 0, 0), parede(2000, 0, 2000, 3000)]).model;
    m = applyCommand(m, { type: 'AddOpening', wallId: m.walls[4].id, offsetMm: 1000, kind: 'door', widthMm: 800, heightMm: 2100, sillMm: 0 }).model;
    const dxf = gerarDxf(m, { titulo: 'Sala', revisao: 1, hash: 'abc', cotas: true });

    const { bytes, avisos, volta } = ida(dxf, 'R2013');
    expect(avisos).toEqual([]);
    expect(new TextDecoder().decode(bytes.slice(0, 6))).toBe('AC1027');
    expect(oQueSeLe(volta.dxf)).toEqual(oQueSeLe(dxf));
  });

  it('o que o DWG não levaria é erro, e não arquivo calado: entidade que o leitor não conhece recusa a exportação', () => {
    const comRaio = DXF_DAS_QUATRO.replace(par(0, 'ENDSEC') + par(0, 'EOF'), par(0, 'COISA_NOVA') + par(8, '0') + par(0, 'ENDSEC') + par(0, 'EOF'));
    expect(() => dxfParaDwg(comRaio)).toThrow(/COISA_NOVA/);
  });

  // AutoCAD 2024 (accoreconsole, Garden, 18/12/2026): AUDIT achou "Continuous Pattern Length Not Zero" em EIXO e
  // TRACEJADO — o `dxf-model.js` lê do tipo de linha só o nome e o comprimento total, não os traços (grupo 49). O DWG
  // levava um padrão de 1500 mm sem traço nenhum, e a linha de eixo saía contínua.
  it('os tipos de linha EIXO e TRACEJADO levam os traços do DXF', () => {
    const tabela =
      par(0, 'SECTION') + par(2, 'TABLES') +
      par(0, 'TABLE') + par(2, 'LTYPE') + par(70, 3) +
      par(0, 'LTYPE') + par(2, 'CONTINUOUS') + par(70, 0) + par(3, 'Solid line') + par(72, 65) + par(73, 0) + par(40, '0.0000') +
      par(0, 'LTYPE') + par(2, 'EIXO') + par(70, 0) + par(3, 'Eixo da malha __ . __') + par(72, 65) + par(73, 4) +
      par(40, '1500.0000') + par(49, '1000.0000') + par(49, '-250.0000') + par(49, '0.0000') + par(49, '-250.0000') +
      par(0, 'LTYPE') + par(2, 'TRACEJADO') + par(70, 0) + par(3, 'Separador de ambiente __ __') + par(72, 65) + par(73, 2) +
      par(40, '750.0000') + par(49, '500.0000') + par(49, '-250.0000') +
      par(0, 'ENDTAB') + par(0, 'ENDSEC');
    const linhaDeEixo = par(0, 'LINE') + par(8, 'PLANTA-MALHA-EIXOS') + par(6, 'EIXO') + par(10, '0.0000') + par(20, '-1000.0000') + par(30, '0.0000') + par(11, '4000.0000') + par(21, '-1000.0000') + par(31, '0.0000');
    const dxf = DXF_DAS_QUATRO.replace(par(0, 'SECTION') + par(2, 'ENTITIES'), tabela + par(0, 'SECTION') + par(2, 'ENTITIES') + linhaDeEixo);
    const lido = readDwg(dxfParaDwg(dxf).bytes) as unknown as { tables: { linetypes: { name: string; patternLength: number; elements: { length: number }[] }[] } };
    const tipo = (nome: string) => lido.tables.linetypes.find((l) => l.name.toUpperCase() === nome)!;
    expect(tipo('EIXO').elements.map((e) => e.length)).toEqual([1000, -250, 0, -250]);
    expect(tipo('EIXO').patternLength).toBe(1500);
    expect(tipo('TRACEJADO').elements.map((e) => e.length)).toEqual([500, -250]);
  });
});

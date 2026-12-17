/**
 * DWG → DXF NO NAVEGADOR (16/12/2026; antes, Edge Function com libredwg, 20/09/2026, E9.1). O serviço confere o arquivo
 * ANTES de ler (cabeçalho AC10xx, tamanho), lê o DWG com o leitor de `vendor/cadcraft-dwg/` (aqui no fio principal: o
 * teste não tem Worker) e devolve o DXF que segue para `lerDxf` / `lerDxfTopografia`.
 *
 * O DWG dos testes é gerado aqui, pelo gravador do mesmo pacote: arquivo de cliente não entra no repositório (público).
 * A prova com os DWG reais está no plano (docs/planos/2026-12-16-cadcraft-copiar-e-bibliotecas.md, A1a).
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

// O arquivo não sai do computador: nenhuma chamada ao servidor.
const invoke = vi.fn();
vi.mock('../lib/supabase', () => ({ supabase: { functions: { invoke: (...a: unknown[]) => invoke(...a) } } }));

import { conferirDwg, converterDwgParaDxf, MAX_DWG_BYTES, releaseDoCabecalho } from '../services/blueprintDwgService';
import { lerDxf } from '../utils/dxfLeitor';
import { lerDxfTopografia } from '../utils/blueprintTopografiaDxf';
// @ts-expect-error -- o gravador ainda não tem tipos (entram com a exportação de DWG, item A1b do plano)
import { writeDwg } from '../vendor/cadcraft-dwg/write.js';
// @ts-expect-error -- idem
import { newModel } from '../vendor/cadcraft-dwg/model.js';

/** Um DWG de verdade, na versão pedida: uma parede, um contorno fechado e um texto acentuado, em milímetros. */
function dwgSintetico(versao: 'AC1015' | 'AC1032'): Uint8Array {
  const m = newModel(versao);
  m.header.INSUNITS = 4;
  m.tables.layers.push({ name: '0' }, { name: 'PAREDE' }, { name: 'TEXTO' });
  m.blocks.push({
    name: '*Model_Space',
    base: { x: 0, y: 0, z: 0 },
    entities: [
      { type: 'LINE', layer: 'PAREDE', start: { x: 0, y: 0, z: 0 }, end: { x: 3000, y: 0, z: 0 } },
      {
        type: 'LWPOLYLINE',
        layer: 'PAREDE',
        closed: true,
        elevation: 0,
        vertices: [
          { x: 0, y: 1000, bulge: 0 },
          { x: 1000, y: 1000, bulge: 0 },
          { x: 1000, y: 2000, bulge: 0 },
        ],
      },
      { type: 'TEXT', layer: 'TEXTO', insert: { x: 10, y: 20, z: 0 }, height: 100, value: 'SITUAÇÃO SEM ESCALA', rotation: 0 },
    ],
  });
  return (writeDwg(m, { version: versao }) as { bytes: Uint8Array }).bytes;
}

const arquivo = (bytes: Uint8Array, nome = 'planta.dwg') => new File([bytes], nome);
const dwg = (cab = 'AC1032', tamanho = 64) => {
  const b = new Uint8Array(tamanho);
  for (let i = 0; i < 6; i++) b[i] = cab.charCodeAt(i);
  return arquivo(b);
};

beforeEach(() => invoke.mockReset());

describe('dwg service: leitura no navegador', () => {
  it('confere antes de ler: vazio, grande demais e cabeçalho errado são recusados; AC10xx passa; a release vem do cabeçalho', async () => {
    expect(await conferirDwg(new File([], 'x.dwg'))).toMatch(/vazio/);
    expect(await conferirDwg(dwg('DXF!!!'))).toMatch(/não é um DWG/);
    expect(await conferirDwg(dwg('AC1015'))).toBeNull();
    const grande = { size: MAX_DWG_BYTES + 1, slice: () => new Blob([]) } as unknown as File;
    expect(await conferirDwg(grande)).toMatch(/limite é 30 MB/);
    await expect(converterDwgParaDxf(dwg('%PDF-1'))).rejects.toThrow(/não é um DWG/);
    expect(releaseDoCabecalho('AC1032')).toBe('AutoCAD 2018+');
    expect(releaseDoCabecalho('AC1015')).toBe('AutoCAD 2000/2002');
    expect(releaseDoCabecalho('AC1099')).toBe('desconhecido');
  });

  it.each(['AC1015', 'AC1032'] as const)('DWG %s vira DXF que a Planta e a Topografia leem, com acento certo e sem ir ao servidor', async (versao) => {
    const bytes = dwgSintetico(versao);
    const r = await converterDwgParaDxf(arquivo(bytes));
    expect(invoke).not.toHaveBeenCalled();
    expect(r).toMatchObject({ versao, release: releaseDoCabecalho(versao), bytes: bytes.length, avisos: [] });

    const planta = lerDxf(r.dxf);
    expect(planta.mmPorUnidadeDeclarado).toBe(1);
    // 1 da LINE + 3 do contorno fechado.
    expect(planta.segmentos).toHaveLength(4);
    expect(planta.segmentos.every((s) => s.camada === 'PAREDE')).toBe(true);
    expect(planta.segmentos[0]).toEqual({ camada: 'PAREDE', a: { x: 0, y: 0 }, b: { x: 3000, y: 0 } });
    // O libredwg estragava este acento no R2000 ("SITUA��O"): o caso real que motivou a troca.
    expect(planta.textos).toEqual([{ camada: 'TEXTO', x: 10, y: 20, texto: 'SITUAÇÃO SEM ESCALA' }]);

    const topo = lerDxfTopografia(r.dxf);
    expect(topo.entidades.map((e) => e.tipo).sort()).toEqual(['LINE', 'POLILINHA', 'TEXT']);
  });

  it('DWG cortado não abre: erro com o motivo, nada de DXF vazio', async () => {
    const inteiro = dwgSintetico('AC1032');
    await expect(converterDwgParaDxf(arquivo(inteiro.slice(0, 200)))).rejects.toThrow(/^Não foi possível ler este DWG: /);
  });
});

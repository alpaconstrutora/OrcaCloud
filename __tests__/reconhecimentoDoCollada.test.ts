/**
 * O MOTOR GUARDA O ARQUIVO JÁ LIDO (17/12/2026, pendência do F3 em docs/planos/2026-12-16-skp-direto-no-importar.md).
 * Pedido: "sim" a encurtar a hipótese mudada. Ler o COLLADA em triângulos e planos leva 2–3 s no TERRAÇO real e só
 * depende de "ignorar grupos pelo nome"; as outras hipóteses (espessura, altura, comprimento, vão) entram só na busca
 * das paredes. Mudar uma delas não relê o arquivo.
 */
import { describe, expect, it, vi } from 'vitest';
import { applyBatch, applyCommand, emptyModel, point, type Command } from '../utils/blueprintKernel';
import { gerarCollada } from '../utils/blueprintCollada';
import { IGNORAR_NOS_PADRAO, OPCOES_PADRAO } from '../utils/colladaParaKernel';
import * as kernel from '../utils/colladaParaKernel';
import { criarMotorDoCollada } from '../utils/reconhecimentoDoCollada';
import { skpParaCollada } from '../utils/skpParaCollada';

vi.mock('../utils/colladaParaKernel', async (original) => {
  const m = await original<typeof import('../utils/colladaParaKernel')>();
  return { ...m, lerParaReconhecer: vi.fn(m.lerParaReconhecer) };
});

function casa(): ArrayBuffer {
  const nivel = applyCommand(emptyModel(), { type: 'AddLevel', name: 'Térreo', elevationMm: 0, defaultHeightMm: 2800 });
  const t = nivel.model.levels[0].id;
  const w = (ax: number, ay: number, bx: number, by: number): Command => ({ type: 'AddWall', levelId: t, a: point(ax, ay), b: point(bx, by), thicknessMm: 150, heightMm: 2800 });
  const m = applyBatch(nivel.model, [w(0, 0, 6000, 0), w(6000, 0, 6000, 4000), w(6000, 4000, 0, 4000), w(0, 4000, 0, 0)]).model;
  return new TextEncoder().encode(gerarCollada(m, { titulo: 'Casa', revisao: 1, hash: 'h' })).buffer as ArrayBuffer;
}

const paredes = (r: Awaited<ReturnType<ReturnType<typeof criarMotorDoCollada>>>) => (r.ok && r.tipo === 'reconhecer' ? r.r.paredes.length : -1);

describe('motor do reconhecimento: o arquivo lido fica guardado', () => {
  it('hipótese de espessura/altura/comprimento não relê; "ignorar pelo nome" relê; arquivo novo relê', async () => {
    const ler = vi.mocked(kernel.lerParaReconhecer);
    ler.mockClear();
    const motor = criarMotorDoCollada(skpParaCollada);
    await motor({ tipo: 'abrir', nome: 'casa.dae', bytes: casa() });
    expect(paredes(await motor({ tipo: 'reconhecer', opcoes: OPCOES_PADRAO }))).toBe(4);
    expect(paredes(await motor({ tipo: 'reconhecer', opcoes: { ...OPCOES_PADRAO, alturaMinMm: 3000 } }))).toBe(0);
    expect(paredes(await motor({ tipo: 'reconhecer', opcoes: { ...OPCOES_PADRAO, espessuraMinMm: 20, comprimentoMinMm: 100 } }))).toBe(4);
    expect(ler).toHaveBeenCalledTimes(1);
    // A mesma regra de nomes, noutro objeto (a cópia estruturada da Worker faz isso), não conta como mudança.
    await motor({ tipo: 'reconhecer', opcoes: { ...OPCOES_PADRAO, ignorarNos: new RegExp(IGNORAR_NOS_PADRAO.source, IGNORAR_NOS_PADRAO.flags) } });
    expect(ler).toHaveBeenCalledTimes(1);
    await motor({ tipo: 'reconhecer', opcoes: { ...OPCOES_PADRAO, ignorarNos: null } });
    expect(ler).toHaveBeenCalledTimes(2);
    await motor({ tipo: 'abrir', nome: 'casa.dae', bytes: casa() });
    await motor({ tipo: 'reconhecer', opcoes: { ...OPCOES_PADRAO, ignorarNos: null } });
    expect(ler).toHaveBeenCalledTimes(3);
  });

  it('reconhecer de novo não acumula avisos do arquivo', async () => {
    const motor = criarMotorDoCollada(skpParaCollada);
    // Sem <visual_scene>: a leitura avisa; o aviso tem de aparecer UMA vez a cada reconhecimento.
    const dae = '<?xml version="1.0"?><COLLADA><asset><unit meter="0.001"/><up_axis>Z_UP</up_axis></asset><library_geometries/></COLLADA>';
    await motor({ tipo: 'abrir', nome: 'vazio.dae', bytes: new TextEncoder().encode(dae).buffer as ArrayBuffer });
    const a = await motor({ tipo: 'reconhecer', opcoes: OPCOES_PADRAO });
    const b = await motor({ tipo: 'reconhecer', opcoes: { ...OPCOES_PADRAO, alturaMinMm: 2000 } });
    const avisos = (r: typeof a) => (r.ok && r.tipo === 'reconhecer' ? r.r.avisos : []);
    expect(avisos(b)).toEqual(avisos(a));
    expect(avisos(a).filter((x) => /visual_scene/.test(x))).toHaveLength(1);
  });
});

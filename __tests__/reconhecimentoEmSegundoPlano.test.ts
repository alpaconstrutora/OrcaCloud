/**
 * O RECONHECIMENTO EM SEGUNDO PLANO (F3 de docs/planos/2026-12-16-skp-direto-no-importar.md, 17/12/2026). Pedido:
 * "iniciar f3" — o reconhecimento das paredes do SketchUp (`prepararCollada`) sai do fio da tela: travava ~19 s no
 * TERRAÇO real, e de novo a cada hipótese mudada no painel.
 *
 * A sessão guarda o arquivo NA Worker (o COLLADA de 229 MB não volta para a tela) e atende três pedidos: abrir,
 * reconhecer e contorno do lote. Só um pedido roda por vez; um pedido novo do mesmo tipo tira o que esperava na fila
 * (o que foi digitado no meio do caminho não é calculado à toa).
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { novaSessaoDoReconhecimento } from '../utils/reconhecimentoEmSegundoPlano';
import { OPCOES_PADRAO } from '../utils/colladaParaKernel';
import { applyBatch, applyCommand, emptyModel, point, type Command } from '../utils/blueprintKernel';
import { gerarCollada } from '../utils/blueprintCollada';
import { WorkerDeMentira } from './apoio/workerDeMentira';

/** Uma casa 6 × 4 m (quatro paredes) num chão de 20 × 30 m, o grupo "Terreno". */
function casaComTerreno(): ArrayBuffer {
  const nivel = applyCommand(emptyModel(), { type: 'AddLevel', name: 'Térreo', elevationMm: 0, defaultHeightMm: 2800 });
  const t = nivel.model.levels[0].id;
  const w = (ax: number, ay: number, bx: number, by: number): Command => ({ type: 'AddWall', levelId: t, a: point(ax, ay), b: point(bx, by), thicknessMm: 150, heightMm: 2800 });
  const m = applyBatch(nivel.model, [w(0, 0, 6000, 0), w(6000, 0, 6000, 4000), w(6000, 4000, 0, 4000), w(0, 4000, 0, 0)]).model;
  const dae = gerarCollada(m, { titulo: 'Casa', revisao: 1, hash: 'h' });
  const chao = `<geometry id="ter" name="Terreno"><mesh><source id="ter-pos"><float_array id="ter-pos-a" count="12">-5 -5 0 15 -5 0 15 25 0 -5 25 0</float_array><technique_common><accessor source="#ter-pos-a" count="4" stride="3"><param name="X" type="float"/><param name="Y" type="float"/><param name="Z" type="float"/></accessor></technique_common></source><vertices id="ter-vtx"><input semantic="POSITION" source="#ter-pos"/></vertices><triangles count="2"><input semantic="VERTEX" source="#ter-vtx" offset="0"/><p>0 1 2 0 2 3</p></triangles></mesh></geometry>`;
  const xml = dae.replace('</library_geometries>', chao + '</library_geometries>').replace('<node id="pav-', '<node id="no-ter" name="Terreno"><instance_geometry url="#ter"/></node><node id="pav-');
  return new TextEncoder().encode(xml).buffer as ArrayBuffer;
}

const SEM_PAREDE = { ...OPCOES_PADRAO, comprimentoMinMm: 99_999 };

afterEach(() => {
  vi.unstubAllGlobals();
  WorkerDeMentira.criadas = [];
});

describe('sem Worker (jsdom, navegador antigo): o mesmo motor, aqui', () => {
  it('abre o .dae, reconhece as paredes, lista o grupo com superfície e dá o contorno dele', async () => {
    const s = novaSessaoDoReconhecimento();
    expect(await s.abrir('casa.dae', casaComTerreno())).toEqual([]);
    const r = await s.reconhecer(OPCOES_PADRAO);
    expect(r!.paredes).toHaveLength(4);
    expect(r!.grupos.map((g) => g.nome)).toEqual(['Terreno']);
    expect(r!.grupos[0].areaM2).toBeCloseTo(600, 3);
    expect('triangulos' in r!).toBe(false);
    const aneis = await s.contorno(['Terreno']);
    expect(aneis).toHaveLength(1);
    const xs = aneis![0].map((p) => p.x);
    expect(Math.max(...xs) - Math.min(...xs)).toBe(20_000);
  });

  it('.skp que não é .skp: o erro da leitura chega a quem pediu', async () => {
    const s = novaSessaoDoReconhecimento();
    await expect(s.abrir('casa.skp', new Uint8Array([1, 2, 3]).buffer)).rejects.toThrow(/Não foi possível ler o arquivo como \.skp/);
  });
});

describe('com Worker', () => {
  it('o arquivo vai TRANSFERIDO e fica lá: a tela só recebe o resultado, que sobrevive à cópia', async () => {
    vi.stubGlobal('Worker', WorkerDeMentira);
    const s = novaSessaoDoReconhecimento();
    const bytes = casaComTerreno();
    await s.abrir('casa.dae', bytes);
    const w = WorkerDeMentira.ultima();
    expect(w.transferidos[0]).toEqual([bytes]);
    const r = await s.reconhecer(OPCOES_PADRAO);
    expect(w.recebidos).toEqual(['abrir', 'reconhecer']);
    expect(r!.paredes).toHaveLength(4);
    // O Importar acha a parede do pavimento em `paredes` pela identidade: a cópia estruturada tem de mantê-la.
    for (const p of r!.pavimentos[0].paredes) expect(r!.paredes).toContain(p);
  });

  it('pedido novo do mesmo tipo tira o que esperava na fila: só o primeiro e o último são calculados', async () => {
    vi.stubGlobal('Worker', WorkerDeMentira);
    const s = novaSessaoDoReconhecimento();
    await s.abrir('casa.dae', casaComTerreno());
    const w = WorkerDeMentira.ultima();
    w.segurar = true;
    const primeiro = s.reconhecer(OPCOES_PADRAO);
    const doMeio = s.reconhecer({ ...OPCOES_PADRAO, alturaMinMm: 2000 });
    const ultimo = s.reconhecer(SEM_PAREDE);
    await vi.waitFor(() => expect(w.prontas).toHaveLength(1));
    w.liberar();
    expect((await primeiro)!.paredes).toHaveLength(4);
    expect(await doMeio).toBeNull();
    await vi.waitFor(() => expect(w.prontas).toHaveLength(1));
    w.liberar();
    expect((await ultimo)!.paredes).toHaveLength(0);
    expect(w.recebidos).toEqual(['abrir', 'reconhecer', 'reconhecer']);
  });

  it('a Worker caiu (memória): o pedido em curso e os da fila falham dizendo para exportar o .dae', async () => {
    vi.stubGlobal('Worker', WorkerDeMentira);
    const s = novaSessaoDoReconhecimento();
    await s.abrir('casa.dae', casaComTerreno());
    const w = WorkerDeMentira.ultima();
    w.segurar = true;
    const emCurso = s.reconhecer(OPCOES_PADRAO);
    const naFila = s.contorno(['Terreno']);
    w.cair('Out of memory');
    await expect(emCurso).rejects.toThrow(/parou \(Out of memory\).*COLLADA \(\.dae\)/);
    await expect(naFila).rejects.toThrow(/COLLADA \(\.dae\)/);
    await expect(s.reconhecer(OPCOES_PADRAO)).rejects.toThrow(/COLLADA \(\.dae\)/);
    expect(w.encerrada).toBe(true);
  });

  it('encerrar termina a Worker', async () => {
    vi.stubGlobal('Worker', WorkerDeMentira);
    const s = novaSessaoDoReconhecimento();
    await s.abrir('casa.dae', casaComTerreno());
    s.encerrar();
    expect(WorkerDeMentira.ultima().encerrada).toBe(true);
  });
});

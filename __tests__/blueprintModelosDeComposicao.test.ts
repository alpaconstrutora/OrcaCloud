/**
 * Modelos de composição (13/12/2026, `docs/planos/2026-12-13-modelos-de-parede-e-composicoes.md`): a família PAREDE e as
 * demais em camadas — validar, resumir, variações, orientar na parede, aplicar e atualizar as peças.
 * Dados sintéticos (o repositório é público).
 */
import { describe, expect, it } from 'vitest';
import { applyBatch, applyCommand, emptyModel, point, type BlueprintModel, type CamadaParede, type Command } from '../utils/blueprintKernel';
import type { Material } from '../utils/blueprintMateriais';
import {
  camadasOrientadas,
  comandosParaAplicarModeloDeParede,
  comandosParaAtualizarComposicoes,
  composicaoDaParede,
  gravarGrupoDeComposicao,
  ladoExterno,
  paredeIgualAoModelo,
  pecasComModeloDeComposicao,
  propriedadesDasVariacoesDeComposicao,
  resumoDaComposicao,
  validarComposicao,
  validarGrupoDeComposicao,
} from '../utils/blueprintModelosDeComposicao';
import { assinaturaDoTipo, resumoDoTipo, type PropriedadesDeParede, type PropriedadesDeRevestimento } from '../utils/blueprintTipos';

// Externa → interna: pintura externa, reboco, bloco 14, reboco, pintura interna.
const EXT: CamadaParede[] = [
  { espessuraMm: 1, itemCode: 'PINT-EXT', descricao: 'Pintura externa', funcao: 'ACABAMENTO' },
  { espessuraMm: 25, itemCode: 'REB', descricao: 'Reboco', funcao: 'REVESTIMENTO' },
  { espessuraMm: 140, itemCode: 'BLC14', descricao: 'Bloco cerâmico 14', funcao: 'VEDACAO' },
  { espessuraMm: 15, itemCode: 'REB', descricao: 'Reboco', funcao: 'REVESTIMENTO' },
];
const assin = (c: CamadaParede[] | undefined) => (c ?? []).map((x) => `${x.itemCode}:${x.espessuraMm}`).join(',');

function mat(codigo: string, unidade: string, custo: number, densidade: number | null, lambda: number | null): Material {
  return { id: codigo, organizationId: 'o', codigo, nome: codigo, fonte: 'INTERNA', unidade, custo, fabricante: null, densidadeKgM3: densidade, condutividadeWmK: lambda, cor: null, funcao: null, espessuraPadraoMm: null, propriedades: {}, active: true, createdAt: '', updatedAt: '' };
}

/** Sala 4 × 3 m (paredes em sentido anti-horário, ambiente à ESQUERDA de cada uma) + uma parede solta. */
function sala(): { m: BlueprintModel; ids: string[]; solta: string } {
  const m0 = applyCommand(emptyModel(), { type: 'AddLevel', name: 'Térreo', elevationMm: 0, defaultHeightMm: 2800 }).model;
  const t = m0.levels[0].id;
  const w = (ax: number, ay: number, bx: number, by: number): Command => ({ type: 'AddWall', levelId: t, a: point(ax, ay), b: point(bx, by), thicknessMm: 150, heightMm: 2800 });
  const m = applyBatch(m0, [w(0, 0, 4000, 0), w(4000, 0, 4000, 3000), w(4000, 3000, 0, 3000), w(0, 3000, 0, 0), w(10000, 0, 12000, 0)]).model;
  const solta = m.walls.find((x) => x.a.x === 10000)!.id;
  return { m, ids: m.walls.filter((x) => x.id !== solta).map((x) => x.id), solta };
}

describe('família PAREDE no catálogo', () => {
  it('resumo diz a função e as camadas; marca, grupo e camada que varia ficam fora da assinatura', () => {
    const p: PropriedadesDeParede = { familia: 'PAREDE', funcaoDaParede: 'EXTERNA', camadas: EXT };
    expect(resumoDoTipo(p)).toBe('Externa · Pintura externa 1 + Reboco 25 + Bloco cerâmico 14 140 + Reboco 15 (181 mm)');
    expect(assinaturaDoTipo({ ...p, marca: 'X', grupo: 'G', camadaQueVaria: 2 })).toBe(assinaturaDoTipo(p));
    const r: PropriedadesDeRevestimento = { familia: 'REVESTIMENTO', camadas: [EXT[0]], alturaMm: 1500 };
    expect(resumoDoTipo(r)).toBe('Pintura externa 1 (1 mm) · barrado 1,50 m');
    expect(resumoDoTipo({ ...r, alturaMm: null })).toBe('Pintura externa 1 (1 mm) · até o teto');
  });

  it('validar: sem camada, espessura não inteira e soma acima de 2 m são recusadas com o motivo', () => {
    expect(validarComposicao('PAREDE', [])).toBe('Inclua ao menos uma camada');
    expect(validarComposicao('ESTRUTURA', [])).toBeNull();
    expect(validarComposicao('PAREDE', [{ ...EXT[0], espessuraMm: 2.5 }])).toBe('Camada 1: espessura em mm inteiros, maior que zero');
    expect(validarComposicao('PAREDE', [{ ...EXT[2], espessuraMm: 2100 }])).toMatch(/passa de 2000 mm/);
    expect(validarComposicao('PAREDE', EXT)).toBeNull();
  });

  it('resumo da composição: espessura, U, kg/m², R$/m² e avisos de orçamento', () => {
    const mats = new Map([
      ['PINT-EXT', mat('PINT-EXT', 'm²', 20, null, null)],
      ['REB', mat('REB', 'm²', 30, 1900, 1.15)],
      ['BLC14', mat('BLC14', 'un', 2, 1300, 0.9)],
    ]);
    const r = resumoDaComposicao(EXT, mats);
    expect(r.espessuraMm).toBe(181);
    expect(r.transmitanciaWm2K).toBeNull(); // a pintura não tem λ
    expect(r.massaKgM2).toBeNull(); // nem densidade
    expect(r.custoM2).toBeNull(); // bloco em `un` não tem custo por m²
    expect(r.avisos).toEqual(['Camada 3: BLC14 está em un sem equivalência para m² ou m³ — não entra no orçamento']);
    expect(resumoDaComposicao(EXT, mats, (c) => c === 'BLC14').avisos).toEqual([]);
    const so = resumoDaComposicao([EXT[1], EXT[3]], mats);
    expect(so.massaKgM2).toBeCloseTo(1900 * 0.04, 6);
    expect(so.custoM2).toBeCloseTo(60, 6);
    expect(so.transmitanciaWm2K).toBeCloseTo(1 / (0.13 + 0.04 / 1.15 + 0.04), 6);
    expect(resumoDaComposicao([{ ...EXT[1], itemCode: '' }, { ...EXT[1], itemCode: 'NOVO' }], mats).avisos).toEqual([
      'Camada 1 sem material — não entra no orçamento',
      'Camada 2: o material NOVO não está na biblioteca',
    ]);
  });

  it('variações: a camada que varia troca a espessura; cada variação é uma linha completa com o grupo', () => {
    const linhas = propriedadesDasVariacoesDeComposicao('PAREDE', ' Alvenaria cerâmica ', { camadas: EXT, camadaQueVaria: 2, funcaoDaParede: 'EXTERNA', marca: ' ' }, [
      { id: null, nome: 'Alvenaria cerâmica · 9', espessuraMm: 90 },
      { id: 'x', nome: 'Alvenaria cerâmica · 14 ', espessuraMm: 140 },
    ]);
    expect(linhas.map((l) => l.nome)).toEqual(['Alvenaria cerâmica · 9', 'Alvenaria cerâmica · 14']);
    const p0 = linhas[0].propriedades as PropriedadesDeParede;
    expect(p0).toMatchObject({ familia: 'PAREDE', funcaoDaParede: 'EXTERNA', grupo: 'Alvenaria cerâmica', camadaQueVaria: 2 });
    expect('marca' in p0).toBe(false);
    expect(p0.camadas[2].espessuraMm).toBe(90);
    expect((linhas[1].propriedades as PropriedadesDeParede).camadas[2].espessuraMm).toBe(140);
    // Laje: a altura É a soma das camadas.
    const laje = propriedadesDasVariacoesDeComposicao('ESTRUTURA', 'Laje', { camadas: [EXT[1], EXT[2]], camadaQueVaria: null, kind: 'LAJE', itemCode: 'C30', descricao: 'Concreto C30' }, [{ id: null, nome: 'Laje 16' }]);
    expect(laje[0].propriedades).toMatchObject({ familia: 'ESTRUTURA', kind: 'LAJE', alturaMm: 165, itemCode: 'C30', descricao: 'Concreto C30' });
  });

  it('validar o grupo: nome vazio, repetido na família, composição inválida por variação, barrado sem altura', () => {
    const comum = { camadas: EXT, camadaQueVaria: 2 };
    const todos = [{ id: 'a', familia: 'PAREDE' as const, nome: 'Alv 14' }, { id: 'b', familia: 'PISO' as const, nome: 'Alv 9' }];
    expect(validarGrupoDeComposicao('PAREDE', ' ', comum, [{ id: null, nome: 'x' }], todos)).toBe('Dê um nome ao modelo');
    expect(validarGrupoDeComposicao('PAREDE', 'Alv', comum, [{ id: null, nome: 'alv 14' }], todos)).toBe("Já existe um modelo 'alv 14' nesta família");
    expect(validarGrupoDeComposicao('PAREDE', 'Alv', comum, [{ id: null, nome: 'Alv 9', espessuraMm: 90 }], todos)).toBeNull();
    expect(validarGrupoDeComposicao('PAREDE', 'Alv', comum, [{ id: null, nome: 'Alv 0', espessuraMm: 0 }], todos)).toBe("'Alv 0': camada 3: espessura em mm inteiros, maior que zero");
    expect(validarGrupoDeComposicao('REVESTIMENTO', 'Barrado', { camadas: [EXT[0]], camadaQueVaria: null, alturaMm: 0 }, [{ id: null, nome: 'B' }], [])).toMatch(/Altura do barrado/);
    expect(validarGrupoDeComposicao('ESTRUTURA', 'Pilar', { camadas: [EXT[1]], camadaQueVaria: null, kind: 'PILAR' }, [{ id: null, nome: 'P' }], [])).toBe('Só a laje tem camadas');
  });
});

describe('orientação e aplicação na parede', () => {
  it('a face externa vai para o lado SEM ambiente; parede solta (ou interna) fica na ordem do modelo', () => {
    const { m, ids, solta } = sala();
    // O anel da sala corre anti-horário: o ambiente está à esquerda de cada parede → o lado de fora é a DIREITA.
    for (const id of ids) expect(ladoExterno(m, m.walls.find((w) => w.id === id)!)).toBe('DIREITA');
    expect(ladoExterno(m, m.walls.find((w) => w.id === solta)!)).toBeNull();
    const sul = m.walls.find((w) => w.id === ids[0])!;
    expect(assin(camadasOrientadas(m, sul, EXT))).toBe('REB:15,BLC14:140,REB:25,PINT-EXT:1');
    expect(assin(camadasOrientadas(m, m.walls.find((w) => w.id === solta)!, EXT))).toBe(assin(EXT));
  });

  it('aplicar a várias paredes = um lote só; cada uma com a externa para fora e o nome do modelo; "criar a partir" volta à ordem do modelo', () => {
    const { m, ids, solta } = sala();
    const cmds = comandosParaAplicarModeloDeParede(m, [...ids, solta], 'Alv 14 externa', EXT);
    expect(cmds.map((c) => c.type)).toEqual(['SetWallsLayers']);
    const r = applyBatch(m, cmds).model;
    for (const w of r.walls) {
      expect(w.modelo).toBe('Alv 14 externa');
      expect(w.thicknessMm).toBe(181);
      expect(paredeIgualAoModelo(w, EXT)).toBe(true);
      expect(assin(composicaoDaParede(r, w))).toBe(assin(EXT));
    }
    expect(pecasComModeloDeComposicao(r, 'PAREDE', ['Alv 14 externa'])).toBe(5);
  });
});

// A ESPESSURA NOVA MANTÉM A FACE TRAÇADA (plano §4): parede traçada pela face (alinhamento DIREITA = a parede cresce
// para a direita do traço) troca de espessura sem tirar do lugar a face apontada — com a vizinha presa (`manterJuncoes`).
describe('aplicar e atualizar mantêm a face traçada', () => {
  /** Parede de (0,0) a (4000,0) traçada pela face de cima (y = 75 com 150 de espessura). */
  function tracadaPelaFace(): BlueprintModel {
    const m0 = applyCommand(emptyModel(), { type: 'AddLevel', name: 'Térreo', elevationMm: 0, defaultHeightMm: 2800 }).model;
    return applyCommand(m0, { type: 'AddWall', levelId: m0.levels[0].id, a: point(0, 0), b: point(4000, 0), thicknessMm: 150, heightMm: 2800, alinhamento: 'DIREITA' }).model;
  }
  // Face esquerda (normal (−uy, ux) = +y numa parede para +x): o eixo + meia espessura.
  const faceTracada = (m: BlueprintModel) => m.walls[0].a.y + m.walls[0].thicknessMm / 2;

  it('aplicar o modelo (150 → 181) move o eixo e a face fica', () => {
    const m = tracadaPelaFace();
    const r = applyBatch(m, comandosParaAplicarModeloDeParede(m, [m.walls[0].id], 'Alv', EXT)).model;
    expect(r.walls[0].thicknessMm).toBe(181);
    expect(Math.abs(faceTracada(r) - 75)).toBeLessThanOrEqual(1);
  });

  it('atualizar as peças (181 → 176) também mantém a face', () => {
    const m = tracadaPelaFace();
    const r = applyBatch(m, comandosParaAplicarModeloDeParede(m, [m.walls[0].id], 'Alv', EXT)).model;
    const NOVO = EXT.map((c, i) => (i === 1 ? { ...c, espessuraMm: 20 } : c));
    const par = { antes: { nome: 'Alv', propriedades: { familia: 'PAREDE' as const, funcaoDaParede: 'EXTERNA' as const, camadas: EXT } }, depois: { nome: 'Alv', propriedades: { familia: 'PAREDE' as const, funcaoDaParede: 'EXTERNA' as const, camadas: NOVO } } };
    const d = applyBatch(r, comandosParaAtualizarComposicoes(r, 'PAREDE', [par]).comandos).model;
    expect(d.walls[0].thicknessMm).toBe(176);
    expect(Math.abs(faceTracada(d) - 75)).toBeLessThanOrEqual(1);
  });
});

describe('atualizar as peças que usam o modelo', () => {
  const NOVO: CamadaParede[] = EXT.map((c, i) => (i === 1 ? { ...c, espessuraMm: 20 } : c));

  it('parede igual ao antigo (em qualquer orientação) segue o novo e mantém a orientação; a ajustada fica e é contada', () => {
    const { m, ids, solta } = sala();
    let r = applyBatch(m, comandosParaAplicarModeloDeParede(m, [...ids, solta], 'Alv', EXT)).model;
    // A parede norte foi ajustada à mão (reboco interno 20).
    const norte = r.walls.find((w) => w.id === ids[2])!;
    r = applyCommand(r, { type: 'SetWallLayers', wallId: norte.id, camadas: norte.camadas!.map((c, i) => (i === 0 ? { ...c, espessuraMm: 20 } : c)) }).model;
    const par = { antes: { nome: 'Alv', propriedades: { familia: 'PAREDE' as const, funcaoDaParede: 'EXTERNA' as const, camadas: EXT } }, depois: { nome: 'Alv novo', propriedades: { familia: 'PAREDE' as const, funcaoDaParede: 'EXTERNA' as const, camadas: NOVO } } };
    const u = comandosParaAtualizarComposicoes(r, 'PAREDE', [par]);
    expect(u).toMatchObject({ pecas: 5, ajustadas: 1 });
    const d = applyBatch(r, u.comandos).model;
    const sul = d.walls.find((w) => w.id === ids[0])!;
    expect(sul.modelo).toBe('Alv novo');
    expect(assin(sul.camadas)).toBe('REB:15,BLC14:140,REB:20,PINT-EXT:1'); // invertida, como estava
    expect(assin(d.walls.find((w) => w.id === solta)!.camadas)).toBe(assin(NOVO));
    expect(d.walls.find((w) => w.id === ids[2])!.modelo).toBe('Alv'); // ajustada: fica
  });

  it('piso, forro e revestimento pelos acabamentos da etiqueta; trecho de revestimento mantém a faixa ajustada', () => {
    const { m } = sala();
    const spaceId = m.spaces[0].id;
    const PISO = [{ espessuraMm: 10, itemCode: 'POR', descricao: 'Porcelanato', funcao: 'ACABAMENTO' as const }];
    const PINT = [{ espessuraMm: 1, itemCode: 'PINT', descricao: 'Pintura', funcao: 'ACABAMENTO' as const }];
    let r = applyCommand(m, { type: 'NameSpace', spaceId, name: 'Sala', acabamentos: { piso: PISO, modeloDoPiso: 'Porc', parede: { camadas: PINT, baseMm: 0, topoMm: null, modelo: 'Pintura' } } }).model;
    const t = r.levels[0].id;
    r = applyBatch(r, [
      { type: 'AddRevestimento', levelId: t, pontos: [point(0, 0), point(4000, 0)], baseMm: 0, topoMm: null, camadas: PINT, modelo: 'Pintura' },
      { type: 'AddRevestimento', levelId: t, pontos: [point(0, 3000), point(4000, 3000)], baseMm: 0, topoMm: 1500, camadas: PINT, modelo: 'Pintura' },
    ]).model;
    const PINT2 = [{ ...PINT[0], itemCode: 'PINT2' }];
    const piso = comandosParaAtualizarComposicoes(r, 'PISO', [{ antes: { nome: 'Porc', propriedades: { familia: 'PISO', camadas: PISO } }, depois: { nome: 'Porc', propriedades: { familia: 'PISO', camadas: [{ ...PISO[0], espessuraMm: 12 }] } } }]);
    expect(piso).toMatchObject({ pecas: 1, ajustadas: 0 });
    r = applyBatch(r, piso.comandos).model;
    expect(r.labels[0].acabamentos!.piso![0].espessuraMm).toBe(12);
    const rev = comandosParaAtualizarComposicoes(r, 'REVESTIMENTO', [{ antes: { nome: 'Pintura', propriedades: { familia: 'REVESTIMENTO', camadas: PINT, alturaMm: null } }, depois: { nome: 'Pintura', propriedades: { familia: 'REVESTIMENTO', camadas: PINT2, alturaMm: null } } }]);
    expect(rev).toMatchObject({ pecas: 3, ajustadas: 0 });
    r = applyBatch(r, rev.comandos).model;
    expect(r.labels[0].acabamentos!.parede!.camadas[0].itemCode).toBe('PINT2');
    expect(r.revestimentos!.map((x) => [x.camadas[0].itemCode, x.topoMm])).toEqual([['PINT2', null], ['PINT2', 1500]]);
  });

  it('gravar o grupo: exclui, atualiza, cria; pergunta com o número de peças; "não" deixa o desenho como estava', async () => {
    const { m, ids } = sala();
    const r = applyBatch(m, comandosParaAplicarModeloDeParede(m, ids, 'Alv', EXT)).model;
    const chamadas: string[] = [];
    let lote: Command[] = [];
    const deps = {
      excluir: async (id: string) => chamadas.push(`excluir ${id}`),
      atualizar: async (id: string, nome: string) => chamadas.push(`atualizar ${id} ${nome}`),
      criar: async (l: { nome: string }[]) => chamadas.push(`criar ${l.map((x) => x.nome).join(',')}`),
      model: () => r,
      perguntar: async (n: number, modelo: string) => (chamadas.push(`perguntar ${n} ${modelo}`), true),
      tentarLote: (c: Command[]) => ((lote = c), null),
      avisar: (t: string) => chamadas.push(`avisar ${t}`),
    };
    const p = (camadas: CamadaParede[]) => ({ familia: 'PAREDE' as const, funcaoDaParede: 'EXTERNA' as const, camadas, grupo: 'Alvenaria' });
    await gravarGrupoDeComposicao({ familia: 'PAREDE', criar: [{ nome: 'Alv 9', propriedades: p(EXT) }], atualizar: [{ id: 'a', nome: 'Alv', propriedades: p(NOVO), antes: { nome: 'Alv', propriedades: p(EXT) } }], excluir: ['z'] }, deps);
    expect(chamadas).toEqual(['excluir z', 'atualizar a Alv', 'criar Alv 9', 'perguntar 4 Alvenaria']);
    expect(lote).toMatchObject([{ type: 'SetWallsLayers', paredes: [{}, {}, {}, {}] }]);
  });
});

describe('revisão final (13/12/2026): pavimento-tipo e modelo simétrico', () => {
  const REB = (mm: number, code = 'REB'): CamadaParede => ({ espessuraMm: mm, itemCode: code, descricao: 'Reboco', funcao: 'REVESTIMENTO' });
  const BLC: CamadaParede = { espessuraMm: 140, itemCode: 'BLC14', descricao: 'Bloco', funcao: 'VEDACAO' };
  const TEX: CamadaParede = { espessuraMm: 5, itemCode: 'TEX', descricao: 'Textura externa', funcao: 'ACABAMENTO' };
  const modelo = (nome: string, camadas: CamadaParede[]) => ({ nome, propriedades: { familia: 'PAREDE' as const, funcaoDaParede: 'EXTERNA' as const, camadas } });

  /** Sala no tipo (Térreo) com o modelo M e uma cópia viva (1º andar). */
  function predio(camadas: CamadaParede[]): BlueprintModel {
    const m0 = applyCommand(emptyModel(), { type: 'AddLevel', name: 'Térreo', elevationMm: 0, defaultHeightMm: 2800 }).model;
    const t = m0.levels[0].id;
    const w = (ax: number, ay: number, bx: number, by: number): Command => ({ type: 'AddWall', levelId: t, a: point(ax, ay), b: point(bx, by), thicknessMm: 150, heightMm: 2800, camadas: camadas.map((c) => ({ ...c })), modelo: 'M' });
    const m1 = applyBatch(m0, [w(0, 0, 4000, 0), w(4000, 0, 4000, 3000), w(4000, 3000, 0, 3000), w(0, 3000, 0, 0)]).model;
    return applyCommand(m1, { type: 'AddLevel', name: '1º andar', elevationMm: 2800, defaultHeightMm: 2800, tipoDeId: t }).model;
  }

  it('atualizar peças num prédio: só as do tipo entram no lote (a cópia segue pela sincronização) e o lote passa', () => {
    const m = predio([REB(20), BLC, REB(20)]);
    const copia = m.levels[1].id;
    expect(m.walls.filter((w) => w.levelId === copia && w.modelo === 'M')).toHaveLength(4);
    expect(pecasComModeloDeComposicao(m, 'PAREDE', ['M'])).toBe(4);
    const r = comandosParaAtualizarComposicoes(m, 'PAREDE', [{ antes: modelo('M', [REB(20), BLC, REB(20)]), depois: modelo('M', [REB(25), BLC, REB(20)]) }]);
    expect(r.pecas).toBe(4);
    const depois = applyBatch(m, r.comandos).model;
    for (const w of depois.walls) expect(w.camadas!.map((c) => c.espessuraMm).sort()).toEqual([140, 20, 25]);
  });

  it('virar faces na parede da cópia do pavimento-tipo é recusado (edita-se o tipo)', () => {
    const m = predio([REB(20), BLC, REB(20)]);
    const daCopia = m.walls.find((w) => w.levelId === m.levels[1].id)!;
    expect(() => applyCommand(m, { type: 'FlipWallLayers', wallId: daCopia.id })).toThrow(/LEVEL_LINKED|cópia do pavimento tipo/);
  });

  it('modelo antigo simétrico: a camada nova assimétrica vai para o lado de fora pelo ambiente, não pela ordem crua', () => {
    const { m: base, ids } = sala();
    const simetrica = [REB(20), BLC, REB(20)];
    const m = applyBatch(base, ids.map((id): Command => ({ type: 'SetWallLayers', wallId: id, camadas: simetrica.map((c) => ({ ...c })), modelo: 'M' }))).model;
    const novo = [TEX, REB(20), BLC, REB(20)];
    const r = comandosParaAtualizarComposicoes(m, 'PAREDE', [{ antes: modelo('M', simetrica), depois: modelo('M', novo) }]);
    const depois = applyBatch(m, r.comandos).model;
    for (const id of ids) {
      const w = depois.walls.find((x) => x.id === id)!;
      expect(assin(w.camadas)).toBe(assin(camadasOrientadas(m, m.walls.find((x) => x.id === id)!, novo)));
    }
  });
});

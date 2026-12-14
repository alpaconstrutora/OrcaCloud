/**
 * PAVIMENTOS E ELEVAÇÕES PELO EMPREENDIMENTO (09/12/2026). Pedido: "No painel lateral > seção pavimentos: ao importar
 * de empreendimento gerar os pavimentos e elevações de acordo com empreendimento". Até aqui o estudo saía com 3,00 m
 * fixos e cota = andar × 3 m. Decisões do usuário: os dois caminhos (botão na seção Pavimentos e "Criar estudo de
 * áreas") e, na importação, perguntar entre Acertar e completar / Só criar os que faltam / Substituir tudo.
 * Dados sintéticos no formato de um caso real (elevações digitadas, pé-direito vazio, duas torres com nomes iguais).
 */
import { describe, expect, it } from 'vitest';
import { applyBatch, applyCommand, emptyModel, point, type BlueprintModel } from '../utils/blueprintKernel';
import { estruturasDoEmpreendimento, type TorreParaEstrutura } from '../utils/blueprintEstruturaDaTorre';
import { pavimentosDoEmpreendimento, planoDaImportacaoDePavimentos } from '../utils/blueprintPavimentosDoEmpreendimento';
import type { EmpreendimentoFloor, FloorTipo } from '../types/empreendimento';

let seq = 0;
const piso = (torre: string, name: string, tipo: FloorTipo, floor_number: number, extra: Partial<EmpreendimentoFloor> = {}): EmpreendimentoFloor => ({
  id: `f${++seq}`, tower_id: torre, name, tipo, floor_number, repeat_count: 1, sort_order: floor_number, created_at: '', updated_at: '', ...extra,
});
const estruturas = (torres: TorreParaEstrutura[], pisos: EmpreendimentoFloor[]) =>
  estruturasDoEmpreendimento(torres, new Map(torres.map((t) => [t.id, pisos.filter((p) => p.tower_id === t.id)])));

/** Duas torres com elevações digitadas e pé-direito quase todo vazio; os nomes dos pavimentos se repetem. */
function duasTorres() {
  const torres: TorreParaEstrutura[] = [{ id: 'A', name: 'Torre A', sort_order: 0 }, { id: 'B', name: 'Torre B', sort_order: 1 }];
  const pisos = [
    piso('A', 'Estacionamento 1', 'GARAGEM', -1, { elevacao_m: -3.3 }),
    piso('A', 'Pavimento Térreo', 'TERREO', 0, { elevacao_m: -0.3 }),
    piso('A', 'Pavimento 1', 'TIPO', 1, { elevacao_m: 2.7 }),
    piso('A', 'Pavimento 2', 'TIPO', 2, { elevacao_m: 5.7 }),
    piso('B', 'Estacionamento 1', 'GARAGEM', -1, { elevacao_m: -3.3 }),
    piso('B', 'Pavimento Térreo', 'TERREO', 0, { elevacao_m: -0.3, pe_direito_m: 3 }),
    piso('B', 'Pavimento 1', 'TIPO', 1, { elevacao_m: 2.7, pe_direito_m: 3 }),
  ];
  return estruturas(torres, pisos);
}

describe('pavimentosDoEmpreendimento', () => {
  it('uma torre: o pé-direito de cada pavimento vira a altura, e a cota sobe por eles; nome sem a torre', () => {
    const r = pavimentosDoEmpreendimento(
      estruturas([{ id: 'T', name: 'Torre única' }], [piso('T', 'Térreo', 'TERREO', 0, { pe_direito_m: 3.2 }), piso('T', 'Pavimento 1', 'TIPO', 1, { pe_direito_m: 2.9 })]),
    );
    expect(r.pavimentos.map((p) => [p.nome, p.elevationMm, p.defaultHeightMm])).toEqual([
      ['Térreo', 0, 3200],
      ['Pavimento 1', 3200, 2900],
    ]);
  });

  it('duas torres: o nome leva a torre, a cota é a digitada e a altura sai da distância até o de cima (o último repete)', () => {
    const r = pavimentosDoEmpreendimento(duasTorres());
    expect(r.pavimentos.map((p) => [p.nome, p.elevationMm, p.defaultHeightMm])).toEqual([
      ['Torre A · Estacionamento 1', -3300, 3000],
      ['Torre A · Pavimento Térreo', -300, 3000],
      ['Torre A · Pavimento 1', 2700, 3000],
      ['Torre A · Pavimento 2', 5700, 3000],
      ['Torre B · Estacionamento 1', -3300, 3000],
      ['Torre B · Pavimento Térreo', -300, 3000],
      ['Torre B · Pavimento 1', 2700, 3000],
    ]);
    expect(r.avisos.filter((a) => /presumid/i.test(a))).toEqual([]);
  });

  it('nada diz a altura (só o número de pavimentos da torre): 3,00 m, com aviso', () => {
    const r = pavimentosDoEmpreendimento(estruturas([{ id: 'T', name: 'Torre única', floors_count: 2 }], []));
    expect(r.pavimentos.map((p) => p.defaultHeightMm)).toEqual([3000, 3000]);
    expect(r.avisos.some((a) => /3,00 m/.test(a))).toBe(true);
  });
});

describe('planoDaImportacaoDePavimentos', () => {
  /** A planta já tem "Térreo" (2,80 m, com uma parede) e um "Rascunho" que o Empreendimento não tem. */
  function planta(): BlueprintModel {
    let m = applyCommand(emptyModel(), { type: 'AddLevel', name: 'Térreo', elevationMm: 0, defaultHeightMm: 2800 }).model;
    m = applyCommand(m, { type: 'AddLevel', name: 'Rascunho', elevationMm: 9000, defaultHeightMm: 2800 }).model;
    const rascunho = m.levels.find((l) => l.name === 'Rascunho')!.id;
    return applyCommand(m, { type: 'AddWall', levelId: rascunho, a: point(0, 0), b: point(3000, 0), thicknessMm: 150, heightMm: 2800 }).model;
  }
  const propostos = pavimentosDoEmpreendimento(
    estruturas([{ id: 'T', name: 'Torre única' }], [piso('T', 'Pavimento Térreo', 'TERREO', 0, { pe_direito_m: 3 }), piso('T', 'Pavimento 1', 'TIPO', 1, { pe_direito_m: 3 })]),
  ).pavimentos;
  const acoes = (r: ReturnType<typeof planoDaImportacaoDePavimentos>) => r.linhas.map((l) => [l.nome, l.acao]);

  it('Acertar e completar: o de mesmo nome (sem acento, sem "Pavimento") é acertado, o que falta é criado, nada é apagado', () => {
    const m = planta();
    const r = planoDaImportacaoDePavimentos(m, propostos, 'ACERTAR');
    expect(acoes(r)).toEqual([
      ['Térreo', 'ACERTAR'],
      ['Pavimento 1', 'CRIAR'],
      ['Rascunho', 'MANTER'],
    ]);
    expect(r.linhas[0].de).toEqual({ elevationMm: 0, defaultHeightMm: 2800 });
    expect(r.linhas[0].para).toEqual({ elevationMm: 0, defaultHeightMm: 3000 });
    const depois = applyBatch(m, r.comandos).model;
    expect(depois.levels.map((l) => [l.name, l.elevationMm, l.defaultHeightMm])).toEqual([
      ['Térreo', 0, 3000],
      ['Rascunho', 9000, 2800],
      ['Pavimento 1', 3000, 3000],
    ]);
  });

  it('Só criar os que faltam: o existente fica como está, mesmo diferente', () => {
    const m = planta();
    const r = planoDaImportacaoDePavimentos(m, propostos, 'COMPLETAR');
    expect(acoes(r)).toEqual([
      ['Térreo', 'MANTER'],
      ['Pavimento 1', 'CRIAR'],
      ['Rascunho', 'MANTER'],
    ]);
    expect(r.comandos.map((c) => c.type)).toEqual(['AddLevel']);
  });

  it('Substituir tudo: acerta, cria e remove o que o Empreendimento não tem — dizendo que ele tem desenho', () => {
    const m = planta();
    const r = planoDaImportacaoDePavimentos(m, propostos, 'SUBSTITUIR');
    expect(acoes(r)).toEqual([
      ['Térreo', 'ACERTAR'],
      ['Pavimento 1', 'CRIAR'],
      ['Rascunho', 'REMOVER'],
    ]);
    expect(r.linhas[2].temDesenho).toBe(true);
    const depois = applyBatch(m, r.comandos).model;
    expect(depois.levels.map((l) => l.name)).toEqual(['Térreo', 'Pavimento 1']);
    expect(depois.walls).toHaveLength(0);
  });

  it('Substituir numa planta cujo único pavimento não está no Empreendimento: cria antes de remover (o kernel não remove o último)', () => {
    const m = applyCommand(emptyModel(), { type: 'AddLevel', name: 'Planta', elevationMm: 0, defaultHeightMm: 2800 }).model;
    const r = planoDaImportacaoDePavimentos(m, propostos, 'SUBSTITUIR');
    expect(applyBatch(m, r.comandos).model.levels.map((l) => l.name)).toEqual(['Pavimento Térreo', 'Pavimento 1']);
  });

  it('já igual: tudo MANTER e nenhum comando', () => {
    const m = applyBatch(emptyModel(), propostos.map((p) => ({ type: 'AddLevel' as const, name: p.nome, elevationMm: p.elevationMm, defaultHeightMm: p.defaultHeightMm }))).model;
    const r = planoDaImportacaoDePavimentos(m, propostos, 'ACERTAR');
    expect(r.linhas.every((l) => l.acao === 'MANTER')).toBe(true);
    expect(r.comandos).toEqual([]);
  });
});

describe('planoDaImportacaoDePavimentos · vínculos com os andares das torres (14/12/2026)', () => {
  it('cada andar de cada torre aponta para o pavimento que o desenha: o criado nasce com o uid do vínculo, o casado usa o dele', () => {
    // A planta já tem "Torre A · Térreo" (casa com "Torre A · Pavimento Térreo"); o resto é criado.
    const m = applyCommand(emptyModel(), { type: 'AddLevel', name: 'Torre A · Térreo', elevationMm: -300, defaultHeightMm: 3000 }).model;
    const existente = m.levels[0];
    const r = planoDaImportacaoDePavimentos(m, pavimentosDoEmpreendimento(duasTorres()).pavimentos, 'ACERTAR');
    expect(r.vinculos).toHaveLength(7);
    expect(r.vinculos.find((v) => v.torreId === 'A' && v.andar === 0)!.levelUid).toBe(existente.uid);
    // Mesmo nome de andar nas duas torres: pavimentos diferentes.
    const pav1A = r.vinculos.find((v) => v.torreId === 'A' && v.andar === 1)!.levelUid;
    const pav1B = r.vinculos.find((v) => v.torreId === 'B' && v.andar === 1)!.levelUid;
    expect(pav1A).not.toBe(pav1B);
    // Aplicado, o pavimento criado tem exatamente o uid que o vínculo grava.
    const depois = applyBatch(m, r.comandos).model;
    for (const v of r.vinculos) expect(depois.levels.some((l) => l.uid === v.levelUid)).toBe(true);
    expect(depois.levels.find((l) => l.uid === pav1B)!.name).toBe('Torre B · Pavimento 1');
  });

  it('planta já igual ao Empreendimento: nenhum comando, mas os vínculos saem (a tela liga sem mexer no desenho)', () => {
    const propostos = pavimentosDoEmpreendimento(duasTorres()).pavimentos;
    const m = applyBatch(emptyModel(), propostos.map((p) => ({ type: 'AddLevel' as const, name: p.nome, elevationMm: p.elevationMm, defaultHeightMm: p.defaultHeightMm }))).model;
    const r = planoDaImportacaoDePavimentos(m, propostos, 'COMPLETAR');
    expect(r.comandos).toEqual([]);
    expect(r.vinculos.map((v) => m.levels.find((l) => l.uid === v.levelUid)!.name)).toEqual(propostos.map((p) => p.nome));
  });
});

/**
 * O MOTOR DO PRÉDIO AUTOMÁTICO (PA2 do plano docs/planos/2026-11-12-predio-automatico.md, 13/11/2026): do bloco ao
 * pavimento tipo com as cópias vivas, a planta das unidades e o tipo levando as instalações — numa prévia, num lote só.
 * O lote tem de dar o MESMO desenho dos dois botões de antes do painel do bloco ("Montar neste estudo" + "Gerar a planta
 * das unidades") mais a marca do tipo.
 */
import { describe, expect, it } from 'vitest';
import { applyBatch, applyCommand, contornoDaEscada, contornoDaVaga, emptyModel, medirEscada, ModelHistory, nivelDeChegada, pavimentosDoNucleo, pegadaEmPlanta, pointInPolygon, point, polygonArea, recorteComum, snapshotHash, type BlueprintModel, type Command, type Point } from '../utils/blueprintKernel';
import { avaliarRegrasDaEscada, REGRAS_SEMENTE } from '../utils/blueprintRegras';
import { garagemLancada, lancarGaragem } from '../utils/blueprintGaragemDaMassa';
import { entradaDoQuadro } from '../utils/blueprintEntradaDeEnergia';
import { fazerChave } from '../utils/blueprintGrafoDeRede';
import { HIPOTESES_PRESSAO_PADRAO, pressoesDaOrigem } from '../utils/blueprintPressaoDaRede';
import { diametroDeForchheimerMm } from '../utils/blueprintRecalque';
import { FICHA_DO_MATERIAL } from '../utils/blueprintHidraulicaPressao';
import { unidadeNoPavimento } from '../utils/blueprintUnidadesDoPredio';
import { dnDoTuboDeQueda } from '../utils/blueprintNbr8160';
import { capacidadeDoVerticalLMin, dnDoVertical } from '../utils/blueprintCondutoresPluviais';
import { analisarExtintores } from '../utils/blueprintExtintores';
import { analisarIluminacao } from '../utils/blueprintIluminacaoEmergencia';
import { percursoDeFuga } from '../utils/blueprintRotaDeFuga';
import { criteriosDoPercursoMG } from '../utils/blueprintIncendioSaidasMG';
import { HIPOTESES_INCENDIO_PADRAO, classificarEdificacao } from '../utils/blueprintIncendioClassificacao';
import { semOsComodosDasUnidades } from '../utils/blueprintPredioAutomatico';
import { modelosDoCatalogo } from '../utils/blueprintSelecaoClimatizacao';
import { SEMENTES_DE_TIPOS } from '../utils/blueprintCatalogoDeTipos';
import { HIPOTESES_CLIMATIZACAO_PADRAO } from '../utils/blueprintClimatizacao';
import { MATERIAIS_SEMENTE } from '../utils/blueprintMateriais';

/** O catálogo semente e o clima do marco da casa — o que o editor passa ao prédio (PA5b). */
const CLIMATIZACAO = {
  hip: { ...HIPOTESES_CLIMATIZACAO_PADRAO, clima: { cidade: null, tbsExternaC: 34, tbuExternaC: 25, altitudeM: 0 } },
  modelos: modelosDoCatalogo(SEMENTES_DE_TIPOS.map((s, i) => ({ id: `t${i}`, nome: s.nome, familia: s.propriedades.familia, active: true, propriedades: s.propriedades }))),
  carga: { materiais: MATERIAIS_SEMENTE.map((m, i) => ({ ...m, id: `m${i}`, organizationId: 'o', active: true, createdAt: '', updatedAt: '' })), cidadeDoContexto: null },
};
import { divisasDoLote, medirTerreno, RECUOS_ZERO } from '../utils/blueprintTerreno';
import { medirMassa, ZONA_DA_MASSA_VAZIA } from '../utils/blueprintMassa';
import { distribuirProduto, produtoSemente } from '../utils/blueprintProduto';
import { direcaoDaRua, ordinalDoTipo } from '../utils/blueprintPavimentoTipoDaMassa';
import { dividirPavimentoDoBloco, montarPavimentoTipoDoBloco } from '../utils/blueprintPavimentoOrtogonal';
import { plantasDasUnidades } from '../utils/blueprintPlantaDaUnidade';
import {
  assinaturaDoPedidoDoPredio,
  conferirPlanoDoPredio,
  motivoParaNaoGerarPredio,
  NOME_DA_COBERTURA,
  AREA_POR_RALO_DA_GARAGEM_M2,
  NOME_DA_ESCADA_DE_EMERGENCIA,
  ROTULO_DA_DRENAGEM,
  ROTULO_DO_RECALQUE_DA_DRENAGEM,
  NOME_DA_GARAGEM,
  NOME_DO_HALL_DO_SUBSOLO,
  RENOVACOES_POR_HORA_DA_GARAGEM,
  VAZAO_DO_EXAUSTOR_M3H,
  ORDEM_DAS_ETAPAS_DO_PREDIO,
  planejarPredioDoPedido,
  SALA_BOMBAS,
  SALA_COMUM,
  SALA_HALL,
  SALA_MEDICAO,
  SALA_MEDICAO_E_BOMBAS,
  type PedidoDoPredio,
} from '../utils/blueprintPredioAutomatico';

const MEDIO = produtoSemente('RESIDENCIAL_MEDIO');

/** Um prédio do marco: lote (largura × profundidade) com a rua ao sul e o bloco — só o bloco, nada montado. */
function pedidoDo(lote: [number, number], pontos: Point[], pavimentos: number, uso: 'RESIDENCIAL' | 'GARAGEM' = 'RESIDENCIAL', subsolos = 0): PedidoDoPredio {
  const [w, d] = lote;
  let m = applyBatch(emptyModel(), [{ type: 'AddLevel', name: 'Térreo', elevationMm: 0, defaultHeightMm: 3000 }]).model;
  const t = m.levels[0].id;
  const div = (ax: number, ay: number, bx: number, by: number, papel: 'FRENTE' | 'FUNDOS' | 'LATERAL_DIREITA' | 'LATERAL_ESQUERDA'): Command => ({ type: 'AddBoundary', levelId: t, a: point(ax, ay), b: point(bx, by), kind: 'TERRENO', papel });
  m = applyBatch(m, [
    div(0, 0, w, 0, 'FRENTE'), div(w, 0, w, d, 'LATERAL_DIREITA'), div(w, d, 0, d, 'FUNDOS'), div(0, d, 0, 0, 'LATERAL_ESQUERDA'),
    { type: 'AddBloco', levelId: t, nome: 'Torre', pontos, pavimentos, ...(uso === 'GARAGEM' ? { uso } : {}) },
    // PA8a: o subsolo como o gerador de massa o põe — o bloco de garagem no retângulo do lote, abaixo do solo.
    ...(subsolos ? [{ type: 'AddBloco', levelId: t, nome: 'Subsolo', pontos: [point(0, 0), point(w, 0), point(w, d), point(0, d)], pavimentos: subsolos, cotaBaseMm: -3000 * subsolos, uso: 'GARAGEM' } as Command] : []),
  ]).model;
  const massa = medirMassa(m, { terreno: medirTerreno(divisasDoLote(m.boundaries)), limites: m.boundaries, recuosBase: RECUOS_ZERO, zona: ZONA_DA_MASSA_VAZIA });
  const doBloco = distribuirProduto(m, massa, MEDIO).blocos.find((x) => x.blocoId === m.blocos![0].id) ?? null;
  return { original: m, entrada: { blocoId: m.blocos![0].id, produto: MEDIO, doBloco, rotacaoNorteDeg: null }, hip: {} };
}
/** O R4 do marco (lote 30 × 40, bloco 20 × 12, 4 pavimentos: 2 unidades por andar, sem elevador). */
const pedidoDoR4 = (uso: 'RESIDENCIAL' | 'GARAGEM' = 'RESIDENCIAL') => pedidoDo([30000, 40000], [point(5000, 15000), point(25000, 15000), point(25000, 27000), point(5000, 27000)], 4, uso);
/** O R8 do marco (lote 40 × 60, bloco 30 × 16, 8 pavimentos: 5 unidades por andar, um elevador). */
const pedidoDoR8 = () => pedidoDo([40000, 60000], [point(5000, 20000), point(35000, 20000), point(35000, 36000), point(5000, 36000)], 8);
/** O caminho da PA2 (sem térreo nem cobertura) — o que o teste de equivalência compara com os botões de antes. */
const SO_O_TIPO = { terreo: false, cobertura: false, estrutura: false, eletrica: false, agua: false, esgoto: false, incendio: false };

/** O caminho de antes: "Montar neste estudo" e depois "Gerar a planta das unidades", dois lotes. */
function peloPainelDoBloco(p: PedidoDoPredio): BlueprintModel {
  const m = p.original;
  const b = m.blocos![0];
  const pb = p.entrada.doBloco!;
  const ord = ordinalDoTipo(m, b);
  const piso = pb.pisos.find((x) => x.ordinal === ord)!;
  const r = dividirPavimentoDoBloco({ bloco: b, produto: MEDIO, porTipologia: piso.porTipologia, nucleoM2: pb.nucleo.m2, elevadores: pb.nucleo.elevadores, ordinalDoTipo: ord, rotacaoNorteDeg: null, direcaoDaRua: direcaoDaRua(m) });
  if (!r.ok) throw new Error(r.motivo);
  const mont = montarPavimentoTipoDoBloco(m, b, r.divisao);
  const pl = plantasDasUnidades(mont.model, b, MEDIO);
  return applyCommand(pl.model, { type: 'SetLevelProps', levelId: mont.tipoLevelId, copiaInstalacoes: true }).model;
}

// PA4: o R8 com a estrutura leva uns 3 s por plano — e o teste da trava gera, reaplica e confere o hash. PA8b: o R8 completo
// reaplicado leva ~16 s aqui e passou dos 60 s na CI (máquina 3–4× mais lenta) — 180 s.
describe('prédio automático — o motor (PA2)', { timeout: 180_000 }, () => {
  it('as etapas rodam na ordem e o lote dá o mesmo prédio dos dois botões do painel do bloco, com o tipo levando as instalações', () => {
    const p = { ...pedidoDoR4(), hip: SO_O_TIPO };
    const avisos: string[] = [];
    const plano = planejarPredioDoPedido(p, { aoConcluirEtapa: (e, i, total) => avisos.push(`${i}/${total} ${e.id}`) });
    expect(plano.etapas.map((e) => e.id)).toEqual(ORDEM_DAS_ETAPAS_DO_PREDIO);
    expect(avisos).toEqual(ORDEM_DAS_ETAPAS_DO_PREDIO.map((id, i) => `${i + 1}/${ORDEM_DAS_ETAPAS_DO_PREDIO.length} ${id}`));
    expect(plano.etapas.map((e) => `${e.id}:${e.situacao}`)).toEqual(['PAVIMENTO_TIPO:LANCOU', 'TERREO:NAO_EXIGIDA', 'ESTRUTURA:NAO_EXIGIDA', 'SUBSOLOS:NAO_EXIGIDA', 'FUNDACOES:NAO_EXIGIDA', 'PLANTAS:LANCOU', 'COBERTURA:NAO_EXIGIDA', 'PROTECOES_DAS_ESCADAS:NADA_A_FAZER', 'RESERVATORIOS:NAO_EXIGIDA', 'ELETRICA:NAO_EXIGIDA', 'CLIMATIZACAO:NAO_EXIGIDA', 'LOUCAS:NAO_EXIGIDA', 'AGUA_FRIA:NAO_EXIGIDA', 'ESGOTO:NAO_EXIGIDA', 'PLUVIAL:NAO_EXIGIDA', 'ELETRODUTOS:NAO_EXIGIDA', 'DRENAGEM_DA_GARAGEM:NAO_EXIGIDA', 'EQUIPAMENTOS_DE_INCENDIO:NAO_EXIGIDA', 'HIDRANTES:NAO_EXIGIDA', 'INSTALACOES_NO_TIPO:LANCOU', 'PRESSAO_DA_AGUA:NAO_EXIGIDA', 'INCENDIO:NAO_EXIGIDA', 'CONFERENCIA:CALCULOU']);
    expect(snapshotHash(plano.resultado)).toBe(snapshotHash(peloPainelDoBloco(p)));
    const tipo = plano.resultado.levels.find((l) => l.id === plano.tipoLevelId)!;
    expect(tipo.copiaInstalacoes).toBe(true);
    // Um lote: reaplicado no original, os mesmos ids e o mesmo modelo.
    const r = applyBatch(p.original, plano.comandos);
    expect(r.diff.created).toEqual(plano.criados);
    expect(conferirPlanoDoPredio(p.original, plano, p.entrada)).toEqual({ ok: true });
  });

  it('o resumo conta o prédio inteiro: unidades por andar × pavimentos com unidade (o tipo e as cópias)', () => {
    const plano = planejarPredioDoPedido(pedidoDoR4());
    const { resumo } = plano;
    const copias = plano.resultado.levels.filter((l) => l.tipoDeId === plano.tipoLevelId).length;
    expect(resumo.copias).toBe(copias);
    expect(resumo.pavimentos).toBe(copias + 1);
    expect(resumo.unidadesPorAndar).toBeGreaterThan(0);
    expect(resumo.unidades).toBe(resumo.unidadesPorAndar * resumo.pavimentos);
    expect(resumo.plantas!.unidades).toBe(resumo.unidadesPorAndar);
    expect(resumo.plantas!.comodos).toBeGreaterThan(resumo.unidadesPorAndar);
  });

  it('sem plantas nas hipóteses, as unidades saem só com o perímetro (o "Montar neste estudo" de antes)', () => {
    const p = { ...pedidoDoR4(), hip: { ...SO_O_TIPO, plantas: false } };
    const plano = planejarPredioDoPedido(p);
    expect(plano.etapas.find((e) => e.id === 'PLANTAS')!.situacao).toBe('NAO_EXIGIDA');
    expect(plano.resumo.plantas).toBeNull();
    const comPlantas = planejarPredioDoPedido({ ...pedidoDoR4(), hip: SO_O_TIPO });
    expect(plano.resultado.walls.length).toBeLessThan(comPlantas.resultado.walls.length);
  });

  it('é determinístico: o mesmo pedido dá o mesmo plano', () => {
    const a = planejarPredioDoPedido(pedidoDoR4());
    const b = planejarPredioDoPedido(pedidoDoR4());
    expect(snapshotHash(a.resultado)).toBe(snapshotHash(b.resultado));
    expect(a.criados).toEqual(b.criados);
  });

  it('a trava recusa o lote quando o desenho mudou depois da prévia, e quando o tipo já foi montado', () => {
    const p = pedidoDoR4();
    const plano = planejarPredioDoPedido(p);
    const mexido = applyCommand(p.original, { type: 'AddWall', levelId: p.original.levels[0].id, a: point(1000, 1000), b: point(3000, 1000), thicknessMm: 140, heightMm: 2800 }).model;
    const r = conferirPlanoDoPredio(mexido, plano, p.entrada);
    expect(r.ok).toBe(false);
    expect(!r.ok && r.motivo).toMatch(/mudou desde a prévia/);
    const depois = conferirPlanoDoPredio(plano.resultado, plano, p.entrada);
    expect(!depois.ok && depois.motivo).toMatch(/já montado/);
  });

  it('não gera sem unidade: garagem, sem produto, bloco que sumiu', () => {
    const g = pedidoDoR4('GARAGEM');
    expect(motivoParaNaoGerarPredio(g.original, g.entrada)).toMatch(/sem unidade/);
    const p = pedidoDoR4();
    expect(motivoParaNaoGerarPredio(p.original, { ...p.entrada, doBloco: null })).toMatch(/Defina o produto/);
    expect(motivoParaNaoGerarPredio(p.original, { ...p.entrada, blocoId: 'blc_9999' })).toMatch(/não está mais/);
    expect(() => planejarPredioDoPedido({ ...p, entrada: { ...p.entrada, doBloco: null } })).toThrow(/Defina o produto/);
  });

  it('a assinatura muda com as hipóteses e o produto, não com o desenho', () => {
    const p = pedidoDoR4();
    const a = assinaturaDoPedidoDoPredio(p);
    expect(assinaturaDoPedidoDoPredio({ ...p, original: emptyModel() })).toBe(a);
    expect(assinaturaDoPedidoDoPredio({ ...p, hip: { plantas: false } })).not.toBe(a);
    expect(assinaturaDoPedidoDoPredio({ ...p, hip: { alturaDaPlatibandaMm: 1200 } })).not.toBe(a);
    expect(assinaturaDoPedidoDoPredio({ ...p, entrada: { ...p.entrada, rotacaoNorteDeg: 15 } })).not.toBe(a);
  });

  // ── PA3 (14/11/2026): o térreo, a cobertura e os reservatórios ─────────────────────────────────────────────────────

  it('o térreo: pavimento próprio na cota do bloco, as fatias viram salas do condomínio e a porta de entrada olha para a rua', () => {
    const plano = planejarPredioDoPedido(pedidoDoR8());
    const r = plano.resultado;
    const terreo = r.levels.find((l) => l.name === 'Torre · 1º pav (térreo)')!;
    expect(terreo.elevationMm).toBe(0);
    expect(terreo.tipoDeId).toBeUndefined();
    expect(plano.resumo.terreo!.salas).toEqual([SALA_HALL, SALA_MEDICAO, SALA_BOMBAS, SALA_COMUM, SALA_COMUM]);
    const nomes = r.labels.filter((l) => l.levelId === terreo.id).map((l) => l.name);
    expect(nomes).toEqual(expect.arrayContaining([SALA_HALL, SALA_MEDICAO, SALA_BOMBAS, 'Circulação']));
    // Nenhuma unidade no térreo, nem o interior delas: só o esqueleto da montagem.
    const daUnidade = new Set((r.unidades ?? []).flatMap((u) => u.etiquetaUids));
    expect(r.labels.filter((l) => l.levelId === terreo.id && daUnidade.has(l.uid))).toHaveLength(0);
    expect(r.walls.filter((w) => w.levelId === terreo.id).length).toBeLessThan(r.walls.filter((w) => w.levelId === plano.tipoLevelId).length);
    // A porta de entrada: na fachada do hall voltada para a rua (ao sul, y menor que o do hall).
    expect(plano.resumo.terreo!.acesso).toBe(true);
    const rotuloDoHall = r.labels.find((l) => l.levelId === terreo.id && l.name === SALA_HALL)!;
    const hall = r.spaces.find((s) => s.levelId === terreo.id && pointInPolygon(s.ring, rotuloDoHall.at))!;
    const yHall = hall.ring.reduce((s, p) => s + p.y, 0) / hall.ring.length;
    const entrada = r.openings.find((o) => o.widthMm === 1200 && r.walls.find((w) => w.id === o.wallId)?.levelId === terreo.id)!;
    const parede = r.walls.find((w) => w.id === entrada.wallId)!;
    expect((parede.a.y + parede.b.y) / 2).toBeLessThan(yHall);
  });

  it('o núcleo passa a partir do térreo: um elevador até o último andar com unidades (casa de máquinas sobre a cobertura) e o shaft até a cobertura', () => {
    const plano = planejarPredioDoPedido(pedidoDoR8());
    const r = plano.resultado;
    const terreo = r.levels.find((l) => l.name === 'Torre · 1º pav (térreo)')!;
    const cobertura = r.levels.find((l) => l.name === 'Torre · cobertura')!;
    // Nenhum núcleo no tipo nem nas cópias: um por peça, desde o térreo.
    expect(r.nucleos.every((n) => n.levelId === terreo.id)).toBe(true);
    const elevador = r.nucleos.find((n) => n.tipo === 'ELEVADOR')!;
    const shaft = r.nucleos.find((n) => n.tipo === 'SHAFT')!;
    expect(pavimentosDoNucleo(r, elevador).at(-1)!.elevationMm).toBe(cobertura.elevationMm - 3000);
    expect(elevador.pocoMm).toBeGreaterThan(0);
    expect(pavimentosDoNucleo(r, shaft).at(-1)!.id).toBe(cobertura.id);
    // A escada ganha o lance do térreo.
    expect(r.stairs.filter((e) => e.levelId === terreo.id)).toHaveLength(1);
  });

  it('a cobertura: sobre o último andar, com a laje, a platibanda na linha da fachada e a área técnica nomeada', () => {
    // Sem a estrutura, a cobertura lança a laje dela (com a estrutura, a laje é a do teto do último andar — PA4).
    const plano = planejarPredioDoPedido({ ...pedidoDoR4(), hip: { estrutura: false } });
    const r = plano.resultado;
    const cobertura = r.levels.find((l) => l.name === 'Torre · cobertura')!;
    expect(cobertura.elevationMm).toBe(12000);
    expect(plano.resumo.cobertura).toEqual({ cotaM: 12 });
    expect(r.structures.filter((x) => x.levelId === cobertura.id && x.kind === 'LAJE')).toHaveLength(1);
    const platibanda = r.walls.filter((w) => w.levelId === cobertura.id);
    expect(platibanda.length).toBeGreaterThanOrEqual(4);
    expect(platibanda.every((w) => w.heightMm === 1100)).toBe(true);
    expect(r.labels.filter((l) => l.levelId === cobertura.id).map((l) => l.name)).toEqual([NOME_DA_COBERTURA]);
    expect(plano.resumo.pavimentosLancados).toBe(plano.resumo.pavimentos + 2);
  });

  it('os reservatórios: o volume pela população de todos os andares, 60 % no inferior (casa de bombas) e o resto no superior (cobertura)', () => {
    const plano = planejarPredioDoPedido(pedidoDoR4());
    const r = plano.resultado;
    const res = plano.resumo.reservacao!;
    expect(res.pessoas).toBeGreaterThan(0);
    expect(res.totalL).toBe(res.pessoas * 200);
    expect(res.inferiorL).toBe(Math.round(res.totalL * 0.6));
    expect(res.inferiorL! + res.superiorL!).toBe(res.totalL);
    const caixas = r.terminais.filter((t) => t.tipoHidraulico === 'RESERVATORIO');
    const nivel = (id: string) => r.levels.find((l) => l.id === id)!.name;
    // PA6: o superior leva também a reserva técnica de incêndio (por gravidade).
    const rti = plano.resumo.agua!.rtiL ?? 0;
    expect(caixas.map((t) => `${t.papelReservatorio}@${nivel(t.levelId)}:${t.volumeL}/${t.volumeRtiL ?? 0}`).sort()).toEqual([`INFERIOR@Torre · 1º pav (térreo):${res.inferiorL}/0`, `SUPERIOR@Torre · cobertura:${res.superiorL! + rti}/${rti}`]);
    // Com 2 fatias, medição e bombas dividem a segunda sala — e o inferior vai nela.
    expect(plano.resumo.terreo!.salas).toEqual([SALA_HALL, SALA_MEDICAO_E_BOMBAS]);
  });

  it('desligados nas hipóteses: sem térreo o núcleo fica no tipo (o elevador para no último andar se há cobertura); sem os dois, nenhum reservatório', () => {
    const semTerreo = planejarPredioDoPedido({ ...pedidoDoR8(), hip: { terreo: false } });
    const r = semTerreo.resultado;
    expect(semTerreo.etapas.find((e) => e.id === 'TERREO')!.situacao).toBe('NAO_EXIGIDA');
    expect(r.levels.some((l) => l.name.endsWith('(térreo)'))).toBe(false);
    const elevador = r.nucleos.find((n) => n.tipo === 'ELEVADOR' && n.levelId === semTerreo.tipoLevelId)!;
    const cobertura = r.levels.find((l) => l.name === 'Torre · cobertura')!;
    expect(pavimentosDoNucleo(r, elevador).at(-1)!.elevationMm).toBe(cobertura.elevationMm - 3000);
    // Sem térreo, o superior leva o volume inteiro.
    expect(semTerreo.resumo.reservacao!.inferiorL).toBeNull();
    expect(semTerreo.resumo.reservacao!.superiorL).toBe(semTerreo.resumo.reservacao!.totalL);
    const nada = planejarPredioDoPedido({ ...pedidoDoR4(), hip: SO_O_TIPO });
    expect(nada.etapas.find((e) => e.id === 'RESERVATORIOS')!.situacao).toBe('NAO_EXIGIDA');
    expect(nada.resultado.terminais.filter((t) => t.tipoHidraulico === 'RESERVATORIO')).toHaveLength(0);
  });

  it('com térreo e cobertura o lote continua um só: reaplicado, os mesmos ids e o mesmo modelo', () => {
    const p = pedidoDoR8();
    const plano = planejarPredioDoPedido(p);
    expect(applyBatch(p.original, plano.comandos).diff.created).toEqual(plano.criados);
    expect(conferirPlanoDoPredio(p.original, plano, p.entrada)).toEqual({ ok: true });
  });

  // ── PA4 (14/11/2026): a estrutura e as fundações ─────────────────────────────────────────────────────────────────

  it('a estrutura: pilares, vigas e lajes no tipo, iguais em cada cópia, e a MESMA malha no térreo (pilares em prumada)', () => {
    const plano = planejarPredioDoPedido(pedidoDoR8());
    const r = plano.resultado;
    const e = plano.resumo.estrutura!;
    expect(e.pilares).toBeGreaterThan(0);
    expect(e.vigas).toBeGreaterThan(0);
    expect(e.lajes).toBeGreaterThan(0);
    const conta = (levelId: string, kind: string) => r.structures.filter((s) => s.levelId === levelId && s.kind === kind).length;
    const andares = [plano.tipoLevelId, ...r.levels.filter((l) => l.tipoDeId === plano.tipoLevelId).map((l) => l.id)];
    for (const id of andares) expect([conta(id, 'PILAR'), conta(id, 'VIGA'), conta(id, 'LAJE')]).toEqual([e.pilares, e.vigas, e.lajes]);
    const terreo = r.levels.find((l) => l.name === 'Torre · 1º pav (térreo)')!;
    const chave = (s: { pontos: Point[] }) => s.pontos.map((q) => `${q.x},${q.y}`).join(';');
    const doTipo = new Set(r.structures.filter((s) => s.levelId === plano.tipoLevelId && s.kind === 'PILAR').map(chave));
    const doTerreo = r.structures.filter((s) => s.levelId === terreo.id && s.kind === 'PILAR').map(chave);
    expect(doTerreo).toHaveLength(e.pilares);
    expect(doTerreo.every((k) => doTipo.has(k))).toBe(true);
    // A laje do último andar é a da cobertura: nenhuma outra no pavimento da cobertura.
    const cobertura = r.levels.find((l) => l.name === 'Torre · cobertura')!;
    expect(conta(cobertura.id, 'LAJE')).toBe(0);
    expect(r.eixos.length).toBe(e.eixos);
  });

  it('a estrutura roda antes das plantas e não as muda: os mesmos cômodos com e sem ela', () => {
    const com = planejarPredioDoPedido(pedidoDoR4());
    const sem = planejarPredioDoPedido({ ...pedidoDoR4(), hip: { estrutura: false } });
    expect(com.resumo.plantas).toEqual(sem.resumo.plantas);
  });

  it('as fundações: um bloco sob cada pilar do térreo, e a pendência de que o prédio exige cálculo', () => {
    const plano = planejarPredioDoPedido(pedidoDoR4());
    const r = plano.resultado;
    const terreo = r.levels.find((l) => l.name === 'Torre · 1º pav (térreo)')!;
    expect(plano.resumo.estrutura!.blocos).toBe(plano.resumo.estrutura!.pilares);
    expect(r.structures.filter((s) => s.levelId === terreo.id && s.kind === 'BLOCO_COROAMENTO')).toHaveLength(plano.resumo.estrutura!.pilares);
    expect(plano.pendencias.some((x) => x.grupo === 'VERIFICACAO' && /exige cálculo com a sondagem \(NBR 6122\)/.test(x.texto))).toBe(true);
    // Sem o térreo, o pavimento que assenta no chão fica para o projetista — e a fundação com ele.
    const semTerreo = planejarPredioDoPedido({ ...pedidoDoR4(), hip: { terreo: false } });
    expect(semTerreo.etapas.find((x) => x.id === 'FUNDACOES')!.situacao).toBe('NAO_EXIGIDA');
    expect(semTerreo.resultado.structures.some((s) => s.kind === 'BLOCO_COROAMENTO')).toBe(false);
  });

  it('desligada nas hipóteses: nenhuma peça de estrutura nem fundação', () => {
    const plano = planejarPredioDoPedido({ ...pedidoDoR4(), hip: { estrutura: false } });
    expect(plano.etapas.find((x) => x.id === 'ESTRUTURA')!.situacao).toBe('NAO_EXIGIDA');
    expect(plano.resumo.estrutura).toBeNull();
    expect(plano.resultado.structures.filter((s) => s.kind !== 'LAJE')).toHaveLength(0);
  });

  // ── PA5a (14/11/2026): a elétrica coletiva ───────────────────────────────────────────────────────────────────────

  it('a elétrica: um QD por unidade em cada andar (filho do QGBT do térreo), um medidor por unidade de cada andar — as unidades medidas são as atendidas', () => {
    const plano = planejarPredioDoPedido(pedidoDoR8());
    const r = plano.resultado;
    const e = plano.resumo.eletrica!;
    const andares = [plano.tipoLevelId, ...r.levels.filter((l) => l.tipoDeId === plano.tipoLevelId).map((l) => l.id)];
    const qgbt = r.quadros.find((q) => q.tipo === 'QGBT')!;
    expect(r.levels.find((l) => l.id === qgbt.levelId)!.name).toBe('Torre · 1º pav (térreo)');
    const qs = r.quadros.find((q) => q.nome === 'QS — serviço')!;
    for (const L of andares) {
      const qds = r.quadros.filter((q) => q.levelId === L && q.unidadeId);
      expect(qds).toHaveLength(plano.resumo.unidadesPorAndar);
      expect(qds.every((q) => q.quadroPaiId === qgbt.id)).toBe(true);
      // E o quadro de serviço DO ANDAR (circulações), filho do QS — cada andar com os seus circuitos.
      expect(r.quadros.filter((q) => q.levelId === L && !q.unidadeId && q.quadroPaiId === qs.id)).toHaveLength(1);
    }
    expect(e.unidadesAtendidas).toBe(plano.resumo.unidades);
    expect(e.unidadesMedidas).toBe(plano.resumo.unidades);
    // Um por unidade de cada andar e o do condomínio.
    expect(e.medidores).toBe(plano.resumo.unidades + 1);
    const entrada = entradaDoQuadro(r, qgbt.id)!;
    expect([...entrada.unidadesMedidas].sort()).toEqual([...entrada.unidadesAtendidas].sort());
    // A NBR 5410 sem falta NA INSTALAÇÃO; a da ENTRADA (o padrão de entrada é hipótese, sem fonte normativa) fica: 35
    // unidades passam do padrão de baixa tensão — vira a pendência da média tensão (não é defeito do desenho).
    expect(entrada.categoria).toBeNull();
    expect(plano.pendencias.some((x) => x.grupo === 'NAO_DECIDIDO' && /MÉDIA tensão/.test(x.texto))).toBe(true);
    expect(plano.pendencias.filter((x) => x.grupo === 'VERIFICACAO' && /^Elétrica \((?!ENTRADA)/.test(x.texto))).toEqual([]);
  });

  it('no R4 (6 unidades) a elétrica sai sem falta da NBR 5410 na instalação, e numa categoria do padrão de baixa tensão', () => {
    const plano = planejarPredioDoPedido(pedidoDoR4());
    expect(plano.resumo.eletrica!.categoria).not.toBeNull();
    expect(plano.pendencias.filter((x) => x.grupo === 'VERIFICACAO' && /^Elétrica \((?!ENTRADA)/.test(x.texto))).toEqual([]);
  });

  it('os circuitos de cada QD só levam pontos da unidade dele (dentro da fatia dela na divisão do pavimento)', () => {
    const p = pedidoDoR8();
    const plano = planejarPredioDoPedido(p);
    const r = plano.resultado;
    const b = p.original.blocos![0];
    const pb = p.entrada.doBloco!;
    const ord = ordinalDoTipo(p.original, b);
    const piso = pb.pisos.find((x) => x.ordinal === ord)!;
    const d = dividirPavimentoDoBloco({ bloco: b, produto: MEDIO, porTipologia: piso.porTipologia, nucleoM2: pb.nucleo.m2, elevadores: pb.nucleo.elevadores, ordinalDoTipo: ord, rotacaoNorteDeg: null, direcaoDaRua: direcaoDaRua(p.original) });
    if (!d.ok) throw new Error(d.motivo);
    let conferidos = 0;
    for (const u of d.divisao.unidades) {
      const q = r.quadros.find((x) => x.levelId === plano.tipoLevelId && x.nome === `QD ${u.numero}`)!;
      const circuitos = new Set(r.circuitos.filter((c) => c.quadroId === q.id).map((c) => c.id));
      const pontos = r.terminais.filter((t) => t.levelId === plano.tipoLevelId && t.circuitoId && circuitos.has(t.circuitoId));
      expect(pontos.length).toBeGreaterThan(0);
      expect(pontos.filter((t) => !pointInPolygon(u.anel as Point[], t.at)).map((t) => t.id)).toEqual([]);
      conferidos += pontos.length;
    }
    expect(conferidos).toBeGreaterThan(50);
  });

  it('pular a re-derivação das cópias quando o comando não toca o tipo não muda nada: uma sincronização forçada no fim deixa o mesmo modelo', () => {
    const plano = planejarPredioDoPedido(pedidoDoR4());
    const tipo = plano.resultado.levels.find((l) => l.id === plano.tipoLevelId)!;
    const forcado = applyCommand(plano.resultado, { type: 'SetLevelProps', levelId: tipo.id, name: tipo.name }).model;
    expect(snapshotHash(forcado)).toBe(snapshotHash(plano.resultado));
    expect(plano.hashDoResultado).toBe(snapshotHash(plano.resultado));
  });

  it('o lançamento sem reaplicar: o histórico empilha o resultado previsto só sobre a base de onde ele saiu', () => {
    const p = pedidoDoR4();
    const plano = planejarPredioDoPedido(p);
    const h = new ModelHistory(p.original);
    const r = h.applyPrecomputed(plano.hashDoOriginal, { model: plano.resultado, diff: { created: plano.criados, updated: [], deleted: [], ancestry: {} }, hash: plano.hashDoResultado });
    expect(r.diff.created).toEqual(plano.criados);
    expect(snapshotHash(h.current)).toBe(plano.hashDoResultado);
    h.undo();
    expect(snapshotHash(h.current)).toBe(plano.hashDoOriginal);
    const mexido = new ModelHistory(applyCommand(p.original, { type: 'AddWall', levelId: p.original.levels[0].id, a: point(1000, 1000), b: point(3000, 1000), thicknessMm: 140, heightMm: 2800 }).model);
    expect(() => mexido.applyPrecomputed(plano.hashDoOriginal, { model: plano.resultado, diff: { created: plano.criados, updated: [], deleted: [], ancestry: {} }, hash: plano.hashDoResultado })).toThrow(/mudou desde a prévia/);
  });

  // ── PA5b (14/11/2026): a climatização no QD da unidade, os eletrodutos e a prumada ─────────────────────────────────

  it('a climatização: splits no tipo, cada ponto de ar no QD da unidade dele; cada andar copiado repete; nenhuma pendência falsa nas cópias', () => {
    const p = pedidoDoR8();
    const plano = planejarPredioDoPedido({ ...p, entrada: { ...p.entrada, climatizacao: CLIMATIZACAO } });
    const r = plano.resultado;
    const splits = plano.resumo.eletrica!.splits!;
    expect(splits).toBeGreaterThan(0);
    const b = p.original.blocos![0];
    const pb = p.entrada.doBloco!;
    const ord = ordinalDoTipo(p.original, b);
    const piso = pb.pisos.find((x) => x.ordinal === ord)!;
    const d = dividirPavimentoDoBloco({ bloco: b, produto: MEDIO, porTipologia: piso.porTipologia, nucleoM2: pb.nucleo.m2, elevadores: pb.nucleo.elevadores, ordinalDoTipo: ord, rotacaoNorteDeg: null, direcaoDaRua: direcaoDaRua(p.original) });
    if (!d.ok) throw new Error(d.motivo);
    const ar = r.terminais.filter((t) => t.levelId === plano.tipoLevelId && t.tipoEletrico === 'AR_CONDICIONADO');
    expect(ar).toHaveLength(splits);
    for (const t of ar) {
      const q = r.quadros.find((x) => x.id === r.circuitos.find((c) => c.id === t.circuitoId)?.quadroId)!;
      const u = d.divisao.unidades.find((x) => pointInPolygon(x.anel as Point[], t.at));
      if (u) expect(q.nome).toBe(`QD ${u.numero}`);
      else expect(q.nome).toMatch(/^QD \d+$/);
    }
    for (const c of r.levels.filter((l) => l.tipoDeId === plano.tipoLevelId)) expect(r.terminais.filter((t) => t.levelId === c.id && t.tipoEletrico === 'AR_CONDICIONADO')).toHaveLength(splits);
    expect(plano.pendencias.filter((x) => /Climatização/.test(x.texto) && /sem equipamento|Exaustão mecânica/.test(x.texto))).toEqual([]);
  });

  it('os eletrodutos dos QDs no tipo (as cópias repetem) e a prumada vertical no shaft do térreo ao último andar', () => {
    const plano = planejarPredioDoPedido(pedidoDoR4());
    const r = plano.resultado;
    const e = plano.resumo.eletrica!;
    expect(e.eletrodutos).toBeGreaterThan(0);
    const copias = r.levels.filter((l) => l.tipoDeId === plano.tipoLevelId);
    const eletrodutosDo = (L: string) => r.trechos.filter((t) => t.levelId === L && t.disciplina === 'ELETRICA' && !/^Prumada/.test(t.rotulo ?? '')).length;
    for (const c of copias) expect(eletrodutosDo(c.id)).toBe(eletrodutosDo(plano.tipoLevelId));
    const prumada = r.trechos.filter((t) => t.rotulo === 'Prumada elétrica — alimentadores dos QDs');
    const terreo = r.levels.find((l) => l.name === 'Torre · 1º pav (térreo)')!;
    expect(prumada.map((t) => t.levelId).sort()).toEqual([terreo.id, plano.tipoLevelId, ...copias.map((c) => c.id)].sort());
    expect(prumada.every((t) => t.a.x === t.b.x && t.a.y === t.b.y && t.cotaAMm === 0 && t.cotaBMm === 3000)).toBe(true);
    expect(new Set(prumada.map((t) => `${t.a.x},${t.a.y}`)).size).toBe(1);
  });

  it('as condensadoras não se empilham (o técnico mais perto, 0,9 m entre elas) — e o prédio sai igual gerado duas vezes', () => {
    const p = pedidoDoR4();
    const pedido = { ...p, entrada: { ...p.entrada, climatizacao: CLIMATIZACAO } };
    const a = planejarPredioDoPedido(pedido);
    const conds = a.resultado.terminais.filter((t) => t.levelId === a.tipoLevelId && t.tipoHidraulico === 'CONDENSADORA_SPLIT');
    expect(conds.length).toBeGreaterThan(0);
    for (const [i, c] of conds.entries()) for (const o of conds.slice(i + 1)) expect(Math.hypot(c.at.x - o.at.x, c.at.y - o.at.y)).toBeGreaterThanOrEqual(900);
    // Peças idênticas no mesmo lugar deixavam o canônico desempatar pelo uid (aleatório): o hash mudava a cada geração.
    expect(snapshotHash(planejarPredioDoPedido(pedido).resultado)).toBe(snapshotHash(a.resultado));
  });

  it('sem o catálogo de evaporadoras, a climatização não roda e a pendência diz o que falta', () => {
    const plano = planejarPredioDoPedido(pedidoDoR4());
    expect(plano.etapas.find((x) => x.id === 'CLIMATIZACAO')!.situacao).toBe('NAO_RODOU');
    expect(plano.resumo.eletrica!.splits).toBe(0);
    expect(plano.pendencias.some((x) => x.grupo === 'PREMISSA' && /catálogo de evaporadoras/.test(x.texto))).toBe(true);
  });
});

// PA6: o R8 com a água fria leva uns 13 s — um plano só para o bloco inteiro.
describe('prédio automático — a água fria e o esgoto (PA6, PA7a)', { timeout: 120_000 }, () => {
  let cache: ReturnType<typeof planejarPredioDoPedido> | null = null;
  const r8 = () => (cache ??= planejarPredioDoPedido(pedidoDoR8()));

  it('um hidrômetro por unidade no tipo, cada um com a sua unidade; as cópias repetem — e cada unidade do prédio tem o seu', () => {
    const plano = r8();
    const m = plano.resultado;
    const agua = plano.resumo.agua!;
    expect(plano.etapas.filter((e) => ['LOUCAS', 'AGUA_FRIA', 'INSTALACOES_NO_TIPO', 'PRESSAO_DA_AGUA'].includes(e.id)).map((e) => `${e.id}:${e.situacao}`)).toEqual(['LOUCAS:LANCOU', 'AGUA_FRIA:LANCOU', 'INSTALACOES_NO_TIPO:LANCOU', 'PRESSAO_DA_AGUA:LANCOU']);
    expect(agua.hidrometros).toBe(plano.resumo.unidadesPorAndar);
    expect(agua.unidadesMedidas).toBe(plano.resumo.unidades);
    const hidrometros = m.terminais.filter((t) => t.tipoHidraulico === 'HIDROMETRO' && t.unidadeId);
    const doTipo = hidrometros.filter((t) => t.levelId === plano.tipoLevelId);
    expect(new Set(doTipo.map((t) => t.unidadeId)).size).toBe(agua.hidrometros);
    // Cada andar com unidades tem os seus, e cada hidrômetro mede uma unidade DIFERENTE do prédio (a derivada do andar).
    const andares = m.levels.filter((l) => l.id === plano.tipoLevelId || l.tipoDeId === plano.tipoLevelId);
    for (const l of andares) expect(hidrometros.filter((t) => t.levelId === l.id)).toHaveLength(agua.hidrometros);
    const chaves = hidrometros.map((t) => unidadeNoPavimento(m, t.unidadeId!, t.levelId)?.chave);
    expect(chaves.every(Boolean)).toBe(true);
    expect(new Set(chaves).size).toBe(plano.resumo.unidades);
    // O hidrômetro geral fica na frente do lote (o cavalete), sem unidade.
    expect(m.terminais.filter((t) => t.tipoHidraulico === 'HIDROMETRO' && !t.unidadeId)).toHaveLength(1);
  });

  it('a água de cada unidade só passa pelo hidrômetro dela: sem os ramais dos hidrômetros, cada rede tem os pontos de UMA unidade', () => {
    const plano = r8();
    const m = plano.resultado;
    const tipo = plano.tipoLevelId;
    const chave = fazerChave(m.levels);
    const hidrometros = m.terminais.filter((t) => t.levelId === tipo && t.tipoHidraulico === 'HIDROMETRO' && t.unidadeId);
    const af = m.trechos.filter((t) => t.levelId === tipo && t.disciplina === 'AGUA_FRIA' && !t.rotulo?.startsWith('Re'));
    // O ramal do hidrômetro: o trecho horizontal sob ele.
    const sob = (h: (typeof hidrometros)[number]) => af.find((t) => t.cotaAMm === h.cotaMm && t.cotaBMm === h.cotaMm && Math.abs((t.b.x - t.a.x) * (h.at.y - t.a.y) - (t.b.y - t.a.y) * (h.at.x - t.a.x)) / Math.hypot(t.b.x - t.a.x, t.b.y - t.a.y) <= 1.5)!;
    const ramais = new Set(hidrometros.map((h) => sob(h).id));
    expect(ramais.size).toBe(hidrometros.length);
    const pai = new Map<string, string>();
    const raiz = (a: string): string => (pai.get(a) === a ? a : raiz(pai.get(a)!));
    const une = (a: string, b: string) => {
      for (const x of [a, b]) if (!pai.has(x)) pai.set(x, x);
      pai.set(raiz(a), raiz(b));
    };
    for (const t of af.filter((t) => !ramais.has(t.id))) une(chave(tipo, t.a.x, t.a.y, t.cotaAMm), chave(tipo, t.b.x, t.b.y, t.cotaBMm));
    const unidadeDe = new Map<string, Set<string>>();
    let pontos = 0;
    for (const t of m.terminais.filter((t) => t.levelId === tipo && t.disciplina === 'AGUA_FRIA' && t.tipoHidraulico && !['HIDROMETRO', 'VRP'].includes(t.tipoHidraulico))) {
      const no = chave(tipo, t.at.x, t.at.y, t.cotaMm);
      if (!pai.has(no)) continue;
      pontos++;
      // A unidade do ponto: a da etiqueta do cômodo dele.
      const label = m.labels.filter((l) => l.levelId === tipo).sort((a, b) => Math.hypot(a.at.x - t.at.x, a.at.y - t.at.y) - Math.hypot(b.at.x - t.at.x, b.at.y - t.at.y))[0];
      const u = m.unidades.find((x) => x.etiquetaUids.includes(label.uid));
      const r0 = raiz(no);
      unidadeDe.set(r0, (unidadeDe.get(r0) ?? new Set()).add(u?.numero ?? '?'));
    }
    expect(pontos).toBeGreaterThan(plano.resumo.unidadesPorAndar * 4);
    for (const s of unidadeDe.values()) expect(s.size).toBe(1);
    expect(unidadeDe.size).toBe(plano.resumo.unidadesPorAndar);
  });

  it('a pressão do prédio inteiro: nenhum ponto abaixo da mínima nem acima de 400 kPa; o último andar pede o pressurizador', () => {
    const plano = r8();
    const m = plano.resultado;
    const agua = plano.resumo.agua!;
    expect(agua.pressurizador).toBe(true);
    expect(agua.vrp).toBe(false);
    expect([agua.insuficientes, agua.excessivas, agua.naoAvaliados]).toEqual([0, 0, 0]);
    const superior = m.terminais.find((t) => t.papelReservatorio === 'SUPERIOR')!;
    const hidrometro = plano.pendencias.find((x) => /^Hidrômetros das unidades: vazão máxima de (\d+)/.test(x.texto))!;
    const qMax = Number(/vazão máxima de (\d+)/.exec(hidrometro.texto)![1]);
    const r = pressoesDaOrigem(m, superior, { ...HIPOTESES_PRESSAO_PADRAO, qMaxDoHidrometroM3h: qMax });
    expect(r.trechosDoAnel).toEqual([]);
    // Os pontos de todos os andares (o tipo e as cópias) estão na rede do superior.
    const doTipo = r.pontos.filter((p) => p.levelId === plano.tipoLevelId).length;
    expect(doTipo).toBeGreaterThan(0);
    expect(r.pontos.length).toBe(doTipo * plano.resumo.pavimentos);
    expect(r.pontos.every((p) => p.estado === 'OK')).toBe(true);
    expect(Math.round(Math.min(...r.pontos.map((p) => p.disponivelKpa!)))).toBe(agua.dinamicaMinKpa);
    expect(Math.round(Math.max(...r.pontos.map((p) => p.estaticaKpa!)))).toBe(agua.estaticaMaxKpa);
    expect(new Set(r.pontos.map((p) => p.levelId)).size).toBe(plano.resumo.pavimentos);
  });

  it('o volume dos reservatórios bate com a conta à mão: 2 pessoas por dormitório × 200 L × 1 dia, 60 % no inferior, e a reserva de incêndio da IT 17 no superior', () => {
    const plano = r8();
    const m = plano.resultado;
    // À mão: os dormitórios (e suítes) de TODOS os andares — o tipo e as cópias.
    const andares = new Set(m.levels.filter((l) => l.id === plano.tipoLevelId || l.tipoDeId === plano.tipoLevelId).map((l) => l.id));
    const dormitorios = m.spaces.filter((s) => andares.has(s.levelId) && /^(dormit|su[ií]te)/i.test(s.name ?? '') && !/banheiro/i.test(s.name ?? '')).length;
    const total = dormitorios * 2 * 200;
    expect(plano.resumo.reservacao!.totalL).toBe(total);
    const inferior = Math.round(total * 0.6);
    // A reserva de incêndio: A-2 (coluna 1 da Tabela 4 da IT 17), pela área total — o bloco de 30 × 16 m em 8 andares
    // (o tipo, as 6 cópias e o térreo) dá 3.840 m², na faixa de 3.001 a 6.000 m²: 12 m³ (tipo 2, hidrante).
    expect(plano.resumo.agua!.rtiL).toBe(12_000);
    const caixa = (papel: string) => m.terminais.find((t) => t.papelReservatorio === papel)!;
    expect(caixa('INFERIOR').volumeL).toBe(inferior);
    expect(caixa('SUPERIOR').volumeL).toBe(total - inferior + 12_000);
    expect(caixa('SUPERIOR').volumeRtiL).toBe(12_000);
    // O recalque: o consumo diário em 6 h, DN pela fórmula de Forchheimer (o primeiro de PVC com diâmetro interno ≥ D).
    const q = total / (6 * 3600);
    const d = diametroDeForchheimerMm(q, 6);
    expect(d).toBeCloseTo(1.3 * Math.sqrt(q / 1000) * Math.pow(6 / 24, 0.25) * 1000, 6);
    const dn = FICHA_DO_MATERIAL.PVC_SOLDAVEL.diametros.find((x) => x.internoMm >= d)!.dn;
    expect(plano.resumo.agua!.recalque!.dnMm).toBe(dn);
    const recalque = m.trechos.filter((t) => t.rotulo === 'Recalque');
    expect(recalque.every((t) => t.bitolaMm === dn)).toBe(true);
    // A prumada do recalque sobe por todos os pavimentos, do térreo à cobertura (o tipo leva, as cópias repetem).
    expect(new Set(recalque.map((t) => t.levelId)).size).toBe(plano.resumo.pavimentosLancados);
  });

  it('a coluna no shaft passa por todos os andares e o barrilete a liga ao superior; a trava confere o plano', () => {
    const plano = r8();
    const m = plano.resultado;
    const coluna = m.trechos.filter((t) => t.rotulo === 'Coluna de água fria');
    // Dois trechos por andar com unidades (até o ramal do andar e até o teto) — no tipo e em cada cópia.
    expect(coluna).toHaveLength(2 * plano.resumo.pavimentos);
    expect(new Set(coluna.map((t) => `${t.a.x},${t.a.y}`)).size).toBe(1);
    const shaft = m.nucleos.find((n) => n.tipo === 'SHAFT')!;
    expect(pointInPolygon(shaft.ring as Point[], coluna[0].a as Point)).toBe(true);
    expect(m.trechos.filter((t) => t.rotulo === 'Barrilete').length).toBeGreaterThan(0);
    const p = pedidoDoR8();
    expect(conferirPlanoDoPredio(p.original, plano, p.entrada)).toEqual({ ok: true });
  });

  it('PA7a: toda louça de todos os andares chega à rede pública — pelo tubo de queda do grupo, o desvio no térreo, a caixa de inspeção e o coletor', () => {
    const plano = r8();
    const m = plano.resultado;
    expect(plano.etapas.find((e) => e.id === 'ESGOTO')!.situacao).toBe('LANCOU');
    const chave = fazerChave(m.levels);
    const pai = new Map<string, string>();
    const raiz = (a: string): string => (pai.get(a) === a ? a : raiz(pai.get(a)!));
    const une = (a: string, b: string) => {
      for (const x of [a, b]) if (!pai.has(x)) pai.set(x, x);
      pai.set(raiz(a), raiz(b));
    };
    for (const t of m.trechos.filter((t) => t.disciplina === 'ESGOTO')) une(chave(t.levelId, t.a.x, t.a.y, t.cotaAMm), chave(t.levelId, t.b.x, t.b.y, t.cotaBMm));
    const ligacao = m.terminais.filter((t) => t.tipoHidraulico === 'LIGACAO_ESGOTO');
    expect(ligacao).toHaveLength(1);
    const kLig = raiz(chave(ligacao[0].levelId, ligacao[0].at.x, ligacao[0].at.y, ligacao[0].cotaMm));
    const fontes = m.terminais.filter((t) => t.disciplina === 'ESGOTO' && !['CAIXA_INSPECAO', 'LIGACAO_ESGOTO'].includes(t.tipoHidraulico ?? ''));
    const andares = m.levels.filter((l) => l.id === plano.tipoLevelId || l.tipoDeId === plano.tipoLevelId);
    // As louças estão em todos os andares com unidades (o tipo e as cópias), e todas chegam à ligação.
    expect(new Set(fontes.map((f) => f.levelId)).size).toBe(andares.length);
    const fora = fontes.filter((f) => {
      const k = chave(f.levelId, f.at.x, f.at.y, f.cotaMm);
      return !pai.has(k) || raiz(k) !== kLig;
    });
    expect(fora.map((f) => `${f.tipoHidraulico}@${m.levels.find((l) => l.id === f.levelId)!.name}`)).toEqual([]);
    // A caixa de inspeção fica fora do bloco; o coletor desce até a rede com caimento.
    const ci = m.terminais.find((t) => t.tipoHidraulico === 'CAIXA_INSPECAO')!;
    expect(pointInPolygon(m.blocos![0].pontos as Point[], ci.at as Point)).toBe(false);
    expect(plano.resumo.esgoto!.coletor!.porGravidade).toBe(true);
  });

  it('PA7a: o tubo de queda empilha pelos andares, sobe 2 m acima da cobertura (ventilação primária) com a coluna de ventilação ao lado; DN pela Tabela 6', () => {
    const plano = r8();
    const m = plano.resultado;
    const esgoto = plano.resumo.esgoto!;
    expect(esgoto.tubosDeQueda).toBeGreaterThanOrEqual(plano.resumo.unidadesPorAndar);
    const tq = m.trechos.filter((t) => t.rotulo === 'Tubo de queda');
    const posicoes = [...new Set(tq.filter((t) => t.levelId === plano.tipoLevelId).map((t) => `${t.a.x},${t.a.y}`))];
    expect(posicoes).toHaveLength(esgoto.tubosDeQueda);
    const cobertura = m.levels.find((l) => l.name === 'Torre · cobertura')!;
    const andares = m.levels.filter((l) => l.id === plano.tipoLevelId || l.tipoDeId === plano.tipoLevelId);
    for (const xy of posicoes) {
      const doTubo = tq.filter((t) => `${t.a.x},${t.a.y}` === xy);
      // Em cada andar com unidades, e no térreo (a base) e na cobertura (o prolongamento até o terminal).
      for (const l of andares) expect(doTubo.some((t) => t.levelId === l.id)).toBe(true);
      expect(Math.max(...doTubo.filter((t) => t.levelId === cobertura.id).map((t) => Math.max(t.cotaAMm, t.cotaBMm)))).toBe(2000);
    }
    expect(m.trechos.filter((t) => t.rotulo === 'Coluna de ventilação' && t.levelId === cobertura.id).length).toBe(2 * esgoto.tubosDeQueda);
    const n = plano.resumo.pavimentos;
    for (const t of esgoto.tubos) expect(t.dnMm).toBe(Math.max(dnDoTuboDeQueda(t.uhcPorAndar * n, t.uhcPorAndar, n), t.comBacia ? 100 : 0));
  });

  it('PA7b: a vazão da cobertura bate com a conta à mão (Q = I·A/60) e cada ralo chega à saída pluvial pelo condutor empilhado nos andares', () => {
    const plano = r8();
    const m = plano.resultado;
    const pluvial = plano.resumo.pluvial!;
    // À mão: o bloco de 30 × 16 m = 480 m²; sem cidade nas premissas, 150 mm/h → 1.200 L/min; DN 100 leva
    // `capacidadeDoVerticalLMin(100)` — 2 condutores (o mínimo), cada um com a metade.
    expect(pluvial.areaM2).toBe(480);
    expect(pluvial.intensidadeMmH).toBe(150);
    expect(pluvial.vazaoLMin).toBe(1200);
    const n = Math.max(2, Math.ceil(1200 / capacidadeDoVerticalLMin(100)));
    expect(pluvial.condutores).toBe(n);
    expect(pluvial.dnVerticalMm).toBe(dnDoVertical(1200 / n));
    expect(plano.pendencias.some((x) => x.grupo === 'NAO_DECIDIDO' && /escolha a cidade/.test(x.texto))).toBe(true);
    // Cada ralo chega à saída pela rede pluvial, passando por todos os andares.
    const chave = fazerChave(m.levels);
    const pai = new Map<string, string>();
    const raiz = (a: string): string => (pai.get(a) === a ? a : raiz(pai.get(a)!));
    const une = (a: string, b: string) => {
      for (const x of [a, b]) if (!pai.has(x)) pai.set(x, x);
      pai.set(raiz(a), raiz(b));
    };
    const pluviais = m.trechos.filter((t) => t.disciplina === 'PLUVIAL');
    for (const t of pluviais) une(chave(t.levelId, t.a.x, t.a.y, t.cotaAMm), chave(t.levelId, t.b.x, t.b.y, t.cotaBMm));
    const saida = m.terminais.find((t) => t.tipoHidraulico === 'LIGACAO_PLUVIAL')!;
    const kSaida = raiz(chave(saida.levelId, saida.at.x, saida.at.y, saida.cotaMm));
    const ralos = m.terminais.filter((t) => t.tipoHidraulico === 'RALO_PLUVIAL');
    expect(ralos).toHaveLength(n);
    for (const r of ralos) expect(raiz(chave(r.levelId, r.at.x, r.at.y, r.cotaMm))).toBe(kSaida);
    const andares = m.levels.filter((l) => l.id === plano.tipoLevelId || l.tipoDeId === plano.tipoLevelId);
    for (const l of andares) expect(pluviais.filter((t) => t.levelId === l.id && t.a.x === t.b.x && t.a.y === t.b.y)).toHaveLength(n);
    expect(m.terminais.filter((t) => t.tipoHidraulico === 'CAIXA_AREIA')).toHaveLength(n);
  });

  it('PA7b: a intensidade das premissas pluviais do estudo manda — 400 mm/h no R4 pedem mais condutores', () => {
    const p = pedidoDoR4();
    const plano = planejarPredioDoPedido({ ...p, entrada: { ...p.entrada, pluvial: { intensidadeMmH: 400 } } });
    const pluvial = plano.resumo.pluvial!;
    // O bloco de 20 × 12 m = 240 m² a 400 mm/h → 1.600 L/min.
    expect(pluvial.intensidadeMmH).toBe(400);
    expect(pluvial.vazaoLMin).toBe(1600);
    expect(pluvial.condutores).toBe(Math.max(2, Math.ceil(1600 / capacidadeDoVerticalLMin(100))));
    expect(pluvial.condutores).toBeGreaterThan(2);
    expect(plano.pendencias.some((x) => /escolha a cidade/.test(x.texto))).toBe(false);
  });

  it('PA9a, "pronto quando": o R8 classificado A-2, com a altura até o último andar com unidades, e rota de fuga em todos os andares', () => {
    const plano = r8();
    const m = plano.resultado;
    const inc = plano.resumo.incendio!;
    expect(plano.etapas.find((e) => e.id === 'INCENDIO')!.situacao).toBe('CALCULOU');
    expect(inc.divisao).toBe('A-2');
    expect(inc.grupo).toBe('A');
    // O 8º pavimento a 21 m do térreo — a cobertura técnica (24 m) não conta.
    const elev = (nome: string) => m.levels.find((l) => l.name === nome)!.elevationMm;
    expect(inc.alturaM).toBe((elev('Torre · 8º pav') - elev('Torre · 1º pav (térreo)')) / 1000);
    expect(inc.exigidas).toContain('Saídas de emergência');
    // Rota em TODOS os andares: o térreo, os 7 com unidades e a cobertura — nenhum ambiente sem caminho nem acima do limite.
    const andares = m.levels.filter((l) => l.id === plano.tipoLevelId || l.tipoDeId === plano.tipoLevelId).map((l) => l.name);
    for (const nome of andares) expect(inc.andares.find((a) => a.nome === nome)?.ambientes ?? 0).toBeGreaterThan(0);
    expect(inc.andares.filter((a) => a.semRota > 0 || a.naoAtendem > 0)).toEqual([]);
    expect(inc.andares.map((a) => a.nome)).toContain('Torre · cobertura');
    expect(plano.pendencias.some((x) => x.grupo === 'VERIFICACAO' && /Rota de fuga/.test(x.texto))).toBe(false);
  });

  it('PA9a + F4c-2b: UMA ESCADA POR ANDAR — o tipo e cada cópia têm a sua, de um andar, e a do último chega à cobertura', () => {
    const plano = r8();
    const m = plano.resultado;
    const cobertura = m.levels.find((l) => l.name === 'Torre · cobertura')!;
    const andares = m.levels.filter((l) => l.id === plano.tipoLevelId || l.tipoDeId === plano.tipoLevelId).sort((a, b) => a.elevationMm - b.elevationMm);
    const daTorre = (levelId: string) => m.stairs.filter((e) => e.levelId === levelId && e.rotulo === 'Torre · escada');
    for (const l of andares) {
      const [e] = daTorre(l.id);
      expect(e, l.name).toBeDefined();
      expect(e.ateLevelId).toBeUndefined();
      expect(medirEscada(m, e).desnivelMm).toBe(3000);
    }
    expect(nivelDeChegada(m, daTorre(andares.at(-1)!.id)[0])?.id).toBe(cobertura.id);
    // As proteções saem com ela: corrimãos no tipo, os mesmos em cada cópia; o guarda-corpo do furo só na cobertura.
    const corrimaos = (levelId: string) => (m.guardaCorpos ?? []).filter((g) => g.levelId === levelId && g.tipo === 'CORRIMAO').length;
    expect(corrimaos(plano.tipoLevelId)).toBeGreaterThanOrEqual(2);
    for (const l of andares) expect(corrimaos(l.id), l.name).toBe(corrimaos(plano.tipoLevelId));
    const guardas = (m.guardaCorpos ?? []).filter((g) => g.tipo === 'GUARDA_CORPO' && andares.some((l) => l.id === g.levelId));
    expect(guardas).toEqual([]);
    expect((m.guardaCorpos ?? []).some((g) => g.tipo === 'GUARDA_CORPO' && g.levelId === cobertura.id)).toBe(true);
    // Do gerador: nenhuma regra de escada violada (a reta única do tipo à cobertura violava Blondel, IT 08 e NBR 9050).
    expect(avaliarRegrasDaEscada(m, daTorre(plano.tipoLevelId)[0], REGRAS_SEMENTE).filter((x) => x.estado === 'VIOLADA')).toEqual([]);
  });

  it('PA9b: extintores, placas e luminárias de emergência nas ÁREAS COMUNS do tipo — e cada andar copiado repete os do tipo', () => {
    const plano = r8();
    const m = plano.resultado;
    expect(plano.etapas.find((e) => e.id === 'EQUIPAMENTOS_DE_INCENDIO')!.situacao).toBe('LANCOU');
    const eq = plano.resumo.incendio!.equipamentos!;
    expect(eq.EXTINTOR).toBeGreaterThan(0);
    expect(eq.LUMINARIA_EMERGENCIA).toBeGreaterThan(0);
    expect(eq.PLACA).toBeGreaterThan(0);
    const andares = m.levels.filter((l) => l.id === plano.tipoLevelId || l.tipoDeId === plano.tipoLevelId);
    const conta = (levelId: string, tipo: string) => m.terminais.filter((t) => t.levelId === levelId && t.tipoHidraulico === tipo).length;
    for (const tipo of ['EXTINTOR', 'PLACA', 'LUMINARIA_EMERGENCIA']) {
      const noTipo = conta(plano.tipoLevelId, tipo);
      expect(noTipo).toBeGreaterThan(0);
      for (const l of andares) expect(conta(l.id, tipo)).toBe(noTipo);
    }
    // Nenhuma peça dentro de uma unidade: a rota conta a partir da porta dela (IT 08, 5.5.2.2).
    const comuns = new Set(semOsComodosDasUnidades(m, plano.tipoLevelId).filter((s) => s.levelId === plano.tipoLevelId).map((s) => s.id));
    const doTipo = m.spaces.filter((s) => s.levelId === plano.tipoLevelId);
    for (const t of m.terminais.filter((x) => x.levelId === plano.tipoLevelId && x.disciplina === 'INCENDIO')) {
      const s = doTipo.filter((x) => pointInPolygon(x.ring as Point[], t.at as Point));
      expect(s.length === 0 || s.some((x) => comuns.has(x.id))).toBe(true);
    }
  });

  it('PA9b: no prédio pronto, toda área comum de todo andar tem extintor ao alcance e a rota iluminada', () => {
    const plano = r8();
    const m = plano.resultado;
    // Sem os cômodos das unidades em nenhum andar: os do tipo e os das cópias (a mesma geometria).
    const comunsDoTipo = new Set(semOsComodosDasUnidades(m, plano.tipoLevelId).map((x) => x.id));
    const anel = (x: (typeof m.spaces)[number]) => x.ring.map((q) => `${q.x},${q.y}`).join(';');
    const daUnidade = new Set(m.spaces.filter((x) => x.levelId === plano.tipoLevelId && !comunsDoTipo.has(x.id)).map(anel));
    const andares = new Set(m.levels.filter((l) => l.id === plano.tipoLevelId || l.tipoDeId === plano.tipoLevelId).map((l) => l.id));
    const vista = { ...m, spaces: m.spaces.filter((x) => !(andares.has(x.levelId) && daUnidade.has(anel(x)))) };
    const terreoP = m.levels.find((l) => l.name.endsWith('(térreo)'))!;
    const carga = classificarEdificacao(m, { ...HIPOTESES_INCENDIO_PADRAO.classificacao, divisao: 'A-2', pisoDeDescargaLevelId: terreoP.id }).carga.nivel;
    const ext = analisarExtintores(vista, carga, HIPOTESES_INCENDIO_PADRAO.extintores);
    const nivelDe = (id: string) => vista.spaces.find((x) => x.id === id)?.levelId ?? '';
    expect(ext.ambientes.filter((a) => !a.atende && andares.has(nivelDe(a.spaceId))).map((a) => a.rotulo)).toEqual([]);
    expect(ext.ambientes.filter((a) => andares.has(nivelDe(a.spaceId))).length).toBeGreaterThan(0);
    expect(ext.pavimentosSemExtintor.filter((x) => andares.has(x.levelId))).toEqual([]);
    const terreo = m.levels.find((l) => l.name.endsWith('(térreo)'))!;
    const pc = percursoDeFuga(vista, 'A', terreo.id, null, criteriosDoPercursoMG('MG_CBMMG', 'A-2', HIPOTESES_INCENDIO_PADRAO.saidas));
    const il = analisarIluminacao(vista, pc, terreo.id, HIPOTESES_INCENDIO_PADRAO.iluminacao);
    expect(il.trechosSemLuz.filter((x) => andares.has(x.levelId))).toEqual([]);
  });

  it('PA9c: um hidrante em todo pavimento, e todo hidrante de todo andar ligado pela coluna à bomba da cobertura e ao registro de recalque', () => {
    const plano = r8();
    const m = plano.resultado;
    expect(plano.etapas.find((e) => e.id === 'HIDRANTES')!.situacao).toBe('LANCOU');
    const h = plano.resumo.incendio!.hidrantes!;
    expect([h.bomba, h.recalque]).toEqual([true, true]);
    const ehHidrante = (t: { tipoHidraulico?: string | null }) => /^(HIDRANTE_SIMPLES|HIDRANTE_DUPLO|MANGOTINHO)$/.test(t.tipoHidraulico ?? '');
    const hidrantes = m.terminais.filter(ehHidrante);
    const andares = m.levels.filter((l) => l.id === plano.tipoLevelId || l.tipoDeId === plano.tipoLevelId);
    for (const l of andares) expect(hidrantes.filter((t) => t.levelId === l.id)).toHaveLength(h.tipo);
    const chave = fazerChave(m.levels);
    const pai = new Map<string, string>();
    const raiz = (a: string): string => (pai.get(a) === a ? a : raiz(pai.get(a)!));
    const une = (a: string, b: string) => {
      for (const x of [a, b]) if (!pai.has(x)) pai.set(x, x);
      pai.set(raiz(a), raiz(b));
    };
    for (const t of m.trechos.filter((t) => t.disciplina === 'INCENDIO')) une(chave(t.levelId, t.a.x, t.a.y, t.cotaAMm), chave(t.levelId, t.b.x, t.b.y, t.cotaBMm));
    const no = (t: (typeof m.terminais)[number]) => chave(t.levelId, t.at.x, t.at.y, t.cotaMm);
    const bomba = m.terminais.find((t) => t.tipoHidraulico === 'BOMBA_INCENDIO')!;
    const recalque = m.terminais.find((t) => t.tipoHidraulico === 'HIDRANTE_RECALQUE')!;
    expect(m.levels.find((l) => l.id === bomba.levelId)!.name).toBe('Torre · cobertura');
    expect(m.terminais.find((t) => t.tipoHidraulico === 'BOMBA_JOCKEY')!.bombaPrincipalId).toBe(bomba.id);
    const kBomba = raiz(no(bomba));
    expect(raiz(no(recalque))).toBe(kBomba);
    const fora = hidrantes.filter((t) => !pai.has(no(t)) || raiz(no(t)) !== kBomba);
    expect(fora.map((t) => m.levels.find((l) => l.id === t.levelId)!.name)).toEqual([]);
    // A reserva técnica fica no superior (a sucção da bomba sai do fundo dele).
    expect(m.terminais.find((t) => t.papelReservatorio === 'SUPERIOR')!.volumeRtiL).toBeGreaterThan(0);
  });
});

describe('prédio automático — a garagem no subsolo (PA8a)', { timeout: 120_000 }, () => {
  /** Só a arquitetura, a estrutura e a garagem: o subsolo não depende das instalações (e o teste fica rápido). */
  const SO_A_GARAGEM = { plantas: false, eletrica: false, agua: false, esgoto: false, pluvial: false, incendio: false };
  const comSubsolos = (n: 1 | 2): PedidoDoPredio =>
    n === 1
      ? { ...pedidoDo([40000, 60000], [point(5000, 20000), point(35000, 20000), point(35000, 36000), point(5000, 36000)], 8, 'RESIDENCIAL', 1), hip: SO_A_GARAGEM }
      : { ...pedidoDo([50000, 60000], [point(5000, 20000), point(45000, 20000), point(45000, 38000), point(5000, 38000)], 12, 'RESIDENCIAL', 2), hip: SO_A_GARAGEM };
  const cache = new Map<number, ReturnType<typeof planejarPredioDoPedido>>();
  const plano = (n: 1 | 2) => {
    if (!cache.has(n)) cache.set(n, planejarPredioDoPedido(comSubsolos(n)));
    return cache.get(n)!;
  };
  const subsolos = (m: BlueprintModel) => m.levels.filter((l) => l.elevationMm < 0).sort((a, b) => b.elevationMm - a.elevationMm);
  const sobrepoe = (a: Point[], b: Point[]) => Math.abs(polygonArea(recorteComum(a, b))) > 1;
  /** As rampas que ocupam o pavimento: a que parte dele e a que chega nele (de baixo, furando o piso). */
  const rampasDo = (m: BlueprintModel, levelId: string) => m.stairs.filter((e) => e.tipo === 'RAMPA' && (e.levelId === levelId || e.ateLevelId === levelId));

  it('PA8a, "pronto quando": no R8 com 1 subsolo nenhum pilar sobre vaga ou rampa — e as vagas cobrem as unidades', () => {
    const p = plano(1);
    const m = p.resultado;
    expect(p.etapas.find((e) => e.id === 'SUBSOLOS')!.situacao).toBe('LANCOU');
    const [s1] = subsolos(m);
    expect(s1.name).toBe('Subsolo · 1º subsolo');
    const pilares = m.structures.filter((s) => s.levelId === s1.id && s.kind === 'PILAR');
    // A malha da torre desce inteira; fora da projeção dela, os eixos estendidos.
    expect(pilares.length).toBeGreaterThan(m.structures.filter((s) => s.kind === 'PILAR' && s.levelId === p.tipoLevelId).length);
    const vagas = (m.vagas ?? []).filter((v) => v.levelId === s1.id);
    const ocupado = [...vagas.map((v) => contornoDaVaga(v)), ...rampasDo(m, s1.id).map((e) => contornoDaEscada(e))];
    expect(pilares.filter((s) => ocupado.some((o) => sobrepoe(pegadaEmPlanta(s), o))).map((s) => s.rotulo)).toEqual([]);
    expect(vagas.length).toBe(p.resumo.garagem!.vagas);
    expect(vagas.length).toBeGreaterThanOrEqual(p.resumo.unidades);
    // A rampa de veículos desce da calçada (a cota do térreo) ao 1º subsolo, junto à frente.
    const [rampa] = rampasDo(m, s1.id);
    expect(rampa.veicular).toBe(true);
    expect(rampa.desdeCotaMm).toBe(0);
    expect(Math.min(...rampa.pontos.map((q) => q.y))).toBeLessThan(1000);
    // Nenhuma vaga na frente da rampa (a chegada, 5 m) — o carro sai dela e manobra.
    const baixo = rampa.pontos[0];
    const chegada = [point(baixo.x - 1500, baixo.y), point(baixo.x + 1500, baixo.y), point(baixo.x + 1500, baixo.y + 5000), point(baixo.x - 1500, baixo.y + 5000)];
    expect(vagas.filter((v) => sobrepoe(contornoDaVaga(v), chegada)).map((v) => v.numero)).toEqual([]);
  });

  it('PA8a: o núcleo desce ao subsolo — o elevador e o shaft partem dele, a escada sobe ao térreo da torre e o hall fecha com a porta', () => {
    const p = plano(1);
    const m = p.resultado;
    const [s1] = subsolos(m);
    const terreo = m.levels.find((l) => l.name.endsWith('(térreo)'))!;
    for (const n of m.nucleos ?? []) {
      expect(n.levelId).toBe(s1.id);
      expect(pavimentosDoNucleo(m, n).map((l) => l.id)).toContain(p.tipoLevelId);
    }
    const escadas = m.stairs.filter((e) => e.levelId === s1.id && e.tipo === 'ESCADA' && !/^Escada de emergência/.test(e.rotulo ?? ''));
    expect(escadas.map((e) => e.ateLevelId)).toEqual([terreo.id]);
    const hall = m.spaces.find((s) => s.levelId === s1.id && s.name === NOME_DO_HALL_DO_SUBSOLO)!;
    expect(hall).toBeDefined();
    expect(pointInPolygon(hall.ring as Point[], escadas[0].pontos[0] as Point)).toBe(true);
    const paredesDoHall = m.walls.filter((w) => w.levelId === s1.id && w.thicknessMm === 150);
    expect(m.openings.filter((o) => paredesDoHall.some((w) => w.id === o.wallId) && o.kind === 'door').length).toBeGreaterThan(0);
    // A garagem é o resto do pavimento, com o hall como furo.
    const garagem = m.spaces.find((s) => s.levelId === s1.id && s.name === NOME_DA_GARAGEM)!;
    expect(garagem.holes.length).toBe(1);
  });

  it('PA8a: a fundação assenta no subsolo mais fundo; os pavimentos têm os uids do "Lançar vagas" do painel, que recusa lançar de novo', () => {
    const p = plano(2);
    const m = p.resultado;
    const [s1, s2] = subsolos(m);
    expect([s1.name, s2.name]).toEqual(['Subsolo · 1º subsolo', 'Subsolo · 2º subsolo']);
    const fundacao = m.structures.filter((s) => s.kind === 'BLOCO_COROAMENTO' || s.kind === 'ESTACA');
    expect(fundacao.length).toBeGreaterThan(0);
    expect(new Set(fundacao.map((s) => s.levelId))).toEqual(new Set([s2.id]));
    const g = m.blocos!.find((b) => b.uso === 'GARAGEM')!;
    expect(garagemLancada(m, g).map((l) => l.id).sort()).toEqual([s1.id, s2.id].sort());
    expect(() => lancarGaragem(m, g)).toThrow(/já estão lançadas/);
    // E o prédio também não lança por cima das vagas do painel.
    const antes = comSubsolos(2);
    const ja = lancarGaragem(antes.original, antes.original.blocos!.find((b) => b.uso === 'GARAGEM')!);
    const outro = planejarPredioDoPedido({ ...antes, original: ja.model });
    expect(outro.etapas.find((e) => e.id === 'SUBSOLOS')!.situacao).toBe('NAO_RODOU');
    expect(outro.pendencias.some((x) => /já estão lançadas/.test(x.texto))).toBe(true);
  });

  it('PA8a: R12 com 2 subsolos — a rampa de baixo em vaivém; nenhum pilar nem vaga na rampa que parte, na que chega de baixo ou na chegada delas', () => {
    const p = plano(2);
    const m = p.resultado;
    const [s1, s2] = subsolos(m);
    expect(p.resumo.garagem!.rampas).toBe(2);
    const entrada = m.stairs.find((e) => e.levelId === s1.id && e.tipo === 'RAMPA')!;
    const vaivem = m.stairs.find((e) => e.levelId === s2.id && e.tipo === 'RAMPA')!;
    expect(entrada.desdeCotaMm).toBe(0);
    expect(vaivem.ateLevelId).toBe(s1.id);
    // Afastada da frente pelo patamar (o carro chega embaixo e vira), e na outra faixa.
    expect(Math.min(...vaivem.pontos.map((q) => q.y))).toBeGreaterThanOrEqual(5000);
    for (const l of [s1, s2]) {
      const ocupado = [...(m.vagas ?? []).filter((v) => v.levelId === l.id).map((v) => contornoDaVaga(v)), ...rampasDo(m, l.id).map((e) => contornoDaEscada(e))];
      const pilares = m.structures.filter((s) => s.levelId === l.id && s.kind === 'PILAR');
      expect(pilares.filter((s) => ocupado.some((o) => sobrepoe(pegadaEmPlanta(s), o))).length).toBe(0);
    }
    // No 1º subsolo, a rampa que chega do 2º fura o piso: nenhuma vaga sobre ela.
    expect((m.vagas ?? []).filter((v) => v.levelId === s1.id && sobrepoe(contornoDaVaga(v), contornoDaEscada(vaivem))).map((v) => v.numero)).toEqual([]);
    expect(p.resumo.garagem!.subsolos.map((x) => x.vagas).every((n) => n > 0)).toBe(true);
  });

  it('PA8a: a laje de cada subsolo (o teto dele) cobre o contorno menos o vão da rampa que sai dele', () => {
    const p = plano(2);
    const m = p.resultado;
    for (const l of subsolos(m)) {
      const lajes = m.structures.filter((s) => s.levelId === l.id && s.kind === 'LAJE');
      const area = lajes.reduce((a, s) => a + Math.abs(polygonArea(s.pontos as Point[])), 0);
      const rampa = m.stairs.find((e) => e.levelId === l.id && e.tipo === 'RAMPA')!;
      const vao = Math.abs(polygonArea(contornoDaEscada(rampa)));
      // O vão é o da rampa — encostado na parede, ele vai até o eixo dela (a meia espessura a mais).
      expect(50000 * 60000 - area).toBeGreaterThanOrEqual(vao - 1);
      expect(50000 * 60000 - area).toBeLessThanOrEqual(1.05 * vao);
      expect(lajes.some((s) => sobrepoe(s.pontos as Point[], contornoDaEscada(rampa)))).toBe(false);
    }
  });

  it('PA8a: sem bloco de garagem abaixo do solo a etapa não roda; desligada nas hipóteses, o subsolo fica para o painel', () => {
    const sem = planejarPredioDoPedido({ ...pedidoDoR8(), hip: SO_A_GARAGEM });
    expect(sem.etapas.find((e) => e.id === 'SUBSOLOS')!.situacao).toBe('NAO_EXIGIDA');
    expect(sem.resumo.garagem).toBeNull();
    const desligada = planejarPredioDoPedido({ ...comSubsolos(1), hip: { ...SO_A_GARAGEM, garagem: false } });
    expect(desligada.etapas.find((e) => e.id === 'SUBSOLOS')!.nota).toMatch(/Desligada/);
    expect(desligada.resultado.levels.filter((l) => l.elevationMm < 0)).toEqual([]);
  });

  it('PA8b: a garagem ganha a escada de emergência — caixa fechada no subsolo e no térreo, porta para o jardim — e a rota dela fica no limite', () => {
    for (const n of [1, 2] as const) {
      const p = plano(n);
      const m = p.resultado;
      const subs = subsolos(m);
      const terreo = m.levels.find((l) => l.name.endsWith('(térreo)'))!;
      const emerg = m.stairs.filter((e) => /^Escada de emergência/.test(e.rotulo ?? ''));
      expect(emerg.length).toBe(p.resumo.garagem!.escadasDeEmergencia * subs.length);
      expect(p.resumo.garagem!.escadasDeEmergencia).toBeGreaterThan(0);
      // Uma por subsolo, empilhadas: a do 1º sobe ao térreo da torre, a de baixo ao de cima.
      for (const e of emerg) expect(e.ateLevelId).toBe(e.levelId === subs[0].id ? terreo.id : subs[subs.indexOf(subs.find((l) => l.id === e.levelId)!) - 1].id);
      // A caixa é um ambiente no subsolo e no térreo (fora da torre), com porta.
      for (const l of [subs[0], terreo]) {
        const caixa = m.spaces.find((x) => x.levelId === l.id && x.name === NOME_DA_ESCADA_DE_EMERGENCIA)!;
        expect(caixa).toBeDefined();
        const paredes = m.walls.filter((w) => w.levelId === l.id && w.thicknessMm === 150 && caixa.ring.some((q) => Math.hypot(q.x - w.a.x, q.y - w.a.y) < 1));
        expect(m.openings.some((o) => o.kind === 'door' && paredes.some((w) => w.id === o.wallId))).toBe(true);
      }
      // A rota de fuga de cada subsolo (A-2, IT 08 de MG): a garagem dentro do caminhamento.
      const pc = percursoDeFuga(m, 'A', terreo.id, null, criteriosDoPercursoMG('MG_CBMMG', 'A-2', HIPOTESES_INCENDIO_PADRAO.saidas));
      const garagens = pc.ambientes.filter((a) => a.rotulo === NOME_DA_GARAGEM);
      expect(garagens.length).toBe(subs.length);
      expect(garagens.map((a) => a.atende)).toEqual(garagens.map(() => true));
    }
  });

  it('PA8b: a elétrica da garagem — um QDG por subsolo (filho do QS), luzes pela norma, exaustores pela renovação, tudo em circuito do QDG e sem falta de queda de tensão', () => {
    const p = planejarPredioDoPedido({ ...comSubsolos(1), hip: { ...SO_A_GARAGEM, eletrica: true, climatizacao: false } });
    const m = p.resultado;
    const [s1] = subsolos(m);
    const qs = m.quadros.find((q) => q.nome === 'QS — serviço')!;
    const qdg = m.quadros.filter((q) => q.levelId === s1.id);
    expect(qdg.map((q) => q.quadroPaiId)).toEqual([qs.id]);
    const doSubsolo = (m.terminais ?? []).filter((t) => t.levelId === s1.id && t.disciplina === 'ELETRICA');
    const exaustores = doSubsolo.filter((t) => t.tipoEletrico === 'VENTILADOR_EXAUSTOR');
    const garagem = m.spaces.find((x) => x.levelId === s1.id && x.name === NOME_DA_GARAGEM)!;
    const volumeM3 = (40000 * 60000 / 1e6) * 3;
    expect(exaustores.length).toBe(Math.ceil((volumeM3 * RENOVACOES_POR_HORA_DA_GARAGEM) / VAZAO_DO_EXAUSTOR_M3H));
    expect(exaustores.every((t) => pointInPolygon(garagem.ring as Point[], t.at as Point))).toBe(true);
    expect(doSubsolo.filter((t) => /^ILUMINACAO_TETO/.test(t.tipoEletrico ?? '')).length).toBeGreaterThan(50);
    expect(p.resumo.garagem!.exaustores).toBe(exaustores.length);
    // Tudo no QDG — menos a alimentação das luminárias de emergência (o PPCI), que não entra em circuito em andar nenhum.
    const circuitosDoQdg = new Set(m.circuitos.filter((c) => c.quadroId === qdg[0].id).map((c) => c.id));
    const fora = doSubsolo.filter((t) => t.tipoEletrico !== 'INTERRUPTOR' && t.tipoEletrico !== 'ILUMINACAO_PAREDE' && !circuitosDoQdg.has(t.circuitoId ?? ''));
    expect(fora.map((t) => t.tipoEletrico)).toEqual([]);
    expect(p.pendencias.filter((x) => /PRE-DIM/.test(x.texto) && /Garagem/.test(x.texto)).map((x) => x.texto)).toEqual([]);
  });

  it('PA8c: a drenagem da garagem — ralos fora das vagas e a canaleta no pé da rampa, todos ligados à caixa separadora; o poço com 2 bombas no QDG e o recalque até a caixa de inspeção do térreo', () => {
    const p = planejarPredioDoPedido({ ...comSubsolos(1), hip: { ...SO_A_GARAGEM, plantas: true, agua: true, esgoto: true, eletrica: true, climatizacao: false } });
    const m = p.resultado;
    const [s1] = subsolos(m);
    const terreo = m.levels.find((l) => l.name.endsWith('(térreo)'))!;
    expect(p.etapas.find((e) => e.id === 'DRENAGEM_DA_GARAGEM')!.situacao).toBe('LANCOU');
    const doS1 = (m.terminais ?? []).filter((t) => t.levelId === s1.id);
    const sep = doS1.filter((t) => t.tipoHidraulico === 'CAIXA_SEPARADORA');
    const poco = doS1.filter((t) => t.tipoHidraulico === 'POCO_DE_RECALQUE');
    expect([sep.length, poco.length]).toEqual([1, 1]);
    const ralos = doS1.filter((t) => t.tipoHidraulico === 'RALO_SECO');
    const garagem = m.spaces.find((x) => x.levelId === s1.id && x.name === NOME_DA_GARAGEM)!;
    expect(ralos.length).toBeGreaterThanOrEqual(Math.ceil(garagem.areaMm2 / 1e6 / AREA_POR_RALO_DA_GARAGEM_M2));
    const canaletas = doS1.filter((t) => t.tipoHidraulico === 'RALO_LINEAR');
    const rampa = m.stairs.find((e) => e.levelId === s1.id && e.tipo === 'RAMPA')!;
    expect(canaletas.map((t) => t.at)).toEqual([rampa.pontos[0]]);
    // Nenhum ralo, nem a separadora, nem o poço sobre uma vaga.
    const vagas = (m.vagas ?? []).filter((v) => v.levelId === s1.id).map((v) => contornoDaVaga(v));
    expect([...ralos, ...sep, ...poco].filter((t) => vagas.some((v) => pointInPolygon(v, t.at as Point))).map((t) => t.tipoHidraulico)).toEqual([]);
    // A rede: de cada ralo e da canaleta, pelos trechos (pontas na mesma posição e cota), até a separadora; dela ao poço.
    const trechos = (m.trechos ?? []).filter((t) => t.levelId === s1.id && t.rotulo === ROTULO_DA_DRENAGEM);
    const no = (x: number, y: number, z: number) => `${x},${y},${z}`;
    const viz = new Map<string, string[]>();
    for (const t of trechos) {
      const a = no(t.a.x, t.a.y, t.cotaAMm);
      const b = no(t.b.x, t.b.y, t.cotaBMm);
      viz.set(a, [...(viz.get(a) ?? []), b]);
      viz.set(b, [...(viz.get(b) ?? []), a]);
    }
    const alcancados = new Set([no(sep[0].at.x, sep[0].at.y, -400)]);
    const fila = [...alcancados];
    while (fila.length) for (const v of viz.get(fila.pop()!) ?? []) if (!alcancados.has(v)) (alcancados.add(v), fila.push(v));
    expect([...ralos, ...canaletas].filter((r) => !alcancados.has(no(r.at.x, r.at.y, 0))).map((r) => r.at)).toEqual([]);
    expect(alcancados.has(no(poco[0].at.x, poco[0].at.y, -900))).toBe(true);
    // O recalque sobe do poço e chega à caixa de inspeção do esgoto no térreo.
    const ci = (m.terminais ?? []).find((t) => t.levelId === terreo.id && t.tipoHidraulico === 'CAIXA_INSPECAO' && t.disciplina === 'ESGOTO')!;
    const recalque = (m.trechos ?? []).filter((t) => t.rotulo === ROTULO_DO_RECALQUE_DA_DRENAGEM);
    expect(recalque.some((t) => t.levelId === s1.id && t.a.x === poco[0].at.x && t.a.y === poco[0].at.y)).toBe(true);
    expect(recalque.some((t) => t.levelId === terreo.id && t.b.x === ci.at.x && t.b.y === ci.at.y)).toBe(true);
    // As duas bombas no quadro da garagem, cada uma no seu circuito.
    const qdg = m.quadros.find((q) => q.levelId === s1.id && /^QDG/.test(q.nome))!;
    const bombas = doS1.filter((t) => t.tipoEletrico === 'MOTOR_BOMBA');
    expect(bombas.length).toBe(2);
    expect(bombas.every((t) => m.circuitos.find((c) => c.id === t.circuitoId)?.quadroId === qdg.id)).toBe(true);
    expect(p.resumo.garagem!.drenagem).toEqual({ ralos: ralos.length, canaletas: 1, bombas: 2, recalque: true });
  });
});

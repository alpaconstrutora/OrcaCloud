/**
 * O pedido do prédio (lote, bloco, produto) e o atalho do painel do bloco comuns a `predioAutomatico.test.ts` e
 * `predioAutomaticoInstalacoes.test.ts`. Era um arquivo só (157 s aqui, 8–11 min num runner da CI); dividido em
 * 16/12/2026, cada parte num runner (`TESTES_PESADOS` em vite.config.ts).
 */
import { applyBatch, applyCommand, emptyModel, point, type BlueprintModel, type Command, type Point } from '../utils/blueprintKernel';
import { modelosDoCatalogo } from '../utils/blueprintSelecaoClimatizacao';
import { SEMENTES_DE_TIPOS } from '../utils/blueprintCatalogoDeTipos';
import { HIPOTESES_CLIMATIZACAO_PADRAO } from '../utils/blueprintClimatizacao';
import { MATERIAIS_SEMENTE } from '../utils/blueprintMateriais';
import { divisasDoLote, medirTerreno, RECUOS_ZERO } from '../utils/blueprintTerreno';
import { medirMassa, ZONA_DA_MASSA_VAZIA } from '../utils/blueprintMassa';
import { distribuirProduto, produtoSemente } from '../utils/blueprintProduto';
import { direcaoDaRua, ordinalDoTipo } from '../utils/blueprintPavimentoTipoDaMassa';
import { dividirPavimentoDoBloco, montarPavimentoTipoDoBloco } from '../utils/blueprintPavimentoOrtogonal';
import { plantasDasUnidades } from '../utils/blueprintPlantaDaUnidade';
import { type PedidoDoPredio } from '../utils/blueprintPredioAutomatico';

/** O catálogo semente e o clima do marco da casa — o que o editor passa ao prédio (PA5b). */
export const CLIMATIZACAO = {
  hip: { ...HIPOTESES_CLIMATIZACAO_PADRAO, clima: { cidade: null, tbsExternaC: 34, tbuExternaC: 25, altitudeM: 0 } },
  modelos: modelosDoCatalogo(SEMENTES_DE_TIPOS.map((s, i) => ({ id: `t${i}`, nome: s.nome, familia: s.propriedades.familia, active: true, propriedades: s.propriedades }))),
  carga: { materiais: MATERIAIS_SEMENTE.map((m, i) => ({ ...m, id: `m${i}`, organizationId: 'o', active: true, createdAt: '', updatedAt: '' })), cidadeDoContexto: null },
};

export const MEDIO = produtoSemente('RESIDENCIAL_MEDIO');

/** Um prédio do marco: lote (largura × profundidade) com a rua ao sul e o bloco — só o bloco, nada montado. */
export function pedidoDo(lote: [number, number], pontos: Point[], pavimentos: number, uso: 'RESIDENCIAL' | 'GARAGEM' = 'RESIDENCIAL', subsolos = 0): PedidoDoPredio {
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
export const pedidoDoR4 = (uso: 'RESIDENCIAL' | 'GARAGEM' = 'RESIDENCIAL') => pedidoDo([30000, 40000], [point(5000, 15000), point(25000, 15000), point(25000, 27000), point(5000, 27000)], 4, uso);
/** O R8 do marco (lote 40 × 60, bloco 30 × 16, 8 pavimentos: 5 unidades por andar, um elevador). */
export const pedidoDoR8 = () => pedidoDo([40000, 60000], [point(5000, 20000), point(35000, 20000), point(35000, 36000), point(5000, 36000)], 8);
/** O caminho da PA2 (sem térreo nem cobertura) — o que o teste de equivalência compara com os botões de antes. */
export const SO_O_TIPO = { terreo: false, cobertura: false, estrutura: false, eletrica: false, agua: false, esgoto: false, incendio: false };

/** O caminho de antes: "Montar neste estudo" e depois "Gerar a planta das unidades", dois lotes. */
export function peloPainelDoBloco(p: PedidoDoPredio): BlueprintModel {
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

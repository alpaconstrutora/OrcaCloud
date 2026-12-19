/**
 * PRÉDIO AUTOMÁTICO — o orquestrador (PA2 do plano docs/planos/2026-11-12-predio-automatico.md, 13/11/2026). Do BLOCO da
 * massa ao prédio: o pavimento tipo (corredor, núcleo e unidades) com os demais andares como cópias vivas, a planta
 * interna de cada unidade, e o tipo marcado para levar as instalações aos andares (`copiaInstalacoes`, PA1) — numa
 * PRÉVIA e num lote só (um Ctrl+Z). Encadeia o que antes eram dois botões soltos do painel do bloco ("Montar neste
 * estudo" e "Gerar a planta das unidades"), com os mesmos motores. Molde: `utils/casaAutomatica/orquestrador.ts`.
 *
 * PA3 (14/11/2026): o térreo (salas do condomínio, acesso e o núcleo desde ele), a cobertura e os reservatórios — ver
 * `terreoECobertura.ts`.
 */
import { aplicarLote, assertModelInvariants, contornoDaVaga, pointInPolygon, snapshotHash } from '../blueprintKernel';
import { localDoElemento } from '../blueprintLocalDaPendencia';
import type { LocalDaPendencia } from '../blueprintGeradorPpci';
import type { Bloco, BlueprintModel, Command, ObjectId, Point } from '../blueprintKernel';
import type { PendenciaDoPpci, SituacaoDaEtapa } from '../blueprintGeradorPpci';
import { direcaoDaRua, ordinalDoTipo, pavimentoTipoMontado, pavimentosDoPredioDoBloco, pisosAcimaDoSolo, pisosDoBloco } from '../blueprintPavimentoTipoDaMassa';
import { garagemLancada } from '../blueprintGaragemDaMassa';
import { dividirPavimentoDoBloco, montarPavimentoTipoDoBloco } from '../blueprintPavimentoOrtogonal';
import { protecoesDasEscadas } from '../blueprintGuardaCorpo';
import { dividirPeloEmpreendimento, type AndarDoEmpreendimento } from './andaresDoEmpreendimento';
import { concluirTerreoDeApartamentos } from './terreoDeApartamentos';
import { juntarComOsPavimentos, semOsPavimentos } from './vistaDaTorre';
import { CABINE_PRIMARIA_MM, NOME_DA_CABINE_PRIMARIA, poligonosSeCruzam, reservarCabinePrimaria } from './cabine';
import { fazerChave, pegadasDosPavimentos } from '../blueprintGrafoDeRede';
import { caminhoPorFora, pedacosComCota, pilaresNaFaixa } from './contornoDePilar';
import type { DivisaoDoPavimento } from '../blueprintPavimentoTipoDaMassa';
import { plantasDasUnidades } from '../blueprintPlantaDaUnidade';
import type { Produto, ProdutoDoBloco } from '../blueprintProduto';
import type { Regra } from '../blueprintRegras';
import {
  HIPOTESES_DO_PREDIO_PADRAO,
  ORDEM_DAS_ETAPAS_DO_PREDIO,
  ROTULO_DA_ETAPA_DO_PREDIO,
  type EtapaDoPredio,
  type EtapaDoPredioId,
  type HipotesesDoPredio,
  type OpcoesDoPlanoDoPredio,
  type PlanoDoPredio,
} from './hipoteses';
import { lancarReservatorios, montarCobertura, montarTerreo, nomearTerreo, SALA_BOMBAS, SALA_COMUM, SALA_HALL, SALA_MEDICAO, SALA_MEDICAO_E_BOMBAS, uidDaCobertura, type BaseDoPredio, type ContextoDoPredio } from './terreoECobertura';
import { lancarEstrutura, lancarFundacao, paredesCedemAEstrutura, pendenciaDaEstrutura, pendenciaDaFundacao } from './estrutura';
import { conferirEletricaDoPredio, entradaConjunta, lancarEletrica } from './eletrica';
import { lancarClimatizacao, lancarEletrodutosEPrumada, type ClimatizacaoDoPedido } from './climatizacaoERede';
import { conferirPressaoDaAgua, lancarAguaFria, lancarLoucasEPontos } from './agua';
import { lancarEsgoto, ROTULO_DO_DESVIO } from './esgoto';
import { rebaixarAguaNoForro, redesPorCimaDoDesvio, type RebaixoDaAgua } from './desvios';
import { compatibilizarPredio } from './compatibilizacao';
import { contornarPilaresDasRedesSobPressao } from './contornoDePilar';
import { lancarSubsolos, POTENCIA_DO_EXAUSTOR_W, subsoloDaTorre } from './garagem';
import { lancarDrenagemDaGaragem } from './drenagem';
import { lancarPluvial, lancarPluvialNoChao } from './pluvial';
import { conferirIncendioDoPredio, lancarEquipamentosDeIncendio, lancarHidrantesDoPredio } from './ppci';
import type { HipotesesIncendio } from '../blueprintIncendioClassificacao';
import type { HipotesesPluviais } from '../blueprintPluvial';
import { HIPOTESES_PRESSAO_PADRAO } from '../blueprintPressaoDaRede';

/** O que o prédio lê além do desenho: o bloco, o produto do estudo e a distribuição dele NESTE bloco, e o norte. */
export interface EntradaDoPredio {
  blocoId: ObjectId;
  produto: Produto;
  /** `distribuirProduto(...).blocos` deste bloco; `null` = produto sem tipologia (não há unidade para dividir). */
  doBloco: ProdutoDoBloco | null;
  rotacaoNorteDeg: number | null;
  /** PA5b: o catálogo de evaporadoras e as premissas da carga térmica (do editor, como na casa); ausente = sem climatização. */
  climatizacao?: ClimatizacaoDoPedido | null;
  /** PA7b: as premissas pluviais do estudo (a cidade, a intensidade, a declividade); ausente = as padrão. */
  pluvial?: Partial<HipotesesPluviais> | null;
  /** PA9a: as premissas de incêndio do estudo (o preset, a ocupação, as saídas); ausente = as padrão, com A-2. */
  incendio?: Partial<HipotesesIncendio> | null;
  /**
   * PE2 do prédio pelo Empreendimento (18/11/2026, decisão "Unidades do Empreendimento"): os andares da torre pela ficha
   * (`papelDosAndares`). Presente, o pavimento tipo é dividido nos apartamentos do andar TIPO — o produto do estudo não
   * entra (`doBloco` pode ser null). Ausente = o produto, como antes.
   */
  doEmpreendimento?: { torreId: string; andares: AndarDoEmpreendimento[] } | null;
  /**
   * F5 do gerador de escadas (16/12/2026): as regras do LUGAR da planta (`regrasDoLugar`) — a IT 08 só em MG, o código do
   * município só nele. Ausente = só a semente (planta sem cidade: nada de lei estadual ou municipal suposta).
   */
  regras?: readonly Regra[] | null;
}

/** Por que não dá para gerar o prédio deste bloco; `null` = dá. Os mesmos motivos do painel do bloco. */
/** Os andares de apartamento da ficha abaixo da rua (a Torre B do Garden: o −2 e o −1); vazio = a torre começa no 0. */
export function andaresAbaixoDaRua(entrada: EntradaDoPredio): AndarDoEmpreendimento[] {
  return (entrada.doEmpreendimento?.andares ?? []).filter((a) => a.papel !== 'GARAGEM' && a.numero < 0 && a.unidades.length > 0);
}

/**
 * PE7a: os pavimentos do prédio de OUTRA torre do estudo — o tipo, as cópias (as desvinculadas também), o térreo e a
 * cobertura dos outros blocos, e a garagem lançada dos blocos de garagem deles. O que não é de outra torre (a garagem
 * desta, lançada pelo painel; um pavimento desenhado à mão) continua na vista, como antes.
 */
function pavimentosDasOutrasTorres(desenho: BlueprintModel, b: Bloco): ReadonlySet<ObjectId> {
  const minhaGaragem = subsoloDaTorre(desenho, b);
  const ids = new Set<ObjectId>();
  for (const o of desenho.blocos ?? []) {
    if (o.id === b.id || o.id === minhaGaragem?.id) continue;
    if (o.uso === 'GARAGEM') for (const l of garagemLancada(desenho, o)) ids.add(l.id);
    else {
      for (const id of pavimentosDoPredioDoBloco(desenho, o)) ids.add(id);
      const cob = desenho.levels.find((l) => l.uid === uidDaCobertura(o));
      if (cob) ids.add(cob.id);
    }
  }
  ids.delete(b.levelId);
  return ids;
}

/** PE10: a altura livre mínima presumida para os veículos na garagem (o código de obras da cidade decide: 2,20–2,40 m). */
const ALTURA_LIVRE_DA_GARAGEM_MM = 2300;

/** PE7d: a faixa além do alto da rampa que chega à garagem da outra torre (a chegada, sem vaga). */
const CHEGADA_DA_RAMPA_DA_OUTRA_MM = 5500;

export function motivoParaNaoGerarPredio(model: BlueprintModel, entrada: EntradaDoPredio): string | null {
  const b = (model.blocos ?? []).find((x) => x.id === entrada.blocoId);
  if (!b) return 'O bloco não está mais no desenho.';
  if (b.uso === 'GARAGEM' || b.uso === 'TECNICO' || b.uso === 'LAZER') return 'Bloco sem unidade (garagem, técnico ou lazer): não tem pavimento tipo.';
  const ja = pavimentoTipoMontado(model, b);
  if (ja) return `Pavimento tipo já montado: "${ja.name}". Para refazer, remova esse pavimento (as cópias se desvinculam) e gere de novo.`;
  if (entrada.doEmpreendimento) {
    if (!entrada.doEmpreendimento.andares.some((a) => a.papel === 'TIPO' && a.unidades.length > 0)) return 'A torre do Empreendimento não tem andar com apartamentos (Torres & Unidades).';
    // A torre que começa abaixo da rua (a Torre B do Garden, do −2) se monta desde a PE6 (18/11/2026): o tipo no −2, o
    // técnico na garagem, o esgoto por bombas e o 0 desvinculado com a porta para a rua.
  } else if (!entrada.doBloco || entrada.doBloco.unidades === 0) return 'Defina o produto (Terreno › Massa › Produto): sem tipologias não há unidade para dividir o pavimento.';
  return null;
}

export function planejarPredio(desenho: BlueprintModel, entrada: EntradaDoPredio, hipParcial: Partial<HipotesesDoPredio> = {}, opcoes: OpcoesDoPlanoDoPredio = {}): PlanoDoPredio {
  const motivo = motivoParaNaoGerarPredio(desenho, entrada);
  if (motivo) throw new Error(motivo);
  // PE6a (decisão de 18/11 "A torre começa no −2"): a torre com apartamento abaixo da rua tem TODOS os pisos do bloco — o
  // tipo no 1º (o −2), as cópias até o topo (o 0 também); sem térreo de condomínio; o técnico na garagem mais alta.
  const abaixoDaRua = andaresAbaixoDaRua(entrada).length > 0;
  const hip: HipotesesDoPredio = { ...HIPOTESES_DO_PREDIO_PADRAO, ...hipParcial };
  const b = (desenho.blocos ?? []).find((x) => x.id === entrada.blocoId)!;
  // PE7a (18/11/2026): o motor roda sobre o desenho SEM os pavimentos que já estavam nele — a outra torre do estudo (a
  // Torre A do Garden, quando esta é a B) —, menos o do lote. Cada torre se confere sozinha (a rota, a pressão, o PPCI, a
  // compatibilização não acusam a vizinha), e o kernel aplica cada lote no desenho de uma torre só (sobre a Torre A, a B
  // levava 150 s). Os contadores de id ficam: os comandos valem no desenho inteiro, aplicados uma vez no fim.
  const pavimentosDeFora = pavimentosDasOutrasTorres(desenho, b);
  const original = semOsPavimentos(desenho, pavimentosDeFora);

  const etapas: EtapaDoPredio[] = [];
  const pendencias: PendenciaDoPpci[] = [];
  const decisoes: string[] = [];
  const comandos: Command[] = [];
  const criados: ObjectId[] = [];
  let m = original;
  const etapa = (id: EtapaDoPredioId, situacao: SituacaoDaEtapa, n: number, nota: string | null = null) => {
    etapas.push({ id, rotulo: ROTULO_DA_ETAPA_DO_PREDIO[id], situacao: situacao === 'LANCOU' && n === 0 ? 'NADA_A_FAZER' : situacao, comandos: n, nota });
    opcoes.aoConcluirEtapa?.(etapas[etapas.length - 1], etapas.length, ORDEM_DAS_ETAPAS_DO_PREDIO.length);
  };
  let ultimos: ObjectId[] = [];
  const aplicar = (lote: Command[]): number => {
    if (!lote.length) return 0;
    // Sem o hash de cada lote (PA10a): o do resultado sai uma vez, no fim.
    const r = aplicarLote(m, lote);
    m = r.model;
    comandos.push(...lote);
    criados.push(...r.diff.created);
    ultimos = r.diff.created;
    return lote.length;
  };

  // ── Pavimento tipo: a divisão pelo produto distribuído no andar tipo do bloco, e a montagem com as cópias vivas.
  // PE2: pelo Empreendimento, nos apartamentos do andar TIPO da ficha (o produto do estudo não entra).
  let produtoDoPredio = entrada.produto;
  const avisosDaFicha: string[] = [];
  let dv: DivisaoDoPavimento;
  const tipoDaFicha = entrada.doEmpreendimento?.andares.find((a) => a.papel === 'TIPO');
  if (tipoDaFicha) {
    const d = dividirPeloEmpreendimento(original, b, tipoDaFicha, entrada.produto, entrada.rotacaoNorteDeg, abaixoDaRua ? { ordinalDoTipo: 1 } : {});
    if (!d.ok) throw new Error(d.motivo);
    dv = d.divisao;
    produtoDoPredio = d.produto;
    avisosDaFicha.push(...d.avisos);
  } else {
    const pb = entrada.doBloco!;
    const ord = ordinalDoTipo(original, b);
    const piso = pb.pisos.find((p) => p.ordinal === ord) ?? pb.pisos.find((p) => p.unidades === pb.unidadesPorPavimento);
    if (!piso) throw new Error('O bloco não tem pavimento acima do solo.');
    const r = dividirPavimentoDoBloco({ bloco: b, produto: entrada.produto, porTipologia: piso.porTipologia, nucleoM2: pb.nucleo.m2, elevadores: pb.nucleo.elevadores, ordinalDoTipo: ord, rotacaoNorteDeg: entrada.rotacaoNorteDeg, direcaoDaRua: direcaoDaRua(original) });
    if (!r.ok) throw new Error(r.motivo);
    dv = r.divisao;
  }
  const pisosDaTorre = abaixoDaRua ? pisosDoBloco(original, b) : null;
  const mont = montarPavimentoTipoDoBloco(original, b, dv, {}, { ...(pisosDaTorre ? { pisos: pisosDaTorre } : {}), ...(entrada.regras ? { regras: entrada.regras } : {}) });
  decisoes.push(...dv.decisoes);
  etapa('PAVIMENTO_TIPO', 'LANCOU', aplicar(mont.comandos), `${dv.unidades.length} unidade(s) por andar · ${mont.copias} cópia(s) do tipo${dv.elevadores ? ` · núcleo com ${dv.elevadores} elevador(es)` : ''}`);
  // Com o térreo do prédio, o aviso de que o 1º pavimento "ficou para o projetista" deixa de valer.
  // PE4a/PE5a (18/11/2026, decisão "Técnico na garagem"): a ficha põe apartamento no andar 0 e a torre tem garagem — o
  // andar 0 sai do tipo no fim (`concluirTerreoDeApartamentos`) e o técnico do condomínio vai para a garagem mais alta.
  const andarZero = entrada.doEmpreendimento?.andares.find((a) => a.numero === 0 && a.papel !== 'GARAGEM' && a.unidades.length > 0) ?? null;
  const terreoDeApartamentosPedido = !!andarZero && !!tipoDaFicha && hip.terreo && hip.garagem && !!subsoloDaTorre(original, b) && dv.ordinalDoTipo >= 2;
  const avisosDoTipo = [...avisosDaFicha, ...dv.avisos, ...mont.avisos.filter((a) => !(hip.terreo && /ficou para o projetista: portaria/.test(a)))];
  // PE3: os andares PRÓPRIOS da ficha com apartamento (o térreo da Torre A do Garden) ainda saem como o térreo de hoje,
  // só condomínio — a pendência diz quais apartamentos ficaram fora (entram com o andar próprio, PE4 do plano).
  for (const a of entrada.doEmpreendimento?.andares ?? []) {
    if (a.papel !== 'PROPRIO' || a.unidades.length === 0 || (a.numero === 0 && terreoDeApartamentosPedido)) continue;
    pendencias.push({ grupo: 'NAO_DECIDIDO', texto: `${a.nome}: a ficha tem ${a.unidades.length} apartamento(s) neste andar (${a.unidades.map((u) => u.nome).join(', ')}) — o prédio automático ainda faz este andar só com o condomínio (hall, portaria, medição, bombas); os apartamentos dele ficam para o projetista por enquanto.` });
  }
  const ctx: ContextoDoPredio = {
    get m() {
      return m;
    },
    get criadosNoUltimoLote() {
      return ultimos;
    },
    aplicar,
  };
  const pisos = pisosDaTorre ?? pisosAcimaDoSolo(original, b);
  const copias = m.levels.filter((l) => l.tipoDeId === mont.tipoLevelId).sort((x, y) => x.elevationMm - y.elevationMm);
  const base: BaseDoPredio = { bloco: b, divisao: dv, tipoLevelId: mont.tipoLevelId, ultimoLevelId: copias.length ? copias[copias.length - 1].id : mont.tipoLevelId, pisos, rua: direcaoDaRua(original) };
  const avisosDoPredio: string[] = [];

  // ── Térreo: só quando o tipo é o 2º pavimento (há um piso abaixo dele). Roda antes das plantas — leva o esqueleto.
  let terreo: ReturnType<typeof montarTerreo> | null = null;
  if (!hip.terreo) etapa('TERREO', 'NAO_EXIGIDA', 0, 'Desligado nas hipóteses: o térreo fica para o projetista.');
  else if (abaixoDaRua) etapa('TERREO', 'NAO_EXIGIDA', 0, 'A torre começa abaixo da rua: o andar 0 é cópia do tipo; o técnico do condomínio vai para a garagem mais alta.');
  else if (dv.ordinalDoTipo < 2 || pisos.length < 2) etapa('TERREO', 'NAO_EXIGIDA', 0, 'O bloco tem um pavimento só: o tipo é o térreo.');
  else if (terreoDeApartamentosPedido) {
    terreo = montarTerreo(ctx, base, hip, { soEsqueleto: true });
    etapa('TERREO', 'LANCOU', terreo.comandos, 'O andar 0 é de apartamentos (a ficha): o esqueleto agora; os apartamentos, o hall e a porta no fim; o técnico do condomínio na garagem.');
  } else {
    terreo = montarTerreo(ctx, base, hip);
    avisosDoPredio.push(...terreo.avisos);
    etapa('TERREO', 'LANCOU', terreo.comandos, `${terreo.salas.map((x) => x.nome).join(' · ')}${terreo.acesso ? ' · porta de entrada para a rua' : ''}`);
  }
  let andarZeroLevelId: ObjectId | null = null;
  let cavaleteNaVista: ObjectId | null = null;

  // ── Estrutura (PA4): no tipo, ANTES das plantas (os pilares no esqueleto, não nas divisórias dos apartamentos); a
  // mesma malha no térreo.
  let estrutura: ReturnType<typeof lancarEstrutura> | null = null;
  if (!hip.estrutura) etapa('ESTRUTURA', 'NAO_EXIGIDA', 0, 'Desligada nas hipóteses.');
  else {
    estrutura = lancarEstrutura(ctx, mont.tipoLevelId, terreo?.levelId ?? null);
    for (const a of estrutura.avisos) pendencias.push({ grupo: 'VERIFICACAO', texto: `Estrutura: ${a}` });
    for (const f of estrutura.foraDoPlano) pendencias.push({ grupo: /a menos de uma seção de outro pilar/.test(f) ? 'CONFERIR' : 'VERIFICACAO', texto: `Estrutura: ${f}` });
    etapa(
      'ESTRUTURA',
      'LANCOU',
      estrutura.comandos,
      `${estrutura.pilares} pilar(es), ${estrutura.vigas} viga(s) e ${estrutura.lajes} laje(s) por andar${estrutura.noTerreo ? ', a mesma malha no térreo' : ''}${estrutura.eixos ? ` · ${estrutura.eixos} eixo(s)` : ''}`,
    );
  }

  // ── Garagem no subsolo (PA8a): o bloco de garagem abaixo do solo que contém a torre — depois da estrutura (a malha do
  // térreo desce) e antes da fundação (ela assenta no subsolo mais fundo).
  let subsolos: ReturnType<typeof lancarSubsolos> | null = null;
  const blocoDoSubsolo = subsoloDaTorre(original, b);
  if (!hip.garagem) etapa('SUBSOLOS', 'NAO_EXIGIDA', 0, 'Desligada nas hipóteses.');
  else if (!blocoDoSubsolo) etapa('SUBSOLOS', 'NAO_EXIGIDA', 0, 'O estudo não tem bloco de garagem abaixo do solo sob a torre.');
  else if (!terreo && !abaixoDaRua) {
    pendencias.push({ grupo: 'NAO_DECIDIDO', texto: `Garagem: sem o térreo do prédio, o subsolo "${blocoDoSubsolo.nome}" fica para o projetista (lance as vagas pelo painel do bloco).` });
    etapa('SUBSOLOS', 'NAO_EXIGIDA', 0, 'Sem o térreo, o subsolo fica para o projetista.');
  } else {
    try {
      // PE9: a garagem desta torre sob a de outra torre do estudo (a Torre B do Garden) — a saída de veículos é por lá.
      const saidaPelaOutraTorre = abaixoDaRua && (desenho.blocos ?? []).some((o) => o.uso === 'GARAGEM' && o.id !== blocoDoSubsolo.id && garagemLancada(desenho, o).length > 0);
      subsolos = lancarSubsolos(ctx, base, blocoDoSubsolo, terreo?.levelId ?? mont.tipoLevelId, hip, { salaTecnicaDoCondominio: terreoDeApartamentosPedido || abaixoDaRua, terreoSoLeitura: abaixoDaRua, saidaPelaOutraTorre, regras: entrada.regras });
      pendencias.push(...subsolos.pendencias);
      if (abaixoDaRua && subsolos.salaTecnica) {
        const st = subsolos.salaTecnica;
        terreo = { levelId: st.levelId, comandos: 0, acesso: false, avisos: [], salas: [{ nome: SALA_MEDICAO, numeroDaFatia: '', ponto: st.medicao }, { nome: SALA_BOMBAS, numeroDaFatia: '', ponto: st.bombas }] };
        pendencias.push({ grupo: 'NAO_DECIDIDO', texto: `Andares abaixo da rua (${andaresAbaixoDaRua(entrada).map((a) => a.nome).join(', ')}): a contenção e a impermeabilização das paredes enterradas, a ventilação e a luz dos apartamentos deles ficam para o projetista.` });
      } else if (abaixoDaRua) {
        pendencias.push({ grupo: 'NAO_DECIDIDO', texto: 'Garagem: sem lugar para a sala técnica do condomínio no subsolo mais alto, a medição, a casa de bombas e o reservatório inferior ficam para o projetista.' });
      } else if (terreoDeApartamentosPedido && subsolos.salaTecnica && terreo) {
        const st = subsolos.salaTecnica;
        andarZeroLevelId = terreo.levelId;
        terreo = { levelId: st.levelId, comandos: 0, acesso: false, avisos: [], salas: [{ nome: SALA_MEDICAO, numeroDaFatia: '', ponto: st.medicao }, { nome: SALA_BOMBAS, numeroDaFatia: '', ponto: st.bombas }] };
      } else if (terreoDeApartamentosPedido && terreo) {
        // Sem a sala técnica na garagem: o térreo de sempre (o condomínio nas fatias, a porta), e os apartamentos do andar 0
        // ficam como pendência.
        const comoAntes = nomearTerreo(ctx, base, hip, terreo.levelId);
        terreo = { ...terreo, salas: comoAntes.salas, acesso: comoAntes.acesso };
        avisosDoPredio.push(...comoAntes.avisos);
        pendencias.push({ grupo: 'NAO_DECIDIDO', texto: `${andarZero!.nome}: sem lugar para a sala técnica na garagem, o andar 0 fica com o condomínio; os apartamentos dele na ficha (${andarZero!.unidades.map((u) => u.nome).join(', ')}) ficam para o projetista.` });
      }
      etapa(
        'SUBSOLOS',
        'LANCOU',
        subsolos.comandos,
        `${subsolos.pisos.length} subsolo(s) · ${subsolos.vagas} vaga(s) (o contorno livre levaria ${subsolos.teto}) · ${subsolos.rampas} rampa(s) · ${subsolos.pilaresDaTorre} pilar(es) da torre${subsolos.pilaresDaGaragem ? ` e ${subsolos.pilaresDaGaragem} da malha estendida` : ''} por subsolo`,
      );
    } catch (e) {
      const motivo = e instanceof Error ? e.message : String(e);
      pendencias.push({ grupo: 'SEM_SOLUCAO', texto: `Garagem: ${motivo}.` });
      etapa('SUBSOLOS', 'NAO_RODOU', 0, motivo);
    }
  }

  // ── Fundações (PA4): sob os pilares do pavimento que assenta no chão — o térreo, ou o tipo quando ele É o térreo. Logo
  // depois da estrutura e ANTES das plantas: não dependem delas, e cada comando custa pelo tamanho do modelo (no RL, os
  // 303 comandos levavam 22 s depois das plantas dos 8 andares).
  let fundacao: ReturnType<typeof lancarFundacao> | null = null;
  const noChao = subsolos?.maisFundoLevelId ?? terreo?.levelId ?? (dv.ordinalDoTipo < 2 ? mont.tipoLevelId : null);
  if (!estrutura) etapa('FUNDACOES', 'NAO_EXIGIDA', 0, 'Sem a estrutura, a fundação fica para o projetista.');
  else if (!noChao) etapa('FUNDACOES', 'NAO_EXIGIDA', 0, 'Sem o térreo, o pavimento que assenta no chão fica para o projetista — e a fundação com ele.');
  else {
    fundacao = lancarFundacao(ctx, noChao);
    if (fundacao.comandos) pendencias.push({ grupo: 'VERIFICACAO', texto: pendenciaDaFundacao(pisos.length) });
    else if (fundacao.motivo) pendencias.push({ grupo: 'SEM_SOLUCAO', texto: `Fundações: ${fundacao.motivo}` });
    for (const a of fundacao.avisos) pendencias.push({ grupo: 'VERIFICACAO', texto: `Fundações: ${a}` });
    etapa('FUNDACOES', fundacao.comandos ? 'LANCOU' : 'NAO_RODOU', fundacao.comandos, fundacao.comandos ? `${fundacao.blocos} bloco(s), ${fundacao.estacas} estaca(s), ${fundacao.baldrames} baldrame(s) — pré-dimensionamento` : fundacao.motivo);
  }

  // ── Plantas internas: o gerador da E6.2 em cada unidade do tipo (as cópias recebem pela cópia viva).
  let plantas: PlanoDoPredio['resumo']['plantas'] = null;
  const semFachada: { numero: string; comodos: string[] }[] = [];
  let avisosDasPlantas: string[] = [];
  if (hip.plantas) {
    const pl = plantasDasUnidades(m, (m.blocos ?? []).find((x) => x.id === b.id) ?? b, produtoDoPredio);
    const n = aplicar(pl.comandos);
    const comodos = pl.unidades.reduce((s, u) => s + u.ambientes.length, 0);
    for (const u of pl.unidades) if (u.semFachada.length) semFachada.push({ numero: u.numero, comodos: u.semFachada });
    avisosDasPlantas = pl.avisos;
    plantas = { unidades: pl.unidades.filter((u) => u.ambientes.length > 0).length, comodos, grupos: pl.grupos.length, semFachada: semFachada.length };
    for (const g of pl.grupos) decisoes.push(`Unidades iguais: ${g.origem} → ${g.iguais.map((i) => `${i.numero} ${i.repeticao}`).join(', ')} (edite a planta da origem e a mudança vai para as iguais).`);
    etapa('PLANTAS', 'LANCOU', n, n ? `${plantas.unidades} unidade(s), ${comodos} cômodo(s), ${pl.geracoes} tentativa(s) do gerador` : pl.avisos.join(' ') || null);
  } else etapa('PLANTAS', 'NAO_EXIGIDA', 0, 'Desligada nas hipóteses: as unidades saem só com o perímetro.');
  // Com todas as paredes no lugar, e antes das instalações: cada comando custa pelo tamanho do modelo.
  if (estrutura) paredesCedemAEstrutura(ctx, criados);
  // PE7c (18/11/2026): a PAREDE COMUM com outra torre do estudo (o Garden tem as duas coladas) é cega — as janelas que o
  // gerador pôs no lado do contorno que encosta no bloco da outra torre saem do tipo (as cópias acompanham).
  const outrasTorres = (original.blocos ?? []).filter((x) => x.id !== b.id && x.uso !== 'GARAGEM');
  if (outrasTorres.length) {
    const dSeg = (p: { x: number; y: number }, q: { x: number; y: number }, r: { x: number; y: number }) => {
      const L2 = (r.x - q.x) ** 2 + (r.y - q.y) ** 2;
      const t = L2 ? Math.max(0, Math.min(1, ((p.x - q.x) * (r.x - q.x) + (p.y - q.y) * (r.y - q.y)) / L2)) : 0;
      return Math.hypot(p.x - (q.x + (r.x - q.x) * t), p.y - (q.y + (r.y - q.y) * t));
    };
    // A altura de cada torre (do piso mais baixo ao teto do último, com a garagem dela embaixo): a janela do tipo só sai
    // se a outra cobre TODOS os andares desta — o tipo repete nas cópias (revisão do PR #587).
    const elevDoLote = original.levels.find((l) => l.id === b.levelId)?.elevationMm ?? 0;
    const alturaDe = (o: Bloco) => {
      const g = subsoloDaTorre(original, o);
      const base = elevDoLote + Math.min(o.cotaBaseMm, g ? g.cotaBaseMm : o.cotaBaseMm);
      return { base, topo: elevDoLote + o.cotaBaseMm + o.pavimentos * o.peDireitoMm };
    };
    const minha = { base: Math.min(...pisos), topo: Math.max(...pisos) + b.peDireitoMm };
    // Pelo CENTRO da janela (e não pelo meio da parede): a parede mais longa que o contato tem janela dos dois lados dele.
    const centroDaJanela = (o: (typeof m.openings)[number], w: { a: Point; b: Point }) => {
      const L = Math.hypot(w.b.x - w.a.x, w.b.y - w.a.y) || 1;
      const t = (o.offsetMm + o.widthMm / 2) / L;
      return { x: w.a.x + (w.b.x - w.a.x) * t, y: w.a.y + (w.b.y - w.a.y) * t };
    };
    const encostaEm = (p: { x: number; y: number }) => outrasTorres.find((o) => o.pontos.some((q, i) => dSeg(p, q, o.pontos[(i + 1) % o.pontos.length]) < 400));
    const proprios = new Set(m.levels.filter((l) => l.tipoDeId === undefined && l.id !== b.levelId).map((l) => l.id));
    const tirar: { id: ObjectId; torre: string }[] = [];
    const emParte = new Set<string>();
    for (const o of m.openings) {
      if (o.kind === 'door') continue;
      const w = m.walls.find((x) => x.id === o.wallId);
      const outra = w && proprios.has(w.levelId) ? encostaEm(centroDaJanela(o, w)) : undefined;
      if (!outra) continue;
      const h = alturaDe(outra);
      if (h.base <= minha.base && h.topo >= minha.topo) tirar.push({ id: o.id, torre: outra.nome });
      else emParte.add(outra.nome);
    }
    if (emParte.size) pendencias.push({ grupo: 'CONFERIR', texto: `Parede comum com a ${[...emParte].join(', ')}: a outra torre cobre só parte da altura desta — as janelas do tipo nesse lado ficaram (elas dão para a outra torre nos andares em que ela encosta); confira e feche à mão nesses andares.` });
    if (tirar.length) {
      aplicar(tirar.map((x): Command => ({ type: 'DeleteOpening', openingId: x.id })));
      const torres = [...new Set(tirar.map((x) => x.torre))].join(', ');
      pendencias.push({ grupo: 'CONFERIR', texto: `Parede comum com a ${torres}: ${tirar.length} janela(s) do tipo saíram (a fachada encosta na outra torre e é cega) — os cômodos que dependiam delas ficam sem janela nesse lado; confira a ventilação e a luz.` });
    }
  }

  // ── Cobertura: sobre o último andar. Sem o térreo, o elevador do tipo passa a parar no último andar com unidades (a
  // casa de máquinas assenta na laje da cobertura); com ele, o núcleo do térreo já para lá.
  let cobertura: ReturnType<typeof montarCobertura> | null = null;
  if (!hip.cobertura) etapa('COBERTURA', 'NAO_EXIGIDA', 0, 'Desligada nas hipóteses.');
  else {
    const lajeDaEstrutura = !!estrutura && estrutura.lajes > 0;
    cobertura = montarCobertura(ctx, base, hip, !lajeDaEstrutura);
    if (!terreo) cobertura.comandos += aplicar((m.nucleos ?? []).filter((x) => x.levelId === mont.tipoLevelId && x.tipo === 'ELEVADOR').map((x): Command => ({ type: 'SetNucleoProps', nucleoId: x.id, ateLevelId: base.ultimoLevelId })));
    avisosDoPredio.push(...cobertura.avisos);
    const laje = lajeDaEstrutura ? 'a laje é a do teto do último andar (estrutura)' : `laje de ${hip.espessuraDaLajeMm} mm`;
    etapa('COBERTURA', 'LANCOU', cobertura.comandos, `Piso a ${(cobertura.cotaMm / 1000).toLocaleString('pt-BR')} m, ${laje}, platibanda de ${hip.alturaDaPlatibandaMm} mm`);
  }

  // ── Proteções das escadas (F4c-2b): todas já existem (tipo e cópias, térreo, subsolos, cobertura). A mesma função da
  // tela e da casa; o andar cópia recebe o corrimão do tipo pela cópia viva.
  {
    const protecoes = protecoesDasEscadas(m);
    const corrimaos = protecoes.filter((c) => c.type === 'AddGuardaCorpo' && c.tipo === 'CORRIMAO').length;
    const n = aplicar(protecoes);
    etapa('PROTECOES_DAS_ESCADAS', 'LANCOU', n, n ? `${corrimaos} corrimão(s) e ${protecoes.length - corrimaos} guarda-corpo(s) no furo` : (m.stairs ?? []).length ? null : 'Sem escada no desenho.');
  }

  // ── Reservatórios: depois das plantas (a população vem dos dormitórios de todos os andares).
  let reservacao: PlanoDoPredio['resumo']['reservacao'] = null;
  if (!terreo && !cobertura) etapa('RESERVATORIOS', 'NAO_EXIGIDA', 0, 'Sem térreo nem cobertura, os reservatórios ficam para o projetista.');
  else {
    const bombas = terreo?.salas.find((x) => x.nome === SALA_BOMBAS || x.nome === SALA_MEDICAO_E_BOMBAS)?.ponto ?? null;
    const r = lancarReservatorios(ctx, base, hip, terreo ? { levelId: terreo.levelId, bombas } : null, cobertura ? { levelId: cobertura.levelId } : null);
    avisosDoPredio.push(...r.avisos);
    if (r.totalL > 0) {
      reservacao = { pessoas: r.pessoas, totalL: r.totalL, inferiorL: r.inferiorL, superiorL: r.superiorL };
      decisoes.push(`Reservação: ${r.texto} Volumes declarados (moldados in loco); a ligação da água é da fase da água fria.`);
    }
    etapa('RESERVATORIOS', r.totalL > 0 ? 'LANCOU' : 'NAO_RODOU', r.comandos, r.totalL > 0 ? r.texto : 'Sem população contada.');
  }

  // ── Elétrica coletiva (PA5): ANTES da marca do tipo — sem ela cada comando no tipo custa ~13 ms, com ela ~21 ms (re-deriva
  // as cópias); a marca, depois, copia tudo numa sincronização só.
  let eletrica: ReturnType<typeof lancarEletrica> | null = null;
  if (!hip.eletrica) etapa('ELETRICA', 'NAO_EXIGIDA', 0, 'Desligada nas hipóteses.');
  else {
    const medicao = terreo?.salas.find((x) => x.nome === SALA_MEDICAO || x.nome === SALA_MEDICAO_E_BOMBAS)?.ponto ?? null;
    const bombasNoTerreo = terreo?.salas.find((x) => x.nome === SALA_BOMBAS || x.nome === SALA_MEDICAO_E_BOMBAS)?.ponto ?? null;
    eletrica = lancarEletrica(ctx, base, terreo ? { levelId: terreo.levelId, medicao, bombas: bombasNoTerreo } : null, cobertura ? { levelId: cobertura.levelId } : null, (subsolos?.eletrica ?? []).map((x) => ({ ...x, potenciaDoExaustorW: POTENCIA_DO_EXAUSTOR_W })));
    for (const a of eletrica.avisos) pendencias.push({ grupo: 'CONFERIR', texto: `Elétrica: ${a}` });
    etapa(
      'ELETRICA',
      'LANCOU',
      eletrica.comandos,
      `${eletrica.quadros} QD(s) e ${eletrica.circuitos} circuito(s) por andar · ${eletrica.servico.circuitos} circuito(s) de serviço${eletrica.garagem.length ? ` (na garagem: ${eletrica.garagem.reduce((s, x) => s + x.luzes, 0)} luz(es) e ${eletrica.garagem.reduce((s, x) => s + x.exaustores, 0)} exaustor(es), um QDG por subsolo)` : ''} · ${eletrica.medidores} medidor(es) · ${eletrica.drs} DR(s)`,
    );
  }

  // ── Climatização (PA5b): no tipo, cada ponto de ar no QD da unidade — também antes da marca.
  let splits: number | null = null;
  if (!eletrica || !hip.climatizacao) etapa('CLIMATIZACAO', 'NAO_EXIGIDA', 0, !eletrica ? 'Sem a elétrica, a climatização fica para o projetista.' : 'Desligada nas hipóteses.');
  else {
    const c = lancarClimatizacao(ctx, base, entrada.climatizacao ?? null);
    pendencias.push(...c.pendencias);
    if (c.motivo && !c.comandos) pendencias.push({ grupo: 'PREMISSA', texto: `Climatização: ${c.motivo}` });
    splits = c.equipamentos;
    etapa('CLIMATIZACAO', c.comandos ? 'LANCOU' : 'NAO_RODOU', c.comandos, c.comandos ? `${c.equipamentos} split(s) no tipo — cada andar repete` : c.motivo);
  }
  // ── Água fria (PA6): as louças e os pontos no tipo, e a rede da rua à torneira — também antes da marca.
  let agua: ReturnType<typeof lancarAguaFria> | null = null;
  let pontosDaAgua = 0;
  if (!hip.agua) {
    etapa('LOUCAS', 'NAO_EXIGIDA', 0, 'Desligada nas hipóteses.');
    etapa('AGUA_FRIA', 'NAO_EXIGIDA', 0, 'Desligada nas hipóteses.');
  } else if (!hip.plantas) {
    etapa('LOUCAS', 'NAO_EXIGIDA', 0, 'Sem as plantas das unidades não há cômodo para as louças.');
    etapa('AGUA_FRIA', 'NAO_EXIGIDA', 0, 'Sem as plantas das unidades não há ponto de água.');
  } else {
    const lou = lancarLoucasEPontos(ctx, base);
    pendencias.push(...lou.pendencias);
    pontosDaAgua = lou.pontos;
    etapa('LOUCAS', 'LANCOU', lou.comandos, `${lou.pecas} peça(s) de mobiliário e ${lou.pontos} ponto(s) de água e esgoto no tipo — cada andar repete`);
    // PE7b: UMA entrada de água no lote — com outra torre já no estudo, o alimentador desta parte do cavalete de lá: um
    // hidrômetro no MESMO ponto da rua entra na vista (o planejador toma o primeiro hidrômetro pela entrada) e sai na
    // junção, onde o cavalete da outra torre já está.
    const cavaleteDeFora = pavimentosDeFora.size ? desenho.terminais.find((t) => t.tipoHidraulico === 'HIDROMETRO' && t.disciplina === 'AGUA_FRIA' && !t.unidadeId) : undefined;
    if (cavaleteDeFora && !m.terminais.some((t) => t.tipoHidraulico === 'HIDROMETRO' && t.disciplina === 'AGUA_FRIA')) {
      const maisBaixo = [...m.levels].sort((x, y) => x.elevationMm - y.elevationMm)[0];
      const cotaAbs = (desenho.levels.find((l) => l.id === cavaleteDeFora.levelId)?.elevationMm ?? 0) + cavaleteDeFora.cotaMm;
      aplicar([{ type: 'AddTerminal', levelId: maisBaixo.id, disciplina: 'AGUA_FRIA', tipo: cavaleteDeFora.tipo, at: { ...cavaleteDeFora.at }, cotaMm: cotaAbs - maisBaixo.elevationMm, tipoHidraulico: 'HIDROMETRO', sugerida: true } as Command]);
      cavaleteNaVista = ultimos[0] ?? null;
    }
    agua = lancarAguaFria(ctx, base, terreo ? { levelId: terreo.levelId } : null, cobertura ? { levelId: cobertura.levelId } : null, 1 + mont.copias);
    pendencias.push(...agua.pendencias);
    etapa(
      'AGUA_FRIA',
      agua.hidrometros ? 'LANCOU' : 'NAO_RODOU',
      agua.comandos,
      agua.hidrometros
        ? `${agua.hidrometros} hidrômetro(s) por andar · coluna DN ${agua.colunaDnMm}${agua.recalque ? ` · recalque DN ${agua.recalque.dnMm}, ${agua.recalque.motorCv.toLocaleString('pt-BR')} cv` : ''}${agua.rtiL ? ` · reserva de incêndio de ${(agua.rtiL / 1000).toLocaleString('pt-BR')} m³` : ''}`
        : agua.pendencias.find((x) => x.grupo === 'SEM_SOLUCAO')?.texto ?? null,
    );
  }

  // ── Esgoto e ventilação (PA7a): os ramais das unidades e os tubos de queda no tipo — também antes da marca.
  let esgoto: ReturnType<typeof lancarEsgoto> | null = null;
  let rebaixoDaAgua: RebaixoDaAgua | null = null;
  if (!hip.esgoto) etapa('ESGOTO', 'NAO_EXIGIDA', 0, 'Desligado nas hipóteses.');
  else if (!agua) etapa('ESGOTO', 'NAO_EXIGIDA', 0, 'Sem a água, não há louças para o esgoto.');
  else {
    esgoto = lancarEsgoto(ctx, base, terreo ? { levelId: terreo.levelId } : null, cobertura ? { levelId: cobertura.levelId } : null, 1 + mont.copias);
    pendencias.push(...esgoto.pendencias);
    // PA23: a água (e o incêndio) do térreo que cruza o desvio do esgoto na mesma altura passa por cima dele.
    if (terreo) {
      const porCima = redesPorCimaDoDesvio(m, terreo.levelId, ROTULO_DO_DESVIO);
      if (porCima.comandos.length) {
        esgoto.comandos += aplicar(porCima.comandos);
        pendencias.push({ grupo: 'CONFERIR', texto: `Térreo: ${porCima.trechos} trecho(s) de água ou incêndio cruzam o desvio do esgoto na mesma altura — passam por cima dele no cruzamento (sobem antes e descem depois); confira o ponto alto (ar na tubulação) com o projetista.` });
      }
    }
    // PA10b: nos banheiros, lavabos e área de serviço a água corre no forro REBAIXADO, abaixo dos ramais de esgoto do
    // andar de cima (no forro comum as duas redes se cruzavam); PA12: e nos cômodos secos por onde passa ramal do andar de
    // cima, logo abaixo dele. Cada andar repete pela cópia viva.
    rebaixoDaAgua = rebaixarAguaNoForro(ctx, mont.tipoLevelId);
    // PA22c (decisão do usuário 4a): a água do tipo por fora dos pilares (no RL, a 2,47 m pelo pilar da parede) — antes
    // dos eletrodutos, que veem o caminho novo.
    aplicar(contornarPilaresDasRedesSobPressao(m, [mont.tipoLevelId]).comandos);
    if (rebaixoDaAgua.trechos) {
      const m = (mm: number) => (mm / 1000).toLocaleString('pt-BR');
      const r = rebaixoDaAgua;
      pendencias.push({
        grupo: 'CONFERIR',
        texto: `Água fria: nos ${r.comodos} cômodo(s) molhado(s) de cada andar (banheiros, lavabos, área de serviço) a água corre a ${m(r.cotaMm)} m do piso, abaixo dos ramais de esgoto do andar de cima — o forro rebaixado neles (o programa admite 2,30 m de pé-direito)${r.comodosSecos ? `; nos ${r.comodosSecos} cômodo(s) seco(s) por onde passa ramal do andar de cima (cozinha, circulação, sala, dormitórios), a ${m(r.cotaSecoMm)} m — logo abaixo do ramal, que já pede forro ali, com 2,50 m livres (NBR 15575)` : ''}; nos outros cômodos, na faixa de sempre.${r.contornos ? ` ${r.contornos} trecho(s) de água rebaixada contornam em planta um tubo de queda.` : ''}`,
      });
    }
    const maior = Math.max(0, ...esgoto.tubos.map((t) => t.dnMm));
    etapa(
      'ESGOTO',
      esgoto.tubos.length ? 'LANCOU' : 'NAO_RODOU',
      esgoto.comandos + rebaixoDaAgua.comandos,
      esgoto.tubos.length
        ? `${esgoto.tubos.length} tubo(s) de queda por andar (até DN ${maior}), ${esgoto.uhcPorAndar} UHC por andar${esgoto.coletor ? ` · coletor DN ${esgoto.coletor.dnMm} a ${esgoto.coletor.declividadePct.toLocaleString('pt-BR')} %` : ''}${rebaixoDaAgua.trechos ? ` · a água no forro rebaixado de ${rebaixoDaAgua.comodos} cômodo(s) molhado(s)${rebaixoDaAgua.comodosSecos ? ` e ${rebaixoDaAgua.comodosSecos} seco(s) sob o ramal de cima` : ''}` : ''}`
        : esgoto.pendencias.find((x) => x.grupo === 'SEM_SOLUCAO')?.texto ?? null,
    );
  }

  // ── Pluvial da cobertura (PA7b): os condutores verticais no tipo — também antes da marca.
  let pluvial: ReturnType<typeof lancarPluvial> | null = null;
  if (!hip.pluvial) etapa('PLUVIAL', 'NAO_EXIGIDA', 0, 'Desligado nas hipóteses.');
  else if (!cobertura) etapa('PLUVIAL', 'NAO_EXIGIDA', 0, 'Sem a cobertura, o pluvial fica para o projetista.');
  else {
    pluvial = lancarPluvial(ctx, base, terreo && !andarZeroLevelId && !abaixoDaRua ? { levelId: terreo.levelId } : null, { levelId: cobertura.levelId }, entrada.pluvial ?? null, { chaoDepois: !!andarZeroLevelId || (abaixoDaRua && !!andarZero), ...(abaixoDaRua && andarZero ? { verticalDaCoberturaAteMm: 0 } : {}) });
    pendencias.push(...pluvial.pendencias);
    etapa('PLUVIAL', 'LANCOU', pluvial.comandos, `${pluvial.condutores.length} condutor(es) DN ${pluvial.condutores[0]?.dnMm ?? '—'} · ${Math.round(pluvial.vazaoLMin).toLocaleString('pt-BR')} L/min de ${Math.round(pluvial.areaM2).toLocaleString('pt-BR')} m² a ${pluvial.intensidadeMmH} mm/h`);
  }

  // ── Eletrodutos e a prumada no shaft (PA5b). PA13: DEPOIS da água, do esgoto e do pluvial — junto da laje, a rede
  // desvia das prumadas, dos ramais do andar de cima e das descidas das louças, que precisam existir para ela ver.
  let rede: ReturnType<typeof lancarEletrodutosEPrumada> | null = null;
  if (!eletrica) etapa('ELETRODUTOS', 'NAO_EXIGIDA', 0, 'Sem a elétrica.');
  else {
    rede = lancarEletrodutosEPrumada(ctx, base, terreo?.levelId ?? null);
    for (const a of new Set(rede.avisos)) pendencias.push({ grupo: 'CONFERIR', texto: `Eletrodutos: ${a}` });
    etapa('ELETRODUTOS', 'LANCOU', rede.comandos, `${rede.eletrodutos} trecho(s) de eletroduto${rede.bitolasAumentadas ? ` (${rede.bitolasAumentadas} com o diâmetro aumentado pela ocupação)` : ''} · prumada em ${rede.prumadas} pavimento(s)`);
  }

  // ── A drenagem da garagem (PA8c): depois do esgoto (o recalque chega à caixa de inspeção dele) e da elétrica (as bombas
  // no quadro da garagem); antes dos equipamentos de incêndio — o circuito das bombas pega os pontos soltos do subsolo, e a
  // alimentação das luminárias de emergência fica fora de circuito, como nos outros andares.
  let drenagem: ReturnType<typeof lancarDrenagemDaGaragem> | null = null;
  if (!subsolos) etapa('DRENAGEM_DA_GARAGEM', 'NAO_EXIGIDA', 0, 'Sem subsolo.');
  else if (!hip.esgoto || !terreo) etapa('DRENAGEM_DA_GARAGEM', 'NAO_EXIGIDA', 0, 'Sem o esgoto, a drenagem da garagem fica para o projetista.');
  else {
    drenagem = lancarDrenagemDaGaragem(ctx, subsolos, terreo.levelId);
    pendencias.push(...drenagem.pendencias);
    etapa(
      'DRENAGEM_DA_GARAGEM',
      'LANCOU',
      drenagem.comandos,
      `${drenagem.ralos} ralo(s) e ${drenagem.canaletas} canaleta(s) · caixa separadora${drenagem.bombas ? ` · poço com ${drenagem.bombas} bombas${drenagem.recalque ? ', recalque à caixa de inspeção do térreo' : ''}` : ' · acima da rede (gravidade)'}`,
    );
  }

  // ── Equipamentos de incêndio de cada andar (PA9b): no tipo, antes da marca — pelos motores do PPCI da planta, numa vista
  // sem os andares copiados.
  let equipamentos: ReturnType<typeof lancarEquipamentosDeIncendio> | null = null;
  if (!hip.incendio) etapa('EQUIPAMENTOS_DE_INCENDIO', 'NAO_EXIGIDA', 0, 'Desligado nas hipóteses.');
  else {
    try {
      equipamentos = lancarEquipamentosDeIncendio(ctx, terreo?.levelId ?? mont.tipoLevelId, base.ultimoLevelId, new Set(copias.map((l) => l.id)), mont.tipoLevelId, entrada.incendio ?? null);
      pendencias.push(...equipamentos.pendencias);
      const nomes = Object.entries(equipamentos.pecas).map(([k, n]) => `${n} ${k.toLowerCase().replace(/_/g, ' ')}`);
      etapa('EQUIPAMENTOS_DE_INCENDIO', 'LANCOU', equipamentos.comandos, nomes.length ? `${nomes.join(' · ')} no tipo, no térreo e na cobertura — cada andar repete os do tipo` : null);
    } catch (e) {
      const motivo = e instanceof Error ? e.message : String(e);
      pendencias.push({ grupo: 'SEM_SOLUCAO', texto: `Equipamentos de incêndio: ${motivo} — lance pelo PPCI da planta.` });
      etapa('EQUIPAMENTOS_DE_INCENDIO', 'NAO_RODOU', 0, motivo);
    }
  }

  // ── Hidrantes (PA9c): os hidrantes, a coluna de incêndio empilhada, a bomba na cobertura e o registro de recalque.
  let hidrantes: ReturnType<typeof lancarHidrantesDoPredio> | null = null;
  if (!hip.incendio) etapa('HIDRANTES', 'NAO_EXIGIDA', 0, 'Desligado nas hipóteses.');
  else {
    try {
      hidrantes = lancarHidrantesDoPredio(ctx, terreo?.levelId ?? mont.tipoLevelId, base.ultimoLevelId, new Set(copias.map((l) => l.id)), mont.tipoLevelId, cobertura ? { levelId: cobertura.levelId } : null, entrada.incendio ?? null);
      pendencias.push(...hidrantes.pendencias);
      const h = hidrantes.hidrantes;
      etapa(
        'HIDRANTES',
        hidrantes.comandos ? 'LANCOU' : 'NAO_EXIGIDA',
        hidrantes.comandos,
        hidrantes.comandos ? `${h.tipo} hidrante(s) por andar, ${h.terreo} no térreo e ${h.cobertura} na cobertura · coluna de incêndio no tipo${hidrantes.bomba ? ' · bomba na cobertura' : ''}${hidrantes.recalque ? ' · registro de recalque no passeio' : ''}` : 'A classificação não exige hidrantes.',
      );
    } catch (e) {
      const motivo = e instanceof Error ? e.message : String(e);
      pendencias.push({ grupo: 'SEM_SOLUCAO', texto: `Hidrantes: ${motivo} — lance pelo PPCI da planta.` });
      etapa('HIDRANTES', 'NAO_RODOU', 0, motivo);
    }
  }

  // ── PA22b (decisão do usuário 4a): os tubos sob pressão do lote, do térreo, da cobertura e dos subsolos por fora dos
  // pilares — o alimentador e a rede de incêndio enterrados a −0,30 m passavam pelo pé do pilar do térreo (R4).
  aplicar(contornarPilaresDasRedesSobPressao(m, m.levels.filter((l) => l.id !== mont.tipoLevelId && !l.tipoDeId).map((l) => l.id)).comandos);

  // ── O tipo leva as instalações aos andares (PA1): as fases seguintes desenham no tipo e os andares acompanham.
  etapa('INSTALACOES_NO_TIPO', 'LANCOU', aplicar([{ type: 'SetLevelProps', levelId: mont.tipoLevelId, copiaInstalacoes: true }]), 'Pontos, trechos, quadros e circuitos desenhados no tipo vão às cópias.');
  // PE4a: o andar 0 de apartamentos — a cópia do tipo, desvinculada, sem os apartamentos que a ficha não tem nele.
  let andarZeroConcluido: ReturnType<typeof concluirTerreoDeApartamentos> | null = null;
  // PE6c (decisão de 18/11 "Desvincular o 0"): na torre que começa abaixo da rua o 0 é cópia do tipo — desvinculado aqui,
  // com os apartamentos da ficha como unidades e o corredor junto do núcleo como hall, com a porta para a rua.
  const zeroDaTorreAbaixo = abaixoDaRua && andarZero && tipoDaFicha ? m.levels.find((l) => l.tipoDeId === mont.tipoLevelId && l.elevationMm === 0)?.id ?? null : null;
  if (zeroDaTorreAbaixo && andarZero && tipoDaFicha) {
    const za = concluirTerreoDeApartamentos(ctx, base, hip, zeroDaTorreAbaixo, tipoDaFicha, andarZero, { jaECopia: true });
    decisoes.push(`Andar 0 (a torre começa abaixo da rua): a cópia do tipo desvinculada para a entrada — ${za.unidades.length ? `as unidades ${za.unidades.join(', ')} da ficha nas posições do tipo` : 'os apartamentos do tipo'}${za.acesso ? ', o corredor junto do núcleo como hall, com a porta para a rua' : ''}.`);
    avisosDoPredio.push(...za.avisos);
    andarZeroConcluido = za;
    pendencias.push({ grupo: 'CONFERIR', texto: `Andar 0 (a torre começa abaixo da rua): a cópia do tipo desvinculada para a entrada — ${za.unidades.length ? `${za.unidades.join(', ')} da ficha nas posições do tipo, ` : ''}${za.acesso ? 'o corredor junto do núcleo como hall, com a porta para a rua' : 'sem a porta para a rua'}; o que mudar no tipo daqui em diante não chega mais ao 0.` });
    if (!za.acesso) pendencias.push({ grupo: 'NAO_DECIDIDO', texto: 'Andar 0: a porta para a rua não coube no hall (o corredor junto do núcleo) — desenhe a entrada da torre.' });
    // PE7b: o chão do pluvial no 0 desvinculado (a cópia traz o vertical até a junção), como no térreo de apartamentos.
    if (pluvial) {
      const chao = lancarPluvialNoChao(ctx, { levelId: zeroDaTorreAbaixo }, pluvial.condutores, pluvial.vazaoLMin, entrada.pluvial ?? null, { verticalCopiado: true });
      pendencias.push(...chao.pendencias);
      pendencias.push({ grupo: 'CONFERIR', texto: 'Pluvial: os condutores descem da cobertura ao chão do andar 0 (a cota da rua) num trecho só, por fora da fachada — não passam pelos andares abaixo da rua; eles não aparecem na planta de cada andar (só na cobertura).' });
      pluvial = { ...pluvial, comandos: pluvial.comandos + chao.comandos, dnHorizontalMm: chao.dnHorizontalMm };
    }
  }
  else if (abaixoDaRua) {
    pendencias.push({ grupo: 'NAO_DECIDIDO', texto: 'Andar 0: a torre começa abaixo da rua e não tem andar de apartamentos na cota da rua (ou a ficha não põe apartamento nele) — a entrada pela rua e a saída da rota de fuga ficam para o projetista.' });
    // PE9: o chão do pluvial esperava o 0 desvinculado — sem ele, os condutores ficavam sem chão e sem aviso.
    if (pluvial) pendencias.push({ grupo: 'NAO_DECIDIDO', texto: 'Pluvial: sem andar na cota da rua, a descida dos condutores ao terreno (caixas de areia e a saída) fica para o projetista.' });
  }
  if (andarZeroLevelId && andarZero && tipoDaFicha) {
    const za = concluirTerreoDeApartamentos(ctx, base, hip, andarZeroLevelId, tipoDaFicha, andarZero);
    decisoes.push(`Andar 0 de apartamentos (a ficha): mantém ${za.mantidos.join(', ')} do tipo; ${za.tirados.length ? `${za.tirados.join(', ')} viram o hall de entrada e a área comum` : 'nenhum apartamento sai'}${za.acesso ? ', com a porta para a rua' : ''}.`);
    avisosDoPredio.push(...za.avisos);
    andarZeroConcluido = za;
    // PE4b: o chão do pluvial no andar 0 — agora que ele é a cópia desvinculada (com o vertical do tipo até a junção).
    if (pluvial) {
      const chao = lancarPluvialNoChao(ctx, { levelId: andarZeroLevelId }, pluvial.condutores, pluvial.vazaoLMin, entrada.pluvial ?? null, { verticalCopiado: true });
      pendencias.push(...chao.pendencias);
      pluvial = { ...pluvial, comandos: pluvial.comandos + chao.comandos, dnHorizontalMm: chao.dnHorizontalMm };
    }
    pendencias.push({ grupo: 'CONFERIR', texto: `Andar 0: os apartamentos ${andarZero.unidades.map((u) => u.nome).join(', ')} da ficha ocupam as posições dos do tipo (${za.mantidos.join(', ')}) — mesma planta e instalações${za.unidades.length ? `; viraram as unidades ${za.unidades.join(', ')} do kernel, com o QD, o hidrômetro e o medidor de cada uma` : ''}.` });
  }

  // ── A pressão da água fria (PA6): só agora a rede do superior chega a todos os andares.
  let pressao: ReturnType<typeof conferirPressaoDaAgua> | null = null;
  if (!agua?.hidrometros) etapa('PRESSAO_DA_AGUA', 'NAO_EXIGIDA', 0, 'Sem a rede de água fria.');
  else {
    pressao = conferirPressaoDaAgua(ctx, base, agua.ramais, { ...HIPOTESES_PRESSAO_PADRAO, qMaxDoHidrometroM3h: agua.qMaxDoHidrometroM3h });
    pendencias.push(...pressao.pendencias);
    const kpa = (v: number | null) => (v == null ? '—' : `${Math.round(v)} kPa`);
    etapa(
      'PRESSAO_DA_AGUA',
      pressao.comandos ? 'LANCOU' : 'CALCULOU',
      pressao.comandos,
      `${pressao.pontos} ponto(s): dinâmica mínima ${kpa(pressao.dinamicaMinKpa)}, estática máxima ${kpa(pressao.estaticaMaxKpa)}${pressao.pressurizador ? ' · pressurizador no superior' : ''}${pressao.vrp ? ' · VRP no ramal de cada unidade' : ''}`,
    );
  }

  // ── Incêndio (PA9a): no modelo FINAL — a classificação, as exigências e a rota de fuga de todos os andares.
  let incendio: ReturnType<typeof conferirIncendioDoPredio> | null = null;
  if (!hip.incendio) etapa('INCENDIO', 'NAO_EXIGIDA', 0, 'Desligado nas hipóteses.');
  else {
    incendio = conferirIncendioDoPredio(m, andarZeroLevelId ?? zeroDaTorreAbaixo ?? terreo?.levelId ?? mont.tipoLevelId, base.ultimoLevelId, entrada.incendio ?? null);
    pendencias.push(...incendio.pendencias);
    const semRota = incendio.rota.andares.reduce((s, a) => s + a.semRota, 0);
    etapa(
      'INCENDIO',
      'CALCULOU',
      0,
      `${incendio.divisao ?? '?'}, ${incendio.alturaM.toLocaleString('pt-BR')} m, ${Math.round(incendio.areaM2).toLocaleString('pt-BR')} m² · ${incendio.exigidas.length} medida(s) exigida(s) · rota ${semRota ? `faltando em ${semRota} ambiente(s)` : `em todos os ${incendio.rota.andares.length} pavimento(s)`}`,
    );
  }

  // ── Conferência: o que a divisão, a montagem e as plantas não resolveram vira pendência.
  for (const a of avisosDoTipo) pendencias.push({ grupo: 'CONFERIR', texto: `Pavimento tipo: ${a}` });
  for (const a of avisosDasPlantas) pendencias.push({ grupo: 'CONFERIR', texto: `Plantas: ${a}` });
  for (const a of avisosDoPredio) pendencias.push({ grupo: /população/.test(a) ? 'PREMISSA' : 'CONFERIR', texto: a });
  // PA5: a elétrica conferida DEPOIS da cópia viva — a entrada do QGBT soma os QDs de todos os andares.
  let resumoDaEletrica: PlanoDoPredio['resumo']['eletrica'] = null;
  if (eletrica?.qgbtId) {
    const { entrada, nbr } = conferirEletricaDoPredio(m, eletrica.qgbtId);
    for (const a of entrada?.achados ?? []) pendencias.push({ grupo: a.nivel === 'FALTA' ? 'VERIFICACAO' : 'CONFERIR', texto: `Entrada de energia (QGBT): ${a.mensagem}` });
    // A demanda acima da maior categoria do padrão de BAIXA tensão não é defeito do desenho: o prédio pede entrada em média
    // tensão — a decisão é do projeto com a concessionária.
    if (entrada && !entrada.categoria) pendencias.push({ grupo: 'NAO_DECIDIDO', texto: `Entrada de energia: ${entrada.demandaKva.toLocaleString('pt-BR', { maximumFractionDigits: 1 })} kVA de demanda passam do padrão de baixa tensão — um prédio deste porte pede entrada em MÉDIA tensão (cabine/subestação): projeto com a concessionária.` });
    // PE10 (decisão do usuário "Reservar a cabine de média tensão"): a cabine primária no 1º subsolo, junto da frente — a
    // entrada é desta torre (com outra torre no estudo, a energia desta vem de lá: sem cabine aqui).
    if (entrada && !entrada.categoria && !pavimentosDeFora.size && subsolos?.pisos.length && blocoDoSubsolo && !m.spaces.some((x) => x.name === NOME_DA_CABINE_PRIMARIA)) {
      const piso = subsolos.pisos[0];
      const cab = reservarCabinePrimaria(ctx, piso.levelId, blocoDoSubsolo.pontos as Point[], base.rua, subsolos.salaTecnica ? [subsolos.salaTecnica.anel] : []);
      const k = pendencias.findIndex((x) => x.grupo === 'NAO_DECIDIDO' && /pede entrada em MÉDIA tensão/.test(x.texto));
      if (cab && k >= 0) {
        const onde = piso.nome.split('·').pop()?.trim() ?? 'subsolo';
        pendencias[k] = { grupo: 'CONFERIR', texto: `Entrada de energia: ${entrada.demandaKva.toLocaleString('pt-BR', { maximumFractionDigits: 1 })} kVA de demanda, acima do padrão de baixa tensão — a cabine primária reservada no ${onde} (${(CABINE_PRIMARIA_MM.comprimento / 1000).toLocaleString('pt-BR')} × ${(CABINE_PRIMARIA_MM.fundo / 1000).toLocaleString('pt-BR')} m, junto da frente, fechada${cab.vagasCedidas ? `; ${cab.vagasCedidas} vaga(s) cederam o espaço` : ''}), de onde sai a alimentação do QGBT; o projeto da cabine (transformador, proteção, ventilação e o acesso da concessionária) é com a concessionária.` };
        decisoes.push(`Energia: entrada em média tensão — a cabine primária no ${onde}, junto da frente.`);
      } else if (!cab && k >= 0) pendencias[k] = { ...pendencias[k], texto: `${pendencias[k].texto} A cabine primária não coube junto da frente no 1º subsolo — reserve-a à mão.` };
    }
    for (const r of nbr.regras) {
      for (const nivel of ['FALTA', 'AVISO'] as const) {
        const lista = r.achados.filter((a) => a.nivel === nivel);
        if (!lista.length) continue;
        const locais = lista.flatMap((a) => (a.ids.length ? [localDoElemento(m, a.ids)].filter((l): l is LocalDaPendencia => !!l) : []));
        pendencias.push({ grupo: nivel === 'FALTA' ? 'VERIFICACAO' : 'CONFERIR', texto: `Elétrica (${r.codigo} — ${r.titulo}): ${lista.length} ${nivel === 'FALTA' ? 'falta(s)' : 'aviso(s)'} — ${lista[0].mensagem}`, ...(locais.length ? { locais } : {}) });
      }
    }
    resumoDaEletrica = {
      pontos: eletrica.pontos.tomadas + eletrica.pontos.luzes + eletrica.pontos.interruptores,
      quadros: eletrica.quadros,
      circuitos: eletrica.circuitos,
      servico: eletrica.servico.circuitos,
      medidores: eletrica.medidores + (andarZeroConcluido?.medidores ?? 0),
      drs: eletrica.drs,
      demandaKva: entrada ? Math.round(entrada.demandaKva * 10) / 10 : null,
      categoria: entrada?.categoria?.id ?? null,
      unidadesAtendidas: entrada?.unidadesAtendidas.length ?? 0,
      unidadesMedidas: entrada?.unidadesMedidas.length ?? 0,
      faltas: nbr.faltas,
      avisos: nbr.avisos,
      splits,
      eletrodutos: rede?.eletrodutos ?? 0,
      prumadas: rede?.prumadas ?? 0,
    };
  }
  const resumoDaAgua: PlanoDoPredio['resumo']['agua'] = agua
    ? {
        pontos: pontosDaAgua,
        hidrometros: agua.hidrometros,
        unidadesMedidas: agua.hidrometros * (1 + mont.copias) + (andarZeroConcluido && !andarZeroConcluido.jaEraCopia ? andarZeroConcluido.unidades.length : 0),
        colunaDnMm: agua.colunaDnMm,
        recalque: agua.recalque ? { dnMm: agua.recalque.dnMm, motorCv: agua.recalque.motorCv, alturaManometricaM: Math.round(agua.recalque.alturaManometricaM * 10) / 10 } : null,
        alimentadorDnMm: agua.alimentador?.dnMm ?? null,
        rtiL: agua.rtiL,
        estaticaMaxKpa: pressao?.estaticaMaxKpa != null ? Math.round(pressao.estaticaMaxKpa) : null,
        dinamicaMinKpa: pressao?.dinamicaMinKpa != null ? Math.round(pressao.dinamicaMinKpa) : null,
        pressurizador: pressao?.pressurizador ?? false,
        vrp: pressao?.vrp ?? false,
        insuficientes: pressao?.insuficientes ?? 0,
        excessivas: pressao?.excessivas ?? 0,
        naoAvaliados: pressao?.naoAvaliados ?? 0,
      }
    : null;
  for (const s of semFachada) {
    const u = (m.unidades ?? []).find((x) => x.numero === s.numero);
    const etiquetas = u ? m.labels.filter((l) => l.levelId === mont.tipoLevelId && u.etiquetaUids.includes(l.uid)) : [];
    pendencias.push({
      grupo: 'SEM_SOLUCAO',
      texto: `Unidade ${s.numero}: ${s.comodos.join(', ')} sem fachada (sem onde pôr janela) — ajuste a planta.`,
      ...(etiquetas.length ? { locais: [{ levelId: mont.tipoLevelId, ids: etiquetas.map((l) => l.id), ponto: etiquetas[0].at }] } : {}),
    });
  }
  // PA10b: o relatório de compatibilização do prédio inteiro — conflitos, encostos, passagens na laje e furos.
  const { pendencias: daCompatibilizacao, ...compatibilizacao } = compatibilizarPredio(m);
  pendencias.push(...daCompatibilizacao);
  etapa('CONFERENCIA', 'CALCULOU', 0, pendencias.length ? `${pendencias.length} pendência(s)` : 'Nada pendente.');

  const pavimentos = 1 + mont.copias;
  const pavimentosLancados = pavimentos + (terreo && !abaixoDaRua ? 1 : 0) + (cobertura ? 1 : 0) + (subsolos?.pisos.length ?? 0);
  // PE7a: o prédio no desenho inteiro (com a outra torre) — os mesmos comandos, uma vez; sem outra torre, é o próprio m.
  let noDesenho = juntarComOsPavimentos(m, desenho, pavimentosDeFora);
  // PE7b: o hidrômetro da vista no ponto do cavalete da outra torre sai — o de lá é a entrada do lote.
  const tirarCavalete = cavaleteNaVista ? [{ type: 'DeleteTerminal', terminalId: cavaleteNaVista } as Command] : [];
  if (pavimentosDeFora.size) {
    try {
      assertModelInvariants(noDesenho);
    } catch (e) {
      // A junção não fecha (algo da vista tocou o que ficou de fora): o caminho lento e certo — os comandos no desenho.
      noDesenho = aplicarLote(desenho, comandos).model;
      decisoes.push(`Junção com a outra torre: refeita aplicando os comandos no desenho inteiro (${e instanceof Error ? e.message : String(e)}).`);
    }
  }
  // PE7b: UMA ligação de esgoto e UMA pluvial no lote — com outra torre já no estudo, a ligação desta sai e o coletor dela
  // vai à ligação de lá (as duas chegam ao mesmo ponto da rede pública). O trecho corre no pavimento em que o desta corria.
  const criadosAqui = new Set(criados);
  // Os ids que os ajustes da junção apagam (não vão como "criados") e as pendências desta torre que eles contradizem.
  const apagados = new Set<ObjectId>();
  const semAPendencia = (re: RegExp) => {
    for (let i = pendencias.length - 1; i >= 0; i--) if (re.test(pendencias[i].texto)) pendencias.splice(i, 1);
  };
  const elev = (id: ObjectId) => noDesenho.levels.find((l) => l.id === id)?.elevationMm ?? 0;
  for (const [disciplina, tipoDaLigacao, rede] of [['ESGOTO', 'LIGACAO_ESGOTO', 'Esgoto'], ['PLUVIAL', 'LIGACAO_PLUVIAL', 'Pluvial']] as const) {
    // PE9 (19/11/2026): a ligação de lá é qualquer uma que esta torre não criou — também no pavimento do lote (a torre sem
    // subsolo), que a vista não tira. Só com outra torre no estudo.
    const ligacoesDeFora = pavimentosDeFora.size ? noDesenho.terminais.filter((t) => t.tipoHidraulico === tipoDaLigacao && !criadosAqui.has(t.id)) : [];
    const minhaLigacao = noDesenho.terminais.find((t) => t.tipoHidraulico === tipoDaLigacao && criadosAqui.has(t.id));
    if (ligacoesDeFora.length !== 1 || !minhaLigacao) continue;
    const destino = ligacoesDeFora[0];
    // Todos os trechos desta torre que chegam à ligação (em qualquer sentido): cada um é religado a partir da outra ponta.
    const naLigacao = (p: { x: number; y: number }) => p.x === minhaLigacao.at.x && p.y === minhaLigacao.at.y;
    const chegadas = noDesenho.trechos
      .filter((t) => criadosAqui.has(t.id) && t.disciplina === disciplina && t.levelId === minhaLigacao.levelId && (naLigacao(t.a) || naLigacao(t.b)))
      .map((t) => (naLigacao(t.b) ? { t, de: t.a, cotaDe: t.cotaAMm } : { t, de: t.b, cotaDe: t.cotaBMm }));
    if (!chegadas.length) continue;
    const dist2 = (de: { x: number; y: number }) => Math.hypot(destino.at.x - de.x, destino.at.y - de.y);
    // A ligação única fica na cota mais baixa das chegadas: a de lá, ou a de cada uma desta com 1 % de queda até lá (a
    // desta pode chegar mais funda — o pluvial da Torre B do Garden). Descendo a de lá, desce com ela tudo o que está no
    // nó dela — os trechos de qualquer pavimento e a caixa no ponto (pela chave da rede).
    const absDeLa = elev(destino.levelId) + (destino.cotaMm ?? 0);
    const absDaLigacao = Math.min(absDeLa, ...chegadas.map((c) => elev(c.t.levelId) + c.cotaDe - Math.ceil(dist2(c.de) / 100)));
    const daOutra = noDesenho.levels.find((l) => l.id === destino.levelId)?.name.split('·')[0].trim() || 'outra torre';
    const descerALigacao: Command[] = [];
    if (absDaLigacao < absDeLa) {
      const chave = fazerChave(noDesenho.levels, pegadasDosPavimentos(noDesenho));
      const kDeLa = chave(destino.levelId, destino.at.x, destino.at.y, destino.cotaMm ?? 0);
      for (const t of noDesenho.trechos.filter((x) => x.disciplina === disciplina && !criadosAqui.has(x.id))) {
        const nova = absDaLigacao - elev(t.levelId);
        if (chave(t.levelId, t.b.x, t.b.y, t.cotaBMm) === kDeLa) descerALigacao.push({ type: 'SetTrechoProps', trechoId: t.id, cotaBMm: nova } as Command);
        else if (chave(t.levelId, t.a.x, t.a.y, t.cotaAMm) === kDeLa) descerALigacao.push({ type: 'SetTrechoProps', trechoId: t.id, cotaAMm: nova } as Command);
      }
      for (const x of noDesenho.terminais.filter((y) => y.disciplina === disciplina && !criadosAqui.has(y.id)))
        if (chave(x.levelId, x.at.x, x.at.y, x.cotaMm ?? 0) === kDeLa) descerALigacao.push({ type: 'SetTerminalProps', terminalId: x.id, cotaMm: absDaLigacao - elev(x.levelId) } as Command);
    }
    const naRota: Command[] = [];
    /** PE10: os trechos da rota suspensos numa garagem de lá (o índice em `naRota`) — a altura livre sob eles é conferida. */
    const suspensos: { indice: number; garagem: string; alturaMm: number }[] = [];
    const garagens: string[] = [];
    let maiorL = 0;
    let menorDeclividade = Infinity;
    for (const c of chegadas) {
      const L = dist2(c.de);
      const absInicio = elev(c.t.levelId) + c.cotaDe;
      maiorL = Math.max(maiorL, L);
      menorDeclividade = Math.min(menorDeclividade, L > 0 ? ((absInicio - absDaLigacao) / L) * 100 : 0);
      // PE8c: sob a outra torre, suspensa no forro da garagem de lá que contém a altura dela, por fora dos pilares.
      const zMedio = (absInicio + absDaLigacao) / 2;
      const meioDaRota = { x: (c.de.x + destino.at.x) / 2, y: (c.de.y + destino.at.y) / 2 };
      const garagemSob = (desenho.blocos ?? [])
        .filter((o) => o.uso === 'GARAGEM' && o.id !== subsoloDaTorre(desenho, b)?.id && pointInPolygon(o.pontos as Point[], meioDaRota as Point))
        .flatMap((o) => garagemLancada(noDesenho, o))
        .find((l) => l.elevationMm <= zMedio && zMedio <= l.elevationMm + l.defaultHeightMm);
      if (garagemSob) {
        garagens.push(garagemSob.name.split('·').pop()?.trim() ?? garagemSob.name);
        const z0 = garagemSob.elevationMm;
        const raio = Math.ceil(c.t.bitolaMm / 2) + 50;
        const pilares = pilaresNaFaixa(noDesenho, Math.min(absInicio, absDaLigacao) - raio, Math.max(absInicio, absDaLigacao) + raio, raio);
        const caminho = caminhoPorFora(c.de as Point, { x: destino.at.x, y: destino.at.y } as Point, pilares);
        for (const x of pedacosComCota(caminho.pts, absInicio - z0, absDaLigacao - z0)) {
          suspensos.push({ indice: naRota.length, garagem: garagemSob.name, alturaMm: Math.min(x.cotaAMm, x.cotaBMm) - c.t.bitolaMm / 2 });
          naRota.push({ type: 'AddTrecho', levelId: garagemSob.id, disciplina, a: x.a, b: x.b, cotaAMm: x.cotaAMm, cotaBMm: x.cotaBMm, bitolaMm: c.t.bitolaMm, sugerido: true, rotulo: c.t.rotulo ?? null } as Command);
        }
      } else naRota.push({ type: 'AddTrecho', levelId: c.t.levelId, disciplina, a: { ...c.de }, b: { x: destino.at.x, y: destino.at.y }, cotaAMm: c.cotaDe, cotaBMm: absDaLigacao - elev(c.t.levelId), bitolaMm: c.t.bitolaMm, sugerido: true, rotulo: c.t.rotulo ?? null } as Command);
    }
    const ligar: Command[] = [
      ...descerALigacao,
      { type: 'DeleteTerminal', terminalId: minhaLigacao.id },
      ...chegadas.map((c): Command => ({ type: 'DeleteTrecho', trechoId: c.t.id })),
      ...naRota,
    ];
    const r = aplicarLote(noDesenho, ligar);
    noDesenho = r.model;
    comandos.push(...ligar);
    criados.push(...r.diff.created);
    apagados.add(minhaLigacao.id);
    for (const c of chegadas) apagados.add(c.t.id);
    // PE10 (decisão do usuário "Conferir o pé-direito livre"): a altura livre sob o coletor suspenso na garagem de lá, contra
    // a dos veículos (presumida — o código de obras da cidade decide). Os ids criados seguem a ordem de `naRota`.
    if (suspensos.length) {
      const idsDaRota = r.diff.created;
      const baixos = suspensos.filter((x) => x.alturaMm < ALTURA_LIVRE_DA_GARAGEM_MM);
      const menor = Math.min(...suspensos.map((x) => x.alturaMm));
      const m2 = (mm: number) => (mm / 1000).toLocaleString('pt-BR', { maximumFractionDigits: 2 });
      const lugar = suspensos[0].garagem;
      const torreDeLa = lugar.split('·')[0].trim();
      if (baixos.length) {
        const locais = baixos.map((x) => localDoElemento(noDesenho, [idsDaRota[x.indice]])).filter((l): l is LocalDaPendencia => !!l);
        pendencias.push({ grupo: 'VERIFICACAO', texto: `Garagem da ${torreDeLa}: altura livre sob o coletor de ${rede.toLocaleLowerCase('pt-BR')} desta torre de ${m2(menor)} m em ${baixos.length} trecho(s) — abaixo de ${m2(ALTURA_LIVRE_DA_GARAGEM_MM)} m (presumida para veículos; confira o código de obras): o coletor não sobe (a queda até a ligação); corra-o junto da contenção, sobre o fundo das vagas, ou sob a laje do piso.`, ...(locais.length ? { locais } : {}) });
      } else pendencias.push({ grupo: 'CONFERIR', texto: `Garagem da ${torreDeLa}: altura livre sob o coletor de ${rede.toLocaleLowerCase('pt-BR')} desta torre de pelo menos ${m2(menor)} m (mínimo presumido de ${m2(ALTURA_LIVRE_DA_GARAGEM_MM)} m para veículos) — confira com o código de obras.` });
    }
    semAPendencia(disciplina === 'ESGOTO' ? /^Coletor predial:/ : /^Pluvial: a saída na frente do lote/);
    decisoes.push(`${rede}: uma ligação no lote — o coletor desta torre vai à ligação da ${daOutra}.`);
    const garagem = [...new Set(garagens)][0];
    pendencias.push({
      grupo: menorDeclividade >= 1 ? 'CONFERIR' : 'VERIFICACAO',
      texto: `${rede}: o coletor desta torre vai à ligação da ${daOutra} (uma ligação no lote) — ${Math.round(maiorL / 100) / 10} m a ${menorDeclividade.toLocaleString('pt-BR', { maximumFractionDigits: 1 })} %${menorDeclividade >= 1 ? '' : ', abaixo de 1 %: aprofunde a caixa desta torre'}${chegadas.length > 1 ? ` (${chegadas.length} trechos chegavam à ligação desta torre)` : ''}${garagem ? `; corre suspenso no forro do ${garagem} da ${daOutra}, por fora dos pilares — confira com a estrutura e o pé-direito livre da garagem` : ''}; confira a caixa de junção antes da ligação.`,
    });
  }
  if (tirarCavalete.length) {
    if (cavaleteNaVista) apagados.add(cavaleteNaVista);
    noDesenho = aplicarLote(noDesenho, tirarCavalete).model;
    comandos.push(...tirarCavalete);
    decisoes.push('Água: uma entrada no lote — o alimentador desta torre parte do cavalete da outra.');
    pendencias.push({ grupo: 'CONFERIR', texto: 'Água fria: uma entrada no lote — o alimentador desta torre parte do cavalete da outra torre (o mesmo hidrômetro geral); confira com a concessionária a vazão do hidrômetro geral para as duas torres e o ramal até cada reservatório inferior.' });
  }
  // PE7d (decisão do usuário de 18/11 "Rampa pela garagem da A"): a garagem desta torre fica ABAIXO da da outra (o −3 da
  // Torre B sob o −2 da A, coladas) e a rampa que subia ao piso desta torre (os apartamentos) sai. A rampa passa para o
  // outro lado da parede comum: parte do alto da antiga, segue na mesma direção para dentro da outra torre e chega à
  // garagem de lá; as vagas de lá nessa faixa cedem o espaço.
  // PE9: a garagem não desenha a rampa de saída (ela subiria para os apartamentos) — devolve a geometria dela, e as vagas
  // do subsolo já saem sem ela.
  const minhaRampa = subsolos?.rampaPelaOutraTorre ?? null;
  let abriuVao = false;
  if (minhaRampa) {
    const deOutraTorre = (desenho.blocos ?? []).filter((o) => o.uso === 'GARAGEM' && o.id !== subsoloDaTorre(desenho, b)?.id);
    const partida = noDesenho.levels.find((l) => l.id === minhaRampa.levelId)!;
    const candidatos = deOutraTorre.flatMap((o) => garagemLancada(noDesenho, o).map((l) => ({ o, l }))).filter((x) => x.l.elevationMm > partida.elevationMm).sort((x, y) => x.l.elevationMm - y.l.elevationMm);
    const alvo = candidatos[0];
    if (alvo) {
      const alto = minhaRampa.alto;
      const L = minhaRampa.comprimentoMm;
      const u = minhaRampa.direcao;
      const novoAlto = { x: Math.round(alto.x + u.x * L), y: Math.round(alto.y + u.y * L) };
      const daOutra = alvo.l.name.split('·')[0].trim() || alvo.o.nome;
      if (pointInPolygon(alvo.o.pontos as Point[], novoAlto as Point)) {
        const W = minhaRampa.larguraMm;
        // A faixa da rampa e da chegada dela na garagem de lá; sai a vaga cuja planta a cruza (PE9: pela interseção, não
        // pelos cantos — a vaga atravessada sem canto dentro ficava).
        const n = { x: -u.y, y: u.x };
        const ext = W / 2 + 200;
        const P0 = { x: alto.x - u.x * 500, y: alto.y - u.y * 500 };
        const P1 = { x: alto.x + u.x * (L + CHEGADA_DA_RAMPA_DA_OUTRA_MM), y: alto.y + u.y * (L + CHEGADA_DA_RAMPA_DA_OUTRA_MM) };
        const faixa = [
          { x: P0.x + n.x * ext, y: P0.y + n.y * ext }, { x: P1.x + n.x * ext, y: P1.y + n.y * ext },
          { x: P1.x - n.x * ext, y: P1.y - n.y * ext }, { x: P0.x - n.x * ext, y: P0.y - n.y * ext },
        ];
        const vagas = (noDesenho.vagas ?? []).filter((v) => v.levelId === alvo.l.id && poligonosSeCruzam(contornoDaVaga(v), faixa));
        const ligar: Command[] = [
          { type: 'AddEscada', levelId: minhaRampa.levelId, pontos: [{ ...alto }, novoAlto], tipo: 'RAMPA', veicular: true, larguraMm: W, alvoEspelhoMm: minhaRampa.alvoEspelhoMm, rotulo: `Rampa da garagem (pela ${daOutra})` } as Command,
          ...vagas.map((v): Command => ({ type: 'DeleteVaga', vagaId: v.id }) as Command),
        ];
        const r1 = aplicarLote(noDesenho, ligar);
        // A chegada declarada (o AddEscada não a recebe): o −2 da outra torre — o "próximo acima" seria ambíguo, porque o
        // piso desta torre está na mesma cota.
        const chegada: Command[] = [{ type: 'SetEscadaProps', escadaId: r1.diff.created[0], ateLevelId: alvo.l.id } as Command];
        noDesenho = aplicarLote(r1.model, chegada).model;
        comandos.push(...ligar, ...chegada);
        // PE8b (19/11/2026): o VÃO na contenção do subsolo desta torre, onde a rampa cruza a parede (a parede comum com a
        // garagem de lá) — da largura da rampa, centrado no cruzamento.
        const cruzamento = (w: { a: Point; b: Point }) => {
          const d = { x: novoAlto.x - alto.x, y: novoAlto.y - alto.y };
          const e = { x: w.b.x - w.a.x, y: w.b.y - w.a.y };
          const den = d.x * e.y - d.y * e.x;
          if (Math.abs(den) < 1e-9) return null;
          const t = ((w.a.x - alto.x) * e.y - (w.a.y - alto.y) * e.x) / den;
          const s2 = ((w.a.x - alto.x) * d.y - (w.a.y - alto.y) * d.x) / den;
          return t >= 0 && t <= 1 && s2 >= 0 && s2 <= 1 ? s2 * Math.hypot(e.x, e.y) : null;
        };
        const vaos: Command[] = [];
        for (const w of noDesenho.walls.filter((x) => x.levelId === minhaRampa.levelId)) {
          const ao = cruzamento(w);
          const comp = Math.hypot(w.b.x - w.a.x, w.b.y - w.a.y);
          if (ao === null || comp < W) continue;
          const offsetMm = Math.round(Math.max(0, Math.min(comp - W, ao - W / 2)));
          vaos.push({ type: 'AddOpening', wallId: w.id, kind: 'door', offsetMm, widthMm: W, heightMm: Math.min(2400, w.heightMm), sillMm: 0 } as Command);
        }
        if (vaos.length) {
          const rv = aplicarLote(noDesenho, vaos);
          noDesenho = rv.model;
          comandos.push(...vaos);
          criados.push(...rv.diff.created);
        }
        abriuVao = vaos.length > 0;
        criados.push(...r1.diff.created);
        decisoes.push(`Garagem: o acesso de veículos é pela garagem da ${daOutra} — a rampa sobe do ${partida.name.split('·').pop()?.trim()} ao ${alvo.l.name.split('·').pop()?.trim()} de lá.`);
        pendencias.push({ grupo: 'CONFERIR', texto: `Garagem: o acesso de veículos a esta torre é pela garagem da ${daOutra} — a rampa sobe do ${partida.name} ao ${alvo.l.name}, junto da parede comum; ${vagas.length} vaga(s) de lá cederam o espaço. ${abriuVao ? `O vão de ${(W / 1000).toLocaleString('pt-BR')} m na contenção entre as garagens foi aberto; confira` : 'Abra o vão na contenção entre as garagens e confira'} a escavação e a laje sob o ${alvo.l.name}.` });
      } else pendencias.push({ grupo: 'NAO_DECIDIDO', texto: `Garagem: a rampa desta torre não chega à garagem da ${daOutra} pela parede comum — o acesso de veículos fica para o projetista.` });
    } else pendencias.push({ grupo: 'NAO_DECIDIDO', texto: 'Garagem: a outra torre não tem garagem acima desta — o acesso de veículos fica para o projetista.' });
  }
  // PE7b (decisão do usuário de 18/11 "Entrada na A, quadro geral na B"): com outra torre já no estudo, a entrada de
  // energia do lote é a dela — esta torre perde a entrada de serviço, e o QGBT dela passa a ser alimentado do QGBT de lá
  // (os medidores ficam na sala técnica desta torre). A demanda da entrada única soma as duas.
  const qgbtsDeFora = pavimentosDeFora.size ? (desenho.quadros ?? []).filter((q) => q.tipo === 'QGBT') : [];
  if (eletrica?.qgbtId && qgbtsDeFora.length === 1) {
    const primeiro = qgbtsDeFora[0];
    const daOutra = desenho.levels.find((l) => l.id === primeiro.levelId)?.name.split('·')[0].trim() || 'outra torre';
    const ligar: Command[] = [
      ...noDesenho.terminais.filter((t) => t.tipoEletrico === 'ENTRADA_SERVICO' && t.quadroId === eletrica!.qgbtId).map((t): Command => ({ type: 'DeleteTerminal', terminalId: t.id })),
      { type: 'SetQuadroProps', quadroId: eletrica.qgbtId, quadroPaiId: primeiro.id } as Command,
    ];
    noDesenho = aplicarLote(noDesenho, ligar).model;
    comandos.push(...ligar);
    for (const c of ligar) if (c.type === 'DeleteTerminal') apagados.add(c.terminalId);
    semAPendencia(/^Entrada de energia(?: \(QGBT\))?: (?!a entrada de energia d)/);
    const conjunta = entradaConjunta(noDesenho, primeiro.id);
    decisoes.push(`Energia: a entrada de serviço é a da ${daOutra} — o QGBT desta torre é alimentado do QGBT de lá; os medidores desta torre ficam na sala técnica dela.`);
    pendencias.push({ grupo: 'CONFERIR', texto: `Entrada de energia: a entrada de energia da ${daOutra} alimenta também esta torre (o QGBT dela é filho do de lá)${conjunta ? ` — demanda conjunta de ${conjunta.demandaKva.toLocaleString('pt-BR', { maximumFractionDigits: 1 })} kVA${conjunta.categoria ? ` (categoria ${conjunta.categoria})` : ', acima do padrão de baixa tensão: entrada em média tensão com a concessionária'}` : ''}; confira o alimentador entre os dois quadros.` });
  }
  // Com o prédio pronto: as paredes das plantas são carga.
  const daEstrutura = estrutura ? pendenciaDaEstrutura(noDesenho, criados) : null;
  if (daEstrutura) pendencias.push({ grupo: 'VERIFICACAO', texto: daEstrutura });
  return {
    blocoId: b.id,
    comandos,
    criados: apagados.size ? criados.filter((id) => !apagados.has(id)) : criados,
    etapas,
    pendencias,
    resultado: noDesenho,
    tipoLevelId: mont.tipoLevelId,
    hashDoOriginal: snapshotHash(desenho),
    hashDoResultado: snapshotHash(noDesenho),
    decisoes,
    resumo: {
      esquema: dv.esquema,
      pavimentos,
      pavimentosLancados,
      copias: mont.copias - (andarZeroConcluido?.jaEraCopia ? 1 : 0),
      copiasDesvinculadas: andarZeroConcluido?.jaEraCopia ? 1 : 0,
      unidadesPorAndar: dv.unidades.length,
      unidades: dv.unidades.length * pavimentos + (andarZeroConcluido && !andarZeroConcluido.jaEraCopia ? andarZeroConcluido.mantidos.length : 0),
      elevadores: dv.elevadores,
      eficienciaDesenhadaPct: mont.eficienciaDesenhadaPct,
      plantas,
      // PE4a: no térreo de apartamentos, o andar 0 — o hall, a área comum e os apartamentos dele (o técnico está na garagem).
      terreo: andarZeroConcluido
        ? { salas: [SALA_HALL, ...(andarZeroConcluido.tirados.length > 1 ? [SALA_COMUM] : []), `${andarZeroConcluido.mantidos.length} apartamento(s) da ficha`], acesso: andarZeroConcluido.acesso }
        : terreo
          ? { salas: terreo.salas.map((x) => x.nome), acesso: terreo.acesso }
          : null,
      cobertura: cobertura ? { cotaM: cobertura.cotaMm / 1000 } : null,
      eletrica: resumoDaEletrica,
      garagem: subsolos ? { subsolos: subsolos.pisos.map((p) => ({ nome: p.nome, vagas: p.vagas, porTipo: p.porTipo })), vagas: subsolos.vagas, teto: subsolos.teto, rampas: subsolos.rampas, escadasDeEmergencia: subsolos.escadasDeEmergencia, luzes: eletrica?.garagem.reduce((s, x) => s + x.luzes, 0) ?? 0, exaustores: eletrica?.garagem.reduce((s, x) => s + x.exaustores, 0) ?? 0, drenagem: drenagem ? { ralos: drenagem.ralos, canaletas: drenagem.canaletas, bombas: drenagem.bombas, recalque: drenagem.recalque } : null, pilaresDaTorre: subsolos.pilaresDaTorre, pilaresDaGaragem: subsolos.pilaresDaGaragem } : null,
      estrutura: estrutura ? { pilares: estrutura.pilares, vigas: estrutura.vigas, lajes: estrutura.lajes, noTerreo: estrutura.noTerreo, eixos: estrutura.eixos, blocos: fundacao?.blocos ?? 0, estacas: fundacao?.estacas ?? 0 } : null,
      reservacao,
      agua: resumoDaAgua,
      compatibilizacao,
      incendio: incendio
        ? {
            divisao: incendio.divisao,
            grupo: incendio.grupo,
            alturaM: incendio.alturaM,
            areaM2: incendio.areaM2,
            exigidas: incendio.exigidas,
            condicionais: incendio.condicionais,
            dispensadas: incendio.dispensadas,
            limiteM: incendio.rota.limiteM,
            andares: incendio.rota.andares.map(({ nome, ambientes, semRota, naoAtendem, piorM }) => ({ nome, ambientes, semRota, naoAtendem, piorM })),
            equipamentos: equipamentos?.pecas ?? null,
            hidrantes: hidrantes?.comandos ? { ...hidrantes.hidrantes, bomba: hidrantes.bomba, recalque: hidrantes.recalque } : null,
          }
        : null,
      pluvial: pluvial
        ? {
            areaM2: Math.round(pluvial.areaM2 * 10) / 10,
            intensidadeMmH: pluvial.intensidadeMmH,
            vazaoLMin: Math.round(pluvial.vazaoLMin),
            condutores: pluvial.condutores.length,
            dnVerticalMm: Math.max(0, ...pluvial.condutores.map((c) => c.dnMm)),
            dnHorizontalMm: pluvial.dnHorizontalMm,
          }
        : null,
      esgoto: esgoto?.tubos.length
        ? {
            tubosDeQueda: esgoto.tubos.length,
            pontos: esgoto.pontos,
            uhcPorAndar: esgoto.uhcPorAndar,
            dnTuboDeQuedaMm: Math.max(...esgoto.tubos.map((t) => t.dnMm)),
            dnVentilacaoMm: Math.max(...esgoto.tubos.map((t) => t.dnVentilacaoMm)),
            tubos: esgoto.tubos.map((t) => ({ uhcPorAndar: t.uhcPorAndar, comBacia: t.comBacia, dnMm: t.dnMm })),
            coletor: esgoto.coletor,
          }
        : null,
    },
  };
}

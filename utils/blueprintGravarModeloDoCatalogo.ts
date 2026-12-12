/**
 * GRAVAR O MODELO DE MÓVEL, LOUÇA E ESCADA E ATUALIZAR AS PEÇAS DO DESENHO — frente 3c (11/12/2026,
 * `docs/planos/2026-12-11-componentes-com-modelo.md`).
 *
 * O mesmo desenho da esquadria (3b, `blueprintGravarModeloDeEsquadria` + `blueprintAtualizarPecasDoModelo`):
 *   - grava as exclusões (liberam o nome), depois as variações existentes pelo id (renomear não cria outra), por fim as
 *     novas;
 *   - só depois pergunta "N peças deste desenho usam … — atualizar com o modelo novo?"; "Atualizar" roda num lote (um
 *     Ctrl+Z) pela regra do override: o campo que a peça tinha IGUAL ao modelo antigo passa ao novo; o DIFERENTE fica;
 *     o `modelo` segue sempre o nome novo. O tipo de base nunca muda (o modelo não troca o tipo — decisão de 11/12);
 *   - a peça se reconhece pelo `modelo` gravado nela (o nome), na família; peça sem modelo nunca é alcançada.
 * As dependências (serviço, desenho, pergunta) vêm de quem chama — o `BlueprintEditor`.
 *
 * GUARDA-CORPO, MURO E VAGA (12/12/2026, `docs/planos/2026-12-12-guarda-corpo-muro-vaga-no-editor-comum.md`): a mesma
 * regra. No guarda-corpo, a lista de peças segue inteira (a peça com a lista do modelo antigo recebe a nova — inclusive
 * "sem lista"; a peça com lista própria fica) e a espessura ausente na peça vale a nominal. No muro, a mureta só segue
 * quando o muro continua misto (o kernel tira a mureta de quem deixa de ser e põe a padrão em quem passa a ser).
 */
import {
  applyBatch,
  CATALOGO_DE_COMPONENTES,
  ESPESSURA_NOMINAL_DO_GUARDA_CORPO_MM,
  PARTES_DA_ESCADA,
  PARTES_DO_COMPONENTE,
  temEscolhaDeAguaQuente,
  type BlueprintModel,
  type Command,
  type Componente,
  type Escada,
  type GuardaCorpo,
  type Muro,
  type Vaga,
} from './blueprintKernel';
import { materiaisDasPartes } from './blueprintPartesDoComponente';
import type { PropriedadesDeComponente, PropriedadesDeEscada, PropriedadesDeGuardaCorpo, PropriedadesDeMuro, PropriedadesDeVaga, PropriedadesDoTipo } from './blueprintTipos';
import type { FamiliaComVariacoes } from './blueprintVariacoesDoCatalogo';

export interface ModeloDoCatalogo {
  nome: string;
  propriedades: PropriedadesDoTipo;
}
export interface ParDoCatalogo {
  antes: ModeloDoCatalogo;
  depois: ModeloDoCatalogo;
}

/** O que o editor entrega para gravar. */
export interface GravacaoDoCatalogo {
  familia: FamiliaComVariacoes;
  /** A organização do modelo já gravado (a variação nova nasce nela); null/ausente = modelo novo (quem grava pergunta onde). */
  organizationId?: string | null;
  criar: ModeloDoCatalogo[];
  atualizar: { id: string; nome: string; propriedades: PropriedadesDoTipo; antes: ModeloDoCatalogo }[];
  excluir: string[];
}

export interface DepsDaGravacaoDoCatalogo {
  excluir: (id: string) => Promise<unknown>;
  /** Grava as propriedades e o nome (`updateElementTypeProps` + `renameElementType`). */
  atualizar: (id: string, nome: string, propriedades: PropriedadesDoTipo) => Promise<unknown>;
  /** Grava as variações novas (quem chama resolve a organização). */
  criar: (lista: ModeloDoCatalogo[]) => Promise<unknown>;
  /** O desenho aberto, lido depois de gravar; null = nenhum. */
  model: () => BlueprintModel | null;
  /** "N peças deste desenho usam <modelo> — atualizar com o modelo novo?" → true = atualizar. */
  perguntar: (pecas: number, modelo: string) => Promise<boolean>;
  /** Roda os comandos num lote só; devolve o motivo quando o desenho recusa, null quando aplicou. */
  tentarLote: (comandos: Command[]) => string | null;
  avisar: (texto: string) => void;
}

type PecaDoCatalogo = Componente | Escada | GuardaCorpo | Muro | Vaga;

function pecasDaFamilia(model: BlueprintModel, familia: FamiliaComVariacoes): PecaDoCatalogo[] {
  switch (familia) {
    case 'COMPONENTE':
      return model.componentes ?? [];
    case 'ESCADA':
      return model.stairs ?? [];
    case 'GUARDA_CORPO':
      return model.guardaCorpos ?? [];
    case 'MURO':
      return model.muros ?? [];
    case 'VAGA':
      return model.vagas ?? [];
  }
}

/** Quantas peças do desenho usam algum destes nomes de modelo, na família. */
export function pecasComModelo(model: BlueprintModel, familia: FamiliaComVariacoes, nomes: readonly string[]): number {
  return pecasDaFamilia(model, familia).filter((p) => p.modelo && nomes.includes(p.modelo)).length;
}

const mesmo = (a: unknown, b: unknown) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
/** O valor novo quando a peça seguia o modelo antigo; o da peça quando ela tinha o seu. */
const seguir = <T,>(daPeca: T, antes: T, depois: T): T => (mesmo(daPeca, antes) ? depois : daPeca);

function comandoDoComponente(c: Componente, antes: PropriedadesDeComponente, depois: PropriedadesDeComponente, nome: string, comMedidas: boolean): Command | null {
  const campos: Extract<Command, { type: 'SetComponenteProps' }> = { type: 'SetComponenteProps', componenteId: c.id };
  const familia = seguir(c.familia, antes.familiaDoComponente, depois.familiaDoComponente);
  if (familia !== c.familia) campos.familia = familia;
  if (comMedidas) {
    for (const k of ['larguraMm', 'profundidadeMm', 'alturaMm'] as const) {
      const v = seguir(c[k], antes[k], depois[k]);
      if (v !== c[k]) campos[k] = v;
    }
    // Cota não declarada no modelo = a cota da ficha do tipo (é a que a peça recebe ao nascer) — pequenos adiados da 3c:
    // tratá-la como 0 deixava a peça na cota da ficha "com cota própria" e o modelo que passava a declarar não chegava.
    const daFicha = CATALOGO_DE_COMPONENTES[c.tipoId]?.cotaMm ?? 0;
    const cota = seguir(c.cotaMm ?? 0, antes.cotaMm || daFicha, depois.cotaMm || daFicha);
    if (cota !== (c.cotaMm ?? 0)) campos.cotaMm = cota || null;
  }
  for (const k of ['itemCode', 'descricao'] as const) {
    const v = seguir(c[k] ?? null, antes[k] ?? null, depois[k] ?? null);
    if (v !== (c[k] ?? null)) campos[k] = v;
  }
  if (c.tipoId === 'OUTRO') {
    for (const k of ['ligaAoPonto', 'ligaAoPontoEletrico'] as const) {
      const v = seguir(c[k] ?? null, antes[k] ?? null, depois[k] ?? null);
      if (v !== (c[k] ?? null)) Object.assign(campos, { [k]: v });
    }
  }
  // Entrega 2: o material por parte segue o modelo quando a peça tinha o do modelo antigo (o objeto inteiro, como o
  // item); só as partes do tipo da peça vão (o kernel recusa as outras).
  const partes = PARTES_DO_COMPONENTE[c.tipoId] ?? [];
  const materiais = seguir(c.materiais ?? null, materiaisDasPartes(antes.materiais, partes) ?? null, materiaisDasPartes(depois.materiais, partes) ?? null);
  if (!mesmo(materiais, c.materiais)) campos.materiais = materiais;
  // 12/12/2026: a escolha da água quente (banheira/bidê) segue o modelo quando a peça tinha a do modelo antigo.
  if (temEscolhaDeAguaQuente(c.tipoId)) {
    const aq = seguir(c.aguaQuente ?? null, antes.aguaQuente ?? null, depois.aguaQuente ?? null);
    if (aq !== (c.aguaQuente ?? null)) campos.aguaQuente = aq;
  }
  if (c.modelo !== nome) campos.modelo = nome;
  return Object.keys(campos).length > 2 ? campos : null;
}

function comandoDaEscada(e: Escada, antes: PropriedadesDeEscada, depois: PropriedadesDeEscada, nome: string, comMedidas: boolean): Command | null {
  const campos: Extract<Command, { type: 'SetEscadaProps' }> = { type: 'SetEscadaProps', escadaId: e.id };
  if (comMedidas) {
    for (const k of ['larguraMm', 'alvoEspelhoMm'] as const) {
      const v = seguir(e[k], antes[k], depois[k]);
      if (v !== e[k]) campos[k] = v;
    }
  }
  const materiais = seguir(e.materiais ?? null, materiaisDasPartes(antes.materiais, PARTES_DA_ESCADA) ?? null, materiaisDasPartes(depois.materiais, PARTES_DA_ESCADA) ?? null);
  if (!mesmo(materiais, e.materiais)) campos.materiais = materiais;
  if (e.modelo !== nome) campos.modelo = nome;
  return Object.keys(campos).length > 2 ? campos : null;
}

function comandoDoGuardaCorpo(g: GuardaCorpo, antes: PropriedadesDeGuardaCorpo, depois: PropriedadesDeGuardaCorpo, nome: string, comMedidas: boolean): Command | null {
  const campos: Extract<Command, { type: 'SetGuardaCorpoProps' }> = { type: 'SetGuardaCorpoProps', guardaCorpoId: g.id };
  for (const k of ['tipo', 'material', 'itemCode', 'descricao'] as const) {
    const v = seguir(g[k], antes[k], depois[k]);
    if (v !== g[k]) Object.assign(campos, { [k]: v });
  }
  if (comMedidas) {
    const altura = seguir(g.alturaMm, antes.alturaMm, depois.alturaMm);
    if (altura !== g.alturaMm) campos.alturaMm = altura;
    // Sem espessura na peça vale a nominal — a mesma que o desenho e a área usam.
    const daPeca = g.espessuraMm ?? ESPESSURA_NOMINAL_DO_GUARDA_CORPO_MM;
    const espessura = seguir(daPeca, antes.espessuraMm, depois.espessuraMm);
    if (espessura !== daPeca) campos.espessuraMm = espessura;
  }
  const pecas = seguir(g.pecas?.length ? g.pecas : null, antes.pecas?.length ? antes.pecas : null, depois.pecas?.length ? depois.pecas : null);
  if (!mesmo(pecas, g.pecas?.length ? g.pecas : null)) campos.pecas = pecas;
  if (g.modelo !== nome) campos.modelo = nome;
  return Object.keys(campos).length > 2 ? campos : null;
}

function comandoDoMuro(m: Muro, antes: PropriedadesDeMuro, depois: PropriedadesDeMuro, nome: string, comMedidas: boolean): Command | null {
  const campos: Extract<Command, { type: 'SetMuroProps' }> = { type: 'SetMuroProps', muroId: m.id };
  const tipo = seguir(m.tipo, antes.tipo, depois.tipo);
  if (tipo !== m.tipo) campos.tipo = tipo;
  if (comMedidas) {
    for (const k of ['alturaMm', 'espessuraMm'] as const) {
      const v = seguir(m[k], antes[k], depois[k]);
      if (v !== m[k]) campos[k] = v;
    }
    // Só no misto. Virando misto, a peça sem mureta recebe a do modelo; continuando misto, a regra do override.
    if (tipo === 'MURETA_COM_GRADE' && depois.alturaDaMuretaMm !== undefined) {
      const mureta = m.tipo === 'MURETA_COM_GRADE' ? seguir(m.alturaDaMuretaMm, antes.alturaDaMuretaMm, depois.alturaDaMuretaMm) : depois.alturaDaMuretaMm;
      if (mureta !== m.alturaDaMuretaMm && mureta !== undefined) campos.alturaDaMuretaMm = mureta;
    }
  }
  if (m.modelo !== nome) campos.modelo = nome;
  return Object.keys(campos).length > 2 ? campos : null;
}

function comandoDaVaga(v: Vaga, antes: PropriedadesDeVaga, depois: PropriedadesDeVaga, nome: string, comMedidas: boolean): Command | null {
  const campos: Extract<Command, { type: 'SetVagaProps' }> = { type: 'SetVagaProps', vagaId: v.id };
  const tipo = seguir(v.tipo, antes.tipo, depois.tipo);
  if (tipo !== v.tipo) campos.tipo = tipo;
  // As medidas vão SEMPRE junto com a troca de tipo: sem elas o kernel põe as do tipo novo (`DIMENSAO_DA_VAGA`).
  const larguraMm = comMedidas ? seguir(v.larguraMm, antes.larguraMm, depois.larguraMm) : v.larguraMm;
  const comprimentoMm = comMedidas ? seguir(v.comprimentoMm, antes.comprimentoMm, depois.comprimentoMm) : v.comprimentoMm;
  if (larguraMm !== v.larguraMm || campos.tipo) campos.larguraMm = larguraMm;
  if (comprimentoMm !== v.comprimentoMm || campos.tipo) campos.comprimentoMm = comprimentoMm;
  if (v.modelo !== nome) campos.modelo = nome;
  return Object.keys(campos).length > 2 ? campos : null;
}

/**
 * Os comandos (num lote) que levam as peças de cada `antes` ao `depois`. A peça que o kernel recusa com as medidas
 * novas fica com as dela e o resto atualiza (`comMedidaAntiga`); a que nem assim passa fica como estava
 * (`naoAtualizadas`) — as duas viram aviso, nunca silêncio.
 */
export function comandosParaAtualizarPecasDoCatalogo(
  model: BlueprintModel,
  familia: FamiliaComVariacoes,
  pares: readonly ParDoCatalogo[],
): { comandos: Command[]; pecas: number; comMedidaAntiga: number; naoAtualizadas: number } {
  const comandos: Command[] = [];
  let pecas = 0;
  let comMedidaAntiga = 0;
  let naoAtualizadas = 0;
  const cabe = (cmd: Command) => {
    try {
      applyBatch(model, [cmd]);
      return true;
    } catch {
      return false;
    }
  };
  for (const p of pecasDaFamilia(model, familia)) {
    const par = p.modelo ? pares.find((x) => x.antes.nome === p.modelo) : undefined;
    if (!par) continue;
    pecas++;
    const { antes, depois } = par;
    const cmd = (comMedidas: boolean): Command | null => {
      if (familia === 'COMPONENTE' && antes.propriedades.familia === 'COMPONENTE' && depois.propriedades.familia === 'COMPONENTE') {
        return comandoDoComponente(p as Componente, antes.propriedades, depois.propriedades, depois.nome, comMedidas);
      }
      if (familia === 'ESCADA' && antes.propriedades.familia === 'ESCADA' && depois.propriedades.familia === 'ESCADA') {
        return comandoDaEscada(p as Escada, antes.propriedades, depois.propriedades, depois.nome, comMedidas);
      }
      if (familia === 'GUARDA_CORPO' && antes.propriedades.familia === 'GUARDA_CORPO' && depois.propriedades.familia === 'GUARDA_CORPO') {
        return comandoDoGuardaCorpo(p as GuardaCorpo, antes.propriedades, depois.propriedades, depois.nome, comMedidas);
      }
      if (familia === 'MURO' && antes.propriedades.familia === 'MURO' && depois.propriedades.familia === 'MURO') {
        return comandoDoMuro(p as Muro, antes.propriedades, depois.propriedades, depois.nome, comMedidas);
      }
      if (familia === 'VAGA' && antes.propriedades.familia === 'VAGA' && depois.propriedades.familia === 'VAGA') {
        return comandoDaVaga(p as Vaga, antes.propriedades, depois.propriedades, depois.nome, comMedidas);
      }
      return null;
    };
    const cheio = cmd(true);
    if (!cheio) continue;
    if (cabe(cheio)) {
      comandos.push(cheio);
      continue;
    }
    const semMedidas = cmd(false);
    if (semMedidas && cabe(semMedidas)) {
      comandos.push(semMedidas);
      comMedidaAntiga++;
    } else naoAtualizadas++;
  }
  return { comandos, pecas, comMedidaAntiga, naoAtualizadas };
}

export async function gravarGrupoDoCatalogo(g: GravacaoDoCatalogo, deps: DepsDaGravacaoDoCatalogo): Promise<void> {
  for (const id of g.excluir) await deps.excluir(id);
  for (const a of g.atualizar) await deps.atualizar(a.id, a.nome, a.propriedades);
  if (g.criar.length > 0) await deps.criar(g.criar);

  const model = deps.model();
  const pares: ParDoCatalogo[] = g.atualizar.map((a) => ({ antes: a.antes, depois: { nome: a.nome, propriedades: a.propriedades } }));
  if (!model || pares.length === 0) return;
  const pecas = pecasComModelo(model, g.familia, pares.map((p) => p.antes.nome));
  if (pecas === 0) return;
  const primeira = g.atualizar[0] ?? g.criar[0];
  const modelo = (primeira?.propriedades as { grupo?: string } | undefined)?.grupo ?? primeira?.nome ?? '';
  if (!(await deps.perguntar(pecas, modelo))) return;
  // O desenho pode ter mudado enquanto a pergunta estava aberta: os comandos saem do desenho de agora.
  const r = comandosParaAtualizarPecasDoCatalogo(deps.model() ?? model, g.familia, pares);
  const recusa = r.comandos.length > 0 ? deps.tentarLote(r.comandos) : null;
  if (recusa) {
    deps.avisar(`O modelo foi gravado, mas o desenho recusou a atualização das peças (${recusa}) — elas ficaram como estavam.`);
    return;
  }
  const avisos = [
    r.comMedidaAntiga > 0 ? `${r.comMedidaAntiga} peça(s) ficaram com as medidas antigas: as novas não cabem onde elas estão.` : '',
    r.naoAtualizadas > 0 ? `${r.naoAtualizadas} peça(s) ficaram como estavam: o desenho não aceita o modelo novo nelas.` : '',
  ].filter(Boolean);
  if (avisos.length > 0) deps.avisar(avisos.join(' '));
}

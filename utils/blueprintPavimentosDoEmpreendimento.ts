/**
 * PAVIMENTOS E ELEVAÇÕES PELO EMPREENDIMENTO (09/12/2026).
 *
 * Pedido: "No painel lateral > seção pavimentos: ao importar de empreendimento gerar os pavimentos e elevações de
 * acordo com empreendimento". Até aqui o estudo pelo Empreendimento saía com 3,00 m fixos e cota = andar × 3 m — e o
 * cadastro (Torres & Unidades › Pavimentos) já dizia pé-direito e elevação de cada pavimento.
 *
 * A fonte é a `estruturaDaTorre` (a mesma da massa): a cota é a elevação do pavimento (digitada, ou calculada pelos
 * pés-direitos de baixo); a altura é a distância até o vizinho quando a elevação a define, senão o pé-direito do
 * pavimento ou da torre; o último andar, sem vizinho de cima, repete a altura do de baixo; nada disso → 3,00 m, com
 * aviso. Com mais de uma torre, o nome leva a torre ("Torre A · Pavimento 1") — no caso real as duas torres têm
 * pavimentos com o mesmo nome.
 *
 * `planoDaImportacaoDePavimentos` é a pergunta da seção Pavimentos (decisão do usuário: perguntar entre as três):
 *   ACERTAR    — o de mesmo nome recebe cota e altura do Empreendimento; o que falta é criado; nada é apagado.
 *   COMPLETAR  — só cria o que falta; o existente fica como está.
 *   SUBSTITUIR — ACERTAR + remove o que o Empreendimento não tem (a tela confirma, dizendo quais têm desenho).
 * O nome casa sem caixa, sem acento e sem a palavra "Pavimento" ("Térreo" = "Pavimento Térreo").
 *
 * 14/12/2026 — o plano devolve também os VÍNCULOS (andar da torre → uid do pavimento) que a tela grava na torre
 * (`utils/blueprintAndaresNaPlanta.ts`): até aqui a torre ficava só no nome. O pavimento criado nasce com o uid já
 * escolhido (o `AddLevel` aceita), para o vínculo não depender de reler o desenho depois de aplicar.
 */
import { novoUid, type BlueprintModel, type Command } from './blueprintKernel';
import type { VinculoDeAndar } from './blueprintAndaresNaPlanta';
import type { EstruturaDaTorre, PisoDaTorre } from './blueprintEstruturaDaTorre';

export const ALTURA_PRESUMIDA_MM = 3000;

export interface PavimentoDoEmpreendimento {
  nome: string;
  elevationMm: number;
  defaultHeightMm: number;
  torreId: string;
  /** Andar do Empreendimento (0 = térreo). */
  numero: number;
  /** Nada no cadastro dizia a altura: 3,00 m. */
  alturaPresumida: boolean;
}

export function pavimentosDoEmpreendimento(estruturas: readonly EstruturaDaTorre[]): { pavimentos: PavimentoDoEmpreendimento[]; avisos: string[] } {
  const variasTorres = estruturas.length > 1;
  const pavimentos: PavimentoDoEmpreendimento[] = [];
  const avisos: string[] = [];
  for (const t of estruturas) {
    const pisos: PisoDaTorre[] = [...t.garagens, ...t.acima].sort((a, b) => a.elevacaoMm - b.elevacaoMm || a.numero - b.numero);
    const presumidos: string[] = [];
    let anterior: { mm: number; presumida: boolean } | null = null;
    pisos.forEach((p, i) => {
      // A distância até o de cima só é DADO quando uma das duas elevações foi digitada; calculada, ela já é 3,00 m.
      const cima = pisos[i + 1];
      const deCima = cima && (cima.elevacaoDigitada || p.elevacaoDigitada) && cima.elevacaoMm > p.elevacaoMm ? cima.elevacaoMm - p.elevacaoMm : null;
      const doCadastro = p.alturaMm ?? p.peDireitoMm ?? deCima;
      const altura = doCadastro ?? anterior?.mm ?? null;
      const presumida = doCadastro == null && (anterior == null || anterior.presumida);
      const defaultHeightMm = Math.max(1, Math.round(altura ?? ALTURA_PRESUMIDA_MM));
      if (presumida) presumidos.push(p.nome);
      anterior = { mm: defaultHeightMm, presumida };
      pavimentos.push({ nome: variasTorres ? `${t.nome} · ${p.nome}` : p.nome, elevationMm: Math.round(p.elevacaoMm), defaultHeightMm, torreId: t.torreId, numero: p.numero, alturaPresumida: presumida });
    });
    if (presumidos.length > 0) {
      avisos.push(`${t.nome}: ${presumidos.join(', ')} sem pé-direito nem elevação no Empreendimento — altura presumida de 3,00 m.`);
    }
  }
  return { pavimentos, avisos };
}

export type ModoDeImportarPavimentos = 'ACERTAR' | 'COMPLETAR' | 'SUBSTITUIR';

type Medidas = { elevationMm: number; defaultHeightMm: number };

export interface LinhaDaImportacaoDePavimentos {
  /** O nome que fica (o do pavimento da planta quando casa; senão o do Empreendimento). */
  nome: string;
  acao: 'CRIAR' | 'ACERTAR' | 'MANTER' | 'REMOVER';
  /** Na planta hoje (ausente = não existe). */
  de?: Medidas;
  /** No Empreendimento (ausente = o Empreendimento não tem). */
  para?: Medidas;
  levelId?: string;
  /** Pavimento da planta com alguma peça desenhada (a remoção leva junto). */
  temDesenho?: boolean;
}

/** O nome para casar: sem caixa, sem acento, sem a palavra "pavimento", espaços únicos. */
export function chaveDoNomeDoPavimento(nome: string): string {
  return nome
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/\bpavimento\b/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function temDesenhoNoNivel(model: BlueprintModel, levelId: string): boolean {
  const doNivel = (xs: readonly { levelId?: string }[] | undefined) => (xs ?? []).some((x) => x.levelId === levelId);
  return doNivel(model.walls) || doNivel(model.structures) || doNivel(model.boundaries) || doNivel(model.labels) || doNivel(model.roofs);
}

export function planoDaImportacaoDePavimentos(
  model: BlueprintModel,
  propostos: readonly PavimentoDoEmpreendimento[],
  modo: ModoDeImportarPavimentos,
): { linhas: LinhaDaImportacaoDePavimentos[]; comandos: Command[]; vinculos: VinculoDeAndar[] } {
  const livres = new Map<string, BlueprintModel['levels'][number]>();
  for (const l of model.levels) {
    const k = chaveDoNomeDoPavimento(l.name);
    if (!livres.has(k)) livres.set(k, l);
  }
  const usados = new Set<string>();
  const linhas: LinhaDaImportacaoDePavimentos[] = [];
  const criar: Command[] = [];
  const acertar: Command[] = [];
  const remover: Command[] = [];
  const vinculos: VinculoDeAndar[] = [];

  for (const p of propostos) {
    const para = { elevationMm: p.elevationMm, defaultHeightMm: p.defaultHeightMm };
    const k = chaveDoNomeDoPavimento(p.nome);
    const existente = livres.get(k);
    if (!existente || usados.has(existente.id)) {
      const uid = novoUid();
      linhas.push({ nome: p.nome, acao: 'CRIAR', para });
      criar.push({ type: 'AddLevel', name: p.nome, ...para, uid });
      vinculos.push({ torreId: p.torreId, andar: p.numero, levelUid: uid });
      continue;
    }
    usados.add(existente.id);
    vinculos.push({ torreId: p.torreId, andar: p.numero, levelUid: existente.uid });
    const de = { elevationMm: existente.elevationMm, defaultHeightMm: existente.defaultHeightMm };
    const igual = de.elevationMm === para.elevationMm && de.defaultHeightMm === para.defaultHeightMm;
    if (igual || modo === 'COMPLETAR') {
      linhas.push({ nome: existente.name, acao: 'MANTER', de, para, levelId: existente.id });
      continue;
    }
    linhas.push({ nome: existente.name, acao: 'ACERTAR', de, para, levelId: existente.id });
    acertar.push({ type: 'SetLevelProps', levelId: existente.id, ...para });
  }

  for (const l of model.levels) {
    if (usados.has(l.id)) continue;
    const de = { elevationMm: l.elevationMm, defaultHeightMm: l.defaultHeightMm };
    if (modo === 'SUBSTITUIR') {
      linhas.push({ nome: l.name, acao: 'REMOVER', de, levelId: l.id, temDesenho: temDesenhoNoNivel(model, l.id) });
      remover.push({ type: 'RemoveLevel', levelId: l.id });
    } else {
      linhas.push({ nome: l.name, acao: 'MANTER', de, levelId: l.id });
    }
  }
  // Criar ANTES de remover: o kernel não remove o último pavimento.
  return { linhas, comandos: [...criar, ...acertar, ...remover], vinculos };
}

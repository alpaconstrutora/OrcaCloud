/**
 * ATUALIZAR AS PEÇAS DO DESENHO AO GRAVAR UM MODELO DE ESQUADRIA — editor de modelos, frente 3b (09/12/2026).
 *
 * Decisão do usuário (caminho A): o modelo continua um molde copiado para a peça, mas ao gravar a tela pergunta "N
 * peças deste desenho usam a P1 — atualizar?". Atualizar segue a regra do "override" do Revit:
 *   - o campo que a peça tinha IGUAL ao modelo antigo passa ao valor novo;
 *   - o que ela tinha DIFERENTE (a largura do vão medido na importação, a altura mexida à mão) fica;
 *   - o nome (`esquadria.nome`) segue sempre o novo — renomear o modelo renomeia as peças.
 * A peça que não cabe com a medida nova (a parede é curta, a folha fica fora) fica com as medidas antigas e o resto
 * dela atualiza; ela é contada para o aviso. Outros desenhos não mudam. Quem chama roda tudo num lote (um Ctrl+Z).
 */
import { PARTES_DA_ESQUADRIA, applyBatch, type BlueprintModel, type Command, type MateriaisDaEsquadria, type Opening } from './blueprintKernel';
import { comandosComLadoDaFolha } from './blueprintFolhas';
import type { TipoDeEsquadria } from '../services/blueprintOpeningTypeService';

export type ModeloParaAtualizar = Pick<TipoDeEsquadria, 'nome' | 'kind' | 'widthMm' | 'heightMm' | 'sillMm' | 'embutida' | 'itemCode' | 'descricao' | 'vidro' | 'configuracao'> & {
  materiais?: MateriaisDaEsquadria;
};

export interface AtualizacaoDasPecas {
  comandos: Command[];
  /** Quantas peças usavam algum dos modelos. */
  pecas: number;
  /** Quantas ficaram com as medidas antigas porque as novas não cabiam. */
  comMedidaAntiga: number;
  /** Quantas ficaram como estavam: nem sem as medidas o kernel aceitaria (aviso, não erro calado). */
  naoAtualizadas: number;
}

const usa = (o: Opening, m: Pick<ModeloParaAtualizar, 'nome' | 'kind'>) => o.esquadria?.nome === m.nome && o.kind === m.kind;

/** Quantas peças do desenho usam algum destes modelos (pelo nome e pelo tipo — a chave do "No desenho"). */
export function pecasQueUsam(model: BlueprintModel, modelos: readonly Pick<ModeloParaAtualizar, 'nome' | 'kind'>[]): number {
  return model.openings.filter((o) => modelos.some((m) => usa(o, m))).length;
}

const mesmo = (a: unknown, b: unknown) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
/** Os materiais na forma do kernel (partes em ordem, aparados, sem vazio) — o banco devolve as chaves noutra ordem. */
const materiaisCanonicos = (m: MateriaisDaEsquadria | undefined): MateriaisDaEsquadria =>
  Object.fromEntries(PARTES_DA_ESQUADRIA.filter((p) => m?.[p]?.trim()).map((p) => [p, m![p]!.trim()]));
/** O valor novo quando a peça seguia o modelo antigo; o da peça quando ela tinha o seu. */
const seguir = <T,>(daPeca: T, antes: T, depois: T): T => (mesmo(daPeca, antes) ? depois : daPeca);

function comandosDaPeca(o: Opening, antes: ModeloParaAtualizar, depois: ModeloParaAtualizar, comMedidas: boolean): Command[] {
  const id = o.id;
  const cmds: Command[] = [];
  const kind = seguir(o.kind, antes.kind, depois.kind);
  const embutida = seguir(o.embutida, antes.embutida, depois.embutida);
  if (kind !== o.kind || embutida !== o.embutida) cmds.push({ type: 'SetOpeningKind', openingId: id, kind, embutida });
  if (comMedidas) {
    const widthMm = seguir(o.widthMm, antes.widthMm, depois.widthMm);
    const heightMm = seguir(o.heightMm, antes.heightMm, depois.heightMm);
    const sillMm = seguir(o.sillMm, antes.sillMm, depois.sillMm);
    if (widthMm !== o.widthMm || heightMm !== o.heightMm || sillMm !== o.sillMm) cmds.push({ type: 'SetOpeningSize', openingId: id, widthMm, heightMm, sillMm });
  }
  const esquadria = {
    nome: depois.nome,
    itemCode: seguir(o.esquadria?.itemCode ?? '', antes.itemCode, depois.itemCode),
    descricao: seguir(o.esquadria?.descricao ?? '', antes.descricao, depois.descricao),
  };
  // Frente 3a: o material por parte segue a mesma regra — o igual ao modelo antigo passa ao novo; o próprio fica.
  const materiais = seguir(materiaisCanonicos(o.esquadria?.materiais), materiaisCanonicos(antes.materiais), materiaisCanonicos(depois.materiais));
  if (Object.keys(materiais).length > 0) Object.assign(esquadria, { materiais });
  if (!mesmo(esquadria, o.esquadria)) cmds.push({ type: 'SetOpeningEsquadria', openingId: id, esquadria });
  const vidro = seguir(o.vidro ?? null, antes.vidro, depois.vidro);
  if (!mesmo(vidro, o.vidro)) cmds.push({ type: 'SetOpeningVidro', openingId: id, vidro });
  const configuracao = seguir(o.configuracao ?? null, antes.configuracao, depois.configuracao);
  if (!mesmo(configuracao, o.configuracao)) cmds.push({ type: 'SetOpeningConfiguracao', openingId: id, configuracao });
  return cmds;
}

/** Os comandos (num lote) que levam as peças de cada `antes` ao `depois`. */
export function comandosParaAtualizarPecas(
  model: BlueprintModel,
  pares: readonly { antes: ModeloParaAtualizar; depois: ModeloParaAtualizar }[],
): AtualizacaoDasPecas {
  const comandos: Command[] = [];
  let pecas = 0;
  let comMedidaAntiga = 0;
  let naoAtualizadas = 0;
  for (const o of model.openings) {
    const par = pares.find((p) => usa(o, p.antes));
    if (!par) continue;
    pecas++;
    // Cada peça é conferida sozinha no kernel: medida nova que não cabe (parede curta, bandeira) → sem as medidas.
    const cabe = (cmds: Command[]) => {
      try {
        applyBatch(model, cmds);
        return true;
      } catch {
        return false;
      }
    };
    let cmds = comandosDaPeca(o, par.antes, par.depois, true);
    if (!cabe(cmds)) {
      cmds = comandosDaPeca(o, par.antes, par.depois, false);
      if (!cabe(cmds)) {
        naoAtualizadas++;
        continue;
      }
      comMedidaAntiga++;
    }
    // Os giros que tiram a folha recolhida de cima de parede ou de outra abertura — como "aplicar tipo" faz.
    if (cmds.length > 0) comandos.push(...comandosComLadoDaFolha(model, o.id, cmds));
  }
  return { comandos, pecas, comMedidaAntiga, naoAtualizadas };
}

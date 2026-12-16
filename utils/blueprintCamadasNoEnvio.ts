/**
 * AS CAMADAS DO MODELO NO ENVIO POR NÍVEL (C4 de `docs/planos/2026-12-16-materiais-em-composicoes.md`, 16/12/2026).
 *
 * Pedido: a Planta informa QUANTIDADES (m² de parede, m³ de reboco…) nos 5 níveis e o ORÇAMENTO monta a composição.
 * Na C3 cada camada do modelo de parede ganhou a composição e o "Medir em"; aqui elas viram linhas do orçamento.
 *
 * ─── COMO ENTRAM ────────────────────────────────────────────────────────────
 *
 * O levantamento ganhou uma medida por MODELO de parede (`PAREDE~<nome>`), uma linha por parede desenhada com ele:
 * a área da face líquida, o comprimento e as camadas DA PAREDE (código e mm, na ordem dela). Cada camada com
 * composição vira um MAPEAMENTO dessa medida (`cmp~<modelo>~<camada>`), e o envio por nível faz o resto como faz com o
 * de-para — níveis, ids estáveis, atualizar e retirar.
 *
 * ─── A CAMADA CERTA DA PAREDE ───────────────────────────────────────────────
 *
 * O modelo vai da face externa para a interna; a parede, da esquerda para a direita — aplicar o modelo inverte as
 * camadas quando a face externa fica à direita (`camadasOrientadas`). Casar pelo índice cru trocaria o reboco externo
 * pelo interno. A parede diz a ordem dela: a sequência (código e mm) igual à do modelo é direta, igual ao inverso é
 * invertida; quando não decide (modelo simétrico, ou parede mexida depois), vale o lado de fora gravado na linha.
 */
import type { SinapiItem } from '../types';
import { dimensaoDaUnidade, resolverUnidadeDaMedida, type Dimensao, type Divergencia, type UnidadeResolvida } from './blueprintBudget';
import type { EquivalenciasPorItem } from './equivalenciaUnidades';
import type { TipoDoCatalogo } from './blueprintCatalogoDeTipos';
import type { MedirCamadaEm } from './blueprintTipos';
import { camadasDoModelo, composicoesDoModelo, UNIDADE_DA_MEDIDA_DA_CAMADA } from './blueprintModelosDeComposicao';
import type { MapeamentoDoEnvio } from './blueprintEnvioPorNivel';

// ─── A medida do modelo de parede no levantamento ─────────────────────────────

const PREFIXO_DO_MODELO_DE_PAREDE = 'PAREDE~';
export const medidaDoModeloDeParede = (nome: string) => `${PREFIXO_DO_MODELO_DE_PAREDE}${nome}`;
/** O nome do modelo, quando a medida é de um modelo de parede; null nas medidas do catálogo. */
export const modeloDaMedida = (medida: string): string | null => (medida.startsWith(PREFIXO_DO_MODELO_DE_PAREDE) ? medida.slice(PREFIXO_DO_MODELO_DE_PAREDE.length) : null);

/** Uma camada como a parede a tem: o código e a espessura em mm. */
export interface CamadaMedida {
  codigo: string;
  mm: number;
}

/** As variáveis da linha da parede: comprimento, cada camada na ordem DA PAREDE e se a face externa fica à direita. */
export function variaveisDaParede(comprimentoM: number, camadas: readonly { itemCode: string; espessuraM: number }[], externaADireita: boolean): Record<string, number | string> {
  const out: Record<string, number | string> = { comprimentoM, camadas: camadas.length, externaADireita: externaADireita ? 1 : 0 };
  camadas.forEach((c, i) => {
    out[`camada${i + 1}`] = c.itemCode;
    out[`camada${i + 1}Mm`] = Math.round(c.espessuraM * 1000 * 10) / 10;
  });
  return out;
}

function camadasDasVariaveis(v: Record<string, number | string>): { camadas: CamadaMedida[]; externaADireita: boolean } {
  const n = Number(v.camadas) || 0;
  const camadas = Array.from({ length: n }, (_x, i) => ({ codigo: String(v[`camada${i + 1}`] ?? ''), mm: Number(v[`camada${i + 1}Mm`]) || 0 }));
  return { camadas, externaADireita: Number(v.externaADireita) === 1 };
}

const mesmas = (a: readonly CamadaMedida[], b: readonly CamadaMedida[]) => a.length === b.length && a.every((x, i) => x.codigo === b[i].codigo && Math.abs(x.mm - b[i].mm) < 0.5);

/**
 * O índice, na parede, da camada `i` do modelo (e vice-versa: inverter é a mesma conta nos dois sentidos). A sequência
 * da parede decide quando é direta OU invertida; senão, o lado de fora.
 */
export function indiceNaParede(parede: readonly CamadaMedida[], modelo: readonly CamadaMedida[], externaADireita: boolean, i: number): number {
  const n = parede.length;
  const direta = mesmas(parede, modelo);
  const invertida = mesmas(parede, [...modelo].reverse());
  const inverter = direta !== invertida ? invertida : externaADireita;
  return inverter ? n - 1 - i : i;
}

// ─── A quantidade de uma camada numa parede ────────────────────────────────────

/** O que o envio precisa saber da camada do modelo para medir cada parede. */
export interface CamadaDoEnvio {
  /** Índice da camada no MODELO (externa → interna). */
  indice: number;
  medirEm: MedirCamadaEm;
  camadasDoModelo: CamadaMedida[];
}

/** A quantidade da camada numa linha (parede) do levantamento, na grandeza escolhida no modelo. */
export function valorDaCamada(linha: { valor: number; variaveis?: Record<string, number | string> }, c: CamadaDoEnvio): number {
  if (c.medirEm === 'AREA') return linha.valor;
  const v = linha.variaveis ?? {};
  if (c.medirEm === 'COMPRIMENTO') return Number(v.comprimentoM) || 0;
  const { camadas, externaADireita } = camadasDasVariaveis(v);
  const j = indiceNaParede(camadas, c.camadasDoModelo, externaADireita, c.indice);
  // A parede mexida depois (outra quantidade de camadas) fica com a espessura do modelo.
  const mm = camadas.length === c.camadasDoModelo.length ? camadas[j]?.mm : c.camadasDoModelo[c.indice]?.mm;
  return linha.valor * ((mm ?? 0) / 1000);
}

// ─── Os mapeamentos das camadas com composição ────────────────────────────────

/** A Planta mede numa unidade e a composição está noutra: a tela pergunta (C4). `equivalencia` = a do cadastro, se houver. */
export interface UnidadeDiferente {
  unidadeDaPlanta: Dimensao;
  equivalencia: UnidadeResolvida | null;
}

/** Como a pessoa respondeu à unidade diferente: usar a equivalência, ou enviar na unidade da Planta (sem preço). */
export type EscolhaDeUnidade = 'EQUIVALENCIA' | 'PLANTA';

export const GRUPO_DAS_CAMADAS = 'Camadas de parede';

/** O id do mapeamento da camada `i` do modelo — também a parte do id da linha do orçamento. */
export const idDaCamadaDoModelo = (tipoId: string, i: number) => `cmp~${tipoId}~${i}`;

export interface CamadasNoEnvio {
  envio: MapeamentoDoEnvio[];
  /** Todos os mapeamentos de camada (com item achado ou não): a linha de um deles no orçamento é desta medida. */
  mapeamentos: { id: string; medida: string }[];
  divergencias: Divergencia[];
  /** Os modelos de parede com alguma camada com composição — as paredes deles saem do de-para de área e volume. */
  modelosComComposicao: Set<string>;
}

export function camadasNoEnvio(tipos: readonly TipoDoCatalogo[], itens: ReadonlyMap<string, SinapiItem>, equivalencias: EquivalenciasPorItem = new Map()): CamadasNoEnvio {
  const out: CamadasNoEnvio = { envio: [], mapeamentos: [], divergencias: [], modelosComComposicao: new Set() };
  for (const t of tipos) {
    if (t.familia !== 'PAREDE' || !t.active) continue;
    const camadas = camadasDoModelo(t.propriedades);
    const comps = composicoesDoModelo(t.propriedades, camadas.length);
    if (!comps.some(Boolean)) continue;
    out.modelosComComposicao.add(t.nome);
    const medida = medidaDoModeloDeParede(t.nome);
    const camadasDoModelo_ = camadas.map((c) => ({ codigo: c.itemCode, mm: c.espessuraMm }));
    comps.forEach((c, i) => {
      if (!c) return;
      const id = idDaCamadaDoModelo(t.id, i);
      out.mapeamentos.push({ id, medida });
      const item = itens.get(c.codigo.trim());
      if (!item) {
        out.divergencias.push({ mapeamentoId: id, medida, itemCode: c.codigo, motivo: `A composição ${c.codigo} da camada ${i + 1} do modelo "${t.nome}" não está no catálogo (SINAPI nem base própria).` });
        return;
      }
      const dim = UNIDADE_DA_MEDIDA_DA_CAMADA[c.medirEm] as Dimensao;
      const diferente = dimensaoDaUnidade(item.unit) !== dim;
      out.envio.push({
        mapeamento: { id, medida, phase: '', budget_group: GRUPO_DAS_CAMADAS },
        item,
        conversao: { dimensao: dim, fator: 1 },
        refs: null,
        camada: { indice: i, medirEm: c.medirEm, camadasDoModelo: camadasDoModelo_ },
        ...(diferente ? { unidadeDiferente: { unidadeDaPlanta: dim, equivalencia: resolverUnidadeDaMedida(item, [dim], equivalencias) } } : {}),
      });
    });
  }
  return out;
}

// ─── O que sai do resto do envio ─────────────────────────────────────────────

/** As medidas do de-para que a composição da camada já cobre na parede de modelo: somadas, contariam duas vezes. */
export const MEDIDAS_COBERTAS_PELAS_CAMADAS: ReadonlySet<string> = new Set(['AREA_PAREDE_UMA_FACE', 'AREA_PAREDE_DUAS_FACES', 'VOLUME_ALVENARIA']);

/**
 * As camadas de parede que já vão pela composição do modelo (`uid#índice na parede`) — o material delas sai das
 * linhas de insumo por camada ("Itens do desenho"), que mandariam o bloco por fora da composição que já o tem.
 */
export function camadasCobertas(
  paredes: readonly { uid: string; modelo?: string; camadas: readonly { itemCode: string; espessuraM: number }[] }[],
  tipos: readonly TipoDoCatalogo[],
  externaADireita: (uid: string) => boolean,
): Set<string> {
  const porNome = new Map<string, { modelo: CamadaMedida[]; com: boolean[] }>();
  for (const t of tipos) {
    if (t.familia !== 'PAREDE' || !t.active) continue;
    const camadas = camadasDoModelo(t.propriedades);
    const comps = composicoesDoModelo(t.propriedades, camadas.length);
    if (comps.some(Boolean)) porNome.set(t.nome, { modelo: camadas.map((c) => ({ codigo: c.itemCode, mm: c.espessuraMm })), com: comps.map(Boolean) });
  }
  const out = new Set<string>();
  for (const p of paredes) {
    const m = p.modelo ? porNome.get(p.modelo) : undefined;
    if (!m) continue;
    const daParede = p.camadas.map((c) => ({ codigo: c.itemCode, mm: Math.round(c.espessuraM * 1000 * 10) / 10 }));
    daParede.forEach((_c, k) => {
      // Parede mexida depois (outra quantidade de camadas): a composição sai pela espessura do modelo — a parede
      // inteira é dela, e nenhuma camada vai também como insumo.
      if (daParede.length !== m.modelo.length || m.com[indiceNaParede(daParede, m.modelo, externaADireita(p.uid), k)]) out.add(`${p.uid}#${k}`);
    });
  }
  return out;
}

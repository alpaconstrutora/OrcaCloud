/**
 * PAREAR CAMADA × MODELO NA IMPORTAÇÃO DXF/DWG (Modelos de componentes, 09/12/2026).
 *
 * Pedido: "… estar disponíveis na importação e podermos parear camadas e modelos". Decisão do usuário: um seletor
 * "Modelo" por camada (Janela, Porta, Guarda-corpo, Muro), com PALPITE pelo nome, sem memória entre importações. O
 * palpite, nesta ordem:
 *   1. o nome igual (sem caixa, sem acento, sem pontuação);
 *   2. um nome contido no outro, PALAVRA A PALAVRA ("Porta 80" ⊂ "Porta 80 × 210"; "Porta 8" não);
 *   3. a largura escrita na camada (`larguraDoNome`: "Porta 80cm", "90x210") igual à de um modelo do mesmo tipo.
 * Nada disso = sem modelo, como antes. É palpite: a tela mostra e a pessoa troca.
 */
import type { TipoDeEsquadria } from '../services/blueprintOpeningTypeService';
import { somaDasCamadas } from './blueprintKernel';
import type { PropriedadesDeComponente, PropriedadesDeGuardaCorpo, PropriedadesDeMuro, PropriedadesDeParede } from './blueprintTipos';
import { CAMADA_PAREDE_OPURA } from './dxfPadraoOpura';
import { larguraDoNome } from './dxfParaKernel';

/** `COMPONENTE` (12/12/2026): móvel e louça — pareados por BLOCO, não por camada (`dxfMovelDoBloco`). */
export type CategoriaDoModelo = 'PORTA' | 'JANELA' | 'GUARDA_CORPO' | 'MURO' | 'COMPONENTE' | 'PAREDE';

export interface ModeloParaParear {
  id: string;
  nome: string;
  categoria: CategoriaDoModelo;
  /** Esquadria: a largura do vão do modelo. Parede (13/12/2026): a soma das camadas. */
  larguraMm?: number;
}

/** "Guarda-corpo de vidro 1,10 m" → "guarda corpo de vidro 1 10 m". */
export function nomeParaComparar(nome: string): string {
  return nome
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

/** O `id` do modelo que a camada sugere, ou `null`. `papel` é o que a camada vira na importação. */
export function palpiteDeModelo(camada: string, papel: string, modelos: readonly ModeloParaParear[]): string | null {
  const daCategoria = modelos.filter((m) => m.categoria === papel);
  if (daCategoria.length === 0) return null;
  const c = nomeParaComparar(camada);
  if (!c) return null;
  const igual = daCategoria.find((m) => nomeParaComparar(m.nome) === c);
  if (igual) return igual.id;
  const contem = (longo: string, curto: string) => curto.length > 0 && ` ${longo} `.includes(` ${curto} `);
  // Parede (13/12/2026): a camada de uma palavra só ("PAREDE") é genérica — não pega o modelo que tenha a palavra.
  const generica = papel === 'PAREDE' && !c.includes(' ');
  // Contido: o modelo de nome mais comprido primeiro (o mais específico).
  const contidos = daCategoria
    .filter((m) => {
      const n = nomeParaComparar(m.nome);
      return (!generica && contem(n, c)) || contem(c, n);
    })
    .sort((a, b) => b.nome.length - a.nome.length);
  if (contidos.length > 0) return contidos[0].id;
  // Parede: a espessura escrita na camada do padrão ÒPURA (`OPURA-PAREDE-<mm>`) = o modelo com a mesma soma.
  const largura = papel === 'PAREDE' ? (CAMADA_PAREDE_OPURA.test(camada) ? Number(CAMADA_PAREDE_OPURA.exec(camada)![1]) : null) : larguraDoNome(camada);
  if (largura !== null) {
    const daLargura = daCategoria.filter((m) => m.larguraMm === largura).sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
    if (daLargura.length > 0) return daLargura[0].id;
  }
  return null;
}

// ─── O que o modelo pareado decide na importação ─────────────────────────────

/** O que a importação precisa de cada modelo do cadastro (o editor monta a lista com os dois serviços). */
export type ModeloDaImportacao =
  | (ModeloParaParear & {
      categoria: 'PORTA' | 'JANELA';
      esquadria: Pick<TipoDeEsquadria, 'kind' | 'widthMm' | 'heightMm' | 'sillMm' | 'embutida' | 'itemCode' | 'descricao' | 'vidro' | 'configuracao'> & {
        materiais?: TipoDeEsquadria['materiais'];
      };
    })
  | (ModeloParaParear & { categoria: 'GUARDA_CORPO'; propriedades: PropriedadesDeGuardaCorpo })
  | (ModeloParaParear & { categoria: 'MURO'; propriedades: PropriedadesDeMuro })
  | (ModeloParaParear & { categoria: 'COMPONENTE'; propriedades: PropriedadesDeComponente })
  | ModeloDeParedeDaImportacao;

export type ModeloDeParedeDaImportacao = ModeloParaParear & { categoria: 'PAREDE'; larguraMm: number; propriedades: PropriedadesDeParede };

/** O modelo de parede do catálogo como a importação o pareia: a largura é a soma das camadas. */
export function modeloDeParedeDaImportacao(id: string, nome: string, propriedades: PropriedadesDeParede): ModeloDeParedeDaImportacao {
  return { id, nome, categoria: 'PAREDE', larguraMm: somaDasCamadas(propriedades.camadas), propriedades };
}

/** Folga entre a largura medida no desenho e a soma das camadas do modelo antes de o resumo apontar. */
export const FOLGA_DA_PAREDE_MM = 5;

/**
 * Os campos do `AddWall` que o modelo de parede decide (13/12/2026): as camadas (a espessura passa a ser a soma) e o
 * nome. A ordem é a do modelo — externa à esquerda de a→b, como a parede desenhada com modelo ativo: o desenho
 * importado não diz de que lado fica a rua; "Virar faces" troca. O EIXO é o medido; acima da folga, o resumo aponta.
 */
export function camposDaParedePeloModelo(modelo: ModeloDeParedeDaImportacao, larguraMedidaMm: number) {
  const camadas = modelo.propriedades.camadas.map((c) => ({ ...c, ...(c.hachura ? { hachura: { ...c.hachura } } : {}) }));
  return { campos: { camadas, modelo: modelo.nome }, divergente: Math.abs(larguraMedidaMm - modelo.larguraMm) > FOLGA_DA_PAREDE_MM };
}

/** "3 paredes com o modelo de largura diferente da medida (mais de 5 mm) — ficou o modelo: 'Drywall 95': medida de 120 e 150 mm". */
export function textoDaParedeDivergente(lista: readonly { nome: string; medidaMm: number }[]): string {
  const porNome = new Map<string, number[]>();
  for (const d of lista) porNome.set(d.nome, [...new Set([...(porNome.get(d.nome) ?? []), Math.round(d.medidaMm)])]);
  const grupos = [...porNome].map(([nome, medidas]) => {
    const m = [...medidas].sort((a, b) => a - b);
    return `'${nome}': medida de ${m.length > 1 ? `${m.slice(0, -1).join(', ')} e ${m[m.length - 1]}` : m[0]} mm`;
  });
  return `${lista.length} ${lista.length === 1 ? 'parede' : 'paredes'} com o modelo de largura diferente da medida (mais de ${FOLGA_DA_PAREDE_MM} mm) — ficou o modelo: ${grupos.join('; ')}`;
}

export type ModeloDeEsquadriaDaImportacao = Extract<ModeloDaImportacao, { categoria: 'PORTA' | 'JANELA' }>;

/** O modelo tem algum material por parte (frente 3a)? Vazio = a chave nem vai para a esquadria. */
const temMateriais = (m: TipoDeEsquadria['materiais'] | undefined): m is TipoDeEsquadria['materiais'] => Object.values(m ?? {}).some((c) => c?.trim());

/**
 * Os campos do `AddOpening` que o modelo decide — ele entra INTEIRO, como em "aplicar o tipo" (uma J1 não é J1 com
 * outro vidro): o tipo, a embutida, o nome (`esquadria`), a altura, o peitoril, as folhas e o vidro. A LARGURA e a
 * posição ficam as do vão medido — a mesma regra da largura pelo nome: uma porta de 70 na camada da de 80 abriria um
 * buraco de 80 onde cabem 70. Altura e peitoril cabem na parede; embutida não leva folhas (o kernel recusa).
 */
export function camposDaAberturaPeloModelo(modelo: ModeloDeEsquadriaDaImportacao, alturaDaParedeMm: number) {
  const e = modelo.esquadria;
  const sillMm = Math.max(0, Math.min(e.sillMm, alturaDaParedeMm - 1));
  const embutida = e.kind === 'sliding' && e.embutida;
  return {
    kind: e.kind,
    embutida,
    esquadria: { nome: modelo.nome, itemCode: e.itemCode, descricao: e.descricao, ...(temMateriais(e.materiais) ? { materiais: { ...e.materiais } } : {}) },
    heightMm: Math.max(1, Math.min(e.heightMm, alturaDaParedeMm - sillMm)),
    sillMm,
    ...(e.configuracao && !embutida ? { configuracao: e.configuracao } : {}),
    ...(e.vidro ? { vidro: e.vidro } : {}),
  };
}

/** "2 esquadrias com o modelo de largura diferente do vão — ficou o vão: 'Porta 80 × 210': vão de 90 cm". */
export function textoDoModeloDivergente(lista: readonly { nome: string; medidaMm: number }[]): string {
  const cm = (mm: number) => String(Math.round(mm / 5) / 2).replace('.', ',');
  const porNome = new Map<string, string[]>();
  for (const d of lista) porNome.set(d.nome, [...new Set([...(porNome.get(d.nome) ?? []), cm(d.medidaMm)])]);
  const grupos = [...porNome].map(([nome, medidas]) => `'${nome}': vão de ${medidas.length > 1 ? `${medidas.slice(0, -1).join(', ')} e ${medidas[medidas.length - 1]}` : medidas[0]} cm`);
  return `${lista.length} ${lista.length === 1 ? 'esquadria' : 'esquadrias'} com o modelo de largura diferente do vão (mais de 5 cm) — ficou o vão: ${grupos.join('; ')}`;
}

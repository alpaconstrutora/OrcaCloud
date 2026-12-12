/**
 * "VER DECORADO" POR TIPOLOGIA (Espelho de Vendas 3D, F8 — 10/11/2026). Plano:
 * docs/planos/2026-11-09-espelho-de-vendas-3d.md.
 *
 * Por tipologia do empreendimento, o CORTE 3D mobiliado (no máximo um) e as imagens dos AMBIENTES decorados, cada uma
 * com o nome. A ficha de toda unidade daquela tipologia os mostra, um de cada vez, sempre com o selo de imagem
 * ilustrativa — decorado é material de venda, não memorial descritivo. A tipologia casa pela CHAVE da F5
 * (`chaveDaTipologia`). Puro.
 */
import { chaveDaTipologia } from './espelhoPlantaDaTipologia';

/**
 * CORTE e AMBIENTE são imagens. Do tour virtual (docs/planos/2026-11-28-tour-virtual.md): MAQUETE = a maquete cinza do
 * AMBIENTE de mesma legenda (nunca aparece sozinha — vira o "Maquete" do alternador daquele ambiente) e PASSEIO = o
 * vídeo (abre primeiro). ⚠️ Papel novo tem de passar por `decoradoDaUnidade`: a ficha mostra o que ela devolver — em
 * 28/11/2026 as maquetes e o MP4 apareceram como imagens nos portais porque ela tratava toda linha como imagem.
 */
export type PapelDoDecorado = 'CORTE' | 'AMBIENTE' | 'MAQUETE' | 'PASSEIO';
/** ENVIADA = subida pela incorporadora (F8); PLANTA = o corte gerado pela Planta (F9); TOUR = o tour virtual gerado da Planta. */
export type OrigemDoDecorado = 'ENVIADA' | 'PLANTA' | 'TOUR';

/** A imagem gravada (`empreendimento_tipologia_decorado`), como o banco e as RPCs dos portais a devolvem. */
export interface ImagemDoDecorado {
  id?: string;
  empreendimento_id?: string;
  /** Só na RPC do corretor: o prédio do estoque do empreendimento dono da imagem. */
  commercial_building_id?: string | null;
  tipologia: string;
  tipologia_chave: string;
  papel: PapelDoDecorado;
  legenda: string | null;
  ordem: number;
  imagem_url: string;
  imagem_path?: string;
  origem: OrigemDoDecorado;
  /** Quando a imagem foi gravada (só o cadastro lê; os portais não recebem). */
  updated_at?: string | null;
  created_at?: string | null;
  /**
   * Vai ao ar (T7 do tour virtual, 28/11/2026). O tour nasce `false` e é aprovado no cadastro (`tourDoCadastro`); as
   * RPCs dos portais e a vitrine já filtram no banco e não mandam o campo — ausente = no ar.
   */
  publicado?: boolean;
  /** A geração do tour a que a linha pertence (só origem TOUR). */
  tour_pedido_id?: string | null;
  /** Quem por último pôs no ar ou ocultou, e quando (T8; só o cadastro lê). */
  publicado_alterado_por_nome?: string | null;
  publicado_alterado_em?: string | null;
}

/** Um item da ficha: imagem (corte/ambiente) ou o vídeo do passeio; o ambiente do tour leva a maquete junto. */
export interface ItemDoDecorado {
  url: string;
  titulo: string;
  origem: OrigemDoDecorado;
  tipo: 'IMAGEM' | 'VIDEO';
  /** A maquete cinza do mesmo ambiente (só tour): o alternador "Acabado / Maquete". */
  maqueteUrl?: string;
}

/** O que a ficha mostra: o passeio primeiro, depois o corte, depois os ambientes na ordem cadastrada. */
export interface DecoradoDaFicha {
  imagens: ItemDoDecorado[];
}

/** Quantos ambientes uma tipologia aceita: a ficha passa as imagens uma a uma, e mais que isso ninguém olha. */
export const MAXIMO_DE_AMBIENTES = 12;
/** O tamanho do nome do ambiente (o mesmo CHECK do banco). */
export const TAMANHO_DO_NOME_DO_AMBIENTE = 60;
/** O nome que o corte leva quando não tem legenda. */
export const TITULO_DO_CORTE = 'Corte 3D mobiliado';

/** O selo que vai SEMPRE por cima da imagem, nos portais. */
export function rotuloDoSelo(origem: OrigemDoDecorado): string {
  return origem === 'PLANTA' || origem === 'TOUR' ? 'Gerado do projeto · mobiliário ilustrativo' : 'Imagem ilustrativa';
}

const chaveDa = (i: ImagemDoDecorado) => i.tipologia_chave || chaveDaTipologia(i.tipologia);

/** "Entre primeiro": o passeio, depois o corte, os ambientes e (no fim, para o cadastro) as maquetes. */
const PESO_DO_PAPEL: Record<PapelDoDecorado, number> = { PASSEIO: 0, CORTE: 1, AMBIENTE: 2, MAQUETE: 3 };

/** Passeio, corte, ambientes, maquetes; dentro do papel pela ordem, empate pelo nome. */
export function emOrdemDeDecorado(a: ImagemDoDecorado, b: ImagemDoDecorado): number {
  return (PESO_DO_PAPEL[a.papel] ?? 9) - (PESO_DO_PAPEL[b.papel] ?? 9)
    || (a.ordem ?? 0) - (b.ordem ?? 0)
    || String(a.legenda ?? '').localeCompare(String(b.legenda ?? ''), 'pt-BR', { numeric: true });
}

/**
 * Chave da tipologia → as imagens dela, em ordem. Com dois empreendimentos no mesmo prédio e a mesma tipologia, vale
 * o empreendimento da primeira imagem vista (como a planta da F5) — misturar os dois decorados enganaria.
 */
export function decoradosPorChave(lista: readonly ImagemDoDecorado[] | null | undefined): Map<string, ImagemDoDecorado[]> {
  const dono = new Map<string, string | undefined>();
  const m = new Map<string, ImagemDoDecorado[]>();
  for (const i of lista ?? []) {
    const chave = chaveDa(i);
    if (!chave || !i.imagem_url) continue;
    if (!dono.has(chave)) dono.set(chave, i.empreendimento_id);
    if (dono.get(chave) !== i.empreendimento_id) continue;
    const atual = m.get(chave);
    if (atual) atual.push(i);
    else m.set(chave, [i]);
  }
  for (const imagens of m.values()) imagens.sort(emOrdemDeDecorado);
  return m;
}

const ORIGENS: readonly OrigemDoDecorado[] = ['ENVIADA', 'PLANTA', 'TOUR'];
const nomeDe = (i: ImagemDoDecorado) => (i.legenda ?? '').trim();

/** O que a ficha precisa de uma linha: o corte sem nome vira "Corte 3D mobiliado"; o passeio é vídeo. */
function paraAFicha(i: ImagemDoDecorado, maquetes: ReadonlyMap<string, string>): ItemDoDecorado {
  const nome = nomeDe(i);
  const origem = ORIGENS.includes(i.origem) ? i.origem : 'ENVIADA';
  const item: ItemDoDecorado = {
    url: i.imagem_url,
    titulo: nome || (i.papel === 'CORTE' ? TITULO_DO_CORTE : i.papel === 'PASSEIO' ? 'Passeio' : 'Ambiente'),
    origem,
    tipo: i.papel === 'PASSEIO' ? 'VIDEO' : 'IMAGEM',
  };
  const maquete = i.papel === 'AMBIENTE' && origem === 'TOUR' ? maquetes.get(nome.toLowerCase()) : undefined;
  return maquete ? { ...item, maqueteUrl: maquete } : item;
}

/** Vídeo próprio = o passeio ENVIADO pela incorporadora (no lugar do gerado). */
const ehVideoProprio = (i: ImagemDoDecorado) => i.papel === 'PASSEIO' && i.origem === 'ENVIADA';

/**
 * O decorado da unidade: o da tipologia dela. Sem tipologia, ou tipologia sem decorado = null.
 * Só CORTE, AMBIENTE e PASSEIO viram itens; a MAQUETE entra no ambiente do tour de mesma legenda; papel desconhecido
 * (banco mais novo que o código) não aparece — nunca vira imagem quebrada. Linha com `publicado: false` (tour ainda
 * não aprovado) não aparece; com vídeo próprio, o passeio gerado não aparece.
 */
export function decoradoDaUnidade(porChave: ReadonlyMap<string, readonly ImagemDoDecorado[]>, tipologia: string | null | undefined): DecoradoDaFicha | null {
  const chave = chaveDaTipologia(tipologia);
  const noAr = (chave ? porChave.get(chave) ?? [] : []).filter((l) => l.publicado !== false);
  const temVideoProprio = noAr.some(ehVideoProprio);
  const linhas = noAr.filter((l) => !(temVideoProprio && l.papel === 'PASSEIO' && !ehVideoProprio(l)));
  const maquetes = new Map<string, string>();
  for (const l of linhas) if (l.papel === 'MAQUETE' && l.origem === 'TOUR' && nomeDe(l)) maquetes.set(nomeDe(l).toLowerCase(), l.imagem_url);
  const itens = linhas.filter((l) => l.papel === 'CORTE' || l.papel === 'AMBIENTE' || l.papel === 'PASSEIO').map((l) => paraAFicha(l, maquetes));
  return itens.length > 0 ? { imagens: itens } : null;
}

/**
 * O decorado para `DadosDaUnidade.decorado`: AUSENTE quando o prédio/obra não tem decorado nenhum (a ficha nem fala
 * nisso); `null` quando tem, mas não desta tipologia (o botão aparece desligado, dizendo por quê).
 */
export function decoradoParaAFicha(porChave: ReadonlyMap<string, readonly ImagemDoDecorado[]>, tipologia: string | null | undefined): { decorado?: DecoradoDaFicha | null } {
  return porChave.size === 0 ? {} : { decorado: decoradoDaUnidade(porChave, tipologia) };
}

/**
 * A foto do decorado do cômodo tocado na planta (P1 da Planta no Espelho): a imagem cujo nome é o do cômodo, escrito
 * de qualquer jeito ("Dormitório 1" também acha "Dormitório" quando não há um "Dormitório 1"). Vídeo nunca. null = não há.
 */
export function fotoDoComodo(decorado: DecoradoDaFicha | null | undefined, nome: string): ItemDoDecorado | null {
  const imagens = (decorado?.imagens ?? []).filter((i) => i.tipo === 'IMAGEM');
  const procura = (n: string) => {
    const chave = chaveDaTipologia(n);
    return chave ? (imagens.find((i) => chaveDaTipologia(i.titulo) === chave) ?? null) : null;
  };
  return procura(nome) ?? procura(nome.replace(/\s+\d+$/, ''));
}

/** O que falta para gravar um ambiente; null = pode salvar. */
export function problemaDoAmbiente(entrada: { temArquivo: boolean; nome: string; ambientesJaGravados: number }): string | null {
  if (entrada.ambientesJaGravados >= MAXIMO_DE_AMBIENTES) return `Esta tipologia já tem ${MAXIMO_DE_AMBIENTES} ambientes. Remova um para incluir outro.`;
  if (!entrada.temArquivo) return 'Escolha a imagem do ambiente.';
  const nome = entrada.nome.trim();
  if (!nome) return 'Dê o nome do ambiente (ex: Sala, Suíte).';
  if (nome.length > TAMANHO_DO_NOME_DO_AMBIENTE) return `O nome do ambiente passa de ${TAMANHO_DO_NOME_DO_AMBIENTE} caracteres.`;
  return null;
}

/**
 * As imagens de cada tipologia, para o cadastro: o corte (ou nenhum) e os ambientes ENVIADOS em ordem. O tour (origem
 * TOUR) não entra: quem gera e regera é a Planta (uma operação, um lugar — guia §18.1), e ele não ocupa as vagas de
 * ambiente enviado (`MAXIMO_DE_AMBIENTES`).
 */
export function decoradoDoCadastro(lista: readonly ImagemDoDecorado[], chave: string): { corte: ImagemDoDecorado | null; ambientes: ImagemDoDecorado[] } {
  const daTipologia = lista.filter((i) => chaveDa(i) === chave && i.origem !== 'TOUR').sort(emOrdemDeDecorado);
  return { corte: daTipologia.find((i) => i.papel === 'CORTE') ?? null, ambientes: daTipologia.filter((i) => i.papel === 'AMBIENTE') };
}

/** Uma geração do tour virtual da tipologia, como o cadastro a aprova (T7). */
export interface GeracaoDoTour {
  pedidoId: string;
  /** Quando o trabalhador entregou (a linha mais antiga da geração). */
  geradoEm: string | null;
  /** Alguma linha da geração está no ar: é O tour da tipologia. */
  noAr: boolean;
  /** A última vez que alguém pôs no ar ou ocultou algo desta geração (null = ninguém ainda). */
  ultimaAprovacao: { nome: string | null; em: string } | null;
  passeio: ImagemDoDecorado | null;
  /** Cada ambiente com a sua maquete (a maquete vai e volta junto com o ambiente). */
  ambientes: { ambiente: ImagemDoDecorado; maquete: ImagemDoDecorado | null }[];
}

/**
 * O tour da tipologia para o cadastro aprovar: as gerações (a mais nova primeiro) e o vídeo próprio. Depois de
 * aprovada uma geração, o banco apaga as outras — sobram no máximo a que está no ar e uma nova aguardando aprovação.
 */
export function tourDoCadastro(lista: readonly ImagemDoDecorado[], chave: string): { geracoes: GeracaoDoTour[]; videoProprio: ImagemDoDecorado | null } {
  const daTipologia = lista.filter((i) => chaveDa(i) === chave);
  const porPedido = new Map<string, ImagemDoDecorado[]>();
  for (const i of daTipologia) {
    if (i.origem !== 'TOUR' || !i.tour_pedido_id) continue;
    const atual = porPedido.get(i.tour_pedido_id);
    if (atual) atual.push(i);
    else porPedido.set(i.tour_pedido_id, [i]);
  }
  const geracoes = [...porPedido.entries()].map(([pedidoId, linhas]): GeracaoDoTour => {
    const ordenadas = [...linhas].sort(emOrdemDeDecorado);
    const maquetes = new Map(ordenadas.filter((l) => l.papel === 'MAQUETE' && nomeDe(l)).map((l) => [nomeDe(l).toLowerCase(), l] as const));
    const datas = linhas.map((l) => l.created_at ?? '').filter(Boolean).sort();
    const aprovada = linhas.filter((l) => l.publicado_alterado_em).sort((a, b) => String(b.publicado_alterado_em).localeCompare(String(a.publicado_alterado_em)))[0];
    return {
      pedidoId,
      geradoEm: datas[0] ?? null,
      noAr: linhas.some((l) => l.publicado !== false),
      ultimaAprovacao: aprovada ? { nome: aprovada.publicado_alterado_por_nome ?? null, em: aprovada.publicado_alterado_em! } : null,
      passeio: ordenadas.find((l) => l.papel === 'PASSEIO') ?? null,
      ambientes: ordenadas.filter((l) => l.papel === 'AMBIENTE').map((ambiente) => ({ ambiente, maquete: maquetes.get(nomeDe(ambiente).toLowerCase()) ?? null })),
    };
  });
  geracoes.sort((a, b) => String(b.geradoEm ?? '').localeCompare(String(a.geradoEm ?? '')));
  return { geracoes, videoProprio: daTipologia.find(ehVideoProprio) ?? null };
}

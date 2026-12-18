/**
 * TELA AMBIENTES (05/12/2026, plano `docs/planos/2026-12-05-tela-de-ambientes.md`).
 *
 * Pedido: *"Tem mais de 100 ambientes em uma painel lateral estreito. Ficou muito confuso e de dificil
 * navegação. UX ruim"* → *"tela inteira"* → *"inclua o duplo clique para abrir a tela de ambientes com ele
 * selecionado"*. É o ÚNICO lugar onde se edita nome, uso e unidade do ambiente (guia §18.1) — o painel
 * lateral ficou só com o resumo e o botão que abre esta tela.
 *
 * O editor deriva as linhas (área útil, unidade pela etiqueta) e monta o corpo da gaveta de detalhes; esta
 * tela só lista, filtra, marca e devolve COMANDOS do kernel — edição em lote é um `onRunBatch` (um Ctrl+Z).
 *
 * PLANTA GRANDE (06/12/2026, plano `docs/planos/2026-12-06-ambientes-planta-grande.md`): *"ficou ruim para
 * classificar o uso de cada ambiente tem que ficar abrindo a tela de ambiente fechar para voltar a planta"*. A
 * miniatura (420 px, só paredes) deu lugar ao `BlueprintCanvas` de verdade — móveis, louças, zoom e arrasto —
 * com a ferramenta Ambiente (acende o cômodo sob o cursor; o clique marca a linha). Nenhuma edição de geometria
 * aqui: os callbacks de desenho são vazios.
 */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Building2, Combine, DoorClosed, DoorOpen, Grid3x3, Home, PanelLeftClose, PanelLeftOpen, PanelRightClose, PanelRightOpen, Pencil, Redo2, Scissors, Settings2, Shapes, Spline, SquareDashed, SquarePlus, SquareSplitHorizontal, Tag, Trash2, Undo2 } from 'lucide-react';
import { comandosDoCorteNaDivisa, resumoDosCortes } from '../../utils/blueprintCorteNaDivisa';
import type { BlueprintModel, Command, Point } from '../../utils/blueprintKernel';
import { planoComNomesJuntados, planoDeExclusao, planoDeUniao } from '../../utils/blueprintUnirAmbientes';
import { areasComParedesDoPavimento, dentroDoAmbiente } from '../../utils/blueprintUnidades';
import { applyBatch, interiorPoint, paredesDaArea, pointInPolygon, roundToMm } from '../../utils/blueprintKernel';
import { trechosDoSeparador } from '../../utils/blueprintSeparadorNaParede';
import type { CatalogoDeUsos, OpcaoDeUso } from '../../utils/blueprintUsosDaOrganizacao';
import type { UsosDoAmbiente } from '../../hooks/useUsosDoAmbiente';
import { useConfirm } from '../ui/confirm';
import GerenciarUsosDoAmbiente from './GerenciarUsosDoAmbiente';
import TrazerUnidadesDoEmpreendimento, { type EmpreendimentoDaTela } from './TrazerUnidadesDoEmpreendimento';
import { useTorresNaTelaAmbientes, type TorresDaTelaAmbientes } from '../../hooks/useTorresNaTelaAmbientes';
import { escolherTorreDosAmbientes } from '../../utils/blueprintAndaresNaPlanta';
import DividirPelasPortas, { letraDoGrupo, type EscolhaDoGrupo } from './DividirPelasPortas';
import { comandosDaDivisao, gruposPelasPortas, sugestaoDeAreaComum, type DestinoDoGrupo, type GrupoPelasPortas } from '../../utils/blueprintDivisaoPelasPortas';
import { PALETA_CICLICA } from '../../utils/blueprintPaletas';
import { comandosDasUnidades, type LinhaParaTrazer } from '../../utils/blueprintTrazerUnidades';
import {
  AREA_PEQUENA_M2,
  comandosDeUnidade,
  comandosDoPiso,
  comandosParaExcluirUso,
  comandosDeUso,
  COR_A_CLASSIFICAR,
  coresDaTela,
  filtrarAmbientes,
  ordemParaClassificar,
  primeirasLinhasDoRotulo,
  proximoAClassificar,
  type FiltroDosAmbientes,
  type LinhaDoAmbiente,
} from '../../utils/blueprintAmbientesEmLote';
import { StandardTable, type StandardTableColumn } from '../ui/StandardTable';
import { FilterPopover } from '../ui/FilterPopover';
import { usePersistedState } from '../ui/TableUtils';
import { CHAVE_VAZIA } from '../../utils/agruparLinhas';
import { Sheet, SheetDescription, SheetFooter, SheetHeader, SheetPanel, SheetTitle } from '../ui/sheet';
import BlueprintCanvas from './BlueprintCanvas';
import { usePainelRedimensionavel } from './LarguraDoPainel';
import MenuExibir from './MenuExibir';
import Ribbon, { BarraDeOpcoes, BotaoDoRibbon, GrupoDoRibbon, MenuDoRibbon, type AbaDoRibbon } from './Ribbon';
import SeletorDeUso, { ROTULO_A_CLASSIFICAR, ROTULO_USO_EXCLUIDO } from './SeletorDeUso';

/**
 * As CAMADAS que a planta da tela mostra além de paredes e aberturas — as mesmas que o editor passa ao canvas
 * principal. São elas que dizem o uso do cômodo: a cama, a bacia, a pia e o texto "DORM"/"BWC" do DXF de fundo.
 * `ocultos`/`atenuados`/`terrenoEmMeioTom` (16/12/2026): a camada escondida ou em meio-tom na planta fica assim aqui
 * também — "ocultar camadas na planta não oculta na tela de Ambientes (ex.: Louças e bancadas)".
 */
export type CamadasDaPlanta = Pick<
  React.ComponentProps<typeof BlueprintCanvas>,
  'fundo' | 'mapaDeFundo' | 'referenciasEmPlanta' | 'componentes' | 'mobiliario' | 'anotacoes' | 'vagas' | 'nucleos' | 'rodapes' | 'subRegioes' | 'contornoDasUnidades' | 'vegetacao' | 'fases' | 'ocultos' | 'atenuados' | 'terrenoEmMeioTom' | 'cortesNaDivisa'
>;

export interface PropsDaTelaAmbientes {
  model: BlueprintModel;
  levelId: string | null;
  /** As do pavimento ativo (memo `ambientes` do editor). */
  linhas: LinhaDoAmbiente[];
  unidades: { id: string; rotulo: string }[];
  pavimentos: { id: string; nome: string }[];
  onTrocarPavimento: (levelId: string) => void;
  onRun: (c: Command) => void;
  /** Devolve os ids criados; pode lançar (`KernelError`, ambiente travado por outro usuário). */
  onRunBatch: (cs: Command[]) => string[];
  /** Abertura com foco (duplo clique no cômodo): `seq` muda a cada abertura. */
  foco: { seq: number; ids: string[] } | null;
  /** Corpo da gaveta de detalhes (acabamentos, ligações, disciplinas), montado pelo editor. */
  detalhes: (linha: LinhaDoAmbiente) => React.ReactNode;
  erro: string | null;
  camadas?: CamadasDaPlanta;
  /**
   * DESFAZER / REFAZER na linha de botões (16/12/2026: "Na tela de Ambientes faltam botões como desfazer e refazer").
   * O histórico é o do editor (o mesmo do Ctrl+Z); `bloqueio` = por que o editor desliga (outra pessoa no ramo).
   */
  historico?: { onDesfazer: () => void; onRefazer: () => void; podeDesfazer: boolean; podeRefazer: boolean; bloqueio: string | null };
  /**
   * "Nome original do ambiente" (Exibir, preferência da Planta — a mesma do editor): com ela, o "Ambiente 6" vem
   * abaixo do uso no rótulo da planta. Sem ela, a planta escreve só o uso.
   */
  nomeOriginal?: boolean;
  onAlternarNomeOriginal?: () => void;
  /** Os usos da ORGANIZAÇÃO DO ESTUDO (`useUsosDoAmbiente`): botões, seletor, cores e o "Gerenciar usos". */
  usos: UsosDoAmbiente;
  /**
   * O Empreendimento VINCULADO ao estudo (`empreendimentos.blueprint_study_id`) — "Trazer unidades do Empreendimento".
   * `null`/ausente = sem vínculo: o botão fica desligado dizendo por quê. Só o vinculado: gravar a chave da unidade
   * num empreendimento ligado a OUTRO estudo desfaria a ligação dele.
   */
  empreendimento?: EmpreendimentoDaTela | null;
  /**
   * As torres do Empreendimento vinculado (14/12/2026, F0.4): a torre de cada ambiente — da unidade, das vizinhas ou
   * escolhida na coluna Torre ou em Editar em lote › Torre. Ausente/`null` = sem Empreendimento (a tela não fala de torre).
   */
  torres?: TorresDaTelaAmbientes | null;
  /** "Dividir ambiente" (07/12/2026): o separador traçado na planta — o `adicionarLimite` do editor (DIVISA). */
  onAddSeparador?: (a: Point, b: Point) => void;
  /**
   * "Criar ambiente › Retângulo de paredes" (07/12/2026): o retângulo traçado na planta — o `adicionarPoligono` do
   * editor (as 4 paredes). As formas de SEPARADOR não passam por aqui: são `AddBoundary` DIVISA no `onRunBatch`.
   */
  onCriarRetangulo?: (eixos: { a: Point; b: Point }[]) => void;
  /** A espessura de parede do editor — a que o `onCriarRetangulo` aplica; a prévia do retângulo de paredes usa a mesma. */
  espessuraMm?: number;
  /**
   * A trava 90° do EDITOR (F8 / "Trava 90°", ligada por padrão) e o alternar dela (08/12/2026: "a trava de 90 graus nao
   * esta funcionando na tela de ambiente?"). Sem isto a planta da tela desenhava sempre solta — só o Shift travava.
   */
  ortogonal?: boolean;
  onAlternarOrtogonal?: () => void;
  /** Os encaixes do ímã ligados no EDITOR (menu Encaixes) — a mesma escolha vale aqui. Ausente = todos. */
  encaixesAtivos?: ReadonlySet<string>;
  /**
   * "Ajustar separadores" (07/12/2026): o lote de arrastar a ponta de um separador — o do `moverPontaLimite` do editor
   * (leva junto a ponta do vizinho que encosta nela). A tela confere se ele junta cômodos com nome antes de rodar. Sem
   * isto, o modo fica desligado.
   */
  comandosDaPontaDoSeparador?: (boundaryId: string, end: 'a' | 'b', to: Point) => Command[];
  /** O lote de deslocar a LINHA inteira — o `TranslateEntities` do `moverSelecao` do editor, só com separadores. */
  comandosDeDeslocarSeparadores?: (boundaryIds: string[], delta: Point) => Command[];
}

/** Cabem nos 620 px (largura padrão) da coluna da lista sem rolagem lateral; o perímetro mora na gaveta de detalhes. */
const COLUNAS: StandardTableColumn[] = [
  { key: 'nome', label: 'Nome', width: 190 },
  { key: 'uso', label: 'Uso', width: 170 },
  { key: 'unidade', label: 'Unidade', width: 140 },
  { key: 'area', label: 'Área (m²)', width: 90, align: 'right' },
];
/**
 * Com torres (F0.4, 14/12/2026 — *"a tela ambientes ainda nao mostra torre"*): a coluna Torre, à vista sem agrupar. As
 * outras encolhem para caber nos ~640 px. Chave de preferência própria (`:torres`): coluna que aparece depois da 1ª
 * montagem não entra nas visíveis gravadas (`useTableColumns`) — com a chave nova ela nasce visível.
 */
const COLUNAS_COM_TORRE: StandardTableColumn[] = [
  { key: 'nome', label: 'Nome', width: 150 },
  { key: 'uso', label: 'Uso', width: 140 },
  { key: 'unidade', label: 'Unidade', width: 130 },
  // Seletor (17/12/2026): cabe "Torre B (do pavimento)".
  { key: 'torre', label: 'Torre', width: 140 },
  { key: 'area', label: 'Área (m²)', width: 80, align: 'right' },
];
/** Planta e lista com a mesma altura: o que sobra da janela abaixo do cabeçalho da tela. */
const ALTURA_DO_CORPO = { height: 'calc(100vh - 240px)', minHeight: 480 } as const;
const nada = () => {};
/** A tela tem UMA aba: o ribbon é o da planta (15/12/2026), e os comandos dela cabem num painel só. */
// Sem abas (15/12/2026, 2ª volta): a tela tem uma função só, e uma aba solitária ocupava a linha do menu sem ser menu.
const ABAS_DA_TELA: readonly AbaDoRibbon<'ambientes'>[] = [];
/** Botão da barra de opções da ferramenta — mesma roupa dos botões que estavam na fileira "Ambientes:". */
const BOTAO_DA_BARRA =
  'inline-flex h-8 items-center gap-1 rounded-[6px] border border-gray-300 bg-white px-2.5 text-sm font-medium text-gray-700 enabled:hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-50 aria-pressed:border-primary aria-pressed:bg-primary/10 aria-pressed:text-primary';
/** Constante de módulo: um `[]` novo a cada render redesenharia o canvas inteiro a cada render do editor. */
const SEM_SELECAO: string[] = [];
/** Folga em volta do cômodo do duplo clique: ele aparece com os vizinhos, não sozinho na tela. */
const FOLGA_DO_FOCO_MM = 4000;
type Navegacao =
  | { seq: number; acao: 'CENTRALIZAR'; em: { x: number; y: number } }
  | { seq: number; acao: 'ENQUADRAR'; caixa?: { minX: number; minY: number; maxX: number; maxY: number } };
const MOTIVO_SEM_MARCACAO = 'Marque um ou mais ambientes na planta ou na lista';
/** Durante a divisão pelas portas a marcação é a ÁREA COMUM — atribuir uso ou unidade a ela seria engano. */
const MOTIVO_DIVIDINDO = 'Termine ou cancele a divisão pelas portas';
const COR_DA_AREA_COMUM = '#e5e7eb';
/** O rodapé da planta: aqui o clique MARCA o cômodo (no editor, a mesma ferramenta o nomeia). */
const MOTIVO_COPIA_NAS_FERRAMENTAS = 'Este pavimento é cópia do tipo: edite os ambientes no pavimento tipo — os andares copiados vêm de lá';
const DICA_DO_DIVIDIR = 'Clique as duas pontas da linha que divide o cômodo · Esc sai';
const DICA_DO_CRIAR = 'Clique dois cantos opostos do cômodo novo · Esc sai';
/**
 * As formas do "Criar ambiente" (07/12/2026: *"pode manter o que você criou e acrescente"*). PAREDES é o retângulo de
 * paredes do editor (a primeira versão); as outras duas delimitam o cômodo só com SEPARADOR — linha sem material, que
 * não entra no quantitativo: closet, área de serviço, um canto de um espaço aberto.
 */
type FormaDoCriar = 'PAREDES' | 'SEPARADORES' | 'POLIGONO';
const FORMAS_DO_CRIAR: { id: FormaDoCriar; rotulo: string; dica: string }[] = [
  { id: 'PAREDES', rotulo: 'Retângulo de paredes', dica: 'Dois cantos opostos · as 4 paredes com a espessura do editor' },
  { id: 'SEPARADORES', rotulo: 'Retângulo de separadores', dica: 'Dois cantos opostos · 4 separadores, sem parede' },
  { id: 'POLIGONO', rotulo: 'Polígono de separadores', dica: 'Clique canto a canto; fecha no 1º canto ou no duplo clique · um separador por lado, sem parede' },
];

/** `p` sobre o contorno (num canto ou no meio de um lado). Tolerância de 1 mm: os pontos são milímetro inteiro. */
function naBordaDoContorno(contorno: Point[], p: Point): boolean {
  return contorno.some((a, i) => {
    const b = contorno[(i + 1) % contorno.length];
    const comprimento = Math.hypot(b.x - a.x, b.y - a.y);
    if (comprimento === 0) return a.x === p.x && a.y === p.y;
    const distancia = Math.abs((b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x)) / comprimento;
    const t = ((p.x - a.x) * (b.x - a.x) + (p.y - a.y) * (b.y - a.y)) / (comprimento * comprimento);
    return distancia <= 1 && t >= -1e-9 && t <= 1 + 1e-9;
  });
}

/**
 * Um ponto de DENTRO do cômodo que o contorno vai criar — é por ele que a tela acha o cômodo novo e o marca.
 *
 * Não é o centroide: no polígono côncavo (um L) ele cai fora. E fura os cômodos que o contorno já cerca INTEIROS
 * (revisão de 07/12/2026): sem isso, o ponto caía no cômodo sem nome de dentro, e era ele que ficava marcado com o nome
 * aberto — o nome digitado ia para o cômodo errado.
 */
function pontoDoComodoNovo(model: BlueprintModel, levelId: string, contorno: Point[]): Point {
  const cercados = model.spaces.filter(
    (s) =>
      s.levelId === levelId &&
      s.ring.every((p) => pointInPolygon(contorno, p) || naBordaDoContorno(contorno, p)) &&
      pointInPolygon(contorno, interiorPoint(s.ring, s.holes)),
  );
  return interiorPoint(contorno, cercados.map((s) => s.ring));
}
const DICA_DO_AJUSTAR = 'Clique num separador · arraste a ponta para mover, ou a linha para deslocá-la · Delete apaga · Esc sai';
const DICA_DO_RESUMO = 'Cada cor é um grupo do resumo ao lado; cinza é a área comum · roda dá zoom';
/** Revisão de 07/12/2026: as unidades dos andares copiados vêm do tipo — dividir a cópia não vale. */
const MOTIVO_COPIA_DO_TIPO = 'Este pavimento é cópia do tipo: divida no pavimento tipo — as unidades dos andares copiados vêm de lá';
const NOTA_DESENHO_MUDOU = 'O desenho mudou com o resumo aberto: confira a área comum e divida de novo.';
/** A coluna da lista à direita, com o puxador do editor — *"Painel lateral com ajuste de largura"*. 628 = 620 de tabela + 8 do puxador (`pl-2`). */
const PAINEL_DA_LISTA = { chave: 'blueprint:larguraDaListaDeAmbientes', padrao: 628, min: 420, max: 1000, rotulo: 'Largura da lista de ambientes' } as const;
const MOTIVO_SEM_EMPREENDIMENTO = 'Vincule o estudo a um empreendimento (no cadastro do Empreendimento ou em Editar o estudo) para trazer as unidades dele';
/** Item dos menus Uso ▾ e Unidade ▾ do ribbon (15/12/2026: as fileiras de botões viraram menus). */
const ITEM_DO_MENU = 'flex w-full items-center gap-2 rounded-md px-2.5 py-1.5 text-left text-sm text-slate-700 hover:bg-slate-100';
const DICA_DO_VAO = 'Clique num vão livre (passagem sem porta) para excluí-lo · Esc sai';


const OPCOES_DO_FILTRO: { value: FiltroDosAmbientes; label: string }[] = [
  { value: 'TODOS', label: 'Todos' },
  { value: 'SEM_UNIDADE', label: 'Sem unidade' },
  { value: 'SEM_USO', label: 'Sem uso' },
  { value: 'PEQUENOS', label: `Pequenos (< ${AREA_PEQUENA_M2} m²)` },
];

const ROTULO = 'block text-xs font-semibold text-slate-500';
const CAMPO =
  'w-full h-9 px-3 bg-white border border-gray-300 rounded-[6px] text-sm font-normal text-gray-900 placeholder:text-gray-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 enabled:hover:border-gray-400';
/** Select dentro de `<td>` (§7.1): a tipografia do TD, nunca `text-xs`. */
const CAMPO_NA_CELULA =
  'w-full rounded-[6px] border border-gray-300 bg-white px-2 py-1 text-sm font-normal text-gray-900 enabled:hover:border-gray-400 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500';

const NAO_ALTERAR = '__manter__';
const NOVA = '__nova__';
/** Torre em Editar em lote (F0.4): vazio = apaga a escolha — sem torre, ou a do pavimento no de uma torre só (17/12/2026). */
const TORRE_SEM = '';
/** Piso em Editar em lote (17/12/2026): o ambiente vazio (buraco) não tem. */
const COM_PISO = 'com-piso';
const SEM_PISO = 'sem-piso';
const SEM_UNIDADE = 'Área comum / sem unidade';
const A_CLASSIFICAR = ROTULO_A_CLASSIFICAR;

const m2 = (v: number) => v.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
/** O uso da linha no catálogo da organização: a opção, ou excluído (uso criado que a organização apagou). */
const usoDaLinha = (cat: CatalogoDeUsos, l: LinhaDoAmbiente) => cat.resolver(l.uso, l.usoDoCatalogo ?? null);
const mensagem = (e: unknown) => (e instanceof Error ? e.message : String(e));

/** Não deixa o clique/tecla do campo da célula virar o clique da linha (que abre a gaveta). */
function NaCelula({ children }: { children: React.ReactNode }) {
  return (
    <div onClick={(e) => e.stopPropagation()} onKeyDown={(e) => e.stopPropagation()}>
      {children}
    </div>
  );
}

export default function TelaAmbientes({
  model,
  levelId,
  linhas,
  unidades,
  pavimentos,
  onTrocarPavimento,
  onRun,
  onRunBatch,
  foco,
  detalhes,
  erro,
  camadas,
  historico,
  nomeOriginal = false,
  onAlternarNomeOriginal,
  usos,
  empreendimento = null,
  torres = null,
  onAddSeparador,
  onCriarRetangulo,
  espessuraMm = 150,
  ortogonal = false,
  onAlternarOrtogonal,
  encaixesAtivos,
  comandosDaPontaDoSeparador,
  comandosDeDeslocarSeparadores,
}: PropsDaTelaAmbientes) {
  const catalogo = usos.catalogo;
  const confirmar = useConfirm();
  const [gerenciando, setGerenciando] = useState(false);
  /** O rótulo do uso da linha; `null` = a classificar (ou uso excluído). */
  const rotuloDoUso = (l: LinhaDoAmbiente) => usoDaLinha(catalogo, l).opcao?.rotulo ?? null;
  const classificado = (l: LinhaDoAmbiente) => usoDaLinha(catalogo, l).opcao != null;
  const { largura: larguraDaLista, caixaRef: colunaDaListaRef, Puxador } = usePainelRedimensionavel(PAINEL_DA_LISTA);
  const [busca, setBusca] = usePersistedState<string>('blueprint:tela-ambientes:busca', '');
  const [filtro, setFiltro] = usePersistedState<FiltroDosAmbientes>('blueprint:tela-ambientes:filtro', 'TODOS');
  /** Pedido de 07/12/2026: recolher a planta para a esquerda e a lista ocupar a tela. Guardado entre aberturas. */
  const [plantaRecolhida, setPlantaRecolhida] = usePersistedState<boolean>('blueprint:tela-ambientes:plantaRecolhida', false);
  // Pedido de 15/12/2026: "o mesmo botão de recolher planta, também para recolher lista de ambientes". Nunca as duas.
  const [listaRecolhidaSalva, setListaRecolhida] = usePersistedState<boolean>('blueprint:tela-ambientes:listaRecolhida', false);
  const listaRecolhida = listaRecolhidaSalva && !plantaRecolhida;
  const [ribbonRecolhido, setRibbonRecolhido] = usePersistedState<boolean>('blueprint:tela-ambientes:ribbonRecolhido', false);
  const [selecionados, setSelecionados] = useState<Set<string>>(new Set());
  const [renomeando, setRenomeando] = useState<string | null>(null);
  const [detalheId, setDetalheId] = useState<string | null>(null);
  const [loteAberto, setLoteAberto] = useState(false);
  const [trazendo, setTrazendo] = useState(false);
  const [erroLocal, setErroLocal] = useState<string | null>(null);
  const [rolarPara, setRolarPara] = useState<string | null>(null);
  const [sobOMouse, setSobOMouse] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  /** Dividir pelas portas (07/12/2026): marcar a área comum, depois o resumo dos grupos. */
  const [divisao, setDivisao] = useState<
    | null
    | { etapa: 'COMUM'; sugeridos: number; nota?: string }
    /** `modelo`: o desenho de onde saíram os grupos. */
    | { etapa: 'RESUMO'; sugeridos: number; comuns: Set<string>; grupos: GrupoPelasPortas[]; modelo: BlueprintModel }
  >(null);
  // Outro pavimento: a área comum marcada e os grupos eram do anterior.
  useEffect(() => setDivisao(null), [levelId]);
  // O desenho mudou com o resumo aberto (Ctrl+Z, outra aba): os grupos eram do antigo — volta à etapa 1.
  useEffect(() => {
    if (divisao?.etapa === 'RESUMO' && divisao.modelo !== model) setDivisao({ etapa: 'COMUM', sugeridos: divisao.sugeridos, nota: NOTA_DESENHO_MUDOU });
  }, [model, divisao]);
  // Abre ENQUADRADA no pavimento: a vista inicial do canvas (escala fixa, origem no canto) mostraria só um pedaço.
  const [navegacao, setNavegacao] = useState<Navegacao>({ seq: 1, acao: 'ENQUADRAR' });
  const enquadrar = (caixa?: { minX: number; minY: number; maxX: number; maxY: number }) => setNavegacao((n) => ({ seq: n.seq + 1, acao: 'ENQUADRAR', caixa }));
  /** O cômodo do duplo clique, com os vizinhos em volta. */
  const enquadrarComVizinhos = (id: string) => {
    const s = model.spaces.find((x) => x.id === id);
    if (!s) return;
    const xs = s.ring.map((p) => p.x);
    const ys = s.ring.map((p) => p.y);
    enquadrar({ minX: Math.min(...xs) - FOLGA_DO_FOCO_MM, minY: Math.min(...ys) - FOLGA_DO_FOCO_MM, maxX: Math.max(...xs) + FOLGA_DO_FOCO_MM, maxY: Math.max(...ys) + FOLGA_DO_FOCO_MM });
  };

  /** Leva o cômodo ao meio da planta, sem mudar o zoom. Só quando a marcação vem da LISTA. */
  const centralizar = (id: string) => {
    const s = model.spaces.find((x) => x.id === id);
    if (!s) return;
    const em = interiorPoint(s.ring, s.holes);
    setNavegacao((n) => ({ seq: n.seq + 1, acao: 'CENTRALIZAR', em }));
  };

  const rotuloDaUnidadeId = useMemo(() => new Map(unidades.map((u) => [u.id, u.rotulo])), [unidades]);
  /** F0.4: a torre de cada ambiente; null = estudo sem Empreendimento de 2+ torres. */
  const torresNaTela = useTorresNaTelaAmbientes(model, levelId, empreendimento?.torres ?? null, torres);
  /** Quantos ambientes do pavimento ficaram sem torre (o resumo acima da tabela). */
  const contagemDasTorres = useMemo(() => {
    let semTorre = 0;
    if (torresNaTela) for (const l of linhas) if (torresNaTela.torreDe(l.id).partes.length === 0) semTorre++;
    return { semTorre };
  }, [torresNaTela, linhas]);
  /** A linha da unidade no agrupamento: com a torre dela, quando há torres ("Un. 101 · Tipo 3 · Torre A"). */
  const rotuloDoGrupoDaUnidade = (unidadeId: string) => comTorre(unidadeId, rotuloDaUnidadeId.get(unidadeId) ?? unidadeId);
  /** O rótulo da unidade com a torre dela (botões, seletores, grupo), quando há torres. */
  const comTorre = (unidadeId: string, rotulo: string) => (torresNaTela ? `${rotulo} · ${torresNaTela.torreDaUnidade(unidadeId) ?? 'sem torre'}` : rotulo);
  /**
   * ESCOLHER A TORRE de ambientes sem unidade (coluna Torre e Editar em lote — 17/12/2026: *"na coluna Torre continuo
   * sem poder alterar"*). A escolha mora no Empreendimento, pela ETIQUETA do ambiente; o ambiente sem nome ganha antes
   * o nome que a tela já mostra ("Ambiente 24", como o Uso faz), e a torre é gravada quando a etiqueta nova chega no
   * modelo. `antes` = comandos do mesmo lote (unidade, uso) que vão no mesmo Ctrl+Z.
   */
  const [torreAGravar, setTorreAGravar] = useState<{ etiquetas: string[]; criadas: string[]; torreId: string | null } | null>(null);
  const gravarTorre = (etiquetas: readonly string[], torreId: string | null) => {
    if (!torres?.torres) return;
    const mudancas = escolherTorreDosAmbientes(torres.torres, etiquetas, torreId);
    if (mudancas.size > 0) void torres.onEscolher(mudancas).catch((e) => setErroLocal(`A torre dos ambientes não foi gravada: ${mensagem(e)}`));
  };
  const escolherTorre = (ambientes: readonly LinhaDoAmbiente[], torreId: string | null, antes: Command[] = []): boolean => {
    if (!torresNaTela) return false;
    const etiquetas = ambientes.map((l) => torresNaTela.etiquetaDe(l.id)).filter((uid): uid is string => !!uid);
    // Sem etiqueta não há escolha guardada: "sem torre"/"do pavimento" nele já é o que vale.
    const semNome = torreId ? ambientes.filter((l) => !torresNaTela.etiquetaDe(l.id)) : [];
    const cmds = [...antes, ...semNome.map((l): Command => ({ type: 'NameSpace', spaceId: l.id, name: l.rotulo }))];
    let criadas: string[] = [];
    if (cmds.length > 0) {
      try {
        criadas = onRunBatch(cmds);
      } catch (e) {
        setErroLocal(mensagem(e));
        return false;
      }
    }
    if (semNome.length > 0 && criadas.length > 0) setTorreAGravar({ etiquetas, criadas, torreId });
    else gravarTorre(etiquetas, torreId);
    return true;
  };
  useEffect(() => {
    if (!torreAGravar) return;
    const novas = model.labels.filter((x) => torreAGravar.criadas.includes(x.id)).map((x) => x.uid);
    if (novas.length === 0) return;
    setTorreAGravar(null);
    gravarTorre([...torreAGravar.etiquetas, ...novas], torreAGravar.torreId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [model.labels, torreAGravar]);

  /**
   * A célula da coluna Torre: ambiente sem unidade = seletor, como Uso e Unidade (o rótulo sem escolha é "Sem torre",
   * ou "Torre B (do pavimento)" no pavimento de uma torre só — a torre na frente, que a coluna é estreita); de unidade (ou leitor) = o nome, com o porquê no título.
   */
  const celulaDaTorre = (l: LinhaDoAmbiente) => {
    if (!torresNaTela) return null;
    const t = torresNaTela.torreDe(l.id);
    const texto = torresNaTela.textoDe(l.id);
    const motivo = torresNaTela.motivoSemEscolher([l]);
    if (!motivo) {
      return (
        <NaCelula>
          <select
            data-testid={`torre-${l.id}`}
            value={t.motivo === 'ESCOLHA' ? (t.partes[0]?.torreId ?? TORRE_SEM) : TORRE_SEM}
            onChange={(e) => escolherTorre([l], e.target.value || null)}
            aria-label={`Torre do ambiente ${l.rotulo}`}
            title={texto}
            className={CAMPO_NA_CELULA}
          >
            <option value={TORRE_SEM}>{torresNaTela.rotuloSemEscolha}</option>
            {torresNaTela.opcoes.map((o) => (
              <option key={o.id} value={o.id}>
                {o.nome}
              </option>
            ))}
          </select>
        </NaCelula>
      );
    }
    const curto = t.partes.length === 0 ? 'Sem torre' : (torresNaTela.lista.find((x) => x.id === t.partes[0].torreId)?.nome ?? texto);
    const cor = t.partes.length === 0 ? 'text-amber-800' : 'text-gray-700';
    return (
      <span data-testid={`torre-${l.id}`} title={`${texto}. ${motivo}`} className={`text-sm font-normal ${cor}`}>
        {curto}
      </span>
    );
  };

  // DUPLO CLIQUE NO CÔMODO: a tela abre com ele marcado. Busca e filtro guardados podiam escondê-lo.
  useEffect(() => {
    if (!foco || foco.ids.length === 0) return;
    setSelecionados(new Set(foco.ids));
    setBusca('');
    setFiltro('TODOS');
    setRolarPara(foco.ids[0]);
    enquadrarComVizinhos(foco.ids[0]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [foco?.seq]);
  useEffect(() => {
    if (!rolarPara) return;
    const alvo = [...document.querySelectorAll<HTMLElement>('[data-ambiente]')].find((el) => el.dataset.ambiente === rolarPara);
    alvo?.scrollIntoView?.({ block: 'center' });
    setRolarPara(null);
  }, [rolarPara]);

  // A tabela recebe as linhas JÁ na ordem em que o "próximo a classificar" anda (sem coluna de ordenação, o
  // StandardTable mantém a ordem recebida e os grupos pela 1ª aparição) — o próximo é o de baixo na tela.
  // eslint-disable-next-line react-hooks/exhaustive-deps -- `classificado` muda só com o catálogo
  const linhasDaTabela = useMemo(() => ordemParaClassificar(filtrarAmbientes(linhas, filtro, classificado), rotuloDaUnidadeId), [linhas, filtro, rotuloDaUnidadeId, catalogo]);
  const textoDeBusca = (l: LinhaDoAmbiente) => `${l.rotulo} ${rotuloDoUso(l) ?? ''} ${l.unidadeId ? (rotuloDaUnidadeId.get(l.unidadeId) ?? '') : ''} ${torresNaTela?.textoDe(l.id) ?? ''}`;
  /** O que está à vista: filtro e busca valem — a busca com a MESMA regra do StandardTable (minúsculas, contém). */
  const ordem = useMemo(() => {
    const termo = busca.trim().toLowerCase();
    return termo ? linhasDaTabela.filter((l) => textoDeBusca(l).toLowerCase().includes(termo)) : linhasDaTabela;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [linhasDaTabela, busca, rotuloDaUnidadeId, catalogo, torresNaTela]);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const classificados = useMemo(() => linhas.filter(classificado).length, [linhas, catalogo]);
  const pequenos = useMemo(() => linhas.filter((l) => l.areaM2 < AREA_PEQUENA_M2).length, [linhas]);
  // VAZIO — SEM PISO (17/12/2026): a área do buraco fica à parte da útil (decisão do usuário).
  const areaTotal = useMemo(() => linhas.reduce((s, l) => s + (l.semPiso ? 0 : l.areaM2), 0), [linhas]);
  const areaVazios = useMemo(() => linhas.reduce((s, l) => s + (l.semPiso ? l.areaM2 : 0), 0), [linhas]);
  // ÁREA TOTAL (07/12/2026, "crie mais um somatório chamado área total levando em conta as áreas das paredes e soleiras"): o
  // contorno do pavimento pela face EXTERNA das paredes — a mesma área construída do painel lateral (`areaConstruidaMm2`).
  // A da linha de cada unidade é a privativa dela neste pavimento; a da área comum, o resto (as duas fecham a total).
  const comParedes = useMemo(() => areasComParedesDoPavimento(model, levelId), [model, levelId]);
  const areaComParedes = comParedes.construidaMm2 / 1e6;
  const areaMarcada = useMemo(() => linhas.filter((l) => selecionados.has(l.id)).reduce((s, l) => s + l.areaM2, 0), [linhas, selecionados]);
  const cores = useMemo(() => {
    const base = coresDaTela(linhas, selecionados, sobOMouse, (l) => usoDaLinha(catalogo, l).opcao?.cor ?? null);
    if (divisao?.etapa !== 'RESUMO') return base;
    // No resumo, a planta é a legenda: uma cor por grupo, a área comum em cinza.
    const porGrupo = new Map(base);
    for (const id of divisao.comuns) porGrupo.set(id, COR_DA_AREA_COMUM);
    divisao.grupos.forEach((g, i) => g.spaceIds.forEach((id) => porGrupo.set(id, PALETA_CICLICA[i % PALETA_CICLICA.length])));
    return porGrupo;
  }, [linhas, selecionados, sobOMouse, catalogo, divisao]);
  const rotulosNaPlanta = useMemo(() => {
    // No resumo, a 1ª linha de cada cômodo é o grupo — a mesma letra da tabela.
    const doResumo = new Map<string, string>();
    if (divisao?.etapa === 'RESUMO') {
      for (const id of divisao.comuns) doResumo.set(id, 'Área comum');
      divisao.grupos.forEach((g, i) => g.spaceIds.forEach((id) => doResumo.set(id, `Grupo ${letraDoGrupo(i)}`)));
    }
    return linhas.map((l) => {
      const { opcao, excluido } = usoDaLinha(catalogo, l);
      const base = primeirasLinhasDoRotulo({ rotulo: l.rotulo, rotuloDoUso: opcao?.rotulo ?? null }, { nomeOriginal, semUso: excluido ? ROTULO_USO_EXCLUIDO : A_CLASSIFICAR.toLowerCase() });
      const grupo = doResumo.get(l.id);
      return { spaceId: l.id, linhas: grupo ? [grupo, ...base] : base };
    });
  }, [linhas, nomeOriginal, catalogo, divisao]);
  /** Quantos ambientes DESTE estudo (todos os pavimentos) usam cada opção — pela etiqueta. */
  const contagemDosUsos = useMemo(() => {
    const n = new Map<string, number>();
    for (const lbl of model.labels) {
      if (!lbl.uso) continue;
      const chave = lbl.usoDoCatalogo ?? lbl.uso;
      n.set(chave, (n.get(chave) ?? 0) + 1);
    }
    return n;
  }, [model.labels]);
  const detalhe = detalheId ? (linhas.find((l) => l.id === detalheId) ?? null) : null;

  /** Toda edição passa por aqui: o erro do kernel aparece acima da tabela, e devolve se aplicou. */
  const aplicar = (fazer: () => void): boolean => {
    try {
      fazer();
      setErroLocal(null);
      return true;
    } catch (e) {
      setErroLocal(mensagem(e));
      return false;
    }
  };

  const alternar = (id: string) =>
    setSelecionados((atual) => {
      const novo = new Set(atual);
      if (novo.has(id)) novo.delete(id);
      else novo.add(id);
      return novo;
    });

  const seletorDeUso = (l: LinhaDoAmbiente) => (
    <NaCelula>
      <SeletorDeUso
        rotulo={l.rotulo}
        uso={l.uso}
        usoDoCatalogo={l.usoDoCatalogo ?? null}
        tipoDeAmbiente={l.tipoDeAmbiente}
        catalogo={catalogo}
        onEscolher={(o) => aplicar(() => onRunBatch(comandosDeUso(linhas, new Set([l.id]), o)))}
        className={CAMPO_NA_CELULA}
      />
    </NaCelula>
  );

  const seletorDeUnidade = (l: LinhaDoAmbiente) => (
    <NaCelula>
      <select
        value={l.unidadeId ?? ''}
        onChange={(e) => aplicar(() => onRunBatch(comandosDeUnidade(linhas, new Set([l.id]), e.target.value || null)))}
        aria-label={`Unidade do ambiente ${l.rotulo}`}
        className={CAMPO_NA_CELULA}
      >
        <option value="">{SEM_UNIDADE}</option>
        {unidades.map((u) => (
          <option key={u.id} value={u.id}>
            {comTorre(u.id, u.rotulo)}
          </option>
        ))}
      </select>
    </NaCelula>
  );

  const celulaDoNome = (l: LinhaDoAmbiente) =>
    renomeando === l.id ? (
      <NaCelula>
        <CampoDoNome
          linha={l}
          onGravar={(nome) => {
            setRenomeando(null);
            // Vazio = cancelar: no kernel, nome vazio APAGA a etiqueta — e o uso, a unidade e os acabamentos moram nela.
            if (nome.trim() && nome !== l.nome) aplicar(() => onRun({ type: 'NameSpace', spaceId: l.id, name: nome }));
          }}
          onCancelar={() => setRenomeando(null)}
        />
      </NaCelula>
    ) : (
      <div className="flex items-center gap-1.5" data-ambiente={l.id}>
        <span className="truncate text-sm font-normal text-gray-700" title={l.rotulo}>
          {l.rotulo}
        </span>
        {l.semPiso && (
          <span data-testid={`vazio-${l.id}`} title="Vazio (sem piso): a área fica à parte da útil" className="shrink-0 rounded-[4px] bg-gray-100 px-1.5 text-xs font-medium text-gray-700">
            vazio
          </span>
        )}
        <NaCelula>
          <button
            type="button"
            onClick={() => setRenomeando(l.id)}
            title="Renomear ambiente"
            aria-label={`Renomear ${l.rotulo}`}
            className="shrink-0 rounded-[6px] p-1 pointer-coarse:p-2 text-gray-400 hover:bg-gray-100 hover:text-gray-700"
          >
            <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </NaCelula>
      </div>
    );

  /** Marcação pela caixa da lista: um cômodo novo marcado vai para o meio da planta ("todos" não move a vista). */
  const marcarPelaLista = (novo: Set<string>) => {
    const acrescidos = [...novo].filter((id) => !selecionados.has(id));
    setSelecionados(novo);
    if (acrescidos.length === 1) centralizar(acrescidos[0]);
  };

  /** A linha sob o mouse acende o cômodo na planta. Delegado: a tabela não tem evento por linha. */
  const aoPassarNaLista = (e: React.MouseEvent) => {
    const linha = (e.target as HTMLElement).closest('tr');
    const id = linha?.querySelector<HTMLElement>('[data-ambiente]')?.dataset.ambiente ?? null;
    if (id !== sobOMouse) setSobOMouse(id);
  };

  /**
   * O botão de uso: classifica os marcados num lote e já marca (e centraliza) o próximo sem uso — classificar
   * 110 cômodos vira clicar no uso, olhar o próximo aceso, clicar no uso. Recusa: a marcação fica.
   */
  const classificar = (escolha: OpcaoDeUso | null) => {
    const marcados = selecionados;
    setAviso(null);
    if (!aplicar(() => onRunBatch(comandosDeUso(linhas, marcados, escolha)))) return;
    if (escolha === null) return;
    const ultimo = [...ordem].reverse().find((l) => marcados.has(l.id))?.id ?? null;
    const prox = proximoAClassificar(ordem, ultimo, marcados, classificado);
    if (prox) {
      setSelecionados(new Set([prox]));
      setRolarPara(prox);
      centralizar(prox);
    } else {
      setSelecionados(new Set());
      const fora = linhas.filter((l) => !classificado(l) && !marcados.has(l.id)).length;
      setAviso(
        fora === 0
          ? 'Todos os ambientes deste pavimento estão classificados.'
          : `Todos os ambientes à vista estão classificados — ${fora === 1 ? 'falta 1' : `faltam ${fora}`} fora da busca e do filtro.`,
      );
    }
  };

  /**
   * Excluir um uso CRIADO (decisão do usuário: os ambientes voltam a "a classificar"): confirma dizendo quantos
   * deste estudo o usam, devolve-os num lote só (um Ctrl+Z) e só então apaga da organização. Lote recusado =
   * nada apagado. Noutros estudos a etiqueta fica com o id órfão e o seletor pede para escolher de novo.
   */
  const excluirUso = async (o: OpcaoDeUso) => {
    if (!o.linhaId) return;
    const { comandos, ambientes: n } = comandosParaExcluirUso(model, o.linhaId);
    const ok = await confirmar({
      title: `Excluir o uso "${o.rotulo}"`,
      message:
        (n > 0 ? `${n === 1 ? '1 ambiente deste ramo volta' : `${n} ambientes deste ramo voltam`} a "a classificar". ` : '') +
        'O uso some de todos os estudos da organização; nos outros ramos e estudos, o ambiente que o usa mostra "uso excluído" e pede para escolher outro.',
      confirmLabel: 'Excluir',
      variant: 'danger',
    });
    if (!ok) return;
    if (comandos.length > 0 && !aplicar(() => onRunBatch(comandos))) return;
    try {
      await usos.excluir(o.linhaId);
      setErroLocal(null);
    } catch (e) {
      setErroLocal(`Os ambientes voltaram a "a classificar", mas o uso não foi excluído da organização: ${mensagem(e)}`);
    }
  };

  /**
   * As unidades da fileira (revisão de 06/12/2026): um estudo vindo do Empreendimento tem centenas — a fileira mostra as
   * que têm cômodo NESTE pavimento e as sem cômodo nenhum (as recém-trazidas); a que só tem cômodos noutro pavimento
   * fica no seletor da linha. Unidade que o modelo não conhece (ainda) aparece.
   */
  const unidadesDaFileira = useMemo(() => {
    const daqui = new Set(linhas.map((l) => l.unidadeId).filter(Boolean));
    const doModelo = new Map((model.unidades ?? []).map((u) => [u.id, u]));
    const declaradas = new Set((model.ambientesDeclarados ?? []).map((a) => a.unidadeUid));
    return unidades.filter((u) => {
      const k = doModelo.get(u.id);
      return daqui.has(u.id) || !k || (k.etiquetaUids.length === 0 && !declaradas.has(k.uid));
    });
  }, [unidades, linhas, model]);
  const motivoDoTrazer = !empreendimento ? MOTIVO_SEM_EMPREENDIMENTO : (empreendimento.bloqueio ?? null);
  /** Por que os botões de uso e de unidade (que agem nos marcados) estão desligados; `null` = ligados. */
  const motivoDaFileira = divisao ? MOTIVO_DIVIDINDO : selecionados.size === 0 ? MOTIVO_SEM_MARCACAO : null;

  // ── Ferramentas de ambiente (07/12/2026): Dividir · Unir · Criar · Excluir ─────────────────────────────────
  const [ferramenta, setFerramenta] = useState<'DIVIDIR' | 'CRIAR' | 'AJUSTAR' | 'VAO' | null>(null);
  /** Os separadores selecionados no modo Ajustar — só `DIVISA` deste pavimento entra (a planta seleciona qualquer coisa). */
  const [separadores, setSeparadores] = useState<string[]>([]);
  /** O retângulo recém-traçado: o ambiente novo é o que contém este ponto no PRÓXIMO desenho. */
  const [criando, setCriando] = useState<{ em: Point; modeloAntes: BlueprintModel } | null>(null);
  const [formaEscolhida, setFormaDoCriar] = usePersistedState<FormaDoCriar>('blueprint:tela-ambientes:formaDoCriar', 'PAREDES');
  /** Sem o retângulo de paredes do editor, a forma lembrada PAREDES cai no retângulo de separadores. */
  const formaDoCriar: FormaDoCriar = formaEscolhida === 'PAREDES' && !onCriarRetangulo ? 'SEPARADORES' : formaEscolhida;
  // O Esc é de quem está por cima (07/12/2026): com gaveta, lote, diálogo ou janela abertos, ou digitando num campo
  // (renomear), ele fecha só aquilo — e a ferramenta continua. Sem nada por cima, sai da ferramenta.
  // Na CAPTURA e lendo por ref (revisão): o estado é o de ANTES do Esc. Na bolha, o navegador já tinha renderizado o
  // fechamento (e recolocado o listener) quando o evento chegava ao window. `detalhe`, não `detalheId`: o id do
  // ambiente que sumiu (Ctrl+Z) fica preso com a gaveta já fechada.
  const algoPorCima = detalhe != null || loteAberto || gerenciando || trazendo;
  const algoPorCimaRef = useRef(algoPorCima);
  algoPorCimaRef.current = algoPorCima;
  useEffect(() => {
    if (!ferramenta) return;
    const aoTeclar = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented || algoPorCimaRef.current) return;
      const alvo = e.target instanceof HTMLElement ? e.target : null;
      // Diálogo FECHADO (a gaveta saindo fica montada, `inert`) não conta.
      const dialogo = alvo?.closest('[role="dialog"],[role="alertdialog"]');
      if (dialogo && !dialogo.closest('[inert],[aria-hidden="true"]')) return;
      if (alvo && (alvo.matches('input, textarea, select') || alvo.isContentEditable)) return;
      setFerramenta(null);
      setCriando(null);
      setSeparadores([]);
    };
    window.addEventListener('keydown', aoTeclar, true);
    return () => window.removeEventListener('keydown', aoTeclar, true);
  }, [ferramenta]);
  // O retângulo traçado num pavimento não "nasce" em outro; o separador selecionado também não passa de um a outro.
  useEffect(() => {
    setCriando(null);
    setSeparadores([]);
  }, [levelId]);
  useEffect(() => {
    if (!criando || model === criando.modeloAntes) return;
    const novo = model.spaces.find((x) => x.levelId === levelId && dentroDoAmbiente(x, criando.em));
    setCriando(null);
    setFerramenta(null);
    if (!novo) return;
    setSelecionados(new Set([novo.id]));
    setRenomeando(novo.id);
    // Busca ou filtro ativos escondiam o cômodo novo — e o campo do nome junto (07/12/2026). Mesma regra do duplo clique.
    if (!ordem.some((l) => l.id === novo.id)) {
      setBusca('');
      setFiltro('TODOS');
    }
    setRolarPara(novo.id);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `ordem` é lida no momento em que o cômodo nasce
  }, [model, criando, levelId]);
  // Pavimento cópia do tipo: a geometria e as etiquetas vêm do tipo (o kernel recusa — o separador também, desde o kernel 0.113.0).
  const copiaDoTipo = !!model.levels.find((l) => l.id === levelId)?.tipoDeId;
  const motivoDaEdicao = divisao ? MOTIVO_DIVIDINDO : copiaDoTipo ? MOTIVO_COPIA_NAS_FERRAMENTAS : null;
  const motivoDoTraco = (pronto: boolean) => motivoDaEdicao ?? (!levelId ? 'Escolha o pavimento' : !pronto ? 'Indisponível nesta tela' : null);
  const motivoDoDividir = motivoDoTraco(!!onAddSeparador);
  // As formas de separador só precisam do `onRunBatch`; a de paredes, sem o editor, fica desligada no seletor.
  const motivoDoCriar = motivoDoTraco(true);
  const separadoresDoPavimento = useMemo(
    () => new Set(model.boundaries.filter((b) => b.levelId === levelId && b.kind === 'DIVISA').map((b) => b.id)),
    [model.boundaries, levelId],
  );
  const motivoDoAjustar =
    motivoDoTraco(!!comandosDaPontaDoSeparador) ??
    (separadoresDoPavimento.size === 0 ? 'Não há separador neste pavimento — trace um com Dividir ambiente' : null);
  const vaosDoPavimento = useMemo(() => {
    const paredes = new Set(model.walls.filter((w) => w.levelId === levelId).map((w) => w.id));
    return new Set(model.openings.filter((o) => o.kind === 'passage' && paredes.has(o.wallId)).map((o) => o.id));
  }, [model.walls, model.openings, levelId]);
  const motivoDoExcluirVao = motivoDoTraco(true) ?? (vaosDoPavimento.size === 0 ? 'Não há vão livre neste pavimento' : null);
  const uniao = useMemo(() => (selecionados.size < 2 ? null : planoDeUniao(model, [...selecionados])), [model, selecionados]);
  const motivoDoUnir = motivoDaEdicao ? motivoDaEdicao : !uniao ? 'Marque dois ou mais ambientes vizinhos para unir' : 'motivo' in uniao ? uniao.motivo : null;
  const exclusao = useMemo(() => planoDeExclusao(model, [...selecionados]), [model, selecionados]);
  const motivoDoExcluir =
    motivoDaEdicao ??
    (selecionados.size === 0
      ? MOTIVO_SEM_MARCACAO
      : exclusao.isolados.length === 0 && exclusao.comandos(false).length === 0
        ? 'Os marcados não têm nome, uso nem unidade para tirar'
        : null);
  // A ferramenta que deixa de valer (pavimento cópia do tipo, o último separador apagado) desliga — senão o botão ficava
  // aceso e desligado, e a planta seguia editando onde não pode (revisão de 07/12/2026).
  const motivoDaFerramenta =
    ferramenta === 'DIVIDIR' ? motivoDoDividir : ferramenta === 'CRIAR' ? motivoDoCriar : ferramenta === 'AJUSTAR' ? motivoDoAjustar : ferramenta === 'VAO' ? motivoDoExcluirVao : null;
  useEffect(() => {
    if (!motivoDaFerramenta) return;
    setFerramenta(null);
    setCriando(null);
    setSeparadores([]);
  }, [motivoDaFerramenta]);
  const usarFerramenta = (f: 'DIVIDIR' | 'CRIAR' | 'AJUSTAR' | 'VAO') => {
    setFerramenta((atual) => (atual === f ? null : f));
    setSeparadores([]);
    setPlantaRecolhida(false);
    // Prints do Garden (15/12/2026): com a Circulação marcada e o vão selecionado, o "Excluir" vermelho do ribbon tirou o
    // uso da Circulação e o vão ficou. Na ferramenta do vão, nenhum ambiente marcado para o Excluir de ambiente agir.
    if (f === 'VAO') setSelecionados(new Set());
  };
  /**
   * Excluir vão: o CLIQUE no vão o apaga (15/12/2026: o botão "Excluir vão (N)" na barra passava despercebido). Só o vão
   * sai — 17/12/2026: *"Ao remover vão o app deve se limitar a apenas ao vão. Nada de criar ou remover paredes
   * existentes."* A parede que corre por baixo dele fica inteira; tirar parede é a ferramenta de parede. Um Ctrl+Z.
   */
  function excluirVaos(ids: string[]) {
    if (ids.length === 0) return;
    aplicar(() => onRunBatch(ids.map((openingId): Command => ({ type: 'DeleteOpening', openingId }))));
  }
  const rotuloDe = (id: string) => linhas.find((l) => l.id === id)?.rotulo ?? 'ambiente';

  /** Decisão do usuário: com PAREDE entre os cômodos, pergunta e tira só o trecho comum. Um lote = um Ctrl+Z. */
  const unir = async () => {
    if (!uniao || 'motivo' in uniao) return;
    if (uniao.paredes.length > 0) {
      const total = uniao.paredes.reduce((t, p) => t + p.comprimentoMm, 0);
      const n = uniao.aberturas.length;
      const ok = await confirmar({
        title: `Unir ${selecionados.size} ambientes`,
        message:
          `Remover ${m2(total / 1000)} m de parede entre ${[...selecionados].map(rotuloDe).join(', ')}? ` +
          (n === 0 ? '' : n === 1 ? 'A abertura que está nela sai junto. ' : `As ${n} aberturas que estão nela saem junto. `) +
          `Fica o nome${uniao.nomeMantido ? ` "${uniao.nomeMantido}"` : ''}, o uso e a unidade do maior.`,
        confirmLabel: 'Unir',
        variant: 'danger',
      });
      if (!ok) return;
    }
    if (aplicar(() => onRunBatch(uniao.comandos))) setSelecionados(new Set());
  };

  /** Tira nome, uso e unidade (volta a "a classificar"); o cômodo isolado pode levar as paredes. */
  /** VAZIO — SEM PISO (17/12/2026): todos os marcados já vazios → o botão tira a marca; senão, marca. */
  const marcadas = linhas.filter((l) => selecionados.has(l.id));
  const todosVazios = marcadas.length > 0 && marcadas.every((l) => l.semPiso);
  const motivoDoVazio = motivoDaEdicao ?? (selecionados.size === 0 ? MOTIVO_SEM_MARCACAO : null);
  const alternarVazio = () => {
    const cmds = comandosDoPiso(linhas, selecionados, !todosVazios);
    if (cmds.length > 0) aplicar(() => onRunBatch(cmds));
  };

  const excluirAmbientes = async () => {
    const ids = [...selecionados];
    const plano = exclusao;
    const ok = await confirmar({
      title: ids.length === 1 ? `Excluir o ambiente ${rotuloDe(ids[0])}` : `Excluir ${ids.length} ambientes`,
      message: 'O nome, o uso e a unidade saem e o cômodo volta a "a classificar" — as paredes ficam.',
      confirmLabel: 'Excluir',
      variant: 'danger',
    });
    if (!ok) return;
    const k = plano.isolados.length;
    const comParedes =
      k > 0 &&
      (await confirmar({
        title: k === 1 ? 'Apagar também as paredes?' : `Apagar também as paredes dos ${k} cômodos isolados?`,
        message:
          `${k === 1 ? `${rotuloDe(plano.isolados[0])} não encosta` : 'Estes cômodos não encostam'} em nenhum outro ambiente: apagar as paredes do contorno tira o cômodo do desenho.` +
          (plano.aberturas.length === 0 ? '' : plano.aberturas.length === 1 ? ' A abertura que está nelas sai junto.' : ` As ${plano.aberturas.length} aberturas que estão nelas saem junto.`),
        confirmLabel: 'Apagar as paredes também',
        cancelLabel: 'Só o nome, o uso e a unidade',
        variant: 'danger',
      }));
    const comandos = plano.comandos(comParedes);
    if (comandos.length === 0 || aplicar(() => onRunBatch(comandos))) setSelecionados(new Set());
  };

  /**
   * Um separador por vez (revisão de 07/12/2026): o traço muda os ids dos cômodos, e a marcação antiga apontaria outro.
   *
   * As pontas ficam na FACE das paredes (F2-4, 17/12/2026): desde o kernel 0.131.0 o ambiente é o vazio entre os
   * corpos e o separador de face a face já divide — `trechosDoSeparador` só apara o que entrou na parede e prolonga a
   * ponta que parou até 50 mm antes da face. (De 08/12 até a F2-4 elas iam ao EIXO: o arranjo via a parede pelo eixo.)
   * O traço que mesmo assim não divide (ponta solta no meio do cômodo) não é gravado: a tela diz por quê e a
   * ferramenta continua, em vez de deixar uma linha tracejada que não faz nada.
   */
  const separar = (a: Point, b: Point) => {
    if (!levelId) return;
    const noMm = (p: Point): Point => ({ x: roundToMm(p.x), y: roundToMm(p.y) });
    const paredes = paredesDaArea(model).filter((w) => w.levelId === levelId);
    const trechos = trechosDoSeparador(paredes, noMm(a), noMm(b)).map((t) => ({ a: noMm(t.a), b: noMm(t.b) }));
    const lote: Command[] = trechos.map((t) => ({ type: 'AddBoundary', levelId, a: t.a, b: t.b, kind: 'DIVISA' }));
    const contar = (m: BlueprintModel) => m.spaces.filter((s) => s.levelId === levelId).length;
    let divide = false;
    try {
      divide = contar(applyBatch(model, lote).model) > contar(model);
    } catch (e) {
      setErroLocal(mensagem(e));
      return;
    }
    if (!divide) {
      setErroLocal('O traço não divide o cômodo: as duas pontas têm de encostar numa parede ou num separador. Trace de novo, de um lado ao outro do cômodo.');
      return;
    }
    if (trechos.length === 1 && onAddSeparador) {
      onAddSeparador(trechos[0].a, trechos[0].b);
      setErroLocal(null);
    } else if (!aplicar(() => onRunBatch(lote))) {
      return;
    }
    setFerramenta(null);
    setSelecionados(new Set());
  };

  // ── Ajustar separadores (07/12/2026): mover a ponta, deslocar a linha, apagar. Os lotes são os do editor; a tela só
  // confere se o gesto JUNTA cômodos com nome (pergunta; fica o do maior, regra do Unir) e roda. O desenho muda os ids
  // dos cômodos, então a marcação da lista sai (como no Dividir).
  const rodarAjuste = async (gesto: Command[], titulo: string, verbo: string): Promise<boolean> => {
    const plano = planoComNomesJuntados(model, gesto);
    if (plano.comandos.length === 0) return false;
    if (plano.juntados.length > 0) {
      const ok = await confirmar({
        title: titulo,
        message:
          plano.juntados
            .map((j) => `${j.nomes.slice(0, -1).join(', ')} e ${j.nomes[j.nomes.length - 1]} viram um ambiente só; fica "${j.mantido}", com o uso e a unidade dele.`)
            .join(' ') + ' Os outros nomes saem.',
        confirmLabel: verbo,
        variant: 'danger',
      });
      if (!ok) return false;
    }
    if (!aplicar(() => onRunBatch(plano.comandos))) return false;
    setSelecionados(new Set());
    return true;
  };
  const moverPontaDoSeparador = (boundaryId: string, end: 'a' | 'b', to: Point) => {
    const b = model.boundaries.find((x) => x.id === boundaryId);
    // Clicar na alça sem arrastar chega aqui com o mesmo ponto: não é passo de desfazer.
    if (!b || !comandosDaPontaDoSeparador || (b[end].x === to.x && b[end].y === to.y)) return;
    void rodarAjuste(comandosDaPontaDoSeparador(boundaryId, end, to), 'Mover a ponta do separador', 'Mover');
  };
  const moverSeparadores = (boundaryIds: string[], deltaDoArraste: Point) => {
    const ids = boundaryIds.filter((id) => separadoresDoPavimento.has(id));
    if (ids.length === 0 || !comandosDeDeslocarSeparadores) return;
    // UM separador só anda de LADO (revisão de 07/12/2026): ao longo de si mesmo ele sai das paredes onde encosta em T —
    // e o cômodo junta com o vizinho. Para encurtar ou alongar, a ponta.
    let delta = deltaDoArraste;
    const b = ids.length === 1 ? model.boundaries.find((x) => x.id === ids[0]) : undefined;
    if (b) {
      const len = Math.hypot(b.b.x - b.a.x, b.b.y - b.a.y);
      if (len > 0) {
        const n = { x: -(b.b.y - b.a.y) / len, y: (b.b.x - b.a.x) / len };
        const k = deltaDoArraste.x * n.x + deltaDoArraste.y * n.y;
        delta = { x: Math.round(k * n.x) + 0, y: Math.round(k * n.y) + 0 };
      }
    }
    if (delta.x === 0 && delta.y === 0) return;
    void rodarAjuste(
      comandosDeDeslocarSeparadores(ids, delta),
      ids.length === 1 ? 'Deslocar o separador' : `Deslocar ${ids.length} separadores`,
      'Deslocar',
    );
  };
  const apagarSeparadores = async () => {
    const apagar: Command[] = separadores.filter((id) => separadoresDoPavimento.has(id)).map((boundaryId) => ({ type: 'DeleteBoundary', boundaryId }));
    const titulo = apagar.length === 1 ? 'Apagar o separador' : `Apagar ${apagar.length} separadores`;
    if (await rodarAjuste(apagar, titulo, 'Apagar')) setSeparadores([]);
  };

  const criar = (eixos: { a: Point; b: Point }[]) => {
    if (!levelId || eixos.length < 3) return;
    if (formaDoCriar === 'PAREDES' && !onCriarRetangulo) return;
    // A forma que cobre o NOME de um cômodo levaria a etiqueta (nome, uso e unidade) para o cômodo novo.
    const contorno = eixos.map((e) => e.a);
    const coberta = model.labels.find((l) => l.levelId === levelId && pointInPolygon(contorno, l.at));
    if (coberta) {
      const qual = formaDoCriar === 'POLIGONO' ? 'O polígono' : 'O retângulo';
      setErroLocal(`${qual} cobre o nome de "${coberta.name}" — trace o cômodo novo fora dele, ou mova o nome antes na planta.`);
      return;
    }
    const em = pontoDoComodoNovo(model, levelId, contorno);
    setCriando({ em, modeloAntes: model });
    if (formaDoCriar === 'PAREDES') {
      onCriarRetangulo?.(eixos);
      return;
    }
    // Um separador por lado, num lote só: um Ctrl+Z desfaz o cômodo inteiro. O kernel exige milímetro inteiro.
    const noMm = (p: Point): Point => ({ x: roundToMm(p.x), y: roundToMm(p.y) });
    const lote: Command[] = eixos.map((e) => ({ type: 'AddBoundary', levelId, a: noMm(e.a), b: noMm(e.b), kind: 'DIVISA' }));
    if (!aplicar(() => onRunBatch(lote))) setCriando(null);
  };
  const criarPeloContorno = (anel: Point[]) => criar(anel.map((a, i) => ({ a, b: anel[(i + 1) % anel.length] })));
  const motivoDaDivisao = ferramenta
    ? 'Saia da ferramenta (Esc) antes de dividir pelas portas'
    : !levelId || linhas.length === 0
      ? 'Sem ambientes neste pavimento'
      : model.levels.find((l) => l.id === levelId)?.tipoDeId
        ? MOTIVO_COPIA_DO_TIPO
        : divisao
          ? 'A divisão já está aberta'
          : null;

  const abrirDivisao = () => {
    if (!levelId) return;
    setPlantaRecolhida(false); // a área comum se marca NA planta
    setListaRecolhida(false); // e o passo a passo da divisão mora na coluna da lista
    setAviso(null);
    setLoteAberto(false);
    const sugeridos = sugestaoDeAreaComum(model, levelId, catalogo);
    setSelecionados(sugeridos);
    setDivisao({ etapa: 'COMUM', sugeridos: sugeridos.size });
  };
  const cancelarDivisao = () => {
    setDivisao(null);
    setSelecionados(new Set());
  };

  /**
   * CORTAR PAREDES NA DIVISA (17/12/2026, "botão, aviso e visualmente na parede"): a parede que atravessa de uma torre
   * para a outra é cortada onde os ambientes encostados nela mudam de torre — a parte da outra torre fica cinza e
   * travada. Os pontos vêm do editor (`camadas.cortesNaDivisa`, os mesmos do tracejado da planta). Um lote: um Ctrl+Z.
   */
  const cortesDaDivisa = camadas?.cortesNaDivisa;
  const resumoDaDivisa = resumoDosCortes(cortesDaDivisa ?? []);
  const motivoDoCorte = ferramenta
    ? 'Saia da ferramenta (Esc) antes de cortar'
    : !cortesDaDivisa
      ? 'Só com o Empreendimento vinculado e o pavimento ligado a uma torre'
      : resumoDaDivisa.pontos > 0
        ? (historico?.bloqueio ?? null)
        : resumoDaDivisa.recusados > 0
          ? `${resumoDaDivisa.recusados === 1 ? '1 ponto da divisa tem' : `${resumoDaDivisa.recusados} pontos da divisa têm`} porta ou janela no caminho (marcado em vermelho na planta): mova a abertura ou corte à mão`
          : 'Nenhuma parede atravessa a divisa entre torres neste pavimento (só conta no pavimento ligado a uma torre)';
  const cortarNaDivisa = async () => {
    if (!cortesDaDivisa || resumoDaDivisa.pontos === 0) return;
    const r = resumoDaDivisa;
    const ok = await confirmar({
      title: 'Cortar paredes na divisa',
      message:
        `Vai cortar ${r.paredes === 1 ? '1 parede' : `${r.paredes} paredes`} em ${r.pontos === 1 ? '1 ponto' : `${r.pontos} pontos`}, onde os ambientes encostados mudam de torre (tracejado laranja na planta). ` +
        'A parte da outra torre fica cinza e travada neste pavimento. Desfaz com Ctrl+Z.' +
        (r.recusados > 0 ? ` ${r.recusados === 1 ? '1 ponto fica' : `${r.recusados} pontos ficam`} de fora: porta ou janela no caminho (em vermelho).` : ''),
      confirmLabel: 'Cortar',
    });
    if (!ok) return;
    aplicar(() => onRunBatch(comandosDoCorteNaDivisa(model, cortesDaDivisa)));
  };
  const dividir = () => {
    if (!levelId || !divisao) return;
    const comuns = new Set(selecionados);
    setDivisao({ etapa: 'RESUMO', sugeridos: divisao.sugeridos, comuns, grupos: gruposPelasPortas(model, levelId, comuns), modelo: model });
  };
  /**
   * Aplica o resumo: as unidades novas num lote (os ids que ele devolve), depois os cômodos de cada grupo e a área
   * comum noutro — o mesmo caminho do "+ Nova unidade…" da edição em lote. Tudo no MESMO handler: quando o modelo
   * novo chega, a divisão já saiu do resumo (senão o efeito acima a leria como "o desenho mudou").
   */
  const aplicarDivisao = (escolhas: EscolhaDoGrupo[]) => {
    if (divisao?.etapa !== 'RESUMO') return;
    const novas = escolhas.flatMap((e, i) => (e.tipo === 'NOVA' ? [{ i, numero: e.numero.trim() }] : []));
    let criados: string[] = [];
    if (novas.length > 0) {
      try {
        criados = onRunBatch(novas.map((n): Command => ({ type: 'AddUnidade', numero: n.numero })));
      } catch (e) {
        setErroLocal(mensagem(e));
        return;
      }
      if (criados.length < novas.length) {
        setErroLocal('As unidades novas não foram criadas.');
        return;
      }
    }
    const idDaNova = new Map(novas.map((n, k) => [n.i, criados[k]]));
    const destinos = escolhas.map((e, i): DestinoDoGrupo => (e.tipo === 'COMUM' ? e : e.tipo === 'NOVA' ? { tipo: 'NOVA', unidadeId: idDaNova.get(i)! } : e));
    const rotuloDaLinha = new Map(linhas.map((l) => [l.id, l.rotulo]));
    const cmds = comandosDaDivisao(model, divisao.grupos, destinos, divisao.comuns, (id) => rotuloDaLinha.get(id) ?? '');
    if (cmds.length > 0) {
      try {
        onRunBatch(cmds);
      } catch (e) {
        if (novas.length === 0) {
          setErroLocal(mensagem(e));
          return;
        }
        // As unidades novas ficaram (Ctrl+Z as apaga); os grupos eram do desenho de antes delas — volta à etapa 1.
        const numeros = novas.map((n) => n.numero).join(', ');
        setErroLocal(`${novas.length === 1 ? `Unidade ${numeros} criada` : `Unidades ${numeros} criadas`}, mas os cômodos não foram atribuídos: ${mensagem(e)}`);
        setDivisao({ etapa: 'COMUM', sugeridos: divisao.sugeridos });
        return;
      }
    }
    setErroLocal(null);
    const n = divisao.grupos.length;
    setDivisao(null);
    setSelecionados(new Set());
    if (cmds.length === 0 && novas.length === 0) {
      setAviso('Nada mudou: os cômodos já estavam nessas unidades.');
      return;
    }
    const desfaz = novas.length ? 'Ctrl+Z duas vezes desfaz (a 1ª devolve os cômodos, a 2ª apaga as unidades novas).' : 'Ctrl+Z desfaz.';
    setAviso(`Divisão aplicada: ${n === 1 ? '1 grupo' : `${n} grupos`}${novas.length ? `, ${novas.length === 1 ? '1 unidade nova' : `${novas.length} unidades novas`}` : ''}. ${desfaz}`);
  };

  /** A fileira "Unidade:" — o mesmo gesto dos botões de uso: aplica aos marcados num lote e limpa a marcação. */
  const atribuirUnidade = (unidadeId: string | null) => {
    setAviso(null);
    const cmds = comandosDeUnidade(linhas, selecionados, unidadeId);
    if (cmds.length === 0 || aplicar(() => onRunBatch(cmds))) setSelecionados(new Set());
  };

  /**
   * Trazer unidades: o lote de `AddUnidade` agora; a ligação de volta (o `uid` de cada unidade na chave do
   * Empreendimento) quando o modelo novo chegar — o `uid` nasce no kernel. Recusa: lança para o painel mostrar.
   */
  /**
   * Revisão de 06/12/2026: a ligação usa os IDS que o lote devolveu (nunca o número — outra unidade com o mesmo número
   * podia aparecer depois e herdar a chave) e resolve no PRIMEIRO modelo novo: o que não estiver lá (desfeito, apagado
   * por outra pessoa) fica sem ligação, com aviso — nada fica esperando.
   */
  const [aLigar, setALigar] = useState<{
    antes: BlueprintModel;
    /** As unidades do Empreendimento das novas, na ordem dos `AddUnidade`. */
    novas: string[];
    criados: string[];
    /** As que já existiam (pela chave ou pelo número), com a chave do prédio. */
    prontas: { unitId: string; chave: string }[];
  } | null>(null);
  const trazerUnidades = (escolhidas: LinhaParaTrazer[]) => {
    const cmds = comandosDasUnidades(escolhidas);
    const criados = cmds.length ? onRunBatch(cmds) : [];
    setALigar({
      antes: model,
      novas: escolhidas.filter((l) => !l.existente).map((l) => l.unitId),
      criados,
      prontas: escolhidas.flatMap((l) => (l.existente && l.chaveGravada !== l.existente.chave ? [{ unitId: l.unitId, chave: l.existente.chave }] : [])),
    });
    setTrazendo(false);
  };
  useEffect(() => {
    if (!aLigar || !empreendimento) return;
    if (aLigar.novas.length > 0 && model === aLigar.antes) return; // o lote ainda não chegou ao modelo
    setALigar(null);
    const porId = new Map((model.unidades ?? []).map((u) => [u.id, u]));
    const criadas = aLigar.criados.flatMap((id) => (porId.has(id) ? [porId.get(id)!] : []));
    const novasOk = criadas.length === aLigar.novas.length;
    const pares = [...aLigar.prontas, ...(novasOk ? aLigar.novas.map((unitId, k) => ({ unitId, chave: criadas[k].uid })) : [])];
    const n = aLigar.novas.length;
    setAviso(
      n > 0
        ? `${n === 1 ? '1 unidade trazida' : `${n} unidades trazidas`} do Empreendimento — marque os cômodos e escolha a unidade na fileira "Unidade:".`
        : `${pares.length === 1 ? '1 unidade ligada' : `${pares.length} unidades ligadas`} ao Empreendimento.`,
    );
    if (!novasOk)
      setErroLocal(
        `O desenho mudou antes de ligar: ${n === 1 ? '1 unidade nova ficou sem ligação' : `${n} unidades novas ficaram sem ligação`} com o Empreendimento — abra "Trazer unidades" de novo para ligá-las.`,
      );
    if (pares.length === 0) return;
    void empreendimento
      .onLigar(pares)
      .catch(() => pares.length)
      .then((falhas) => {
        if (falhas > 0)
          setErroLocal(
            `As unidades entraram na Planta, mas ${falhas === 1 ? '1 não ficou ligada' : `${falhas} não ficaram ligadas`} ao Empreendimento — ao levar as frações (Áreas NBR 12721), confira os pares propostos.`,
          );
      });
  }, [aLigar, model, empreendimento]);

  const trocarPavimento = (id: string) => {
    setAviso(null);
    setSobOMouse(null);
    setSelecionados(new Set());
    setDetalheId(null);
    enquadrar();
    onTrocarPavimento(id);
  };

  // O resumo em texto corrido: o `title` da linha do menu, para quando ele aparece cortado (2ª volta, 15/12/2026).
  const textoDoResumo = [
    `${linhas.length} ${linhas.length === 1 ? 'ambiente' : 'ambientes'}`,
    `${classificados} de ${linhas.length} classificados`,
    `${m2(areaTotal)} m² úteis`,
    areaVazios > 0 ? `${m2(areaVazios)} m² de vazios` : null,
    areaComParedes > 0 ? `${m2(areaComParedes)} m² total` : null,
    pequenos > 0 ? `${pequenos} ${pequenos === 1 ? 'pequeno' : 'pequenos'} (< ${AREA_PEQUENA_M2} m²)` : null,
    torresNaTela && contagemDasTorres.semTorre > 0 ? `${contagemDasTorres.semTorre} sem torre` : null,
  ]
    .filter(Boolean)
    .join(' · ');

  return (
    <div className="space-y-3" data-testid="tela-ambientes">
      {(erroLocal ?? erro) && (
        <p role="alert" className="rounded-[10px] border border-red-200 bg-red-50 px-4 py-2.5 text-sm text-red-800">
          {erroLocal ?? erro}
        </p>
      )}
      {usos.erro && (
        <p role="alert" className="rounded-[10px] border border-amber-200 bg-amber-50 px-4 py-2.5 text-sm text-amber-900">
          {usos.erro}
        </p>
      )}
      {usos.aviso && (
        <div role="alert" className="flex items-start gap-3 rounded-[10px] border border-amber-200 bg-amber-50 px-4 py-2.5 text-sm text-amber-900">
          <span className="flex-1">{usos.aviso}</span>
          <button type="button" onClick={usos.dispensarAviso} aria-label="Dispensar o aviso dos usos" className="shrink-0 text-xs font-medium underline">
            dispensar
          </button>
        </div>
      )}
      {aviso && (
        <p role="status" className="rounded-[10px] border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-sm text-emerald-800">
          {aviso}
        </p>
      )}

      {/* O RIBBON DA PLANTA (15/12/2026, pedido do usuário: "a tela de ambientes está fora do padrão da tela principal
          com menus e botões. Implemente igual"): o mesmo componente do editor — o pavimento no lugar do seletor de vista,
          os comandos em grupos com rótulo embaixo, e o que a ferramenta ativa pergunta na barra de opções logo abaixo. */}
      <div className="overflow-hidden rounded-[10px] border border-gray-200 bg-white [&>[role=toolbar]:last-child]:border-b-0">
        <Ribbon
          abas={ABAS_DA_TELA}
          ativa="ambientes"
          onEscolher={nada}
          recolhido={ribbonRecolhido}
          onRecolher={setRibbonRecolhido}
          ariaLabel="Ferramentas dos ambientes"
          // UMA linha de menu (15/12/2026, regra do usuário): o resumo do pavimento mora aqui, à direita das abas.
          // A linha do menu NUNCA quebra por causa do resumo (2ª volta): ele encolhe com reticências; o inteiro no title.
          direitaEncolhe
          direita={
                <p className="truncate text-xs text-gray-600" aria-live="polite" title={textoDoResumo}>
                  {linhas.length} {linhas.length === 1 ? 'ambiente' : 'ambientes'} ·{' '}
                  {/* O andamento vem logo depois da contagem: é o que não pode sumir quando o resumo é cortado. */}
                  <span>
                    {classificados} de {linhas.length} classificados
                  </span>{' '}
                  · <strong className="font-medium text-gray-800">{m2(areaTotal)} m²</strong>{' '}
                  <span title="Soma das áreas úteis, medidas pela face interna — sem os vazios">úteis</span>
                  {areaVazios > 0 && (
                    <>
                      {' · '}
                      <strong className="font-medium text-gray-800">{m2(areaVazios)} m²</strong>{' '}
                      <span title="Soma das áreas dos ambientes vazios (shaft, poço): sem piso, à parte da útil">de vazios</span>
                    </>
                  )}
                  {areaComParedes > 0 && (
                    <>
                      {' · '}
                      <strong className="font-medium text-gray-800">{m2(areaComParedes)} m²</strong>{' '}
                      <span title={`Área útil mais vazios, paredes e soleiras (${m2(Math.max(0, areaComParedes - areaTotal))} m²): o contorno do pavimento, medido pela face externa das paredes`}>total</span>
                    </>
                  )}
                  {pequenos > 0 && (
                    <>
                      {' · '}
                      <span title={`Área menor que ${AREA_PEQUENA_M2} m² — costuma ser sobra de importação, shaft ou vão entre paredes`}>
                        {pequenos} {pequenos === 1 ? 'pequeno' : 'pequenos'} (&lt; {AREA_PEQUENA_M2} m²)
                      </span>
                    </>
                  )}
                  {torresNaTela && contagemDasTorres.semTorre > 0 && (
                    <>
                      {' · '}
                      <span
                        data-testid="ambientes-sem-torre"
                        className="text-amber-800"
                        title="Sem unidade ligada ao Empreendimento e sem torre escolhida — o app não adivinha. Para dar a torre: traga ou ligue as unidades (Trazer unidades do Empreendimento) ou escolha na coluna Torre (ou em Editar em lote › Torre)."
                      >
                        {contagemDasTorres.semTorre} sem torre
                      </span>
                    </>
                  )}
                </p>
          }
          // A LINHA DO MENU (2ª volta, 15/12/2026): o pavimento e os menus ▾ (Uso, Unidade, Exibir) — os botões ficam embaixo.
          esquerda={
            <>
              <label className="flex items-center gap-2 text-sm text-gray-700">
                Pavimento
                <select aria-label="Pavimento" value={levelId ?? ''} onChange={(e) => trocarPavimento(e.target.value)} className={`${CAMPO} w-52`}>
                  {pavimentos.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.nome}
                    </option>
                  ))}
                </select>
              </label>
              {/* 15/12/2026: a fileira "Uso:" virou este menu — cada uso com a cor dele; aplica aos marcados. */}
              <MenuDoRibbon rotulo="Uso" icone={Tag} desabilitadoPor={motivoDaFileira} ajuda="O uso dos marcados">
                {catalogo.visiveis.map((o) => (
                  <button key={o.chave} type="button" onClick={() => classificar(o)} aria-label={`Classificar como ${o.rotulo}`} className={ITEM_DO_MENU}>
                    <span aria-hidden="true" className="h-3 w-3 shrink-0 rounded-full border border-gray-300" style={{ backgroundColor: o.cor }} />
                    {o.rotulo}
                  </button>
                ))}
                <button type="button" onClick={() => classificar(null)} aria-label="Voltar para a classificar" className={ITEM_DO_MENU}>
                  <span aria-hidden="true" className="h-3 w-3 shrink-0 rounded-full border border-gray-300" style={{ backgroundColor: COR_A_CLASSIFICAR }} />
                  {A_CLASSIFICAR}
                </button>
              </MenuDoRibbon>
              {/* 15/12/2026: a fileira "Unidade:" virou este menu — o mesmo gesto (aplica aos marcados), sem ocupar uma linha. */}
              <MenuDoRibbon rotulo="Unidade" icone={Home} desabilitadoPor={motivoDaFileira} ajuda="A unidade dos marcados">
                {unidadesDaFileira.map((u) => (
                  <button key={u.id} type="button" onClick={() => atribuirUnidade(u.id)} aria-label={`Atribuir à unidade ${u.rotulo}`} className={ITEM_DO_MENU}>
                    {comTorre(u.id, u.rotulo)}
                  </button>
                ))}
                <button type="button" onClick={() => atribuirUnidade(null)} aria-label="Atribuir à área comum" className={ITEM_DO_MENU}>
                  Área comum
                </button>
              </MenuDoRibbon>
              <MenuExibir
                grupos={[
                  [
                    {
                      chave: 'nomeOriginal',
                      rotulo: 'Nome original do ambiente',
                      icone: Tag,
                      ligado: nomeOriginal,
                      alternar: () => onAlternarNomeOriginal?.(),
                      desabilitado: !onAlternarNomeOriginal,
                      ajuda: 'Escreve na planta, abaixo do uso, o nome que o ambiente tem ("Ambiente 6", "Suíte master") — a mesma opção do Exibir da planta.',
                    },
                  ],
                ]}
              />
            </>
          }
        >
          {historico && (
            <GrupoDoRibbon rotulo="Editar">
              <BotaoDoRibbon icone={Undo2} rotulo="Desfazer" disabled={historico.bloqueio != null || !historico.podeDesfazer} ajuda={historico.bloqueio ?? (historico.podeDesfazer ? 'Desfaz a última alteração (Ctrl+Z)' : 'Nada a desfazer')} onClick={historico.onDesfazer} />
              <BotaoDoRibbon icone={Redo2} rotulo="Refazer" disabled={historico.bloqueio != null || !historico.podeRefazer} ajuda={historico.bloqueio ?? (historico.podeRefazer ? 'Refaz o que foi desfeito (Ctrl+Shift+Z)' : 'Nada a refazer')} onClick={historico.onRefazer} />
            </GrupoDoRibbon>
          )}
          <GrupoDoRibbon rotulo="Ambientes">
            <BotaoDoRibbon icone={Scissors} rotulo="Dividir" nome="Dividir ambiente" ativo={ferramenta === 'DIVIDIR'} disabled={motivoDoDividir != null} ajuda={motivoDoDividir ?? 'Trace na planta a linha que divide o cômodo · Esc sai'} onClick={() => usarFerramenta('DIVIDIR')} />
            <BotaoDoRibbon icone={Combine} rotulo="Unir" nome="Unir ambientes" disabled={motivoDoUnir != null} ajuda={motivoDoUnir ?? 'Une os marcados: tira o separador e, havendo parede, só o trecho entre eles'} onClick={unir} />
            <BotaoDoRibbon icone={SquarePlus} rotulo="Criar" nome="Criar ambiente" ativo={ferramenta === 'CRIAR'} disabled={motivoDoCriar != null} ajuda={motivoDoCriar ?? 'Trace na planta o cômodo novo — de paredes ou só de separadores · Esc sai'} onClick={() => usarFerramenta('CRIAR')} />
            <BotaoDoRibbon icone={Spline} rotulo="Separadores" nome="Ajustar separadores" ativo={ferramenta === 'AJUSTAR'} disabled={motivoDoAjustar != null} ajuda={motivoDoAjustar ?? 'Selecione um separador na planta para mover a ponta, deslocar ou apagar · Esc sai'} onClick={() => usarFerramenta('AJUSTAR')} />
            <BotaoDoRibbon icone={Trash2} rotulo="Excluir" nome="Excluir ambiente" perigo disabled={motivoDoExcluir != null} ajuda={motivoDoExcluir ?? 'Tira nome, uso e unidade dos marcados'} onClick={excluirAmbientes} />
            <BotaoDoRibbon
              icone={SquareDashed}
              rotulo="Vazio"
              nome={todosVazios ? 'Tirar a marca de vazio' : 'Marcar como vazio (sem piso)'}
              ativo={todosVazios}
              disabled={motivoDoVazio != null}
              ajuda={motivoDoVazio ?? (todosVazios ? 'Os marcados voltam a ter piso' : 'Buraco — shaft, poço, pé-direito duplo: o ambiente fica (com a área, à parte da útil), sem piso, forro nem rodapé, e a laje do piso dele é furada')}
              onClick={alternarVazio}
            />
            <BotaoDoRibbon icone={DoorClosed} rotulo="Excluir vão" ativo={ferramenta === 'VAO'} disabled={motivoDoExcluirVao != null} ajuda={motivoDoExcluirVao ?? 'Clique no vão livre na planta: só o vão sai, a parede fica · Esc sai'} onClick={() => usarFerramenta('VAO')} />
          </GrupoDoRibbon>
          <GrupoDoRibbon rotulo="Unidades">
            <BotaoDoRibbon icone={Building2} rotulo="Trazer" nome="Trazer unidades do Empreendimento" disabled={motivoDoTrazer != null} ajuda={motivoDoTrazer ?? 'Escolha a torre e o andar do Empreendimento: as unidades entram no estudo já ligadas a ele'} onClick={() => setTrazendo(true)} />
            <BotaoDoRibbon icone={DoorOpen} rotulo="Dividir pelas portas" disabled={motivoDaDivisao != null} ajuda={motivoDaDivisao ?? 'Marque na planta a área comum: os outros cômodos se agrupam pelas portas e passagens, um grupo por unidade'} onClick={abrirDivisao} />
            <BotaoDoRibbon
              icone={SquareSplitHorizontal}
              rotulo="Cortar na divisa"
              nome="Cortar paredes na divisa"
              contagem={resumoDaDivisa.paredes > 0 ? resumoDaDivisa.paredes : undefined}
              destaque={motivoDoCorte == null}
              disabled={motivoDoCorte != null}
              ajuda={motivoDoCorte ?? 'Corta as paredes onde os ambientes encostados mudam de torre (tracejado laranja): a parte da outra torre fica cinza e travada'}
              onClick={cortarNaDivisa}
            />
          </GrupoDoRibbon>
          <GrupoDoRibbon rotulo="Usos">
            <BotaoDoRibbon icone={Settings2} rotulo="Gerenciar" nome="Gerenciar usos" ajuda="Os usos da organização: nome, cor e quais aparecem na fileira" onClick={() => setGerenciando(true)} />
          </GrupoDoRibbon>
        </Ribbon>
        {ferramenta != null && (
          <BarraDeOpcoes rotulo={ferramenta === 'DIVIDIR' ? 'Dividir ambiente' : ferramenta === 'CRIAR' ? 'Criar ambiente' : ferramenta === 'VAO' ? 'Excluir vão' : 'Ajustar separadores'}>
            {ferramenta === 'CRIAR' && (
              <div role="radiogroup" aria-label="Forma do ambiente novo" className="inline-flex h-8 items-center gap-0.5 rounded-[6px] border border-gray-300 bg-white p-0.5">
                {FORMAS_DO_CRIAR.map((f) => {
                  const motivo = f.id === 'PAREDES' && !onCriarRetangulo ? 'Indisponível nesta tela' : null;
                  return (
                    <span key={f.id} title={motivo ?? f.dica}>
                      <button
                        type="button"
                        role="radio"
                        aria-checked={formaDoCriar === f.id}
                        disabled={motivo != null}
                        onClick={() => {
                          setFormaDoCriar(f.id);
                          setCriando(null);
                        }}
                        className="h-7 rounded-[4px] px-2 text-sm font-medium text-gray-700 enabled:hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-50 aria-checked:bg-primary/10 aria-checked:text-primary"
                      >
                        {f.rotulo}
                      </button>
                    </span>
                  );
                })}
              </div>
            )}
            {ferramenta === 'AJUSTAR' && (
              <span title={separadores.length === 0 ? 'Clique num separador na planta para selecioná-lo' : 'Apaga os separadores selecionados (o mesmo que Delete na planta)'}>
                <button type="button" disabled={separadores.length === 0} onClick={() => void apagarSeparadores()} className={BOTAO_DA_BARRA}>
                  <Trash2 className="h-4 w-4" aria-hidden="true" /> Apagar separador
                </button>
              </span>
            )}
            {ferramenta !== 'VAO' && (
              <span title={onAlternarOrtogonal ? (ortogonal ? 'Trava 90° ligada: o traço trava em 90° · Shift libera · F8 alterna' : 'Trava 90° desligada: o traço segue o cursor · Shift trava · F8 alterna') : 'Indisponível nesta tela'}>
                <button type="button" aria-pressed={ortogonal} disabled={!onAlternarOrtogonal} onClick={() => onAlternarOrtogonal?.()} className={BOTAO_DA_BARRA}>
                  <Grid3x3 className="h-4 w-4" aria-hidden="true" /> Trava 90°
                </button>
              </span>
            )}
          </BarraDeOpcoes>
        )}
      </div>


      <div className="flex items-stretch gap-4">
        {plantaRecolhida && (
          <div data-testid="planta-recolhida" className="flex w-10 shrink-0 flex-col items-center rounded-[10px] border border-gray-200 bg-white py-2" style={ALTURA_DO_CORPO}>
            <button
              type="button"
              onClick={() => setPlantaRecolhida(false)}
              aria-label="Mostrar a planta"
              title="Mostrar a planta"
              className="flex h-8 w-8 items-center justify-center rounded-[6px] text-gray-600 hover:bg-gray-100"
            >
              <PanelLeftOpen className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        )}
        {/* Recolhida, a planta fica MONTADA (escondida): ao mostrar de novo, volta no mesmo zoom e lugar. */}
        <div
          data-testid="planta-dos-ambientes"
          aria-label="Planta do pavimento"
          className={`relative min-w-0 flex-1 overflow-hidden rounded-[10px] border border-gray-200 bg-white ${plantaRecolhida ? 'hidden' : ''}`}
          style={ALTURA_DO_CORPO}
        >
          <span
            className="absolute left-2 top-2 z-10"
            title={
              divisao
                ? 'A divisão pelas portas marca a área comum na planta — termine ou cancele antes de recolher'
                : listaRecolhida
                  ? 'A lista está recolhida — mostre a lista antes de recolher a planta'
                  : 'Recolher a planta — a lista ocupa a tela'
            }
          >
            <button
              type="button"
              disabled={divisao != null || listaRecolhida}
              onClick={() => {
                // Não se traça sem ver a planta: recolher sai da ferramenta.
                setPlantaRecolhida(true);
                setFerramenta(null);
                setCriando(null);
                setSeparadores([]);
              }}
              aria-label="Recolher a planta"
              className="flex h-8 w-8 items-center justify-center rounded-[6px] border border-gray-200 bg-white/95 text-gray-600 shadow-sm enabled:hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <PanelLeftClose className="h-4 w-4" aria-hidden="true" />
            </button>
          </span>
          <BlueprintCanvas
            {...camadas}
            model={model}
            tool={ferramenta === 'DIVIDIR' ? 'separador' : ferramenta === 'CRIAR' ? (formaDoCriar === 'POLIGONO' ? 'contorno' : 'retangulo') : ferramenta === 'AJUSTAR' || ferramenta === 'VAO' ? 'selecionar' : 'ambiente'}
            levelId={levelId}
            onAddLimite={(a, b) => separar(a, b)}
            onAddPoligono={criar}
            onContornoDesenhado={criarPeloContorno}
            onContornoRecusado={setErroLocal}
            // Ajustar: a planta seleciona qualquer coisa; aqui só entra separador deste pavimento.
            // Excluir vão: só vão livre (passagem) deste pavimento entra.
            selectedIds={ferramenta === 'AJUSTAR' ? separadores : SEM_SELECAO}
            // "Excluir vão" ligado: os vãos livres do pavimento em âmbar — é onde clicar (15/12/2026: "não consigo selecionar o vão").
            aberturasEmDestaque={ferramenta === 'VAO' ? vaosDoPavimento : undefined}
            onSelecionar={
              ferramenta === 'AJUSTAR'
                ? (ids) => setSeparadores(ids.filter((id) => separadoresDoPavimento.has(id)))
                : ferramenta === 'VAO'
                  ? (ids) => excluirVaos(ids.filter((id) => vaosDoPavimento.has(id)))
                  : nada
            }
            onMoveBoundaryVertex={ferramenta === 'AJUSTAR' ? moverPontaDoSeparador : undefined}
            onMoverSelecao={ferramenta === 'AJUSTAR' ? (_w, boundaryIds, _s, _a, delta) => moverSeparadores(boundaryIds, delta) : undefined}
            onAddWall={nada}
            onAddOpening={nada}
            onDelete={ferramenta === 'AJUSTAR' ? () => void apagarSeparadores() : nada}
            larguraAberturaMm={900}
            // Separador não tem espessura: a prévia é a linha fina.
            espessuraMm={ferramenta === 'CRIAR' && formaDoCriar !== 'PAREDES' ? 0 : espessuraMm}
            passoGradeMm={null}
            ortogonal={ortogonal}
            encaixesAtivos={encaixesAtivos}
            onClicarAmbiente={divisao?.etapa === 'RESUMO' ? nada : alternar}
            coresDosAmbientes={cores}
            mostrarRotulosAmbiente
            rotulosDeAmbiente={rotulosNaPlanta}
            navegacao={navegacao}
            // O contorno escreve a própria dica: ela muda a cada canto clicado.
            dica={ferramenta === 'DIVIDIR' ? DICA_DO_DIVIDIR : ferramenta === 'CRIAR' ? (formaDoCriar === 'POLIGONO' ? undefined : DICA_DO_CRIAR) : ferramenta === 'AJUSTAR' ? DICA_DO_AJUSTAR : ferramenta === 'VAO' ? DICA_DO_VAO : divisao?.etapa === 'RESUMO' ? DICA_DO_RESUMO : ''}
          />
        </div>

        <div
          ref={colunaDaListaRef}
          data-testid="coluna-da-lista"
          className={`relative flex flex-col gap-2 pl-2 ${plantaRecolhida ? 'min-w-0 flex-1' : 'shrink-0'} ${listaRecolhida ? 'hidden' : ''}`}
          style={plantaRecolhida ? ALTURA_DO_CORPO : { ...ALTURA_DO_CORPO, width: larguraDaLista }}
        >
          {!plantaRecolhida && <Puxador />}
          {/* Os marcados no FLUXO, acima da lista (M9 do #962): a barra fixa no rodapé da janela cobria o fim da planta e da lista. */}
          {divisao?.etapa === 'COMUM' && (
            <DividirPelasPortas etapa="COMUM" sugeridos={divisao.sugeridos} marcados={selecionados.size} nota={divisao.nota} onDividir={dividir} onCancelar={cancelarDivisao} />
          )}
          {divisao?.etapa === 'RESUMO' && (
            <DividirPelasPortas
              etapa="RESUMO"
              grupos={divisao.grupos}
              cores={PALETA_CICLICA}
              unidades={unidades}
              numerosUsados={new Set((model.unidades ?? []).map((u) => u.numero))}
              onVoltar={() => setDivisao({ etapa: 'COMUM', sugeridos: divisao.sugeridos })}
              onAplicar={aplicarDivisao}
              onCancelar={cancelarDivisao}
            />
          )}
          {selecionados.size > 0 && !loteAberto && !divisao && (
            <div data-testid="marcados" className="flex shrink-0 flex-wrap items-center gap-x-3 gap-y-2 rounded-[10px] bg-blue-600 px-3 py-2 text-white">
              <span className="min-w-0 flex-1 truncate text-sm font-bold">
                {selecionados.size} {selecionados.size === 1 ? 'selecionado' : 'selecionados'}
                <span className="ml-2 font-normal opacity-75">· {m2(areaMarcada)} m²</span>
              </span>
              <button type="button" onClick={() => setLoteAberto(true)} className="h-8 rounded-[6px] bg-white px-3 text-sm font-medium text-blue-700 hover:bg-blue-50">
                Editar em lote
              </button>
              <button type="button" onClick={() => setSelecionados(new Set())} className="h-8 rounded-[6px] bg-blue-500 px-3 text-sm font-medium hover:bg-blue-400">
                Desmarcar
              </button>
            </div>
          )}
        <div data-testid="lista-dos-ambientes" className={`min-h-0 flex-1 overflow-y-auto ${divisao?.etapa === 'RESUMO' ? 'hidden' : ''}`} onMouseOver={aoPassarNaLista} onMouseLeave={() => setSobOMouse(null)}>
          <StandardTable<LinhaDoAmbiente>
            columns={torresNaTela ? COLUNAS_COM_TORRE : COLUNAS}
            storageKey={torresNaTela ? 'blueprint:tela-ambientes:torres' : 'blueprint:tela-ambientes'}
            rows={linhasDaTabela}
            rowKey={(l) => l.id}
            search={busca}
            onSearchChange={setBusca}
            searchText={textoDeBusca}
            searchPlaceholder="Buscar ambiente, uso ou unidade…"
            filters={<FilterPopover<FiltroDosAmbientes> label="Situação" value={filtro} onChange={setFiltro} options={OPCOES_DO_FILTRO} allValue="TODOS" />}
            // 15/12/2026: "o botão de recolher a tabela ficou na seção da planta e pode confundir" — mora na lista.
            toolbarRight={
              <span title={divisao ? 'A divisão pelas portas acontece na lista — termine ou cancele antes de recolher' : 'Recolher a lista — a planta ocupa a tela'}>
                <button
                  type="button"
                  disabled={divisao != null}
                  onClick={() => setListaRecolhida(true)}
                  aria-label="Recolher a lista"
                  className="flex h-9 w-9 items-center justify-center rounded-[6px] border border-gray-300 bg-white text-gray-600 enabled:hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <PanelRightClose className="h-4 w-4" aria-hidden="true" />
                </button>
              </span>
            }
            selection={{ selected: selecionados, onChange: marcarPelaLista, label: (l) => `Selecionar ${l.rotulo}` }}
            onRowClick={(l) => setDetalheId(l.id)}
            rowLabel={(l) => `Ver detalhes de ${l.rotulo}`}
            rowClassName={(l) => (selecionados.has(l.id) ? 'bg-blue-50' : '')}
            colunaFixa
            agrupamento={{
              opcoes: [
                { value: 'unidade', label: 'Unidade' },
                { value: 'uso', label: 'Uso' },
                ...(torresNaTela ? [{ value: 'torre', label: 'Torre' }] : []),
              ],
              chave: (campo, l) => {
                if (campo === 'uso') {
                  const o = usoDaLinha(catalogo, l).opcao;
                  return o ? { key: o.chave, label: o.rotulo } : null;
                }
                if (campo === 'torre') {
                  const t = torresNaTela?.torreDe(l.id);
                  if (!torresNaTela || !t || t.partes.length === 0) return null;
                  // O grupo é a torre: "Torre A" e "Torre A (escolhida)" juntos.
                  return { key: t.partes[0].torreId, label: torresNaTela.lista.find((x) => x.id === t.partes[0].torreId)?.nome ?? torresNaTela.textoDe(l.id) };
                }
                return l.unidadeId ? { key: l.unidadeId, label: rotuloDoGrupoDaUnidade(l.unidadeId) } : null;
              },
              semRotulo: (campo) => (campo === 'uso' ? A_CLASSIFICAR : campo === 'torre' ? 'Sem torre' : SEM_UNIDADE),
              padrao: 'unidade',
              title: 'Agrupar os ambientes',
              // Pedido de 07/12/2026: quantos ambientes e a soma da área na linha da unidade (exceção ao
              // "total só onde há dinheiro" do guia §6.12 — aqui a área É o dado que a tela confere).
              valor: (l) => (l.semPiso ? 0 : l.areaM2),
              formatarTotal: (n) => `${m2(n)} m² úteis`,
              tituloTotal: 'Soma das áreas úteis dos ambientes do grupo, medidas pela face interna',
              // A área com paredes e soleiras (07/12/2026) — só agrupando por unidade; não é soma das linhas.
              totalExtra: (campo, chave) => {
                if (campo !== 'unidade') return null;
                if (chave === CHAVE_VAZIA)
                  return comParedes.comumMm2 > 0
                    ? { texto: `${m2(comParedes.comumMm2 / 1e6)} m² total`, titulo: 'Total do pavimento menos as unidades: a área comum e a sem unidade, com as paredes e soleiras delas' }
                    : null;
                const mm2 = comParedes.porUnidade.get(chave);
                return mm2 == null
                  ? null
                  : { texto: `${m2(mm2 / 1e6)} m² total`, titulo: 'Área privativa: as úteis mais as paredes e soleiras da unidade — fachada e divisa com área comum inteiras, divisa com outra unidade pelo eixo' };
              },
              rotuloDaContagem: (n) => (n === 1 ? '1 ambiente' : `${n} ambientes`),
            }}
            sortValue={(key, l) =>
              key === 'area'
                ? l.areaM2
                : key === 'uso'
                  ? (rotuloDoUso(l) ?? '')
                  : key === 'unidade'
                    ? l.unidadeId
                      ? (rotuloDaUnidadeId.get(l.unidadeId) ?? '')
                      : ''
                    : key === 'torre'
                      ? (torresNaTela?.textoDe(l.id) ?? '')
                      : l.rotulo
            }
            renderCell={(key, l) => {
              switch (key) {
                case 'nome':
                  return celulaDoNome(l);
                case 'uso':
                  return seletorDeUso(l);
                case 'unidade':
                  return seletorDeUnidade(l);
                case 'torre':
                  return celulaDaTorre(l);
                case 'area':
                  return <span className={`text-sm font-normal ${!l.semPiso && l.areaM2 < AREA_PEQUENA_M2 ? 'text-amber-800' : 'text-gray-700'}`}>{m2(l.areaM2)}</span>;
                default:
                  return null;
              }
            }}
            empty={{
              icon: <Shapes className="mx-auto mb-4 h-12 w-12 text-gray-300" aria-hidden="true" />,
              title: linhas.length === 0 ? 'Nenhum ambiente neste pavimento' : 'Nenhum ambiente neste recorte',
              subtitle: linhas.length === 0 ? 'Feche um contorno de paredes para que um ambiente apareça.' : 'Mude a busca ou a situação para ver os outros.',
            }}
          />
        </div>
        </div>
        {/* Recolhida, a lista fica MONTADA (escondida): a busca, o filtro e a rolagem voltam como estavam. */}
        {listaRecolhida && (
          <div data-testid="lista-recolhida" className="flex w-10 shrink-0 flex-col items-center rounded-[10px] border border-gray-200 bg-white py-2" style={ALTURA_DO_CORPO}>
            <button
              type="button"
              onClick={() => setListaRecolhida(false)}
              aria-label="Mostrar a lista"
              title="Mostrar a lista"
              className="flex h-8 w-8 items-center justify-center rounded-[6px] text-gray-600 hover:bg-gray-100"
            >
              <PanelRightOpen className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        )}
      </div>

      {trazendo && empreendimento && (
        <TrazerUnidadesDoEmpreendimento
          aberto
          onFechar={() => setTrazendo(false)}
          empreendimento={empreendimento}
          model={model}
          nomeDoPavimento={pavimentos.find((p) => p.id === levelId)?.nome ?? null}
          onTrazer={trazerUnidades}
        />
      )}
      {gerenciando && (
        <GerenciarUsosDoAmbiente aberto onFechar={() => setGerenciando(false)} usos={usos} contagem={contagemDosUsos} onExcluir={(o) => void excluirUso(o)} erroExterno={erroLocal} />
      )}

      <EdicaoEmLote
        aberto={loteAberto}
        quantos={selecionados.size}
        unidades={torresNaTela ? unidades.map((u) => ({ id: u.id, rotulo: comTorre(u.id, u.rotulo) })) : unidades}
        usos={catalogo.visiveis}
        torre={
          torresNaTela
            ? { opcoes: torresNaTela.opcoes, motivo: torresNaTela.motivoSemEscolher(linhas.filter((l) => selecionados.has(l.id))), rotuloSemEscolha: torresNaTela.rotuloSemEscolha }
            : null
        }
        onFechar={() => setLoteAberto(false)}
        onAplicar={({ unidade, novaUnidade, uso, torre, piso }) => {
          let unidadeId: string | null | undefined = unidade === NAO_ALTERAR ? undefined : unidade || null;
          let criada: { id: string; numero: string } | null = null;
          if (unidade === NOVA) {
            const numero = novaUnidade.trim();
            let criados: string[];
            try {
              criados = onRunBatch([{ type: 'AddUnidade', numero }]);
            } catch (e) {
              setErroLocal(mensagem(e));
              return;
            }
            if (!criados[0]) {
              setErroLocal(`A unidade ${numero} não foi criada.`);
              return;
            }
            criada = { id: criados[0], numero };
            unidadeId = criada.id;
          }
          const cmds = [
            ...(unidadeId !== undefined ? comandosDeUnidade(linhas, selecionados, unidadeId) : []),
            ...(uso !== NAO_ALTERAR ? comandosDeUso(linhas, selecionados, catalogo.opcoes.find((o) => o.chave === uso) ?? null) : []),
            ...(piso !== NAO_ALTERAR ? comandosDoPiso(linhas, selecionados, piso === SEM_PISO) : []),
          ];
          // A torre (F0.4) mora no Empreendimento, não no desenho: grava depois do lote (com o nome dos sem nome no
          // mesmo lote), e a falha aparece na tela.
          const comTorre = torre !== NAO_ALTERAR && !!torres?.torres && !!torresNaTela;
          let foi = true;
          if (comTorre) foi = escolherTorre(linhas.filter((l) => selecionados.has(l.id)), torre || null, cmds);
          else {
            try {
              if (cmds.length > 0) onRunBatch(cmds);
            } catch (e) {
              setErroLocal(mensagem(e));
              foi = false;
            }
          }
          if (!foi) {
            // A unidade já existe: a gaveta passa a apontar para ela, e reaplicar não cria outra.
            if (criada) setErroLocal((erro) => `Unidade ${criada.numero} criada, mas os ambientes não foram atribuídos: ${erro ?? ''}`);
            return criada?.id;
          }
          setErroLocal(null);
          setLoteAberto(false);
          setSelecionados(new Set());
        }}
      />

      <Sheet open={!!detalhe} onClose={() => setDetalheId(null)} size="md">
        {detalhe && (
          <>
            <SheetHeader onClose={() => setDetalheId(null)}>
              <SheetTitle>{detalhe.rotulo}</SheetTitle>
              <SheetDescription>
                {m2(detalhe.areaM2)} m² úteis · perímetro {m2(detalhe.perimetroM)} m · {rotuloDoUso(detalhe) ?? A_CLASSIFICAR} · {detalhe.unidadeId ? `unidade ${rotuloDaUnidadeId.get(detalhe.unidadeId) ?? ''}` : SEM_UNIDADE.toLowerCase()}
                {torresNaTela ? ` · ${torresNaTela.textoDe(detalhe.id)}` : ''}
              </SheetDescription>
            </SheetHeader>
            <SheetPanel className="p-6 space-y-4">{detalhes(detalhe)}</SheetPanel>
          </>
        )}
      </Sheet>
    </div>
  );
}

function CampoDoNome({ linha, onGravar, onCancelar }: { linha: LinhaDoAmbiente; onGravar: (nome: string) => void; onCancelar: () => void }) {
  // O Esc desmonta o campo, e desmontar um campo em foco dispara blur — sem a trava o Esc gravaria.
  const cancelado = React.useRef(false);
  return (
    <input
      autoFocus
      defaultValue={linha.nome}
      aria-label={`Nome do ambiente ${linha.rotulo}`}
      onBlur={(e) => {
        if (!cancelado.current) onGravar(e.target.value);
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
        if (e.key === 'Escape') {
          // O Esc é do campo: quem escuta no window (a ferramenta da planta) não age sobre ele.
          e.preventDefault();
          cancelado.current = true;
          onCancelar();
        }
      }}
      className={CAMPO_NA_CELULA}
    />
  );
}

function EdicaoEmLote({
  aberto,
  quantos,
  unidades,
  onFechar,
  onAplicar,
  usos,
  torre: torreDoLote = null,
}: {
  aberto: boolean;
  quantos: number;
  unidades: { id: string; rotulo: string }[];
  usos: OpcaoDeUso[];
  /** F0.4: as torres que dá para escolher, e por que não dá (`motivo`). null = sem torres (o campo some). */
  torre?: { opcoes: { id: string; nome: string }[]; motivo: string | null; rotuloSemEscolha: string } | null;
  onFechar: () => void;
  /** Devolve o id da unidade que chegou a ser criada quando o resto do lote foi recusado. */
  onAplicar: (escolha: { unidade: string; novaUnidade: string; uso: string; torre: string; piso: string }) => string | void;
}) {
  const [unidade, setUnidade] = useState(NAO_ALTERAR);
  const [novaUnidade, setNovaUnidade] = useState('');
  const [uso, setUso] = useState(NAO_ALTERAR);
  const [torre, setTorre] = useState(NAO_ALTERAR);
  const [piso, setPiso] = useState(NAO_ALTERAR);
  useEffect(() => {
    if (!aberto) return;
    setUnidade(NAO_ALTERAR);
    setNovaUnidade('');
    setUso(NAO_ALTERAR);
    setTorre(NAO_ALTERAR);
    setPiso(NAO_ALTERAR);
  }, [aberto]);
  // Pôr numa unidade agora: a torre passa a ser a dela.
  const motivoDaTorre = unidade !== NAO_ALTERAR && unidade !== '' ? 'Com unidade, a torre vem da unidade (a ligação com o Empreendimento)' : (torreDoLote?.motivo ?? null);
  useEffect(() => {
    if (motivoDaTorre) setTorre(NAO_ALTERAR);
  }, [motivoDaTorre]);

  const motivo =
    unidade === NAO_ALTERAR && uso === NAO_ALTERAR && torre === NAO_ALTERAR && piso === NAO_ALTERAR
      ? torreDoLote
        ? 'Escolha a unidade, o uso, o piso ou a torre para aplicar'
        : 'Escolha a unidade, o uso ou o piso para aplicar'
      : unidade === NOVA && !novaUnidade.trim()
        ? 'Informe o número da nova unidade'
        : null;

  return (
    <Sheet open={aberto} onClose={onFechar} size="md">
      <SheetHeader onClose={onFechar}>
        <SheetTitle>Editar {quantos === 1 ? '1 ambiente' : `${quantos} ambientes`}</SheetTitle>
        <SheetDescription>O que ficar em "Não alterar" continua como está em cada ambiente. Desfaz-se com Ctrl+Z (criar unidade nova conta como um passo a mais).</SheetDescription>
      </SheetHeader>
      <SheetPanel className="p-6 space-y-8">
        <div className="grid grid-cols-2 gap-x-6 gap-y-4">
          <div className="space-y-1.5">
            <label className={ROTULO} htmlFor="lote-unidade">
              Unidade
            </label>
            <select id="lote-unidade" className={CAMPO} value={unidade} onChange={(e) => setUnidade(e.target.value)}>
              <option value={NAO_ALTERAR}>Não alterar</option>
              <option value="">{SEM_UNIDADE}</option>
              {unidades.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.rotulo}
                </option>
              ))}
              <option value={NOVA}>+ Nova unidade…</option>
            </select>
          </div>
          <div className="space-y-1.5">
            <label className={ROTULO} htmlFor="lote-uso">
              Uso
            </label>
            <select id="lote-uso" className={CAMPO} value={uso} onChange={(e) => setUso(e.target.value)}>
              <option value={NAO_ALTERAR}>Não alterar</option>
              <option value="">{A_CLASSIFICAR}</option>
              {usos.map((o) => (
                <option key={o.chave} value={o.chave}>
                  {o.rotulo}
                </option>
              ))}
            </select>
          </div>
          <div className="space-y-1.5">
            <label className={ROTULO} htmlFor="lote-piso">
              Piso
            </label>
            <select id="lote-piso" className={CAMPO} value={piso} onChange={(e) => setPiso(e.target.value)}>
              <option value={NAO_ALTERAR}>Não alterar</option>
              <option value={COM_PISO}>Com piso</option>
              <option value={SEM_PISO}>Vazio (sem piso)</option>
            </select>
          </div>
          {torreDoLote && (
            <div className="space-y-1.5">
              <label className={ROTULO} htmlFor="lote-torre">
                Torre
              </label>
              <span title={motivoDaTorre ?? undefined} className="block">
                <select id="lote-torre" className={CAMPO} value={torre} onChange={(e) => setTorre(e.target.value)} disabled={motivoDaTorre !== null}>
                  <option value={NAO_ALTERAR}>Não alterar</option>
                  <option value={TORRE_SEM}>{torreDoLote.rotuloSemEscolha}</option>
                  {torreDoLote.opcoes.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.nome}
                    </option>
                  ))}
                </select>
              </span>
              <p className="text-xs text-gray-600">{motivoDaTorre ?? 'A torre fica guardada no Empreendimento: não volta com Ctrl+Z.'}</p>
            </div>
          )}
          {unidade === NOVA && (
            <div className="space-y-1.5">
              <label className={ROTULO} htmlFor="lote-nova-unidade">
                Número da nova unidade
              </label>
              <input id="lote-nova-unidade" className={CAMPO} value={novaUnidade} onChange={(e) => setNovaUnidade(e.target.value.slice(0, 30))} placeholder="ex.: 101" />
            </div>
          )}
        </div>
      </SheetPanel>
      <SheetFooter>
        <button type="button" onClick={onFechar} className="h-9 rounded-[6px] px-3.5 text-sm font-medium text-slate-600 hover:bg-slate-100">
          Cancelar
        </button>
        <span title={motivo ?? undefined}>
          <button
            type="button"
            onClick={() => {
              const criada = onAplicar({ unidade, novaUnidade, uso, torre, piso });
              if (criada) {
                setUnidade(criada);
                setNovaUnidade('');
              }
            }}
            disabled={motivo !== null}
            className="h-9 rounded-[6px] bg-blue-600 px-3.5 text-sm font-medium text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50"
          >
            Aplicar
          </button>
        </span>
      </SheetFooter>
    </Sheet>
  );
}

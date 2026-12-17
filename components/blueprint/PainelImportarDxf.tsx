import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, Check, DoorOpen, Download, FileUp, Loader2, SquareDashedMousePointer, Wand2, X } from 'lucide-react';
import type { BlueprintModel, Command, ModeloDeCorrer, Point } from '../../utils/blueprintKernel';
import { novoUid } from '../../utils/blueprintKernel';
import {
  aberturasDoDxf,
  camadaTemNomeDeJanela,
  camadaTemNomeDePorta,
  camadasDeParedePeloNome,
  HIPOTESES_ESQUADRIAS_PADRAO,
  juntarTrechosParalelos,
  LARGURA_DO_NOME_FOLGA_MM,
  camposDaCorrerImportada,
  paredesDasCamadas,
  paredesDeEixos,
  prepararDxf,
  tirarDuplicadas,
  trechosDasCamadas,
  encostarMuroNaDivisa,
  type EscalaSugerida,
  type HipotesesDeEsquadrias,
  type ParedeDoDxf,
} from '../../utils/dxfParaKernel';
import { lerDxf, type ArcoDxf, type InsercaoDxf, type RecusaDxf, type TextoDxf } from '../../utils/dxfLeitor';
import { CAMADA_PAREDE_OPURA, gerarTemplateOpura, lerPadraoOpura, REGRAS_DO_PADRAO, temPadraoOpura, VERSAO_DO_PADRAO } from '../../utils/dxfPadraoOpura';
import { planejarFundo, rasterizarDxf } from '../../utils/dxfParaFundo';
import type { Underlay } from '../../utils/blueprintUnderlay';
import { camadasDoDesenho, type DesenhoDaPrancha } from '../../services/blueprintUnderlayService';
import { comandosDaCorrecao, conferirPortas, type ConferenciaDePortas } from '../../utils/dxfConferirPortas';
import { usePersistedState } from '../ui/TableUtils';
import { converterDwgParaDxf } from '../../services/blueprintDwgService';
import {
  caixaDePontos,
  caixaDoDesenho,
  deslocamentoDaImportacao,
  verticeMaisPerto,
  type AncoragemIfc,
  type ParDePontos,
} from '../../utils/ancoragemImportacao';
import { cmParaMm, mmParaCm } from '../../utils/blueprintMedidaCm';
import { comandoDoGuardaCorpoImportado } from '../../utils/blueprintGuardaCorpoNaParede';
import { comandosDoLoteImportado, contornosDosSegmentos, NOME_DE_CAMADA_DE_LOTE, segmentoMaisPerto } from '../../utils/blueprintLoteDeLinhas';
import { useEscolhaOuNulo } from '../ui/confirm';
import { AlinharPorUmPonto, DefinirOrigemDoProjeto, OpcaoPontoDeOrigem, OpcaoPorUmPonto, useOrigemDaImportacao } from './OrigemDaImportacao';
import { decidirSobreOLote, loteDoEstudo, type DecisaoDoLote } from '../../utils/blueprintSubstituirLote';
import ContornosDoLoteImportado from './ContornosDoLoteImportado';
import { usePreviaDasParedes, type ParedeProposta } from './usePreviaDasParedes';
import PerguntaDoEsquadro, { grausDoEsquadro, MOTIVO_SEM_ESCOLHA_DO_ESQUADRO, type EscolhaDoEsquadro } from './PerguntaDoEsquadro';
import { LIMITE_DO_ESQUADRO_GRAUS } from '../../utils/blueprintEsquadrejar';
import { camposDaAberturaPeloModelo, camposDaParedePeloModelo, palpiteDeModelo, textoDaParedeDivergente, textoDoModeloDivergente, type ModeloDaImportacao, type ModeloDeEsquadriaDaImportacao, type ModeloDeParedeDaImportacao } from '../../utils/dxfModeloDaCamada';
import { camposDoGuardaCorpo, camposDoMuro } from '../../utils/blueprintTipos';
import { blocosDoDesenho, comandoDaPeca, jaNoLugar, medidaDivergente, modelosDeMovel, palpiteDeModeloDoBloco, pecasDosBlocos, textoDaMedidaDivergente, type ModeloDeMovelDaImportacao } from '../../utils/dxfMovelDoBloco';
import { avisosDeModeloAusente, chaveDaEntrada, chaveDoPareamento, destinosIniciais, oQueGravar, type Destino, type Lembrado } from '../../utils/dxfPareamento';
import { gravarPareamentos, listarPareamentos } from '../../services/blueprintPareamentosDxfService';
import { PareadorDeCamadas } from './PareadorDeCamadas';

/**
 * Importar PAREDES de um DXF.
 *
 * ─── AS DUAS PERGUNTAS QUE A TELA FAZ, E POR QUÊ ─────────────────────────────
 *
 * 1. **Quais camadas são parede.** Nenhuma heurística sobre nome resolve: o projeto
 *    real da empresa tem `PAREDE`, mas também `ARQ-LAYOUT`, `dc_paisagismo` e
 *    `MÓVEIS` cheias de traço. Quem desenhou sabe; o programa, não. ⚠️ São
 *    VÁRIAS, numa importação só (01/12/2026): projeto separa parede por
 *    espessura (`Parede 15cm`, `Parede 20cm`), e com uma camada por importação a
 *    segunda ficava de fora sem ninguém perceber — 412 m de parede numa prancha
 *    real. O nome só faz o palpite inicial (as que dizem parede já vêm marcadas).
 * 2. **Em que unidade o arquivo está.** ⚠️ E aqui a tela SUGERE MEDINDO, em vez
 *    de acreditar no cabeçalho: medido no projeto aprovado na prefeitura, o
 *    arquivo declara milímetro e está em METRO. Acreditar nele daria uma casa
 *    de 13 centímetros, com a forma perfeita.
 *
 * ─── DOIS CAMINHOS PARA A MESMA CAMADA ──────────────────────────────────────
 *
 * Um DXF de terceiro desenha parede como duas FACES paralelas, e daí vem o
 * pareamento. Onde existe camada de EIXO — a que o nosso próprio export
 * escreve, e a que quem desenha com disciplina mantém —, o traço já É o eixo, e
 * pareá-lo trocaria dado exato por estimativa.
 *
 * ─── ESQUADRIAS (P2.33) ─────────────────────────────────────────────────────
 *
 * A parede com porta volta do pareamento como dois trechos com um buraco. O que
 * está desenhado em cima do buraco diz o que ele é: arco de folha = porta (com
 * dobradiça e lado de abrir), traços paralelos dentro = janela, nada = vão
 * livre até 3 m. Os símbolos ficam em OUTRAS camadas (PORTAS, JANELAS) e são
 * procurados em todas. O DXF é planta e não sabe altura: porta, peitoril e
 * altura de janela são HIPÓTESES editáveis aqui, persistidas por tela.
 *
 * ─── PADRÃO ÒPURA (P2.35) ───────────────────────────────────────────────────
 *
 * Quando o arquivo segue o padrão (camadas `OPURA-PAREDE-<mm>`, blocos
 * `OPURA-PORTA`/`JANELA`/`CORRER`/`VAO` com atributos, textos em
 * `OPURA-AMBIENTE`), nada é adivinhado: eixo é parede, atributo é medida,
 * texto é nome de ambiente. O painel detecta, avisa e esconde as perguntas
 * que o padrão já respondeu (camada, unidade, caminho, espessuras). O template
 * sai daqui, pelo botão "Baixar template".
 *
 * ─── O DESENHO ORIGINAL POR BAIXO (P2.36) ───────────────────────────────────
 *
 * Como na importação de PDF, o desenho de origem fica como PLANTA DE FUNDO por
 * baixo das paredes geradas — para comparar e corrigir onde o reconhecimento
 * errou. Aqui ele entra JÁ AFERIDO: o DXF tem medida, e o raster é posicionado
 * com a mesma unidade e a mesma ancoragem das paredes. O upload é do editor
 * (`onFundo`), que tem o estudo e o pavimento; este painel só rasteriza.
 *
 * ─── GERAR DE NOVO, SEM O ARQUIVO (P2.38) ───────────────────────────────────
 *
 * O desenho de origem fica guardado ao lado da planta de fundo. Com ele, a
 * tela oferece "Usar o desenho desta prancha": muda-se a camada, a unidade, as
 * espessuras ou as hipóteses e gera-se outra vez — ou só de uma REGIÃO marcada
 * no desenho — sem apontar o arquivo de novo. O que nasce assim é alinhado à
 * planta de fundo (o deslocamento da importação veio junto), então cai em cima
 * dela; e o fundo não é subido outra vez.
 *
 * ─── A JANELA PELO SÍMBOLO (P2.41) ──────────────────────────────────────────
 *
 * A porta precisa do vão desenhado; a janela, não necessariamente — o símbolo
 * dela atravessa a abertura de ponta a ponta, e a extensão das linhas de vidro
 * É a largura. Onde a parede está contínua e há símbolo de esquadria (a camada
 * ou o bloco se chamando janela/window/esquadria), a janela nasce com essa
 * medida. Traço paralelo sem esse nome — bancada, armário — não abre nada.
 *
 * ─── PRIMEIRO O VÃO, DEPOIS O ARCO (P2.40) ──────────────────────────────────
 *
 * Porta só nasce onde o desenho TEM abertura: o buraco entre dois trechos da
 * parede, ou o vão entre a ponta dela e o batente de um canto. O arco diz que
 * aquele vão é porta e para que lado ela abre — ele não cria vão. Arco sobre
 * parede contínua é relatado ("em parede SEM vão"), não vira porta.
 *
 * ─── CONFERIR O LADO DAS PORTAS (P2.39) ─────────────────────────────────────
 *
 * Com o desenho guardado dá para responder a pergunta que a pessoa faz olhando
 * a tela — "este arco está do lado certo?" — porta por porta, comparando o arco
 * que o app desenha com o do arquivo. O que estiver espelhado é corrigido com
 * um giro (`FlipOpening`), sem tocar na geometria e num passo de desfazer. Vale
 * para o que já está no desenho, inclusive o que entrou por versões antigas do
 * leitor.
 *
 * ─── O MODELO DO MÓVEL, POR BLOCO (12/12/2026) ──────────────────────────────
 *
 * Móvel e louça chegam do CAD como BLOCO, não como camada. Com a lista de modelos (`modelos`), a tela lista os
 * blocos do desenho (nome, quantidade) com um seletor "Modelo" — os modelos de móvel e louça do cadastro, palpite
 * pelo nome. Cada INSERT de bloco pareado vira peça com o modelo (medidas do modelo, no centro da caixa do bloco, com
 * o giro do INSERT), e os traços do bloco saem de tudo o que a importação reconhece e do fundo: a peça substitui o
 * desenho. "—" deixa o bloco como sempre foi. `utils/dxfMovelDoBloco.ts`; plano
 * `docs/planos/2026-12-12-modelo-do-movel-na-importacao-dxf.md`.
 *
 * ─── DWG (E9.1) ─────────────────────────────────────────────────────────────
 *
 * Um .dwg entra pelo MESMO caminho: é lido no navegador (16/12/2026; antes,
 * Edge Function com libredwg), vira DXF e segue daqui como se fosse DXF. A
 * versão do DWG (cabeçalho, "AutoCAD 2018+") fica declarada ao lado do nome.
 * Não há o caminho inverso — exportar para o CAD é o DXF, e a tela diz isso.
 */
interface Props {
  model: BlueprintModel;
  levelIdAtivo: string | null;
  onImportar: (comandos: Command[]) => void;
  /** P2.36: guarda o raster do desenho original como planta de fundo já aferida. Devolve `false` se não conseguiu. */
  onFundo?: (blob: Blob, nomeArquivo: string, underlay: Underlay, larguraPx: number, desenho?: DesenhoDaPrancha) => Promise<boolean>;
  /** Já existe uma planta de fundo neste pavimento (a nova entra como mais uma prancha). */
  fundoAtivo?: boolean;
  /** P2.38: o desenho guardado na prancha de fundo ativa, para gerar de novo sem o arquivo. */
  onDesenhoGuardado?: () => Promise<DesenhoDaPrancha | null>;
  /** 01/12/2026: regrava o desenho guardado — para ele lembrar as camadas já geradas. */
  onRegravarDesenho?: (d: DesenhoDaPrancha) => Promise<boolean>;
  /** P2.38: região marcada no desenho (mm do modelo) — gera só o que está dentro dela. */
  regiao?: { x0: number; y0: number; x1: number; y1: number } | null;
  regiaoArmada?: boolean;
  onArmarRegiao?: () => void;
  onLimparRegiao?: () => void;
  /** LOTE (09/12/2026): os contornos da camada Lote/Terreno, em mm do modelo, para a prévia tracejada; null = nada. */
  onPreviaDoLote?: (aneis: Point[][] | null) => void;
  /** A PRÉVIA DA IMPORTAÇÃO (09/12/2026): as paredes que o Importar traria, em coordenada do modelo. */
  onPreviaDasParedes?: (paredes: ParedeProposta[] | null) => void;
  /**
   * A LINHA DO LOTE APONTADA NO DESENHO (09/12/2026): com o desenho guardado da prancha (que está no fundo, alinhado),
   * "Apontar a linha do lote" arma o clique no canvas; o ponto volta em `pontoClicado` (mm do modelo, `seq` novo a
   * cada clique) e a camada da linha mais perto passa a Lote/Terreno.
   */
  onArmarClique?: () => void;
  cliqueArmado?: boolean;
  pontoClicado?: { seq: number; p: Point } | null;
  /**
   * "POR UM PONTO" (L3b, 14/12/2026): os dois cliques do alinhamento — o canto do arquivo na prévia (`ARQUIVO`, ponto
   * solto, que o painel encaixa no canto do arquivo mais perto) e o canto do desenho (`DESENHO`, já com o ímã).
   */
  onArmarPonto?: (qual: 'ARQUIVO' | 'DESENHO') => void;
  pontoArmado?: 'ARQUIVO' | 'DESENHO' | null;
  pontoDoAlinhamento?: { seq: number; qual: 'ARQUIVO' | 'DESENHO'; p: Point } | null;
  /**
   * MODELOS DE COMPONENTES (09/12/2026): os modelos ativos do cadastro (portas, janelas, guarda-corpos, muros). Com eles,
   * cada camada de Janela/Porta/Guarda-corpo/Muro ganha o seletor "Modelo" (palpite pelo nome, sem memória entre
   * importações). Sem a lista, o seletor não aparece e a importação é a de sempre. Os de móvel e louça (`COMPONENTE`,
   * 12/12/2026) vão para a lista de BLOCOS — cada bloco pareado vira peça com o modelo.
   */
  modelos?: readonly ModeloDaImportacao[];
  /**
   * PAREADOR (15/12/2026): a organização DONA DO ESTUDO (REGRA #5) — de onde os pareamentos lembrados são lidos e onde
   * são gravados. Ausente/nula = a gaveta funciona, mas nada é lembrado.
   */
  organizacaoDoEstudo?: string | null;
}

interface Preparado {
  nomeArquivo: string;
  /** O DXF cru, para guardar ao lado da prancha (P2.38). */
  texto: string;
  segmentos: ReturnType<typeof prepararDxf>['segmentos'];
  arcos: ArcoDxf[];
  insercoes: InsercaoDxf[];
  textos: TextoDxf[];
  blocosExpandidos: number;
  porCamada: { camada: string; segmentos: number; arcos: number; comprimento: number }[];
  escalas: EscalaSugerida[];
  recusas: RecusaDxf[];
  mmPorUnidadeDeclarado: number | null;
  /** Só quando o arquivo era DWG: a versão lida do cabeçalho e os avisos do leitor (mapa de objetos incompleto etc.). */
  dwg?: { versao: string; release: string; bytes: number; avisos: string[] };
}

type Modo = 'FACES' | 'EIXOS';

const m2 = (mm: number) => (mm / 1000).toFixed(2).replace('.', ',');

/** As camadas que já chegam marcadas: as que o nome diz parede; sem nenhuma, a de mais traço. */
function palpiteDeCamadas(porCamada: readonly { camada: string }[]): string[] {
  const peloNome = camadasDeParedePeloNome(porCamada);
  if (peloNome.length > 0) return peloNome;
  return porCamada[0] ? [porCamada[0].camada] : [];
}

/**
 * O PAPEL DE CADA CAMADA (02/12/2026). Parede é a lista `camadas` (a de sempre: vai para o desenho
 * guardado e para o aviso de "camadas que faltam"); os outros papéis moram aqui. Janela e porta mudam
 * a EVIDÊNCIA das esquadrias (`aberturasDoDxf`); guarda-corpo e muro geram o elemento pela linha.
 */
// PAREADOR (15/12/2026): ABRIR, CORRER e FUNDO só nascem de pareamento — o palpite pelo nome não os dá.
type PapelDaCamada = 'JANELA' | 'PORTA' | 'GUARDA_CORPO' | 'MURO' | 'TERRENO' | 'ABRIR' | 'CORRER' | 'FUNDO';
/** O texto do "Automático: …" da gaveta — o que o palpite pelo nome faz com a camada. */
const ROTULO_DO_PAPEL: Record<PapelDaCamada | 'PAREDE', string> = {
  PAREDE: 'parede',
  JANELA: 'janela',
  PORTA: 'porta',
  GUARDA_CORPO: 'guarda-corpo',
  MURO: 'muro',
  TERRENO: 'lote/terreno',
  ABRIR: 'porta de abrir',
  CORRER: 'porta de correr',
  FUNDO: 'fundo',
};
/** A categoria do cadastro de modelos de cada papel (porta de abrir e de correr são modelos de PORTA). */
const categoriaDoPapel = (papel: PapelDaCamada | 'PAREDE'): ModeloDaImportacao['categoria'] | null =>
  papel === 'TERRENO' || papel === 'FUNDO' ? null : papel === 'ABRIR' || papel === 'CORRER' ? 'PORTA' : papel;

/** O que o reconhecimento usa de cada camada e bloco — o estado do painel que o pareamento escreve. */
interface EstadoDasCamadas {
  camadas: string[];
  papeis: Record<string, PapelDaCamada>;
  escolhaDeModelo: Record<string, string>;
  escolhaDoBloco: Record<string, string>;
}

/**
 * O PAREAMENTO NO ESTADO DO PAINEL (15/12/2026). Cada camada/bloco pareado em `depois` recebe o destino; o que estava
 * pareado em `antes` e saiu volta ao PALPITE pelo nome; o resto fica como está. Parede é a lista `camadas` (na ordem de
 * antes, as novas no fim); o modelo pareado vira a escolha à mão (sem modelo = `''`, "nenhum", e não o palpite). Bloco:
 * móvel/louça com modelo → o modelo; Só fundo → nenhum modelo (o desenho do bloco sai do reconhecimento pelo `lido`).
 */
function estadoComPareamentos(
  base: EstadoDasCamadas,
  palpite: { camadas: readonly string[]; papeis: Readonly<Record<string, PapelDaCamada>> },
  antes: ReadonlyMap<string, Destino>,
  depois: ReadonlyMap<string, Destino>,
  porCamada: readonly { camada: string }[],
  blocos: readonly { nome: string }[],
): EstadoDasCamadas {
  const ficam = new Set(base.camadas);
  const papeis = { ...base.papeis };
  const escolhaDeModelo = { ...base.escolhaDeModelo };
  const escolhaDoBloco = { ...base.escolhaDoBloco };
  for (const { camada: c } of porCamada) {
    const k = chaveDaEntrada('CAMADA', c);
    const d = depois.get(k);
    if (d) {
      if (d.papel === 'COMPONENTE') continue; // a gaveta não deixa; móvel é de bloco
      if (d.papel === 'PAREDE') {
        ficam.add(c);
        delete papeis[c];
      } else {
        ficam.delete(c);
        papeis[c] = d.papel;
      }
      escolhaDeModelo[c] = d.modeloId ?? '';
    } else if (antes.has(k)) {
      if (palpite.camadas.includes(c)) ficam.add(c);
      else ficam.delete(c);
      if (palpite.papeis[c]) papeis[c] = palpite.papeis[c];
      else delete papeis[c];
      delete escolhaDeModelo[c];
    }
  }
  for (const { nome: b } of blocos) {
    const k = chaveDaEntrada('BLOCO', b);
    const d = depois.get(k);
    if (d) escolhaDoBloco[b] = d.papel === 'COMPONENTE' ? (d.modeloId ?? '') : '';
    else if (antes.has(k)) delete escolhaDoBloco[b];
  }
  const camadas = [...base.camadas.filter((c) => ficam.has(c)), ...porCamada.map((p) => p.camada).filter((c) => ficam.has(c) && !base.camadas.includes(c))];
  return { camadas, papeis, escolhaDeModelo, escolhaDoBloco };
}
const NOME_DE_GUARDA_CORPO = /guarda.?corpo|parapeito|corrim/i;
const NOME_DE_MURO = /muro/i;
/** Guarda-corpo desenhado em par: 30–90 mm entre as linhas na prancha real; muro: a faixa da parede. */
const FAIXA_DO_GUARDA_CORPO = { espessuraMinMm: 20, espessuraMaxMm: 200 };
const FAIXA_DO_MURO = { espessuraMinMm: 50, espessuraMaxMm: 500 };

/** O palpite dos papéis pelo nome — só das camadas que não são de parede. */
function palpiteDePapeis(porCamada: readonly { camada: string }[], deParede: readonly string[]): Record<string, PapelDaCamada> {
  const saida: Record<string, PapelDaCamada> = {};
  for (const { camada } of porCamada) {
    if (deParede.includes(camada)) continue;
    if (NOME_DE_GUARDA_CORPO.test(camada)) saida[camada] = 'GUARDA_CORPO';
    else if (camadaTemNomeDeJanela(camada)) saida[camada] = 'JANELA';
    else if (camadaTemNomeDePorta(camada)) saida[camada] = 'PORTA';
    else if (NOME_DE_MURO.test(camada)) saida[camada] = 'MURO';
    // LOTE (09/12/2026): divisa, limite, lote, perímetro, terreno, matrícula — o mesmo nome que o levantamento reconhece.
    else if (NOME_DE_CAMADA_DE_LOTE.test(camada)) saida[camada] = 'TERRENO';
  }
  return saida;
}

/** "2 portas com a largura do nome diferente do vão — ficou o vão: 'Porta de abrir 90 cm': vão de 70 e 75 cm". */
function textoDaLarguraDivergente(lista: readonly { nome: string; declaradaMm: number; medidaMm: number }[]): string {
  const cm = (mm: number) => String(Math.round(mm / 5) / 2).replace('.', ',');
  const porNome = new Map<string, number[]>();
  for (const d of lista) porNome.set(d.nome, [...(porNome.get(d.nome) ?? []), d.medidaMm]);
  const grupos = [...porNome].map(([nome, medidas]) => {
    const unicas = [...new Set(medidas.map(cm))];
    const juntas = unicas.length > 1 ? `${unicas.slice(0, -1).join(', ')} e ${unicas[unicas.length - 1]}` : unicas[0];
    return `'${nome}': vão de ${juntas} cm`;
  });
  return `${lista.length} ${lista.length === 1 ? 'porta' : 'portas'} com a largura do nome diferente do vão — ficou o vão: ${grupos.join('; ')}`;
}

export default function PainelImportarDxf({ model, levelIdAtivo, onImportar, onFundo, fundoAtivo = false, onDesenhoGuardado, onRegravarDesenho, regiao = null, regiaoArmada = false, onArmarRegiao, onLimparRegiao, onPreviaDoLote, onPreviaDasParedes, onArmarClique, cliqueArmado = false, pontoClicado = null, onArmarPonto, pontoArmado = null, pontoDoAlinhamento = null, modelos, organizacaoDoEstudo = null }: Props) {
  const [lendo, setLendo] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [preparado, setPreparado] = useState<Preparado | null>(null);
  /** As camadas de parede marcadas — várias, lidas numa importação só. */
  const [camadas, setCamadas] = useState<string[]>([]);
  /** Os outros papéis (janela, porta, guarda-corpo, muro), por camada; parede manda sobre eles. */
  const [papeis, setPapeis] = useState<Record<string, PapelDaCamada>>({});
  /** O modelo escolhido à mão por camada ('' = sem modelo); a camada que não está aqui fica com o palpite pelo nome. */
  const [escolhaDeModelo, setEscolhaDeModelo] = useState<Record<string, string>>({});
  /** MÓVEL DO BLOCO (12/12/2026): o modelo escolhido à mão por bloco ('' = "—"); o bloco que não está aqui fica com o palpite. */
  const [escolhaDoBloco, setEscolhaDoBloco] = useState<Record<string, string>>({});
  const [mmPorUnidade, setMmPorUnidade] = useState(1000);
  /** LOTE (09/12/2026): o contorno que vira o terreno (índice; null = nenhum) e se os demais viram lotes. */
  const [terrenoEscolhido, setTerrenoEscolhido] = useState<number | null>(0);
  const [criarLotes, setCriarLotes] = useState(false);
  const escolher = useEscolhaOuNulo();
  /** O resultado do último clique na linha do lote ("Camada X passou para Lote/Terreno" / "nenhuma linha perto"). */
  const [avisoDoClique, setAvisoDoClique] = useState<string | null>(null);
  const [modo, setModo] = useState<Modo>('FACES');
  const [espessuraMm, setEspessuraMm] = useState(150);
  /** ESQUADREJAR (09/12/2026): a pessoa decide a cada importação — nada vem marcado. */
  const [escolhaDoEsquadro, setEscolhaDoEsquadro] = useState<EscolhaDoEsquadro>(null);
  const [limiteDoEsquadro, setLimiteDoEsquadro] = useState(LIMITE_DO_ESQUADRO_GRAUS);
  // ⚠️ ORIGEM é o padrão AQUI, e não ARQUIVO como no IFC. As coordenadas de um
  // DXF são onde o desenhista pôs o desenho na prancha, não um lugar do mundo:
  // medido no projeto real da empresa, o desenho está a 3.976.897 mm da origem
  // do arquivo — quase 4 km. O kernel limita coordenada a ±1.000.000 mm, então
  // sem ancorar a importação inteira é RECUSADA. Foi o que o harness achou.
  // L3 (14/12/2026): com origem do projeto, a posição nasce nela; sem, a primeira importação a define.
  const posicao = useOrigemDaImportacao(model, 'ORIGEM');
  const { ancoragem, setAncoragem } = posicao;
  /** "Por um ponto" (L3b): o canto do arquivo (mm do arquivo, na escala) e onde ele cai no desenho (mm do modelo). */
  const [par, setPar] = useState<ParDePontos>({ noArquivo: null, noDesenho: null });
  const [avisoDoPonto, setAvisoDoPonto] = useState<string | null>(null);
  /** Espessuras DESMARCADAS pela pessoa (P2.34) — por arquivo, zera a cada leitura. */
  const [espessurasFora, setEspessurasFora] = useState<Set<number>>(new Set());
  /** PADRÃO ÒPURA (P2.35): ler pelo padrão quando o arquivo o segue; a pessoa pode desligar e ler como DXF comum. */
  const [usarOpura, setUsarOpura] = useState(true);
  const [mostrarRegras, setMostrarRegras] = useState(false);
  /** FUNDO (P2.36): guardar o desenho original por baixo das paredes geradas. Persistido por tela. */
  const [guardarFundo, setGuardarFundo] = usePersistedState<boolean>('blueprint:dxf-fundo', true);
  const [importando, setImportando] = useState(false);
  /** P2.38: quando o desenho veio da prancha de fundo, o deslocamento é o da importação que a criou. */
  const [daPrancha, setDaPrancha] = useState<{ dx: number; dy: number } | null>(null);
  /** P2.38: a prancha ativa tem desenho guardado? `null` = ainda não perguntamos. */
  const [temGuardado, setTemGuardado] = useState<DesenhoDaPrancha | null>(null);
  /** P2.39: o resultado da última conferência de portas. */
  const [conferencia, setConferencia] = useState<ConferenciaDePortas | null>(null);
  // ESQUADRIAS (P2.33): as hipóteses de altura e o teto do vão livre, persistidas por tela.
  const [hip, setHip] = usePersistedState<HipotesesDeEsquadrias>('blueprint:dxf-esquadrias', HIPOTESES_ESQUADRIAS_PADRAO);
  const hipoteses: HipotesesDeEsquadrias = { ...HIPOTESES_ESQUADRIAS_PADRAO, ...hip };
  // ─── PAREADOR (15/12/2026) ──────────────────────────────────────────────────
  /** O que está pareado neste arquivo (lembrado ou da gaveta), chave = `chaveDaEntrada`. */
  const [pareados, setPareados] = useState<Map<string, Destino>>(() => new Map());
  /** O palpite pelo nome desta abertura — para onde volta a camada posta no Automático. */
  const [palpite, setPalpite] = useState<{ camadas: string[]; papeis: Record<string, PapelDaCamada> }>({ camadas: [], papeis: {} });
  const [gavetaAberta, setGavetaAberta] = useState(false);
  /** Os lembrados da organização DONA DO ESTUDO; `lembradosRef` é a leitura em curso (o arquivo pode chegar antes dela). */
  const [lembrados, setLembrados] = useState<Lembrado[]>([]);
  const lembradosRef = useRef<Promise<{ lista: Lembrado[]; erro: string | null }>>(Promise.resolve({ lista: [], erro: null }));
  useEffect(() => {
    if (!organizacaoDoEstudo) {
      lembradosRef.current = Promise.resolve({ lista: [], erro: null });
      setLembrados([]);
      return;
    }
    let vivo = true;
    const leitura = listarPareamentos(organizacaoDoEstudo).then(
      (lista) => ({ lista, erro: null }),
      (e: unknown) => ({ lista: [] as Lembrado[], erro: e instanceof Error ? e.message : String(e) }),
    );
    lembradosRef.current = leitura;
    void leitura.then((r) => {
      if (vivo) setLembrados(r.lista);
    });
    return () => {
      vivo = false;
    };
  }, [organizacaoDoEstudo]);

  // P2.38: ao abrir a tela, ver se a prancha de fundo ativa traz um desenho guardado.
  useEffect(() => {
    let cancelado = false;
    if (!onDesenhoGuardado) return;
    void onDesenhoGuardado().then((d) => {
      if (!cancelado) setTemGuardado(d);
    });
    return () => {
      cancelado = true;
    };
  }, [onDesenhoGuardado]);

  /**
   * As camadas com nome de parede que o desenho guardado tem e que ainda não foram geradas.
   * Lê só a lista de camadas (`lerDxf`), sem medir escala: é o que o aviso precisa.
   */
  const camadasQueFaltam = useMemo(() => {
    if (!temGuardado) return [];
    try {
      const feitas = new Set(camadasDoDesenho(temGuardado));
      // PAREADOR: a camada lembrada como outra coisa não é de parede; a lembrada como parede é, com qualquer nome.
      const papelLembrado = new Map(lembrados.map((l) => [`${l.tipo}:${l.nome}`, l.destino.papel]));
      const porCamada = lerDxf(temGuardado.texto).porCamada;
      const peloNome = new Set(camadasDeParedePeloNome(porCamada));
      return porCamada
        .map((c) => c.camada)
        .filter((c) => {
          const lembrado = papelLembrado.get(chaveDoPareamento('CAMADA', c));
          return (lembrado ? lembrado === 'PAREDE' : peloNome.has(c)) && !feitas.has(c);
        });
    } catch {
      return [];
    }
  }, [temGuardado, lembrados]);

  const preparar = useCallback(async (arquivo: File) => {
    setLendo(true);
    setErro(null);
    setPreparado(null);
    try {
      const ehDwg = /\.dwg$/i.test(arquivo.name);
      const convertido = ehDwg ? await converterDwgParaDxf(arquivo) : null;
      const texto = convertido ? convertido.dxf : await arquivo.text();
      const p = prepararDxf(texto);
      const { lista: lembradosAgora, erro: erroDosLembrados } = await lembradosRef.current;
      setPreparado({
        nomeArquivo: arquivo.name,
        texto,
        ...p,
        ...(convertido ? { dwg: { versao: convertido.versao, release: convertido.release, bytes: convertido.bytes, avisos: convertido.avisos } } : {}),
      });
      // Palpite inicial: as camadas cujo nome diz parede; sem nenhuma, a mais longa. Quem confirma é a pessoa.
      const deParede = palpiteDeCamadas(p.porCamada);
      // PAREADOR: o lembrado da organização do estudo por cima do palpite.
      // Sem camada com nome de parede, o palpite é a de MAIS TRAÇO — que só vale se a organização não lembrar parede.
      aplicarOsLembrados(p, deParede, palpiteDePapeis(p.porCamada, deParede), lembradosAgora, undefined, camadasDeParedePeloNome(p.porCamada).length === 0);
      if (erroDosLembrados) setErro(`Os pareamentos lembrados não foram lidos: ${erroDosLembrados}`);
      setMmPorUnidade(p.escalas[0]?.mmPorUnidade ?? 1000);
      setModo('FACES');
      setEspessurasFora(new Set());
      setEscolhaDoEsquadro(null);
      setUsarOpura(true);
      setDaPrancha(null);
      setPar({ noArquivo: null, noDesenho: null });
      setAvisoDoPonto(null);
      setTerrenoEscolhido(0);
      setCriarLotes(false);
    } catch (e) {
      setErro(e instanceof Error ? e.message : String(e));
    } finally {
      setLendo(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `aplicarOsLembrados` só usa setters e refs.
  }, []);

  /**
   * PAREADOR: o palpite pelo nome e, por cima, o que a organização lembra. `soEstas` ("gerar as que faltam"): parede
   * lembrada fora delas NÃO é marcada — repetiria a parede que já entrou. `deParedeEhOMaisTraco`: o palpite de parede é
   * a camada de mais traço (nenhum nome diz parede) — com parede lembrada ele cai: lembrado → nome → nada.
   */
  function aplicarOsLembrados(
    p: Pick<Preparado, 'porCamada' | 'segmentos' | 'arcos' | 'insercoes'>,
    deParede: string[],
    papeisDoPalpite: Record<string, PapelDaCamada>,
    lista: readonly Lembrado[],
    soEstas?: readonly string[],
    deParedeEhOMaisTraco = false,
  ) {
    const blocosDoArq = blocosDoDesenho(p);
    const entradas = [...p.porCamada.map((c) => ({ tipo: 'CAMADA' as const, nome: c.camada })), ...blocosDoArq.map((b) => ({ tipo: 'BLOCO' as const, nome: b.nome }))];
    const destinos = destinosIniciais(entradas, lista);
    if (soEstas) {
      for (const [k, d] of [...destinos]) if (d.papel === 'PAREDE' && k.startsWith('CAMADA:') && !soEstas.includes(k.slice('CAMADA:'.length))) destinos.delete(k);
    }
    if (deParedeEhOMaisTraco && [...destinos.values()].some((d) => d.papel === 'PAREDE')) {
      deParede = [];
      papeisDoPalpite = palpiteDePapeis(p.porCamada, []);
    }
    const estado = estadoComPareamentos(
      { camadas: deParede, papeis: papeisDoPalpite, escolhaDeModelo: {}, escolhaDoBloco: {} },
      { camadas: deParede, papeis: papeisDoPalpite },
      new Map(),
      destinos,
      p.porCamada,
      blocosDoArq,
    );
    setCamadas(estado.camadas);
    setPapeis(estado.papeis);
    setEscolhaDeModelo(estado.escolhaDeModelo);
    setEscolhaDoBloco(estado.escolhaDoBloco);
    setPalpite({ camadas: deParede, papeis: papeisDoPalpite });
    setPareados(destinos);
  }

  const temOpura = preparado ? temPadraoOpura(preparado) : false;
  const pelaOpura = temOpura && usarOpura;
  const marcadas = new Set(camadas);
  const camadasDoPapel = (papel: PapelDaCamada) => Object.keys(papeis).filter((c) => papeis[c] === papel && !marcadas.has(c));
  // MODELO DA CAMADA (09/12/2026): a escolha à mão, senão o palpite pelo nome — sempre da categoria do papel.
  // Parede (13/12/2026): a camada marcada como parede — ou, no padrão ÒPURA, a `OPURA-PAREDE-<mm>` — pareia modelo de parede.
  const modeloDaCamada = (camada: string): ModeloDaImportacao | null => {
    const ehDeParede = pelaOpura ? CAMADA_PAREDE_OPURA.test(camada) : marcadas.has(camada);
    const papel = ehDeParede ? 'PAREDE' : marcadas.has(camada) ? undefined : papeis[camada];
    const categoria = papel ? categoriaDoPapel(papel) : null;
    if (!modelos || !categoria) return null;
    const id = camada in escolhaDeModelo ? escolhaDeModelo[camada] : palpiteDeModelo(camada, categoria, modelos);
    return (id && modelos.find((m) => m.id === id && m.categoria === categoria)) || null;
  };
  /** O seletor "Modelo" de uma camada: a escolha à mão, senão o palpite; só os modelos da categoria do papel. */
  const seletorDeModelo = (camada: string, papel: string) => (
    <select
      value={modeloDaCamada(camada)?.id ?? ''}
      onChange={(e) => setEscolhaDeModelo((atual) => ({ ...atual, [camada]: e.target.value }))}
      aria-label={`Modelo da camada ${camada}`}
      className="h-9 w-48 shrink-0 rounded-[6px] border border-gray-300 bg-white px-2 text-sm text-slate-800 enabled:hover:border-gray-400"
    >
      <option value="">—</option>
      {(modelos ?? []).filter((m) => m.categoria === papel).map((m) => (
        <option key={m.id} value={m.id}>{m.nome}</option>
      ))}
    </select>
  );
  /** A esquadria pega o modelo da primeira camada dela (arco, traços da janela) pareada com um da mesma categoria. */
  const modeloDaAbertura = (ab: { kind: string; camadas?: string[] }): ModeloDeEsquadriaDaImportacao | null => {
    if (ab.kind === 'passage') return null;
    const categoria = ab.kind === 'window' ? 'JANELA' : 'PORTA';
    for (const c of ab.camadas ?? []) {
      const m = modeloDaCamada(c);
      if (m && m.categoria === categoria) return m as ModeloDeEsquadriaDaImportacao;
    }
    return null;
  };
  /**
   * PAREADOR (15/12/2026): a porta de CORRER entra com o modelo só quando a camada dela foi PAREADA a porta de correr
   * com um modelo de correr (`kind = 'sliding'`). Sem pareamento, a de correr segue sem modelo, como sempre.
   */
  const modeloDaCorrer = (ab: { camadas?: string[] }): ModeloDeEsquadriaDaImportacao | null => {
    for (const c of ab.camadas ?? []) {
      if (papeis[c] !== 'CORRER' || marcadas.has(c)) continue;
      const m = modeloDaCamada(c);
      if (m && m.categoria === 'PORTA' && m.esquadria.kind === 'sliding') return m as ModeloDeEsquadriaDaImportacao;
    }
    return null;
  };
  // PAREADOR (revisão, 15/12/2026): o aviso do modelo pareado que falta é do cadastro de AGORA — o catálogo pode chegar
  // depois do arquivo, e aí o aviso some e a camada pega o modelo sozinha.
  const avisosDoPareamento = useMemo(() => avisosDeModeloAusente(pareados, new Set((modelos ?? []).map((m) => m.id))), [pareados, modelos]);
  // MÓVEL DO BLOCO (12/12/2026): os blocos do desenho, o modelo de cada um (escolha à mão, senão o palpite) e o
  // desenho SEM os blocos pareados — é ele que o reconhecimento lê: a peça substitui o desenho do bloco.
  const moveis = useMemo(() => modelosDeMovel(modelos ?? []), [modelos]);
  const blocos = useMemo(() => {
    if (!preparado || !modelos) return [];
    const comPalpite = (nome: string) => (palpiteDeModeloDoBloco(nome, moveis) ? 0 : 1);
    return blocosDoDesenho(preparado).sort((a, b) => comPalpite(a.nome) - comPalpite(b.nome) || b.quantas - a.quantas || a.nome.localeCompare(b.nome, 'pt-BR', { numeric: true }));
  }, [preparado, modelos, moveis]);
  // PAREADOR (15/12/2026): o que a gaveta lista — as camadas (fora do Padrão ÒPURA, que tem os seletores dele) e TODOS
  // os blocos do desenho, com ou sem modelo de móvel no cadastro (Só fundo vale para qualquer bloco).
  const blocosDoArquivo = useMemo(() => (preparado ? blocosDoDesenho(preparado) : []), [preparado]);
  const camadasDaGaveta = preparado && !pelaOpura ? preparado.porCamada.map((c) => ({ nome: c.camada, segmentos: c.segmentos, arcos: c.arcos })) : [];
  const entradasDaGaveta = [...camadasDaGaveta.map((c) => ({ tipo: 'CAMADA' as const, nome: c.nome })), ...blocosDoArquivo.map((b) => ({ tipo: 'BLOCO' as const, nome: b.nome }))];
  const pareadosNoArquivo = entradasDaGaveta.filter((e) => pareados.has(chaveDaEntrada(e.tipo, e.nome))).length;
  /** "Automático: …" — o que o PALPITE pelo nome faz com a camada/bloco que não está pareado. */
  const textoDoAutomatico = (tipo: 'CAMADA' | 'BLOCO', nome: string): string => {
    if (tipo === 'BLOCO') {
      const id = moveis.length > 0 ? palpiteDeModeloDoBloco(nome, moveis) : null;
      const m = id ? moveis.find((x) => x.id === id) : null;
      return m ? `Automático: ${m.nome}` : 'Automático: desenho do bloco';
    }
    const papel = palpite.camadas.includes(nome) ? 'PAREDE' : palpite.papeis[nome];
    if (!papel) return 'Automático: fundo';
    const categoria = categoriaDoPapel(papel);
    const id = modelos && categoria ? palpiteDeModelo(nome, categoria, modelos) : null;
    const m = id ? modelos!.find((x) => x.id === id) : null;
    return `Automático: ${ROTULO_DO_PAPEL[papel]}${m ? ` · ${m.nome}` : ''}`;
  };
  /** "Aplicar e reconhecer": o estado do painel passa a seguir a gaveta; com "Lembrar", grava só o mexido. */
  async function aplicarPareamentos(r: { destinos: Map<string, Destino>; mexidos: Map<string, Destino | 'AUTOMATICO'>; lembrar: boolean }) {
    if (!preparado) return;
    const estado = estadoComPareamentos({ camadas, papeis, escolhaDeModelo, escolhaDoBloco }, palpite, pareados, r.destinos, camadasDaGaveta.map((c) => ({ camada: c.nome })), blocosDoArquivo);
    setCamadas(estado.camadas);
    setPapeis(estado.papeis);
    setEscolhaDeModelo(estado.escolhaDeModelo);
    setEscolhaDoBloco(estado.escolhaDoBloco);
    setPareados(r.destinos);
    setGavetaAberta(false);
    if (!r.lembrar || !organizacaoDoEstudo || r.mexidos.size === 0) return;
    const { gravar, apagar } = oQueGravar(r.mexidos, entradasDaGaveta);
    if (gravar.length + apagar.length === 0) return;
    try {
      await gravarPareamentos(organizacaoDoEstudo, gravar, apagar);
      // A próxima abertura (outro arquivo, a prancha guardada) já vê o que acabou de ser lembrado.
      const fora = new Set([...gravar, ...apagar].map((l) => `${l.tipo}:${l.nome}`));
      const lista = [...lembrados.filter((l) => !fora.has(`${l.tipo}:${l.nome}`)), ...gravar];
      setLembrados(lista);
      lembradosRef.current = Promise.resolve({ lista, erro: null });
    } catch (e) {
      setErro(`Os pareamentos não foram lembrados: ${e instanceof Error ? e.message : String(e)}`);
    }
  }
  const modeloDoBloco = (nome: string): ModeloDeMovelDaImportacao | null => {
    if (moveis.length === 0) return null;
    const id = nome in escolhaDoBloco ? escolhaDoBloco[nome] : palpiteDeModeloDoBloco(nome, moveis);
    return (id && moveis.find((m) => m.id === id)) || null;
  };
  const chaveDosPareados = blocos.filter((b) => modeloDoBloco(b.nome)).map((b) => b.nome).join('\u0000');
  /** Sem os blocos pareados a móvel: é o desenho do FUNDO (a peça toma o lugar do bloco). */
  const semMoveis = useMemo(() => {
    if (!preparado || !chaveDosPareados) return preparado;
    const pareados = new Set(chaveDosPareados.split('\u0000'));
    const fora = (t: { bloco?: string }) => !!t.bloco && pareados.has(t.bloco);
    return { ...preparado, segmentos: preparado.segmentos.filter((s) => !fora(s)), arcos: preparado.arcos.filter((a) => !fora(a)) };
  }, [preparado, chaveDosPareados]);
  // PAREADOR — SÓ FUNDO (15/12/2026): a camada ou o bloco pareado a Só fundo sai do RECONHECIMENTO (nem o nome vale) e
  // fica no desenho de fundo.
  const camadasSoFundo = Object.keys(papeis).filter((c) => papeis[c] === 'FUNDO').sort().join('\u0000');
  const blocosSoFundo = [...pareados].filter(([k, d]) => k.startsWith('BLOCO:') && d.papel === 'FUNDO').map(([k]) => k.slice('BLOCO:'.length)).sort().join('\u0000');
  const lido = useMemo(() => {
    if (!semMoveis || (!camadasSoFundo && !blocosSoFundo)) return semMoveis;
    const camadasFora = new Set(camadasSoFundo ? camadasSoFundo.split('\u0000') : []);
    const blocosFora = new Set(blocosSoFundo ? blocosSoFundo.split('\u0000') : []);
    const fora = (t: { camada: string; bloco?: string }) => camadasFora.has(t.camada) || (!!t.bloco && blocosFora.has(t.bloco));
    return { ...semMoveis, segmentos: semMoveis.segmentos.filter((s) => !fora(s)), arcos: semMoveis.arcos.filter((a) => !fora(a)) };
  }, [semMoveis, camadasSoFundo, blocosSoFundo]);
  const daCamada = lido && !pelaOpura ? lido.segmentos.filter((s) => marcadas.has(s.camada)) : [];
  // ⚠️ A limpeza vale só para o caminho das FACES: é lá que a mesma parede pode
  // ser pareada duas vezes. Na camada de eixo cada traço é um traço, e remover
  // qualquer coisa seria apagar o que o desenhista desenhou.
  const bruto: ParedeDoDxf[] =
    daCamada.length === 0
      ? []
      : modo === 'EIXOS'
        ? paredesDeEixos(daCamada, mmPorUnidade, espessuraMm)
        : paredesDasCamadas(daCamada, camadas, mmPorUnidade);
  const limpo = modo === 'EIXOS' ? { paredes: bruto, removidas: 0 } : tirarDuplicadas(bruto);
  const nivel = model.levels.find((l) => l.id === levelIdAtivo) ?? null;
  // FILTRO DE ESPESSURAS (P2.34): o pareamento de faces acha "parede" em qualquer par de linhas
  // paralelas a 5–50 cm — grade de vaga, escada, projeção de telhado. Medido no projeto real:
  // 33 espessuras diferentes, e as de 50–90 mm eram tudo menos parede. Quem escolhe é a pessoa.
  const porEspessura = [...limpo.paredes.reduce((m, p) => {
    const e = m.get(p.espessuraMm) ?? { paredes: 0, comprimentoMm: 0 };
    e.paredes++;
    e.comprimentoMm += p.comprimentoMm;
    return m.set(p.espessuraMm, e);
  }, new Map<number, { paredes: number; comprimentoMm: number }>()).entries()]
    .map(([espessuraMm, v]) => ({ espessuraMm, ...v }))
    .sort((a, b) => a.espessuraMm - b.espessuraMm);
  const comprimentoBruto = porEspessura.reduce((s, e) => s + e.comprimentoMm, 0);
  const filtradas = limpo.paredes.filter((p) => !espessurasFora.has(p.espessuraMm));
  const dxDaRegiao = daPrancha?.dx ?? 0;
  const dyDaRegiao = daPrancha?.dy ?? 0;
  // ESQUADRIAS (P2.33): porta pelo arco, janela pelo símbolo, vão livre pelo buraco — em cima das paredes limpas e filtradas.
  // PADRÃO ÒPURA (P2.35): lido, não reconhecido — o mesmo `paredes` de saída, mais os ambientes.
  const opura = preparado && pelaOpura ? lerPadraoOpura(preparado, nivel?.defaultHeightMm ?? 2800, hipoteses) : null;
  const esquadrias = opura
    ? { paredes: opura.paredes, resumo: opura.resumo }
    : preparado && !pelaOpura
      ? aberturasDoDxf(filtradas, lido!, mmPorUnidade, camadas, nivel?.defaultHeightMm ?? 2800, hipoteses, { janela: camadasDoPapel('JANELA'), porta: camadasDoPapel('PORTA'), abrir: camadasDoPapel('ABRIR'), correr: camadasDoPapel('CORRER') }, { esquadrejarGraus: grausDoEsquadro(escolhaDoEsquadro, limiteDoEsquadro) })
      : { paredes: [], resumo: { portas: 0, janelas: 0, vaos: 0, arcosSemParede: 0, tocosDeBatente: 0, encostadas: 0, pontasSoltas: 0, cantosFechados: 0, arcosSemVao: 0, portasNoCanto: 0, janelasPeloSimbolo: 0, simbolosDeJanelaIgnorados: 0, correr: 0, vaosLargosDemais: 0, larguraDivergente: [] } };
  // REGIÃO (P2.38): gera só o que está dentro do retângulo marcado no desenho. O critério é o ponto
  // MÉDIO da parede: uma parede que atravessa a borda pertence a quem tem a maior parte dela.
  const dentroDaRegiao = (p: { a: { x: number; y: number }; b: { x: number; y: number } }) => {
    if (!regiao) return true;
    const mx = (p.a.x + p.b.x) / 2 + dxDaRegiao;
    const my = (p.a.y + p.b.y) / 2 + dyDaRegiao;
    return mx >= Math.min(regiao.x0, regiao.x1) && mx <= Math.max(regiao.x0, regiao.x1) && my >= Math.min(regiao.y0, regiao.y1) && my <= Math.max(regiao.y0, regiao.y1);
  };
  const paredes = esquadrias.paredes.filter(dentroDaRegiao);
  // O modelo diz uma largura e o vão mede outra (mais que a folga da largura pelo nome): fica o vão, e o resumo aponta.
  const modeloDivergente = modelos
    ? paredes.flatMap((p) =>
        p.aberturas.flatMap((ab) => {
          const m = modeloDaAbertura(ab);
          return m && Math.abs(m.esquadria.widthMm - ab.widthMm) > LARGURA_DO_NOME_FOLGA_MM ? [{ nome: m.nome, medidaMm: ab.widthMm }] : [];
        }),
      )
    : [];
  // MODELO DE PAREDE (13/12/2026): a parede entra com as camadas do modelo da camada dela; a medida difere (> 5 mm): o resumo aponta.
  const modeloDaParede = (p: { camada: string }) => {
    const m = modeloDaCamada(p.camada);
    return m?.categoria === 'PAREDE' ? (m as ModeloDeParedeDaImportacao) : null;
  };
  const paredeDivergente = modelos
    ? paredes.flatMap((p) => {
        const m = modeloDaParede(p);
        return m && camposDaParedePeloModelo(m, p.espessuraMm).divergente ? [{ nome: m.nome, medidaMm: p.espessuraMm }] : [];
      })
    : [];
  // ESQUADREJAR (09/12/2026): perguntado só quando há parede reconhecida e fora do Padrão ÒPURA (eixos exatos).
  const perguntarEsquadro = !pelaOpura && paredes.length > 0;
  const faltaEscolherEsquadro = perguntarEsquadro && escolhaDoEsquadro === null;
  const resultadoDoEsquadro = 'esquadro' in esquadrias ? (esquadrias.esquadro ?? null) : null;
  // GUARDA-CORPO E MURO (02/12/2026): pela linha da camada, no mesmo lote e com a mesma região.
  // As 3–4 linhas do MESMO guarda-corpo viram um só (05/12/2026: o tipo v3 dava 27 trechos para 12).
  const guardaCorpos = lido && !pelaOpura ? juntarTrechosParalelos(trechosDasCamadas(lido.segmentos, camadasDoPapel('GUARDA_CORPO'), mmPorUnidade, FAIXA_DO_GUARDA_CORPO), FAIXA_DO_GUARDA_CORPO.espessuraMaxMm).filter(dentroDaRegiao) : [];
  // LOTE (09/12/2026): as linhas das camadas Lote/Terreno, em mm do arquivo aferido (o deslocamento entra depois).
  const camadasDoLote = camadasDoPapel('TERRENO').join('\u0000');
  const segmentosDoLote = useMemo(() => {
    if (!lido || pelaOpura || !camadasDoLote) return [];
    const doLote = new Set(camadasDoLote.split('\u0000'));
    return lido.segmentos
      .filter((s) => doLote.has(s.camada))
      .map((s) => ({ a: { x: s.a.x * mmPorUnidade, y: s.a.y * mmPorUnidade }, b: { x: s.b.x * mmPorUnidade, y: s.b.y * mmPorUnidade } }));
  }, [lido, pelaOpura, camadasDoLote, mmPorUnidade]);
  // MURO NA DIVISA (14/12/2026): a linha solta a 150 da divisa é a face de DENTRO — o muro é a faixa até a divisa.
  const muros = lido && !pelaOpura ? encostarMuroNaDivisa(trechosDasCamadas(lido.segmentos, camadasDoPapel('MURO'), mmPorUnidade, FAIXA_DO_MURO), segmentosDoLote, FAIXA_DO_MURO).filter(dentroDaRegiao) : [];
  // MÓVEL DO BLOCO: uma peça por INSERT pareado, com o centro dentro da região (como o ponto médio da parede).
  const pecasNaRegiao = preparado ? pecasDosBlocos(preparado, pelaOpura ? 1 : mmPorUnidade, modeloDoBloco).filter((p) => dentroDaRegiao({ a: p.at, b: p.at })) : [];
  // As linhas do lote → contornos fechados (o maior primeiro). Com região, só os contornos cujo centro cai dentro dela.
  const contornos = useMemo(
    () => (segmentosDoLote.length === 0 ? { aneis: [] as Point[][], abertos: [] as Point[][] } : contornosDosSegmentos(segmentosDoLote)),
    [segmentosDoLote],
  );
  const centroDentro = (anel: readonly Point[]) => {
    const c = { x: anel.reduce((t, p) => t + p.x, 0) / anel.length, y: anel.reduce((t, p) => t + p.y, 0) / anel.length };
    return dentroDaRegiao({ a: c, b: c });
  };
  const aneisDoLote = contornos.aneis.filter(centroDentro);
  const abertosDoLote = contornos.abertos.filter((c) => c.length > 0 && centroDentro(c));
  const terrenoValido = terrenoEscolhido !== null && terrenoEscolhido < aneisDoLote.length ? terrenoEscolhido : null;
  const lotesQueEntram = criarLotes ? aneisDoLote.length - (terrenoValido !== null ? 1 : 0) : 0;
  const doLoteQueEntra = (terrenoValido !== null ? 1 : 0) + lotesQueEntram;
  const foraDaRegiao = esquadrias.paredes.length - paredes.length;
  // ⚠️ Os contadores vêm do que VAI ENTRAR, não do que foi reconhecido: com uma região marcada, as
  // esquadrias das paredes de fora não entram, e anunciá-las prometeria o que não vai acontecer.
  const aberturasQueEntram = paredes.flatMap((p) => p.aberturas as (typeof p.aberturas[number] & { correr?: boolean })[]);
  const contagem = {
    correr: aberturasQueEntram.filter((ab) => ab.correr).length,
    portas: aberturasQueEntram.filter((ab) => ab.kind === 'door' && !ab.correr).length,
    janelas: aberturasQueEntram.filter((ab) => ab.kind === 'window').length,
    vaos: aberturasQueEntram.filter((ab) => ab.kind === 'passage').length,
  };
  const totalDeAberturas = aberturasQueEntram.length;

  const pegada = caixaDePontos([...[...paredes, ...guardaCorpos, ...muros].flatMap((p) => [p.a, p.b]), ...aneisDoLote.flat(), ...pecasNaRegiao.map((p) => p.at)]);
  const desloc = deslocamentoDaImportacao(ancoragem, pegada, caixaDoDesenho(model), posicao.origem, par);
  // P2.38: o desenho da prancha entra onde a planta de fundo está — é o que faz o gerado cair em cima dela.
  // MILÍMETRO INTEIRO (14/12/2026): o deslocamento da prancha vem da calibração em pixel e é fracionado (−145,66…); a
  // parede gravava a fração e as varandas do Garden não fechavam. O kernel também arredonda; aqui é para a PRÉVIA ser
  // exatamente o que entra.
  const dx = Math.round((daPrancha ?? desloc).dx);
  const dy = Math.round((daPrancha ?? desloc).dy);
  // Gerar de novo pela prancha (P2.38) depois de uma importação que já trouxe os móveis: a mesma peça (mesmo modelo,
  // até 5 cm do mesmo centro, no pavimento) não entra outra vez.
  const pecasQueEntram = pecasNaRegiao.filter((p) => !levelIdAtivo || !jaNoLugar(model, levelIdAtivo, { x: p.at.x + dx, y: p.at.y + dy }, p.modelo.nome));
  const pecasJaNoDesenho = pecasNaRegiao.length - pecasQueEntram.length;
  const medidaDoBlocoDivergente = pecasQueEntram.filter(medidaDivergente).map((p) => ({ nome: p.modelo.nome, caixa: p.caixa }));
  const outrosElementos = guardaCorpos.length + muros.length + pecasQueEntram.length;
  // ⚠️ O kernel recusa coordenada além de ±1.000.000 mm, e a recusa vem de dentro do lote: o editor
  // inteiro caía de volta para a lista. Medido no projeto real da empresa, o desenho está a 3.976.897 mm
  // da origem do arquivo — "manter as coordenadas" é um clique que derrubava a tela.
  const aneisNoModelo = aneisDoLote.map((anel) => anel.map((p) => ({ x: Math.round(p.x + dx), y: Math.round(p.y + dy) })));
  const chaveDaPrevia = JSON.stringify(aneisNoModelo);
  // As paredes no lugar exato em que o Importar as põe (o mesmo `+ dx/dy` do `AddWall`).
  usePreviaDasParedes(paredes.map((p) => ({ a: { x: p.a.x + dx, y: p.a.y + dy }, b: { x: p.b.x + dx, y: p.b.y + dy }, espessuraMm: Math.max(1, p.espessuraMm) })), onPreviaDasParedes);
  // A PRÉVIA no desenho (tracejada, a mesma da subdivisão): pela chave, para o editor não redesenhar em laço.
  useEffect(() => {
    if (!onPreviaDoLote) return;
    const aneis = JSON.parse(chaveDaPrevia) as Point[][];
    onPreviaDoLote(aneis.length > 0 ? aneis : null);
  }, [chaveDaPrevia, onPreviaDoLote]);
  useEffect(() => () => onPreviaDoLote?.(null), [onPreviaDoLote]);
  // O CLIQUE NA LINHA DO LOTE: o ponto do modelo volta ao arquivo (− deslocamento, ÷ unidade) e a camada da linha
  // mais perto (até 50 cm) ganha o papel. Pelo `seq`: o mesmo clique não é aplicado duas vezes.
  const seqDoClique = pontoClicado?.seq ?? 0;
  useEffect(() => {
    if (!pontoClicado || !preparado || !daPrancha) return;
    const segsNoModelo = preparado.segmentos.map((s) => ({
      a: { x: s.a.x * mmPorUnidade + daPrancha.dx, y: s.a.y * mmPorUnidade + daPrancha.dy },
      b: { x: s.b.x * mmPorUnidade + daPrancha.dx, y: s.b.y * mmPorUnidade + daPrancha.dy },
    }));
    const i = segmentoMaisPerto(segsNoModelo, pontoClicado.p, 500);
    if (i < 0) {
      setAvisoDoClique('Nenhuma linha perto do clique — aproxime o zoom e clique em cima da linha do lote.');
      return;
    }
    const camada = preparado.segmentos[i].camada;
    setCamadas((atual) => atual.filter((c) => c !== camada));
    setPapeis((atual) => ({ ...atual, [camada]: 'TERRENO' }));
    // Apontar é parear (um lugar só): a gaveta mostra a camada como Lote/terreno.
    setPareados((atual) => new Map(atual).set(chaveDaEntrada('CAMADA', camada), { papel: 'TERRENO', modeloId: null }));
    setAvisoDoClique(`Camada ${camada} passou para Lote/Terreno.`);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- só o clique novo (seq) dispara; o resto é lido no momento.
  }, [seqDoClique]);
  // "POR UM PONTO" (L3b): o clique na PRÉVIA volta ao arquivo pelo deslocamento dela e encaixa no canto do arquivo mais
  // perto (até 50 cm) — a prévia não tem ímã, e errar o canto por centímetros deslocaria o arquivo inteiro por eles. O
  // clique no DESENHO já vem com o ímã do editor. Pelo `seq`, como o da linha do lote.
  const seqDoPonto = pontoDoAlinhamento?.seq ?? 0;
  useEffect(() => {
    if (!pontoDoAlinhamento || !preparado || daPrancha) return;
    const { qual, p } = pontoDoAlinhamento;
    if (qual === 'DESENHO') {
      setPar((a) => ({ ...a, noDesenho: p }));
      return;
    }
    const noArquivo = { x: p.x - dx, y: p.y - dy };
    const cantos = [
      ...preparado.segmentos.flatMap((s) => [s.a, s.b]).map((q) => ({ x: q.x * mmPorUnidade, y: q.y * mmPorUnidade })),
      ...paredes.flatMap((w) => [w.a, w.b]),
      ...aneisDoLote.flat(),
    ];
    const canto = verticeMaisPerto(cantos, noArquivo, 500);
    setPar((a) => ({ ...a, noArquivo: canto ?? { x: Math.round(noArquivo.x), y: Math.round(noArquivo.y) } }));
    setAvisoDoPonto(canto ? null : 'Nenhum canto do arquivo a até 50 cm do clique: ficou o ponto clicado. Aproxime o zoom e clique em cima do canto.');
    // eslint-disable-next-line react-hooks/exhaustive-deps -- só o clique novo (seq) dispara; o resto é lido no momento.
  }, [seqDoPonto]);
  // O ponto do arquivo é medido na escala do momento: trocar a unidade o invalida.
  useEffect(() => {
    setPar((a) => (a.noArquivo ? { ...a, noArquivo: null } : a));
  }, [mmPorUnidade]);
  // O lote é do ESTUDO (L1, 14/12/2026): o de outro pavimento também conta.
  const jaTemTerreno = useMemo(() => loteDoEstudo(model) !== null, [model]);
  const longe = !!pegada && Math.max(Math.abs(pegada.minX), Math.abs(pegada.maxX), Math.abs(pegada.minY), Math.abs(pegada.maxY)) > 900_000;
  // O MESMO limite onde o desenho CAI (L3b): pela origem do projeto ou por um ponto, um arquivo de outro sistema pode
  // cair a quilômetros do zero — e o kernel recusaria a importação inteira.
  const longeNaPosicao = !daPrancha && ancoragem !== 'ARQUIVO' && !!pegada && Math.max(Math.abs(pegada.minX + dx), Math.abs(pegada.maxX + dx), Math.abs(pegada.minY + dy), Math.abs(pegada.maxY + dy)) > 900_000;
  const faltaOPar = !daPrancha && ancoragem === 'POR_UM_PONTO' && !(par.noArquivo && par.noDesenho);

  const espessuras = [...new Set(paredes.map((p) => p.espessuraMm))].sort((a, b) => a - b);
  const comprimentoTotal = paredes.reduce((s, p) => s + p.comprimentoMm, 0);
  // FUNDO (P2.36): o plano do raster (tamanho e resolução), sem desenhar — só para o relatório.
  const opcoesDoFundo = preparado ? { mmPorUnidade: pelaOpura ? 1 : mmPorUnidade, dx, dy, camadaDestaque: pelaOpura ? null : camadas } : null;
  const planoDoFundo = preparado && opcoesDoFundo && onFundo && guardarFundo && !daPrancha ? planejarFundo(semMoveis!, opcoesDoFundo) : null;

  async function importar() {
    if (!levelIdAtivo || paredes.length + outrosElementos + doLoteQueEntra === 0 || !nivel || importando || faltaEscolherEsquadro) return;
    // LOTE (L1, 14/12/2026): a pergunta única, olhando o estudo inteiro, ANTES de qualquer coisa entrar (guia §14).
    // Sem provedor de escolha (painel sozinho, em teste) o lote atual fica e o do arquivo não entra.
    let decisaoDoLote: DecisaoDoLote = { substituir: false, apagarMuros: false };
    let semOLote = false;
    if (terrenoValido !== null && jaTemTerreno) {
      const d = await decidirSobreOLote(model, escolher, { levelIdNovo: levelIdAtivo, nomeDoPavimentoNovo: nivel.name });
      if (d === null) return;
      if (d === 'MANTER') semOLote = true;
      else decisaoDoLote = d;
    }
    // FUNDO (P2.36) primeiro: se o raster falhar, as paredes entram do mesmo jeito, com o aviso.
    let avisoDoFundo: string | null = null;
    if (preparado && opcoesDoFundo && onFundo && guardarFundo && !daPrancha) {
      setImportando(true);
      try {
        // O fundo também sai SEM os blocos pareados: a peça toma o lugar do desenho (o DXF guardado segue inteiro).
        // "Só fundo" (pareador) fica no fundo: é o desenho SEM móveis, não o do reconhecimento.
        const r = await rasterizarDxf(semMoveis ?? preparado, opcoesDoFundo);
        if (!r) avisoDoFundo = 'O desenho original não pôde ser rasterizado neste navegador; as paredes entraram sem a planta de fundo.';
        // O DESENHO vai junto (P2.38): é ele que permite gerar de novo sem apontar o arquivo.
        else if (!(await onFundo(r.blob, preparado.nomeArquivo, r.plano.underlay, r.plano.larguraPx, { v: 1, nomeArquivo: preparado.nomeArquivo, mmPorUnidade, camada: camadas[0] ?? '', camadas, modo, espessuraMm, dx, dy, texto: preparado.texto }))) avisoDoFundo = 'As paredes entraram, mas a planta de fundo não foi guardada — veja o painel Planta de fundo.';
      } catch (e) {
        avisoDoFundo = `As paredes entraram, mas a planta de fundo não foi guardada: ${e instanceof Error ? e.message : String(e)}`;
      } finally {
        setImportando(false);
      }
    }
    const comandos: Command[] = [];
    for (const p of paredes) {
      // ESQUADRIAS (P2.33): o vão aponta para a parede pelo `uid` — o `id` só existe depois do lote (o truque da P2.29).
      const uid = novoUid();
      const heightMm = nivel.defaultHeightMm;
      comandos.push({
        type: 'AddWall',
        levelId: levelIdAtivo,
        // O deslocamento é aplicado AQUI, no ponto: o que entra é parede igual
        // à desenhada à mão, e tem de poder ser movida depois.
        a: { x: p.a.x + dx, y: p.a.y + dy },
        b: { x: p.b.x + dx, y: p.b.y + dy },
        thicknessMm: Math.max(1, p.espessuraMm),
        // O DXF é um desenho de PLANTA: ele não sabe altura nenhuma. O
        // pé-direito do nível é a única outra coisa que o desenho sabe.
        heightMm,
        uid,
        // MODELO DE PAREDE (13/12/2026): as camadas (a espessura vira a soma) e o nome do modelo da camada.
        ...(() => {
          const m = modeloDaParede(p);
          return m ? camposDaParedePeloModelo(m, p.espessuraMm).campos : {};
        })(),
      });
      const L = Math.round(Math.hypot(p.b.x - p.a.x, p.b.y - p.a.y));
      for (const ab of p.aberturas) {
        if (ab.offsetMm < 0 || ab.offsetMm + ab.widthMm > L) continue;
        const sillMm = Math.max(0, Math.min(ab.sillMm, heightMm - 1));
        // PADRÃO ÒPURA (P2.35): porta de correr e o TIPO do bloco viram `sliding` e `esquadria.nome`.
        const opuraAb = ab as typeof ab & { correr?: boolean; tipo?: string; modeloEscrito?: ModeloDeCorrer; folhasEscritas?: number };
        const kind = opuraAb.correr ? 'sliding' : ab.kind;
        // MODELO DA CAMADA (09/12/2026): nome, item, altura, peitoril (e as folhas, se do mesmo tipo); a largura é a do vão.
        const modelo = kind === 'passage' ? null : opuraAb.correr ? modeloDaCorrer(ab) : modeloDaAbertura(ab);
        comandos.push({
          type: 'AddOpening',
          wallId: '',
          wallUid: uid,
          kind,
          // O MODELO (0.110.0): o nome escrito (bloco, depois camada); sem ele, a largura — acima de 1,20 m,
          // duas folhas; até lá, de deslizar. O padrão ÒPURA (`OPURA-CORRER`) não escreve modelo: largura.
          // "3 folhas"/"4 folhas" no nome (05/12/2026): de correr com essas folhas.
          ...(opuraAb.correr ? camposDaCorrerImportada(opuraAb) : {}),
          offsetMm: ab.offsetMm,
          widthMm: ab.widthMm,
          heightMm: Math.max(1, Math.min(ab.heightMm, heightMm - sillMm)),
          sillMm,
          ...(ab.hingeAtStart !== undefined ? { hingeAtStart: ab.hingeAtStart } : {}),
          ...(ab.swingReversed !== undefined ? { swingReversed: ab.swingReversed } : {}),
          ...(opuraAb.tipo && ab.kind !== 'passage' ? { esquadria: { nome: opuraAb.tipo, itemCode: '', descricao: '' } } : {}),
          ...(modelo ? camposDaAberturaPeloModelo(modelo, heightMm) : {}),
        });
      }
    }
    // Varanda (07/12/2026): o traço do gradil entra na LINHA da parede da fachada, com a espessura dela — senão fica fora
    // das faces e o ambiente da varanda fecha torto (`comandoDoGuardaCorpoImportado`).
    const paredesDoLote = paredes.map((p) => ({ a: { x: p.a.x + dx, y: p.a.y + dy }, b: { x: p.b.x + dx, y: p.b.y + dy }, thicknessMm: Math.max(1, p.espessuraMm) }));
    // Com modelo (09/12/2026): as propriedades e o nome dele; a espessura MEDIDA (na linha da parede, no par de faces) manda.
    for (const g of guardaCorpos) {
      const cmd = comandoDoGuardaCorpoImportado(levelIdAtivo, [{ x: g.a.x + dx, y: g.a.y + dy }, { x: g.b.x + dx, y: g.b.y + dy }], paredesDoLote);
      const modelo = modeloDaCamada(g.camada);
      comandos.push(
        modelo?.categoria === 'GUARDA_CORPO' && cmd.type === 'AddGuardaCorpo'
          ? { ...cmd, ...camposDoGuardaCorpo(modelo.propriedades), ...(cmd.espessuraMm !== undefined ? { espessuraMm: cmd.espessuraMm } : {}), modelo: modelo.nome }
          : cmd,
      );
    }
    for (const m of muros) {
      const modelo = modeloDaCamada(m.camada);
      comandos.push({
        type: 'AddMuro',
        levelId: levelIdAtivo,
        tipo: 'ALVENARIA',
        pontos: [{ x: m.a.x + dx, y: m.a.y + dy }, { x: m.b.x + dx, y: m.b.y + dy }],
        ...(modelo?.categoria === 'MURO' ? { ...camposDoMuro(modelo.propriedades), modelo: modelo.nome } : {}),
        ...(m.espessuraMm ? { espessuraMm: m.espessuraMm } : {}),
      });
    }
    // MÓVEL DO BLOCO (12/12/2026): a peça com o modelo, no centro do bloco e com o giro do INSERT.
    for (const p of pecasQueEntram) comandos.push(comandoDaPeca(levelIdAtivo, p, dx, dy));
    // PADRÃO ÒPURA (P2.35): o nome do ambiente nasce no ponto do texto, no mesmo lote das paredes.
    for (const amb of opura?.ambientes ?? []) {
      comandos.push({ type: 'PlaceSpaceLabel', levelId: levelIdAtivo, at: { x: amb.at.x + dx, y: amb.at.y + dy }, name: amb.nome });
    }
    if (doLoteQueEntra > 0 && !semOLote) {
      comandos.push(...comandosDoLoteImportado(model, levelIdAtivo, aneisNoModelo, { terreno: terrenoValido, criarLotes, ...decisaoDoLote }));
    }
    // L3: a primeira importação define a origem do projeto (a da prancha segue a planta de fundo, que já veio daqui).
    if (!daPrancha && preparado) comandos.push(...posicao.comandosDaOrigem({ dx, dy }, `Importação DXF — ${preparado.nomeArquivo}`));
    onImportar(comandos);
    // GERADO DA PRANCHA (01/12/2026): o desenho guardado passa a lembrar estas camadas também — é o
    // que faz o aviso de "camadas que faltam" sumir depois de gerá-las. Falhar aqui não desfaz nada.
    if (daPrancha && temGuardado && onRegravarDesenho && !pelaOpura) {
      const geradas = [...new Set([...camadasDoDesenho(temGuardado), ...camadas])];
      const novo = { ...temGuardado, camada: geradas[0] ?? '', camadas: geradas };
      setTemGuardado(novo);
      void onRegravarDesenho(novo).catch(() => false);
    }
    setPreparado(null);
    setErro(avisoDoFundo);
  }

  /**
   * P2.38: abre o desenho guardado na prancha de fundo, com os parâmetros da importação que a criou.
   * `soEstas` (01/12/2026): abre com só estas camadas marcadas — "gerar as que faltam", sem repetir
   * as que já entraram (repetir duplicaria as paredes).
   */
  function usarODaPrancha(soEstas?: string[]) {
    if (!temGuardado) return;
    setErro(null);
    try {
      const p = prepararDxf(temGuardado.texto);
      setPreparado({ nomeArquivo: temGuardado.nomeArquivo, texto: temGuardado.texto, ...p });
      const deParede = soEstas ?? camadasDoDesenho(temGuardado);
      // O papel das outras camadas também nasce do nome aqui — sem isto, gerar pela prancha guardada não
      // fazia guarda-corpo nem muro, e (com a esquadria pelo papel) nem janela (02/12/2026).
      // PAREADOR (15/12/2026): e o lembrado da organização por cima.
      aplicarOsLembrados(p, deParede, palpiteDePapeis(p.porCamada, [...new Set([...camadasDoDesenho(temGuardado), ...deParede])]), lembrados, soEstas);
      setMmPorUnidade(temGuardado.mmPorUnidade);
      setModo(temGuardado.modo);
      setEspessuraMm(temGuardado.espessuraMm);
      setEspessurasFora(new Set());
      setEscolhaDoEsquadro(null);
      setUsarOpura(true);
      setDaPrancha({ dx: temGuardado.dx, dy: temGuardado.dy });
      setTerrenoEscolhido(0);
      setCriarLotes(false);
    } catch (e) {
      setErro(e instanceof Error ? e.message : String(e));
    }
  }

  /** P2.39: confere as portas do pavimento contra os arcos do desenho guardado. Só olha. */
  function conferirAsPortas() {
    if (!temGuardado || !levelIdAtivo) return;
    setErro(null);
    try {
      setConferencia(conferirPortas(model, levelIdAtivo, temGuardado));
    } catch (e) {
      setErro(e instanceof Error ? e.message : String(e));
    }
  }

  /** P2.39: aplica os giros — um passo de desfazer, nenhuma geometria muda. */
  function corrigirAsPortas() {
    if (!conferencia || conferencia.corrigir.length === 0) return;
    onImportar(comandosDaCorrecao(conferencia.corrigir));
    setConferencia({ ...conferencia, certas: conferencia.certas + conferencia.corrigir.length, corrigir: [] });
  }

  function baixarTemplate() {
    const blob = new Blob([gerarTemplateOpura()], { type: 'application/dxf' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `padrao-opura-v${VERSAO_DO_PADRAO}.dxf`;
    a.click();
    URL.revokeObjectURL(url);
  }

  const campo = (rotulo: string, chave: keyof Omit<HipotesesDeEsquadrias, 'reconhecerSimbolos'>, min: number) => (
    <label key={chave} className="flex items-center justify-between gap-2 text-xs text-slate-600">
      {rotulo}
      <span className="flex items-center gap-1">
        {/* Em CENTIMETROS (P2.46): altura de porta, peitoril e vao se
            especificam em cm. `min` chega em milimetro, como o valor guardado. */}
        <input
          type="number"
          value={mmParaCm(hipoteses[chave])}
          min={mmParaCm(min)}
          step={1}
          aria-label={rotulo}
          onChange={(e) => setHip({ ...hipoteses, [chave]: Math.max(min, cmParaMm(Number(e.target.value) || 0)) })}
          className="w-20 rounded-md border border-gray-300 px-2 py-1 text-right text-xs text-slate-800 bg-white enabled:hover:border-gray-400"
        />
        <span className="w-6 text-slate-400">cm</span>
      </span>
    </label>
  );

  return (
    <div className="px-4 py-3">
      {!preparado && (
        <>
          <p className="text-xs text-slate-500">
            Traz as paredes de um DXF ou DWG — e as portas (pelo arco da folha), janelas (pelo
            símbolo no vão) e vãos livres. O arquivo não sabe altura: a da parede vem do pé-direito
            do pavimento; a das esquadrias, das hipóteses abaixo. Parede curva não existe no
            desenho: arco só vale como símbolo.
          </p>
          <p className="mt-1 text-[11px] text-slate-400" data-testid="aviso-dwg">
            DWG é convertido para DXF no seu navegador (o arquivo não sai do computador); a versão do arquivo aparece ao lado do nome.
            O caminho inverso não existe: para levar o desenho ao CAD, exporte DXF.
          </p>

          <label
            htmlFor="importar-dxf-arquivo"
            className="mt-2 flex h-8 cursor-pointer items-center justify-center gap-1.5 rounded-[6px] border border-dashed border-slate-300 px-2.5 text-[13px] font-medium text-slate-600 transition-colors hover:border-slate-400 hover:text-slate-800"
          >
            {lendo ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <FileUp className="h-3.5 w-3.5" />}
            {lendo ? 'Lendo…' : 'Escolher arquivo DXF ou DWG'}
          </label>
          <input
            id="importar-dxf-arquivo"
            type="file"
            accept=".dxf,.dwg"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void preparar(f);
              e.target.value = '';
            }}
          />

          {/* ── Gerar de novo, sem o arquivo (P2.38) ─────────────────────── */}
          {temGuardado && (
            <div className="mt-3 rounded-md border border-emerald-200 bg-emerald-50/70 px-2 py-1.5" data-testid="desenho-guardado">
              <p className="text-[11px] font-semibold text-emerald-900">O desenho desta planta de fundo está guardado</p>
              <p className="mt-0.5 text-[10px] text-emerald-900/80">
                {temGuardado.nomeArquivo} · {camadasDoDesenho(temGuardado).length > 1 ? 'camadas' : 'camada'} {camadasDoDesenho(temGuardado).join(', ')} · {temGuardado.mmPorUnidade === 1 ? 'milímetro' : temGuardado.mmPorUnidade === 1000 ? 'metro' : `${temGuardado.mmPorUnidade} mm por unidade`}. Gere de novo com outras
                camadas, outras espessuras ou só de uma região — o que nascer cai em cima da planta de fundo.
              </p>
              {camadasQueFaltam.length > 0 && (
                <div className="mt-1.5 rounded-md border border-amber-300 bg-amber-50 px-2 py-1.5" data-testid="camadas-que-faltam">
                  <p className="flex items-center gap-1 text-[11px] font-semibold text-amber-900">
                    <AlertTriangle className="h-3 w-3" />
                    {camadasQueFaltam.length === 1 ? 'Uma camada de parede ainda não foi gerada' : `${camadasQueFaltam.length} camadas de parede ainda não foram geradas`}
                  </p>
                  <p className="mt-0.5 text-[10px] text-amber-900/80">{camadasQueFaltam.join(', ')}</p>
                  <button
                    type="button"
                    onClick={() => usarODaPrancha(camadasQueFaltam)}
                    className="mt-1 inline-flex h-7 items-center gap-1.5 rounded-[6px] bg-amber-600 px-2.5 text-[12px] font-medium text-white transition-colors hover:bg-amber-700"
                  >
                    <Wand2 className="h-3.5 w-3.5" />
                    Gerar {camadasQueFaltam.length === 1 ? 'a que falta' : 'as que faltam'}
                  </button>
                </div>
              )}
              <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => usarODaPrancha()}
                  className="inline-flex h-7 items-center gap-1.5 rounded-[6px] border border-emerald-300 bg-white px-2 text-[12px] font-medium text-emerald-800 transition-colors hover:bg-emerald-100"
                >
                  <Wand2 className="h-3.5 w-3.5" />
                  Gerar de novo com este desenho
                </button>
                <button
                  type="button"
                  onClick={conferirAsPortas}
                  disabled={!levelIdAtivo}
                  className="inline-flex h-7 items-center gap-1.5 rounded-[6px] border border-emerald-300 bg-white px-2 text-[12px] font-medium text-emerald-800 transition-colors hover:bg-emerald-100 disabled:opacity-40"
                >
                  <DoorOpen className="h-3.5 w-3.5" />
                  Conferir o lado das portas
                </button>
              </div>
              {conferencia && (
                <div className="mt-1.5 rounded-md bg-white/70 px-2 py-1.5" data-testid="conferencia-portas">
                  <p className="text-[11px] text-emerald-900">
                    {conferencia.conferidas === 0
                      ? 'Nenhuma porta do pavimento casou com um arco deste desenho — nada a conferir.'
                      : `${conferencia.conferidas} porta(s) conferida(s) · ${conferencia.certas} com o arco em cima do desenho${conferencia.corrigir.length > 0 ? ` · ${conferencia.corrigir.length} do lado errado` : ''}`}
                    {conferencia.semArco > 0 ? ` · ${conferencia.semArco} sem arco no desenho` : ''}
                  </p>
                  {conferencia.corrigir.length > 0 && (
                    <button
                      type="button"
                      onClick={corrigirAsPortas}
                      className="mt-1 inline-flex h-7 items-center gap-1.5 rounded-[6px] bg-emerald-600 px-2.5 text-[12px] font-medium text-white transition-colors hover:bg-emerald-700"
                    >
                      <Check className="h-3.5 w-3.5" />
                      Corrigir {conferencia.corrigir.length} porta(s)
                    </button>
                  )}
                </div>
              )}
            </div>
          )}

          {/* ── Padrão ÒPURA (P2.35) ─────────────────────────────────────── */}
          <div className="mt-3 rounded-md border border-blue-100 bg-blue-50/60 px-2 py-1.5" data-testid="padrao-opura">
            <p className="text-[11px] font-semibold text-blue-900">Padrão ÒPURA de desenho v{VERSAO_DO_PADRAO}</p>
            <p className="mt-0.5 text-[10px] text-blue-900/80">
              Desenhe no template e a leitura deixa de reconhecer para LER: eixo é parede (espessura pela camada), bloco com atributos é
              porta/janela com largura, altura e peitoril declarados, texto é nome de ambiente.
            </p>
            <div className="mt-1.5 flex items-center gap-2">
              <button
                type="button"
                onClick={baixarTemplate}
                className="inline-flex h-7 items-center gap-1.5 rounded-[6px] border border-blue-300 bg-white px-2 text-[12px] font-medium text-blue-800 transition-colors hover:bg-blue-100"
              >
                <Download className="h-3.5 w-3.5" />
                Baixar template (.dxf)
              </button>
              <button type="button" onClick={() => setMostrarRegras((v) => !v)} className="text-[11px] font-medium text-blue-700 hover:underline" aria-expanded={mostrarRegras}>
                {mostrarRegras ? 'Ocultar regras' : 'Ver as regras'}
              </button>
            </div>
            {mostrarRegras && (
              <ol className="mt-1.5 list-decimal space-y-0.5 pl-4 text-[10px] text-blue-900/80" data-testid="regras-opura">
                {REGRAS_DO_PADRAO.map((r) => (
                  <li key={r}>{r}</li>
                ))}
              </ol>
            )}
          </div>
        </>
      )}

      {erro && <p className="mt-2 text-[11px] text-red-700">{erro}</p>}

      {preparado && (
        <>
          <h4 className="truncate text-xs font-semibold text-slate-700" title={preparado.nomeArquivo}>
            {preparado.nomeArquivo}
          </h4>
          {preparado.dwg && (
            <p className="text-[11px] text-slate-500" data-testid="versao-do-dwg">
              DWG {preparado.dwg.versao} · {preparado.dwg.release} · {(preparado.dwg.bytes / 1024).toFixed(0)} KB, convertido para DXF no seu navegador
              {preparado.dwg.avisos.length > 0 ? ` (o leitor de DWG avisou: ${preparado.dwg.avisos.join(' ')})` : ''}
            </p>
          )}

          {/* ── Padrão ÒPURA detectado (P2.35) ────────────────────────────── */}
          {temOpura && (
            <div className="mt-2 rounded-md border border-blue-200 bg-blue-50 px-2 py-1.5" data-testid="aviso-opura">
              <label className="flex items-center gap-2 text-[11px] font-semibold text-blue-900">
                <input type="checkbox" checked={usarOpura} onChange={(e) => setUsarOpura(e.target.checked)} aria-label="Ler pelo Padrão ÒPURA" className="h-3.5 w-3.5" />
                Arquivo no Padrão ÒPURA — lido, não reconhecido
              </label>
              {opura && (
                <p className="mt-0.5 text-[10px] text-blue-900/80" data-testid="resumo-opura">
                  {opura.resumo.camadas.map((c) => `${c.paredes} parede(s) de ${c.espessuraMm} mm`).join(' · ') || 'nenhuma camada OPURA-PAREDE-*'}
                  {` · ${opura.resumo.portas} porta(s) · ${opura.resumo.janelas} janela(s) · ${opura.resumo.correr} de correr · ${opura.resumo.vaos} vão(s) · ${opura.resumo.ambientes} ambiente(s)`}
                  {opura.resumo.esquadriasSemParede > 0 ? ` · ${opura.resumo.esquadriasSemParede} bloco(s) longe de parede` : ''}
                  {opura.resumo.esquadriasForaDaParede > 0 ? ` · ${opura.resumo.esquadriasForaDaParede} bloco(s) que não coube(ram) na parede` : ''}
                </p>
              )}
              {opura && modelos && opura.resumo.camadas.map((c) => (
                <div key={c.camada} className="mt-1 flex items-center justify-end gap-2 text-xs text-slate-600">
                  <span className="min-w-0 flex-1 truncate" title={c.camada}>{c.camada}</span>
                  <span>Modelo</span>
                  {seletorDeModelo(c.camada, 'PAREDE')}
                </div>
              ))}
            </div>
          )}

          {/* ── PAREADOR (15/12/2026): o que cada camada e cada bloco vira mora na gaveta — um lugar só ── */}
          {(!pelaOpura || blocosDoArquivo.length > 0) && (
            <div className="mt-2" data-testid="pareador-dxf">
              <button
                type="button"
                onClick={() => setGavetaAberta(true)}
                className="flex h-9 w-full items-center justify-between gap-2 rounded-[6px] border border-gray-300 bg-white px-3 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50"
              >
                <span>Parear camadas e blocos</span>
                <span className="text-xs font-normal text-slate-500">· {pareadosNoArquivo} de {camadasDaGaveta.length + blocosDoArquivo.length} pareados</span>
              </button>
              {avisosDoPareamento.length > 0 && (
                <p role="status" className="mt-0.5 text-[11px] text-amber-800">{avisosDoPareamento.join(' · ')}</p>
              )}
            </div>
          )}

          {!pelaOpura && (
            <>
          {/* ── As camadas de parede (várias, 01/12/2026) — escolhidas na gaveta ── */}
          <div className="mt-2" role="group" aria-label="Camadas de parede" data-testid="camadas-dxf">
            <div className="flex items-start justify-between gap-2">
              <span className="min-w-0 text-[11px] font-semibold text-slate-600" data-testid="camadas-de-parede">
                Camadas de parede · {camadas.length} de {preparado.porCamada.length}
                {camadas.length > 0 ? `: ${camadas.join(', ')}` : ''}
              </span>
              {camadasDeParedePeloNome(preparado.porCamada).length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    // As de nome de parede — menos as pareadas a outra coisa —, mais as pareadas a parede.
                    const destino = (c: string) => pareados.get(chaveDaEntrada('CAMADA', c));
                    const peloNome = camadasDeParedePeloNome(preparado.porCamada).filter((c) => !destino(c) || destino(c)!.papel === 'PAREDE');
                    const pareadas = preparado.porCamada.map((c) => c.camada).filter((c) => destino(c)?.papel === 'PAREDE');
                    setCamadas([...new Set([...peloNome, ...pareadas])]);
                  }}
                  className="shrink-0 rounded px-1.5 py-0.5 text-[10px] font-medium text-blue-700 hover:bg-blue-50"
                >
                  As que dizem parede
                </button>
              )}
            </div>
            <p className="mt-0.5 text-[10px] text-slate-400">
              O que cada camada e cada bloco vira (parede, porta, janela, guarda-corpo, muro, lote, móvel ou só fundo), e o modelo, se diz em &quot;Parear camadas e blocos&quot;. O que não for pareado segue o reconhecimento pelo nome.
            </p>
            {daPrancha && onArmarClique && !pelaOpura && (
              <div className="mt-1">
                <button
                  type="button"
                  onClick={onArmarClique}
                  aria-pressed={cliqueArmado}
                  className="inline-flex h-8 items-center gap-1.5 rounded-[6px] border border-gray-300 bg-white px-2.5 text-[13px] font-medium text-slate-700 transition-colors hover:bg-slate-50 aria-pressed:border-blue-500 aria-pressed:text-blue-700"
                >
                  <SquareDashedMousePointer className="h-3.5 w-3.5" />
                  {cliqueArmado ? 'Clique na linha do lote no desenho…' : 'Apontar a linha do lote no desenho'}
                </button>
                {avisoDoClique && (
                  <p className="mt-0.5 text-[11px] text-slate-600" data-testid="clique-camada-lote">{avisoDoClique}</p>
                )}
              </div>
            )}
          </div>

          {/* ── A escala ─────────────────────────────────────────────────── */}
          <label className="mt-2 block text-[11px] font-semibold text-slate-600">
            Unidade do arquivo
            <select
              value={mmPorUnidade}
              onChange={(e) => setMmPorUnidade(Number(e.target.value))}
              aria-label="Unidade em que o arquivo foi desenhado"
              className="mt-0.5 block w-full rounded-md border border-gray-300 px-2 py-1 text-xs text-slate-800 bg-white enabled:hover:border-gray-400"
            >
              {preparado.escalas.map((e) => (
                <option key={e.mmPorUnidade} value={e.mmPorUnidade}>
                  {e.rotulo}
                  {e.paredesPlausiveis > 0
                    ? ` — ${e.paredesPlausiveis} paredes plausíveis`
                    : ' — nenhuma parede plausível'}
                </option>
              ))}
            </select>
          </label>
          <p className="mt-0.5 text-[10px] text-slate-400">
            Medida pelas espessuras que cada unidade produz, e não pelo cabeçalho do
            arquivo: no projeto real da empresa ele declara milímetro e está em metro.
          </p>

          {/* ── O caminho ────────────────────────────────────────────────── */}
          <div className="mt-2 flex gap-1.5">
            {(
              [
                ['FACES', 'Duas faces', 'A parede é o par de traços paralelos — o caso comum.'],
                ['EIXOS', 'Camada de eixo', 'Cada traço já é o eixo de uma parede.'],
              ] as const
            ).map(([valor, rotulo, dica]) => (
              <button
                key={valor}
                type="button"
                onClick={() => setModo(valor)}
                title={dica}
                className={`h-7 flex-1 rounded-[6px] px-2 text-[12px] font-medium transition-colors ${
                  modo === valor
                    ? 'bg-blue-600 text-white'
                    : 'border border-slate-300 text-slate-600 hover:text-slate-800'
                }`}
              >
                {rotulo}
              </button>
            ))}
          </div>

          {modo === 'EIXOS' && (
            <label className="mt-1.5 flex items-center justify-between gap-2 text-xs text-slate-600">
              Espessura
              <span className="flex items-center gap-1">
                <input
                  type="number"
                  value={espessuraMm}
                  min={1}
                  aria-label="Espessura das paredes da camada de eixo"
                  onChange={(e) => setEspessuraMm(Math.max(1, Number(e.target.value) || 0))}
                  className="w-20 rounded-md border border-gray-300 px-2 py-1 text-right text-xs text-slate-800 bg-white enabled:hover:border-gray-400"
                />
                <span className="w-6 text-slate-400">mm</span>
              </span>
            </label>
          )}
          {modo === 'EIXOS' && (
            <p className="mt-0.5 text-[10px] text-slate-400">
              O traço do eixo não carrega espessura — ela não está no arquivo, e por isso é
              perguntada em vez de arbitrada.
            </p>
          )}

            </>
          )}

          {/* ── Esquadrias (P2.33) ───────────────────────────────────────── */}
          <div className="mt-2 rounded-md border border-slate-200 px-2 py-1.5" data-testid="esquadrias-dxf">
            <label className="flex items-center gap-2 text-[11px] font-semibold text-slate-600">
              <input
                type="checkbox"
                checked={hipoteses.reconhecerSimbolos}
                onChange={(e) => setHip({ ...hipoteses, reconhecerSimbolos: e.target.checked })}
                aria-label="Reconhecer portas e janelas pelos símbolos"
                className="h-3.5 w-3.5"
              />
              Reconhecer portas (arco) e janelas (símbolo) em todas as camadas
            </label>
            <div className="mt-1.5 space-y-1">
              {campo('Altura da porta', 'portaAlturaMm', 1)}
              {campo('Peitoril da janela', 'janelaPeitorilMm', 0)}
              {campo('Altura da janela', 'janelaAlturaMm', 1)}
              {campo('Vão livre até', 'vaoLivreMaxMm', 0)}
            </div>
            <p className="mt-1 text-[10px] text-slate-400">
              O DXF é planta: estas alturas são hipóteses, editáveis peça a peça depois. Buraco na parede sem
              símbolo vira vão livre até este tamanho (0 = não emendar); acima, ficam duas paredes.
            </p>
          </div>

          {/* ── Região (P2.38): gerar só um pedaço ───────────────────────── */}
          {daPrancha && onArmarRegiao && (
            <div className="mt-2 rounded-md border border-violet-200 bg-violet-50/60 px-2 py-1.5" data-testid="regiao-dxf">
              <p className="text-[11px] font-semibold text-violet-900">Onde gerar</p>
              <div className="mt-1 flex items-center gap-2">
                <button
                  type="button"
                  onClick={onArmarRegiao}
                  aria-pressed={regiaoArmada}
                  className={`inline-flex items-center gap-1.5 rounded-md border px-2 py-1 text-[12px] font-medium ${regiaoArmada ? 'border-violet-500 bg-violet-100 text-violet-900' : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'}`}
                >
                  <SquareDashedMousePointer className="h-3.5 w-3.5" />
                  {regiaoArmada ? 'Arraste no desenho…' : regiao ? 'Marcar outra região' : 'Marcar região'}
                </button>
                {regiao && onLimparRegiao && (
                  <button type="button" onClick={onLimparRegiao} className="inline-flex items-center gap-1 rounded-md px-1.5 py-1 text-[11px] text-slate-500 hover:bg-slate-100 hover:text-slate-700">
                    <X className="h-3 w-3" />
                    Limpar
                  </button>
                )}
              </div>
              <p className="mt-1 text-[10px] text-violet-900/80">
                {regiao
                  ? `Só as paredes com o meio dentro do retângulo entram${foraDaRegiao > 0 ? ` — ${foraDaRegiao} fora dele` : ''}.`
                  : 'Sem região, o desenho inteiro entra de novo. Marcar um retângulo é o jeito de corrigir um cômodo sem mexer no resto.'}
              </p>
            </div>
          )}

          {/* ── Onde cai ─────────────────────────────────────────────────── */}
          {daPrancha && (
            <p className="mt-2 text-[11px] text-slate-500" data-testid="alinhado-ao-fundo">
              Posição: alinhada à planta de fundo (o deslocamento da importação que a criou).
            </p>
          )}
          {!daPrancha && (
          <label className="mt-2 block text-[11px] font-semibold text-slate-600">
            Posição
            <select
              value={ancoragem}
              onChange={(e) => setAncoragem(e.target.value as AncoragemIfc)}
              aria-label="Onde ancorar o desenho importado"
              className="mt-0.5 block w-full rounded-md border border-gray-300 px-2 py-1 text-xs text-slate-800 bg-white enabled:hover:border-gray-400"
            >
              <OpcaoPontoDeOrigem temOrigem={!!posicao.origem} />
              <option value="ORIGEM">Encostar na origem</option>
              <option value="DESENHO">Centralizar no desenho</option>
              <option value="ARQUIVO">Manter as coordenadas do arquivo</option>
              <OpcaoPorUmPonto />
            </select>
          </label>
          )}
          {!daPrancha && ancoragem === 'POR_UM_PONTO' && (
            <AlinharPorUmPonto
              par={par}
              onPar={(p) => {
                setPar(p);
                setAvisoDoPonto(null);
              }}
              pontoArmado={pontoArmado}
              onArmarPonto={onArmarPonto}
              aviso={avisoDoPonto}
            />
          )}
          {longeNaPosicao && (
            <p className="mt-0.5 text-[10px] font-medium text-red-700" data-testid="aviso-longe-posicao">
              Nesta posição o desenho cairia a mais de 900 m do zero, e acima de 1.000 m o desenho recusa a importação —
              confira {ancoragem === 'POR_UM_PONTO' ? 'os dois pontos' : ancoragem === 'PONTO_DE_ORIGEM' ? 'se o arquivo está no mesmo sistema da origem do projeto' : 'a posição'}.
            </p>
          )}
          {!daPrancha && <DefinirOrigemDoProjeto o={posicao} />}
          {!daPrancha && ancoragem === 'ARQUIVO' && pegada && (
            <p className={`mt-0.5 text-[10px] ${longe ? 'font-medium text-red-700' : 'text-amber-700'}`} data-testid="aviso-longe">
              O desenho está a {m2(Math.max(Math.abs(pegada.maxX), Math.abs(pegada.maxY)))} m da
              origem do arquivo. Acima de 1.000 m o desenho recusa a importação
              {longe ? ' — escolha outra posição.' : '.'}
            </p>
          )}

          {/* ── Espessuras (P2.34) ───────────────────────────────────────── */}
          {!pelaOpura && porEspessura.length > 1 && (
            <div className="mt-2" data-testid="espessuras-dxf">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-semibold text-slate-600">Espessuras que são parede</span>
                <span className="flex gap-1">
                  <button
                    type="button"
                    onClick={() => {
                      // "Principais": as que somam pelo menos 4% do comprimento. Medido no projeto real: 400 mm (muro) tem 4,4%; grade e telhado (70-90 mm) ficam abaixo de 2,5%.
                      setEspessurasFora(new Set(porEspessura.filter((e) => e.comprimentoMm < 0.04 * comprimentoBruto).map((e) => e.espessuraMm)));
                    }}
                    className="rounded px-1.5 py-0.5 text-[10px] font-medium text-blue-700 hover:bg-blue-50"
                  >
                    Só as principais
                  </button>
                  <button type="button" onClick={() => setEspessurasFora(new Set())} className="rounded px-1.5 py-0.5 text-[10px] font-medium text-slate-500 hover:bg-slate-100">
                    Todas
                  </button>
                </span>
              </div>
              <div className="mt-1 flex flex-wrap gap-1">
                {porEspessura.map((e) => {
                  const ligada = !espessurasFora.has(e.espessuraMm);
                  return (
                    <button
                      key={e.espessuraMm}
                      type="button"
                      aria-pressed={ligada}
                      aria-label={`Espessura ${e.espessuraMm} mm`}
                      title={`${e.paredes} parede(s) · ${m2(e.comprimentoMm)} m`}
                      onClick={() => {
                        const fora = new Set(espessurasFora);
                        if (ligada) fora.add(e.espessuraMm);
                        else fora.delete(e.espessuraMm);
                        setEspessurasFora(fora);
                      }}
                      className={`rounded-[6px] border px-1.5 py-0.5 text-[10px] tabular-nums transition-colors ${ligada ? 'border-blue-300 bg-blue-50 text-blue-800' : 'border-slate-200 text-slate-400 line-through'}`}
                    >
                      {e.espessuraMm} · {e.paredes} · {m2(e.comprimentoMm)} m
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* ── O desenho original por baixo (P2.36) ─────────────────────── */}
          {onFundo && !daPrancha && (
            <div className="mt-2 rounded-md border border-slate-200 px-2 py-1.5" data-testid="fundo-dxf">
              <label className="flex items-center gap-2 text-[11px] font-semibold text-slate-600">
                <input type="checkbox" checked={guardarFundo} onChange={(e) => setGuardarFundo(e.target.checked)} aria-label="Guardar o desenho original como planta de fundo" className="h-3.5 w-3.5" />
                Guardar o desenho original como planta de fundo, para comparar
              </label>
              <p className="mt-0.5 text-[10px] text-slate-400" data-testid="plano-do-fundo">
                {!guardarFundo
                  ? 'Só as paredes entram; o desenho de origem não fica na tela.'
                  : planoDoFundo
                    ? `Todas as camadas, já aferido: ${planoDoFundo.larguraPx} × ${planoDoFundo.alturaPx} px · ${(planoDoFundo.mmPorPixel >= 10 ? planoDoFundo.mmPorPixel.toFixed(0) : planoDoFundo.mmPorPixel.toFixed(1)).replace('.', ',')} mm/px${!pelaOpura && camadas.length > 0 ? ` · ${camadas.length > 1 ? 'camadas' : 'camada'} ${camadas.join(', ')} em destaque` : ''}${fundoAtivo ? ' · entra como mais uma prancha de fundo' : ''}. Onde a parede gerada não cobrir o traço, foi o reconhecimento que errou.`
                    : 'Nada para rasterizar.'}
              </p>
            </div>
          )}

          {/* ── Lote / terreno pela camada (09/12/2026) ──────────────────── */}
          {camadasDoLote && (
            <ContornosDoLoteImportado
              aneis={aneisDoLote}
              abertos={abertosDoLote}
              terreno={terrenoValido}
              onTerreno={setTerrenoEscolhido}
              criarLotes={criarLotes}
              onCriarLotes={setCriarLotes}
              jaTemTerreno={jaTemTerreno}
            />
          )}

          <PareadorDeCamadas
            aberto={gavetaAberta}
            onFechar={() => setGavetaAberta(false)}
            nomeDoArquivo={preparado.nomeArquivo}
            nomeDoPavimento={nivel?.name ?? null}
            camadas={camadasDaGaveta}
            blocos={blocosDoArquivo}
            destinos={pareados}
            automatico={textoDoAutomatico}
            modelos={modelos ?? []}
            avisos={avisosDoPareamento}
            onAplicar={(r) => void aplicarPareamentos(r)}
          />

          {/* ── Relatório de leitura (P2.34) ─────────────────────────────── */}
          <div className="mt-2 rounded-md bg-slate-50 px-2 py-1.5" data-testid="relatorio-dxf">
            <p className="text-[11px] font-semibold text-slate-600">Relatório de leitura</p>
            <p className="mt-0.5 text-[11px] text-slate-500" data-testid="resumo-dxf">
              {paredes.length === 0
                ? camadas.length === 0 && !pelaOpura
                  ? 'Nenhuma camada de parede marcada.'
                  : 'Nenhuma parede reconhecida nas camadas marcadas com esta unidade.'
                : `${paredes.length} parede${paredes.length > 1 ? 's' : ''} · ${m2(comprimentoTotal)} m no total · espessuras ${espessuras.join(', ')} mm`}
            </p>
            {paredes.length > 0 && (
              <p className="mt-0.5 text-[11px] text-slate-500" data-testid="resumo-esquadrias">
                {totalDeAberturas === 0
                  ? (pelaOpura ? 'Nenhum bloco de esquadria no arquivo.' : 'Nenhuma porta, janela ou vão reconhecido.')
                  : `${contagem.portas} porta(s) · ${contagem.janelas} janela(s) · ${contagem.vaos} vão(s) livre(s)`}
                {contagem.correr > 0 ? ` · ${contagem.correr} de correr` : ''}
                {esquadrias.resumo.janelasPeloSimbolo > 0 ? ` (${esquadrias.resumo.janelasPeloSimbolo} pelo símbolo, sem vão desenhado)` : ''}
                {opura && opura.resumo.ambientes > 0 ? ` · ${opura.resumo.ambientes} nome(s) de ambiente` : ''}
              </p>
            )}
            {outrosElementos + doLoteQueEntra > 0 && (
              <p className="mt-0.5 text-[11px] text-slate-500" data-testid="resumo-outros-elementos">
                {[
                  guardaCorpos.length > 0 ? `${guardaCorpos.length} guarda-corpo(s)` : '',
                  muros.length > 0 ? `${muros.length} trecho(s) de muro` : '',
                  pecasQueEntram.length > 0 ? `${pecasQueEntram.length} peça(s) de móvel e louça por modelo${pecasJaNoDesenho > 0 ? ` (${pecasJaNoDesenho} já no desenho)` : ''}` : '',
                  terrenoValido !== null ? 'o terreno do estudo' : '',
                  lotesQueEntram > 0 ? `${lotesQueEntram} lote(s)` : '',
                ].filter(Boolean).join(' · ')}
              </p>
            )}
            {paredes.length > 0 && (
              <p className="mt-0.5 text-[11px] text-slate-500" data-testid="resumo-juncoes">
                {esquadrias.resumo.pontasSoltas === 0
                  ? 'Todas as pontas de parede encostam em outra.'
                  : `${esquadrias.resumo.pontasSoltas} ponta(s) de parede vão ficar soltas`}
                {esquadrias.resumo.encostadas > 0 ? ` · ${esquadrias.resumo.encostadas} encostada(s) no eixo da parede que cruza` : ''}
                {esquadrias.resumo.cantosFechados > 0 ? ` · ${esquadrias.resumo.cantosFechados} canto(s) fechado(s)` : ''}
              </p>
            )}
            {(esquadrias.resumo.arcosSemParede > 0 || esquadrias.resumo.arcosSemVao > 0 || esquadrias.resumo.simbolosDeJanelaIgnorados > 0 || esquadrias.resumo.tocosDeBatente > 0 || preparado.blocosExpandidos > 0 || limpo.removidas > 0 || espessurasFora.size > 0) && (
              <p className="mt-0.5 text-[10px] text-slate-400" data-testid="resumo-ignorados">
                {[
                  espessurasFora.size > 0 ? `${limpo.paredes.length - filtradas.length} parede(s) fora pelo filtro de espessura` : '',
                  limpo.removidas > 0 ? `${limpo.removidas} sobreposta(s) descartada(s)` : '',
                  esquadrias.resumo.tocosDeBatente > 0 ? `${esquadrias.resumo.tocosDeBatente} toco(s) de batente descartado(s)` : '',
                  esquadrias.resumo.arcosSemVao > 0 ? `${esquadrias.resumo.arcosSemVao} arco(s) de porta em parede SEM vão — porta não criada` : '',
                  esquadrias.resumo.simbolosDeJanelaIgnorados > 0 ? `${esquadrias.resumo.simbolosDeJanelaIgnorados} símbolo(s) de janela fora da largura plausível` : '',
                  esquadrias.resumo.arcosSemParede > 0 ? `${esquadrias.resumo.arcosSemParede} arco(s) de porta longe de parede, ignorado(s)` : '',
                  preparado.blocosExpandidos > 0 ? `${preparado.blocosExpandidos} bloco(s) expandido(s)` : '',
                ].filter(Boolean).join(' · ')}
              </p>
            )}
            {esquadrias.resumo.larguraDivergente.length > 0 && (
              // LARGURA PELO NOME (04/12/2026): o nome diz uma largura e o vão mede outra (mais de 5 cm) — ficou o vão.
              <p className="mt-0.5 text-[10px] text-amber-700" data-testid="resumo-largura-divergente">
                {textoDaLarguraDivergente(esquadrias.resumo.larguraDivergente)}
              </p>
            )}
            {medidaDoBlocoDivergente.length > 0 && (
              // MÓVEL DO BLOCO (12/12/2026): a caixa do bloco difere do modelo (mais de 10 cm) — ficou a do modelo.
              <p className="mt-0.5 text-[10px] text-amber-700" data-testid="resumo-medida-do-bloco">
                {textoDaMedidaDivergente(medidaDoBlocoDivergente)}
              </p>
            )}
            {paredeDivergente.length > 0 && (
              // MODELO DE PAREDE (13/12/2026): a soma das camadas difere da largura medida — ficou o modelo.
              <p className="mt-0.5 text-[10px] text-amber-700" data-testid="resumo-parede-divergente">
                {textoDaParedeDivergente(paredeDivergente)}
              </p>
            )}
            {modeloDivergente.length > 0 && (
              // MODELO DA CAMADA (09/12/2026): o modelo diz uma largura e o vão mede outra — ficou o vão.
              <p className="mt-0.5 text-[10px] text-amber-700" data-testid="resumo-modelo-divergente">
                {textoDoModeloDivergente(modeloDivergente)}
              </p>
            )}
          </div>

          {preparado.recusas.length > 0 && (
            <div className="mt-2 rounded-md bg-amber-50 px-2 py-1.5">
              <p className="flex items-center gap-1 text-[11px] font-medium text-amber-800">
                <AlertTriangle className="h-3 w-3" />
                Não convertido
              </p>
              <ul className="mt-0.5 space-y-0.5 text-[10px] text-amber-700">
                {preparado.recusas.slice(0, 5).map((r) => (
                  <li key={`${r.camada}-${r.tipo}`}>
                    {r.quantas} {r.tipo} em {r.camada}
                  </li>
                ))}
              </ul>
            </div>
          )}

          {perguntarEsquadro && (
            <PerguntaDoEsquadro
              escolha={escolhaDoEsquadro}
              onEscolha={setEscolhaDoEsquadro}
              limiteGraus={limiteDoEsquadro}
              onLimiteGraus={setLimiteDoEsquadro}
              resultado={resultadoDoEsquadro}
            />
          )}

          <div className="mt-3 flex gap-1.5">
            <button
              type="button"
              onClick={() => void importar()}
              disabled={paredes.length + outrosElementos + doLoteQueEntra === 0 || !levelIdAtivo || importando || (!daPrancha && ancoragem === 'ARQUIVO' && longe) || longeNaPosicao || faltaOPar || faltaEscolherEsquadro}
              title={
                !levelIdAtivo
                  ? 'Escolha um pavimento antes de importar'
                  : paredes.length + outrosElementos + doLoteQueEntra === 0
                    ? camadas.length === 0 && !pelaOpura
                      ? `Marque ao menos uma camada de parede ou de lote${blocos.length > 0 && moveis.length > 0 ? ', ou escolha o modelo de um bloco' : ''}`
                      : 'Nenhuma parede reconhecida nas camadas marcadas'
                    : !daPrancha && ancoragem === 'ARQUIVO' && longe
                      ? 'O desenho está longe demais da origem — escolha outra posição'
                      : faltaOPar
                        ? `Por um ponto: falta ${par.noArquivo ? 'o ponto no desenho' : par.noDesenho ? 'o ponto do arquivo' : 'apontar o ponto do arquivo e o do desenho'}`
                        : longeNaPosicao
                          ? 'Nesta posição o desenho cairia longe demais do zero — confira a posição'
                          : faltaEscolherEsquadro
                        ? MOTIVO_SEM_ESCOLHA_DO_ESQUADRO
                        : undefined
              }
              className="inline-flex h-8 flex-1 items-center justify-center gap-1.5 rounded-[6px] bg-blue-600 px-2.5 text-[13px] font-medium text-white transition-all hover:bg-blue-700 active:scale-95 disabled:opacity-40"
            >
              {importando ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Check className="h-3.5 w-3.5" />}
              Importar {paredes.length}{totalDeAberturas + (opura?.resumo.ambientes ?? 0) > 0 ? ` + ${totalDeAberturas + (opura?.resumo.ambientes ?? 0)}` : ''}{outrosElementos + doLoteQueEntra > 0 ? ` + ${outrosElementos + doLoteQueEntra}` : ''}
            </button>
            <button
              type="button"
              onClick={() => setPreparado(null)}
              className="h-8 rounded-[6px] px-2.5 text-[13px] font-medium text-slate-500 transition-colors hover:text-slate-700"
            >
              Cancelar
            </button>
          </div>
        </>
      )}
    </div>
  );
}

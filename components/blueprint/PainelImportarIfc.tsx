import React, { useCallback, useEffect, useState } from 'react';
import { AlertTriangle, Boxes, Check, FileUp, Loader2 } from 'lucide-react';
import {
  applyBatch,
  nomeDoTipoEstrutural,
  novoUid,
  type BlueprintModel,
  type Command,
  type Level,
} from '../../utils/blueprintKernel';
import type { PavimentoIfc, RecusaGeometrica } from '../../services/ifcParametricoService';
import {
  caixaDasParedes,
  caixaDasPecas,
  caixaDoDesenho,
  comandosDaEletrica,
  comandosDoIncendio,
  comandosDaClimatizacao,
  religarSistemasImportados,
  deslocamentoDaImportacao,
  type AncoragemIfc,
  type CaixaPlana,
  type EletrodutoTraduzido,
  type ParedeTraduzida,
  type PecaTraduzida,
  type PontoDeIncendioTraduzido,
  type PontoDeClimatizacaoTraduzido,
  type TuboDeClimatizacaoTraduzido,
  type PontoEletricoTraduzido,
  type VaoTraduzido,
} from '../../utils/ifcParaKernel';
import { listarArquivos, baixarArquivo, type ArquivoDigital } from '../../services/digitalFileService';
import { useOrgContext } from '../../hooks/useOrgContext';
import { camposDaParedePeloModelo, palpiteDeModelo, textoDaParedeDivergente, type ModeloDeParedeDaImportacao } from '../../utils/dxfModeloDaCamada';
import { DefinirOrigemDoProjeto, OpcaoPontoDeOrigem, useOrigemDaImportacao } from './OrigemDaImportacao';

/**
 * Importar a ESTRUTURA de um IFC para o desenho.
 *
 * ─── O QUE ESTA TELA EXISTE PARA IMPEDIR ────────────────────────────────────
 *
 * Que 393 peças entrem um andar fora, em silêncio. O IFC traz os pavimentos
 * DELE ("Fundação", "Térreo", "Superior"); o desenho tem os do usuário. Casar
 * por adivinhação — nome parecido, cota mais próxima — acerta quase sempre e
 * erra calado quando o modelo tem um mezanino ou um nome em outro idioma.
 *
 * Então a tela MOSTRA o par e deixa mudar. A sugestão vem da cota (medida:
 * `IfcBuildingStorey.Elevation` e a geometria estão na mesma referência), mas
 * quem confirma é quem conhece a obra.
 *
 * ─── E QUE UMA PEÇA SUMA SEM AVISO ──────────────────────────────────────────
 *
 * O relatório de recusas aparece ANTES de confirmar, não depois. No modelo real
 * são 46 sapatas em malha: quem importa precisa saber que a fundação não veio
 * inteira, em vez de descobrir no orçamento.
 *
 * ─── E QUE O MODELO CAIA EM LUGAR NENHUM, SEM AVISO ─────────────────────────
 *
 * A tradução é fiel: cada peça entra nas coordenadas do arquivo. Isso é o certo
 * quando o calculista usa a mesma origem do projeto arquitetônico — e é o que
 * continua sendo o padrão. Mas em 06/09/2026 o usuário importou um modelo e
 * encontrou a estrutura longe do desenho de paredes; a tela não dizia onde as
 * peças iriam cair, e não havia como escolher. (Não era a tradução: a
 * `GetCoordinationMatrix` daquele arquivo é a identidade, e o prédio nasce no
 * canto da origem do próprio IFC.)
 *
 * Agora a pegada aparece ANTES de confirmar, com a distância até o desenho, e
 * há três âncoras. Deslocar é uma decisão de quem importa, nunca da tela.
 *
 * ─── UM LOTE, UM PASSO DE DESFAZER ──────────────────────────────────────────
 *
 * `applyBatch` aplica sobre uma cópia e propaga a exceção: ou entram as 393, ou
 * nenhuma. Metade de uma importação seria pior que nenhuma — e desfazer teria de
 * ser 393 vezes.
 */

interface Props {
  model: BlueprintModel;
  /** O pavimento ativo, para onde vai o que não tiver par. */
  levelIdAtivo: string | null;
  /** Executa o lote. O editor decide o histórico. */
  onImportar: (comandos: Command[]) => void;
  /**
   * MODELOS DE PAREDE (13/12/2026): os modelos ativos da organização. Presente, cada conjunto de camadas do arquivo
   * (`LayerSetName`) ganha o seletor "Modelo", com palpite pelo nome; a parede entra com as camadas do modelo.
   */
  modelosDeParede?: readonly ModeloDeParedeDaImportacao[];
}

interface Preparado {
  nomeArquivo: string;
  pecas: PecaTraduzida[];
  paredes: ParedeTraduzida[];
  vaos: VaoTraduzido[];
  /** Pontas levadas da face ao eixo da parede vizinha. */
  encostadas: number;
  /** Pontas que continuam sem tocar em parede nenhuma. */
  soltas: number;
  pavimentos: PavimentoIfc[];
  recusas: RecusaGeometrica[];
  /** E7.2: a elétrica do arquivo — pontos e eletrodutos, cotas absolutas. */
  pontosEletricos: PontoEletricoTraduzido[];
  eletrodutos: EletrodutoTraduzido[];
  /** E9.3: o incêndio do arquivo — peças e tubos do sistema .FIREPROTECTION., cotas absolutas. */
  pecasDeIncendio: PontoDeIncendioTraduzido[];
  tubosDeIncendio: EletrodutoTraduzido[];
  /** E10.1: a climatização — peças (equipamentos e terminais de ar) e tubos (linha, dreno, duto). */
  pecasDeClimatizacao: PontoDeClimatizacaoTraduzido[];
  tubosDeClimatizacao: TuboDeClimatizacaoTraduzido[];
}

/** E7.2: a caixa em planta da elétrica (E9.3: e do incêndio) que vai entrar — para a ancoragem contar a mesma história. */
function caixaDaEletrica(pontos: readonly { at: { x: number; y: number } }[], eletrodutos: readonly EletrodutoTraduzido[]): CaixaPlana | null {
  const ps = [...pontos.map((p) => p.at), ...eletrodutos.flatMap((e) => [e.a, e.b])];
  if (ps.length === 0) return null;
  return {
    minX: Math.min(...ps.map((p) => p.x)),
    minY: Math.min(...ps.map((p) => p.y)),
    maxX: Math.max(...ps.map((p) => p.x)),
    maxY: Math.max(...ps.map((p) => p.y)),
  };
}

/** A caixa que contém as duas, ou a única que existe. */
function uniao(a: CaixaPlana | null, b: CaixaPlana | null): CaixaPlana | null {
  if (!a) return b;
  if (!b) return a;
  return {
    minX: Math.min(a.minX, b.minX),
    minY: Math.min(a.minY, b.minY),
    maxX: Math.max(a.maxX, b.maxX),
    maxY: Math.max(a.maxY, b.maxY),
  };
}

/** Para onde cada pavimento do IFC vai. `''` = descartar. */
/** expressID do pavimento do IFC → id do pavimento do desenho, `''` (não importar) ou `NOVO` (criar na cota do arquivo — P2.32). */
type Casamento = Record<number, string>;
const NOVO_PAVIMENTO = 'NOVO';
/** Nome do pavimento criado na importação: "Pavimento +2,80". */
const nomeDoNovoPavimento = (elevacaoMm: number) => `Pavimento ${elevacaoMm < 0 ? '−' : '+'}${(Math.abs(elevacaoMm) / 1000).toFixed(2).replace('.', ',')}`;

const m2 = (mm: number) => (mm / 1000).toFixed(2).replace('.', ',');

export default function PainelImportarIfc({ model, levelIdAtivo, onImportar, modelosDeParede }: Props) {
  const { orgId } = useOrgContext();
  const [biblioteca, setBiblioteca] = useState<ArquivoDigital[]>([]);
  const [lendo, setLendo] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [preparado, setPreparado] = useState<Preparado | null>(null);
  const [casamento, setCasamento] = useState<Casamento>({});
  // L3 (14/12/2026): com origem do projeto, a posição nasce nela; sem, a primeira importação a define.
  const posicao = useOrigemDaImportacao(model, 'ARQUIVO');
  const { ancoragem, setAncoragem } = posicao;
  /** Modelo por conjunto de camadas, escolhido à mão (`''` = sem modelo); o que não está aqui segue o palpite. */
  const [escolhaDoConjunto, setEscolhaDoConjunto] = useState<Record<string, string>>({});

  useEffect(() => {
    listarArquivos(orgId)
      .then(setBiblioteca)
      .catch(() => setBiblioteca([]));
  }, [orgId]);

  /**
   * Sugere o par pela COTA, e não pelo nome.
   *
   * Nome parecido é armadilha: "Térreo" do calculista e "Térreo" do desenho
   * podem estar em cotas diferentes, e aí o acerto aparente esconde meio metro.
   * A cota é medida; o nome é convenção de quem exportou.
   */
  const sugerir = useCallback(
    (pavimentos: PavimentoIfc[]): Casamento => {
      const c: Casamento = {};
      for (const p of pavimentos) {
        // A cota já vem em mm do serviço, medida pela mesma matriz que a
        // geometria usa. Converter aqui foi o defeito de 06/09/2026.
        const cotaMm = p.elevacaoMm;
        if (cotaMm === null) {
          c[p.expressID] = levelIdAtivo ?? '';
          continue;
        }
        let melhor: Level | null = null;
        let menor = Infinity;
        for (const l of model.levels) {
          const d = Math.abs(l.elevationMm - cotaMm);
          if (d < menor) {
            menor = d;
            melhor = l;
          }
        }
        // Tolerância de meio metro: acima disso não é "o mesmo pavimento com
        // arredondamento", é outro pavimento — e aí a tela pergunta em vez de
        // escolher.
        // Sem par a meio metro: CRIAR o pavimento na cota do arquivo (P2.32) — antes caía no ativo, um andar fora.
        c[p.expressID] = melhor && menor <= 500 ? melhor.id : NOVO_PAVIMENTO;
      }
      return c;
    },
    [model.levels, levelIdAtivo],
  );

  const preparar = useCallback(
    async (bytes: ArrayBuffer, nomeArquivo: string) => {
      setLendo(true);
      setErro(null);
      setPreparado(null);
      try {
        const { obterApi } = await import('../../services/ifcViewerService');
        const { lerPecasParametricas, lerEletricaParametrica, lerIncendioParametrico, lerClimatizacaoParametrica } = await import('../../services/ifcParametricoService');
        const { traduzirPecas, traduzirParedes, traduzirVaos, traduzirEletrica, traduzirIncendio, traduzirClimatizacao } = await import(
          '../../utils/ifcParaKernel'
        );
        const { encostarNasFaces } = await import('../../utils/ifcEncostarParedes');

        const api = await obterApi();
        const id = api.OpenModel(new Uint8Array(bytes));
        try {
          const leitura = await lerPecasParametricas(id);
          const traduzido = traduzirPecas(leitura.pecas);
          // A escala vem medida das peças estruturais — ver `medirFatorParaMm`.
          // Num arquivo só de arquitetura ela pode faltar, e aí as paredes são
          // recusadas com o motivo, em vez de entrarem com o tamanho errado.
          const traduzidasParedes = traduzirParedes(leitura.paredes, leitura.fatorParaMm);
          // A ponta que o arquivo desenhou até a FACE da parede vizinha é
          // levada ao EIXO. Sem isto o anel não fecha, não há ambiente, e sem
          // ambiente não há área, piso, forro nem quantitativo — a parede entra
          // certa e o desenho não vira orçamento. Ver `ifcEncostarParedes`.
          const encostado = encostarNasFaces(traduzidasParedes.paredes);
          // Os vãos são medidos contra a parede JÁ encostada: mover a ponta
          // depois de calcular o offset deslocaria toda janela da fachada.
          const traduzidosVaos = traduzirVaos(
            leitura.vaos,
            encostado.paredes,
            leitura.fatorParaMm,
          );
          // E7.2: a ELÉTRICA — pontos pelo centro da peça, eletrodutos pelas pontas do caminho.
          // ⚠️ Protegida: se a leitura dela falhar, a estrutura entra mesmo assim e a
          // falha aparece como recusa — a elétrica nunca trava a importação do resto.
          let leituraEletrica: Awaited<ReturnType<typeof lerEletricaParametrica>> = { pontos: [], eletrodutos: [], recusas: [] };
          try {
            leituraEletrica = await lerEletricaParametrica(id);
          } catch (e) {
            leituraEletrica.recusas.push({ expressID: 0, classe: 'ELETRICA', nome: 'instalação elétrica', motivo: `não foi possível ler a elétrica do arquivo: ${e instanceof Error ? e.message : String(e)}` });
          }
          const eletrica = traduzirEletrica(leituraEletrica);
          // E9.3: o INCÊNDIO — a mesma proteção: falhar a leitura dele não trava o resto.
          let leituraIncendio: Awaited<ReturnType<typeof lerIncendioParametrico>> = { pontos: [], eletrodutos: [], recusas: [] };
          try {
            leituraIncendio = await lerIncendioParametrico(id);
          } catch (e) {
            leituraIncendio.recusas.push({ expressID: 0, classe: 'INCENDIO', nome: 'segurança contra incêndio', motivo: `não foi possível ler o incêndio do arquivo: ${e instanceof Error ? e.message : String(e)}` });
          }
          const incendio = traduzirIncendio(leituraIncendio);
          // E10.1: a CLIMATIZAÇÃO — a mesma proteção: falhar a leitura dela não trava o resto.
          let leituraClima: Awaited<ReturnType<typeof lerClimatizacaoParametrica>> = { pontos: [], eletrodutos: [], recusas: [] };
          try {
            leituraClima = await lerClimatizacaoParametrica(id);
          } catch (e) {
            leituraClima.recusas.push({ expressID: 0, classe: 'CLIMATIZACAO', nome: 'climatização', motivo: `não foi possível ler a climatização do arquivo: ${e instanceof Error ? e.message : String(e)}` });
          }
          const clima = traduzirClimatizacao(leituraClima);
          // O sistema cuja condensadora não está no arquivo: dito antes de importar.
          const numerosNoArquivo = new Set(clima.pontos.map((x) => x.numero).filter(Boolean));
          const semPar = clima.pontos.filter((x) => x.numeroDaCondensadora && !numerosNoArquivo.has(x.numeroDaCondensadora));
          const p: Preparado = {
            nomeArquivo,
            pontosEletricos: eletrica.pontos,
            eletrodutos: eletrica.eletrodutos,
            pecasDeIncendio: incendio.pontos,
            tubosDeIncendio: incendio.tubos,
            pecasDeClimatizacao: clima.pontos,
            tubosDeClimatizacao: clima.tubos,
            pecas: traduzido.pecas,
            paredes: encostado.paredes,
            vaos: traduzidosVaos.vaos,
            encostadas: encostado.encostadas,
            soltas: encostado.soltas,
            pavimentos: leitura.pavimentos,
            recusas: [
              ...leitura.recusas,
              ...traduzido.recusas,
              ...traduzidasParedes.recusas,
              ...traduzidosVaos.recusas,
              ...leituraEletrica.recusas,
              ...eletrica.recusas,
              ...leituraIncendio.recusas,
              ...incendio.recusas,
              ...leituraClima.recusas,
              ...clima.recusas,
              ...semPar.map((x) => ({ expressID: x.expressID, nome: x.nome, classe: 'CLIMATIZACAO', motivo: `a condensadora ${x.numeroDaCondensadora} do sistema não está no arquivo — a peça entra sem sistema` })),
            ],
          };
          setPreparado(p);
          setEscolhaDoConjunto({});
          setCasamento(sugerir(leitura.pavimentos));
        } finally {
          api.CloseModel(id);
        }
      } catch (e) {
        setErro(e instanceof Error ? e.message : String(e));
      } finally {
        setLendo(false);
      }
    },
    [sugerir],
  );


  const porTipo = (pecas: PecaTraduzida[]) => {
    const c = new Map<string, number>();
    for (const p of pecas) c.set(p.kind, (c.get(p.kind) ?? 0) + 1);
    return [...c.entries()].sort((a, b) => b[1] - a[1]);
  };

  /** As que de fato entram: as de pavimento com par escolhido. */
  const aImportar = preparado
    ? preparado.pecas.filter((p) => p.pavimento !== null && casamento[p.pavimento])
    : [];

  // A pegada é a do que VAI entrar, não a do arquivo inteiro: descartar um
  // pavimento muda onde o resto cai, e a tela tem de contar a mesma história
  // que o botão vai executar.
  /** As paredes que de fato entram, pela mesma regra de pavimento. */
  const paredesAImportar = preparado
    ? preparado.paredes.filter((p) => p.pavimento !== null && casamento[p.pavimento])
    : [];
  // MODELO DE PAREDE (13/12/2026): o nome do conjunto de camadas sugere o modelo (a mesma regra da camada do DXF).
  const modeloDoConjunto = (nome: string): ModeloDeParedeDaImportacao | null => {
    if (!modelosDeParede || !nome) return null;
    const id = nome in escolhaDoConjunto ? escolhaDoConjunto[nome] : palpiteDeModelo(nome, 'PAREDE', modelosDeParede);
    return (id && modelosDeParede.find((m) => m.id === id)) || null;
  };
  const conjuntos = modelosDeParede ? [...new Set(paredesAImportar.map((p) => p.nomeDoConjunto).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'pt-BR', { numeric: true })) : [];
  const paredeDivergente = paredesAImportar.flatMap((p) => {
    const m = modeloDoConjunto(p.nomeDoConjunto);
    return m && camposDaParedePeloModelo(m, p.espessuraMm).divergente ? [{ nome: m.nome, medidaMm: p.espessuraMm }] : [];
  });

  // A pegada junta as DUAS famílias: ancorar só pela estrutura jogaria as
  // paredes junto com ela, mas o enquadramento contaria a história errada — e a
  // ancoragem `DESENHO` centraria pelo contorno da estrutura, não do que entra.
  /** E7.2: a elétrica que entra, pela mesma regra de pavimento. */
  const pontosAImportar = preparado ? preparado.pontosEletricos.filter((p) => p.pavimento !== null && casamento[p.pavimento]) : [];
  const eletrodutosAImportar = preparado ? preparado.eletrodutos.filter((p) => p.pavimento !== null && casamento[p.pavimento]) : [];
  /** E9.3: o incêndio que entra, pela mesma regra de pavimento. */
  const pecasDeIncendioAImportar = preparado ? preparado.pecasDeIncendio.filter((p) => p.pavimento !== null && casamento[p.pavimento]) : [];
  const tubosDeIncendioAImportar = preparado ? preparado.tubosDeIncendio.filter((p) => p.pavimento !== null && casamento[p.pavimento]) : [];
  /** E10.1: a climatização que entra, pela mesma regra de pavimento. */
  const pecasDeClimatizacaoAImportar = preparado ? preparado.pecasDeClimatizacao.filter((p) => p.pavimento !== null && casamento[p.pavimento]) : [];
  const tubosDeClimatizacaoAImportar = preparado ? preparado.tubosDeClimatizacao.filter((p) => p.pavimento !== null && casamento[p.pavimento]) : [];
  const totalAImportar = aImportar.length + paredesAImportar.length + pontosAImportar.length + eletrodutosAImportar.length + pecasDeIncendioAImportar.length + tubosDeIncendioAImportar.length + pecasDeClimatizacaoAImportar.length + tubosDeClimatizacaoAImportar.length;
  const pegada = uniao(
    uniao(
      uniao(uniao(caixaDasPecas(aImportar), caixaDasParedes(paredesAImportar)), caixaDaEletrica(pontosAImportar, eletrodutosAImportar)),
      caixaDaEletrica(pecasDeIncendioAImportar, tubosDeIncendioAImportar),
    ),
    caixaDaEletrica(pecasDeClimatizacaoAImportar, tubosDeClimatizacaoAImportar),
  );
  const doDesenho = caixaDoDesenho(model);
  const { dx, dy } = deslocamentoDaImportacao(ancoragem, pegada, doDesenho, posicao.origem);
  const distanciaMm =
    pegada && doDesenho
      ? Math.hypot(
          (doDesenho.minX + doDesenho.maxX) / 2 - (pegada.minX + pegada.maxX) / 2,
          (doDesenho.minY + doDesenho.maxY) / 2 - (pegada.minY + pegada.maxY) / 2,
        )
      : null;

  function importar() {
    if (!preparado) return;
    const porPavimento = new Map(model.levels.map((l) => [l.id, l]));
    const comandos: Command[] = [];
    // PAVIMENTOS NOVOS (P2.32): um `AddLevel` por pavimento do IFC casado com NOVO, antes das peças; as peças apontam pelo `levelUid`.
    const novos = new Map<number, { uid: string; elevationMm: number; defaultHeightMm: number }>();
    for (const pav of preparado.pavimentos) {
      if (casamento[pav.expressID] !== NOVO_PAVIMENTO || pav.elevacaoMm === null) continue;
      const alturas = paredesAImportar.filter((p) => p.pavimento === pav.expressID && p.alturaMm).map((p) => p.alturaMm as number).sort((a, b) => a - b);
      const uid = novoUid();
      const defaultHeightMm = alturas[Math.floor(alturas.length / 2)] ?? 2800;
      novos.set(pav.expressID, { uid, elevationMm: Math.round(pav.elevacaoMm), defaultHeightMm });
      comandos.push({ type: 'AddLevel', name: nomeDoNovoPavimento(pav.elevacaoMm), elevationMm: Math.round(pav.elevacaoMm), defaultHeightMm, uid });
    }
    /** O pavimento de destino de uma peça: existente (id) ou novo (uid + cota). */
    const destino = (expressID: number): { levelId: string; levelUid?: string; elevationMm: number; defaultHeightMm: number } | null => {
      const c = casamento[expressID];
      if (c === NOVO_PAVIMENTO) {
        const n = novos.get(expressID);
        return n ? { levelId: '', levelUid: n.uid, elevationMm: n.elevationMm, defaultHeightMm: n.defaultHeightMm } : null;
      }
      const nivel = porPavimento.get(c);
      return nivel ? { levelId: nivel.id, elevationMm: nivel.elevationMm, defaultHeightMm: nivel.defaultHeightMm } : null;
    };

    for (const p of aImportar) {
      const nivel = destino(p.pavimento!);
      if (!nivel) continue;
      comandos.push({
        type: 'AddStructural',
        levelId: nivel.levelId,
        ...(nivel.levelUid ? { levelUid: nivel.levelUid } : {}),
        kind: p.kind,
        // O deslocamento é aplicado AQUI, no ponto, e não numa transformação
        // guardada: o kernel não tem noção de "modelo importado" — o que entra
        // é peça, igual à desenhada à mão, e tem de poder ser movida depois.
        pontos: p.pontos.map((q) => ({ x: q.x + dx, y: q.y + dy })),
        larguraMm: Math.max(1, p.larguraMm),
        profundidadeMm: Math.max(1, p.profundidadeMm),
        alturaMm: Math.max(1, p.alturaMm),
        // A cota da peça é ABSOLUTA; o kernel guarda relativa ao pavimento.
        baseMm: p.cotaBaseMm - nivel.elevationMm,
        circular: p.circular,
        rotacaoDeg: p.rotacaoDeg,
        rotulo: p.nome || null,
        // A seção T chega do arquivo e vai inteira para o kernel — sem ela a
        // viga faixa entraria como caixa cheia, com ~3× o concreto real.
        ...(p.secaoT ? { secaoT: p.secaoT } : {}),
      });
    }

    for (const p of paredesAImportar) {
      const nivel = destino(p.pavimento!);
      if (!nivel) continue;
      comandos.push({
        type: 'AddWall',
        levelId: nivel.levelId,
        ...(nivel.levelUid ? { levelUid: nivel.levelUid } : {}),
        a: { x: p.a.x + dx, y: p.a.y + dy },
        b: { x: p.b.x + dx, y: p.b.y + dy },
        thicknessMm: p.espessuraMm,
        // Corpo recortado pelo telhado não traz altura, e ela vem do pé-direito
        // do nível — a única outra coisa que o desenho sabe. Inventar um número
        // aqui poria parede inteira onde há um bico.
        heightMm: p.alturaMm ?? nivel.defaultHeightMm,
        alinhamento: p.alinhamento,
        ...(p.camadas.length > 0 ? { camadas: p.camadas } : {}),
        // Com modelo (13/12/2026): as camadas e o nome do modelo no lugar da composição do arquivo.
        ...(() => {
          const m = modeloDoConjunto(p.nomeDoConjunto);
          return m ? camposDaParedePeloModelo(m, p.espessuraMm).campos : {};
        })(),
        // Sem o uid do arquivo a parede entra mesmo assim, com identidade nova:
        // perde-se a ida e volta com o Revit, não a parede.
        ...(p.uid ? { uid: p.uid } : {}),
      });
    }

    // Os vãos vêm DEPOIS das paredes no mesmo lote, e apontam para elas pelo
    // `uid` — o `id` ainda não existe quando a lista é montada. Sem uid do
    // arquivo não há como amarrar, e o vão fica de fora em vez de ser
    // pendurado numa parede adivinhada.
    const uidsQueEntraram = new Set(
      paredesAImportar.filter((p) => p.uid).map((p) => p.uid as string),
    );
    const paredePorExpressId = new Map(paredesAImportar.map((p) => [p.expressID, p]));
    for (const v of preparado.vaos) {
      const parede = paredePorExpressId.get(v.paredeExpressID);
      if (!parede?.uid || !uidsQueEntraram.has(parede.uid)) continue;
      comandos.push({
        type: 'AddOpening',
        wallId: '',
        wallUid: parede.uid,
        kind: v.kind,
        offsetMm: v.offsetMm,
        widthMm: v.widthMm,
        heightMm: v.heightMm,
        sillMm: v.sillMm,
      });
    }

    // E7.2 — a ELÉTRICA: pontos e eletrodutos no pavimento casado (novo inclusive, pelo `levelUid`),
    // com a cota relativa a ele — o arquivo a traz absoluta.
    comandos.push(...comandosDaEletrica(pontosAImportar, eletrodutosAImportar, destino, dx, dy));
    // E9.3 — o INCÊNDIO: peças e tubos na disciplina INCENDIO, pela mesma regra.
    comandos.push(...comandosDoIncendio(pecasDeIncendioAImportar, tubosDeIncendioAImportar, destino, dx, dy));
    // E10.1 — a CLIMATIZAÇÃO, por ÚLTIMO (a religação conta as peças novas do fim do lote): peças e tubos
    // nas disciplinas deles; o sistema evaporadora → condensadora religado pelo número, no MESMO lote.
    const clima = comandosDaClimatizacao(pecasDeClimatizacaoAImportar, tubosDeClimatizacaoAImportar, destino, dx, dy);
    comandos.push(...clima.comandos);
    let final: Command[] = comandos;
    try {
      final = religarSistemasImportados(model, comandos, clima.pecas, (m, c) => applyBatch(m, [...c]).model).comandos;
    } catch {
      // A prévia não aplicou (o lote vai falhar do mesmo jeito e dizer por quê): entra sem religar.
    }

    // L3: a primeira importação define a origem do projeto.
    if (final.length > 0) onImportar([...final, ...posicao.comandosDaOrigem({ dx, dy }, `Importação IFC — ${preparado.nomeArquivo}`)]);
    setPreparado(null);
  }

  return (
    <div className="px-4 py-3">
      {!preparado && (
        <>
          <p className="text-[11px] text-slate-500">
            Traz pilares, vigas, estacas e lajes do modelo do calculista para este desenho.
            O que não for extrusão de um perfil é recusado e listado — nada entra estimado.
          </p>

          <label className="mt-2 block">
            <span className="sr-only">Arquivo IFC</span>
            <input
              type="file"
              accept=".ifc"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void f.arrayBuffer().then((b) => preparar(b, f.name));
                e.target.value = '';
              }}
              id="importar-ifc-arquivo"
            />
            <span
              role="button"
              tabIndex={0}
              onClick={() => document.getElementById('importar-ifc-arquivo')?.click()}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  document.getElementById('importar-ifc-arquivo')?.click();
                }
              }}
              className="inline-flex h-8 w-full cursor-pointer items-center justify-center gap-1.5 rounded-[6px] border border-slate-200 bg-white px-2.5 text-[13px] font-medium text-slate-700 transition-all hover:border-blue-300 hover:text-blue-600"
            >
              <FileUp className="h-3.5 w-3.5" />
              Escolher arquivo…
            </span>
          </label>

          {biblioteca.length > 0 && (
            <div className="mt-2">
              <h4 className="text-[11px] font-semibold text-slate-500">Ou da biblioteca</h4>
              <ul className="mt-1 space-y-0.5">
                {biblioteca.map((a) => (
                  <li key={a.id}>
                    <button
                      type="button"
                      onClick={() =>
                        void baixarArquivo(a.storagePath)
                          .then((b) => preparar(b, `${a.nome} rev. ${a.revisao}`))
                          .catch((e) => setErro(e instanceof Error ? e.message : String(e)))
                      }
                      className="w-full truncate rounded-[6px] px-1.5 py-1 text-left text-[12px] text-slate-700 transition-colors hover:bg-slate-50"
                    >
                      <Boxes className="mr-1 inline h-3 w-3 text-slate-400" aria-hidden />
                      {a.nome} <span className="text-slate-400">rev. {a.revisao}</span>
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </>
      )}

      {lendo && (
        <p className="mt-2 inline-flex items-center gap-2 text-xs text-slate-600">
          <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden />
          Lendo o modelo…
        </p>
      )}
      {erro && <p className="mt-2 text-[11px] text-red-700">{erro}</p>}

      {preparado && (
        <>
          <h4 className="truncate text-xs font-semibold text-slate-700" title={preparado.nomeArquivo}>
            {preparado.nomeArquivo}
          </h4>
          <p className="mt-0.5 text-[11px] text-slate-500">
            {[
              ...(preparado.paredes.length > 0
                ? [`${preparado.paredes.length} parede${preparado.paredes.length > 1 ? 's' : ''}`]
                : []),
              ...(preparado.vaos.length > 0
                ? [`${preparado.vaos.length} vão${preparado.vaos.length > 1 ? 's' : ''}`]
                : []),
              ...porTipo(preparado.pecas).map(
                ([k, n]) => `${n} ${nomeDoTipoEstrutural(k as never).toLowerCase()}${n > 1 ? 's' : ''}`,
              ),
              ...(preparado.pontosEletricos.length > 0
                ? [`${preparado.pontosEletricos.length} ponto${preparado.pontosEletricos.length > 1 ? 's' : ''} elétrico${preparado.pontosEletricos.length > 1 ? 's' : ''}`]
                : []),
              ...(preparado.eletrodutos.length > 0
                ? [`${preparado.eletrodutos.length} eletroduto${preparado.eletrodutos.length > 1 ? 's' : ''}`]
                : []),
              ...(preparado.pecasDeIncendio.length > 0
                ? [`${preparado.pecasDeIncendio.length} peça${preparado.pecasDeIncendio.length > 1 ? 's' : ''} de incêndio`]
                : []),
              ...(preparado.tubosDeIncendio.length > 0
                ? [`${preparado.tubosDeIncendio.length} tubo${preparado.tubosDeIncendio.length > 1 ? 's' : ''} de incêndio`]
                : []),
              ...(preparado.pecasDeClimatizacao.length > 0
                ? [`${preparado.pecasDeClimatizacao.length} peça${preparado.pecasDeClimatizacao.length > 1 ? 's' : ''} de climatização`]
                : []),
              ...(preparado.tubosDeClimatizacao.length > 0
                ? [`${preparado.tubosDeClimatizacao.length} tubo${preparado.tubosDeClimatizacao.length > 1 ? 's' : ''}/duto${preparado.tubosDeClimatizacao.length > 1 ? 's' : ''} de climatização`]
                : []),
            ].join(' · ') || 'nenhuma peça legível'}
          </p>
          {preparado.encostadas > 0 && (
            <p className="mt-0.5 text-[10px] text-slate-400">
              {preparado.encostadas} ponta{preparado.encostadas > 1 ? 's' : ''} encostada
              {preparado.encostadas > 1 ? 's' : ''} no eixo da parede vizinha — o arquivo as
              desenhou até a face, e sem isso o ambiente não fecha
              {preparado.soltas > 0
                ? `. ${preparado.soltas} continua${preparado.soltas > 1 ? 'm' : ''} sem tocar em nada`
                : ''}
              .
            </p>
          )}

          {/* ── O casamento de pavimentos ─────────────────────────────────── */}
          <h5 className="mt-3 text-[11px] font-semibold text-slate-600">Pavimentos</h5>
          <p className="text-[10px] text-slate-400">
            Sugerido pela cota. Confira: é aqui que 393 peças entrariam um andar fora.
          </p>
          <div className="mt-1 space-y-1">
            {preparado.pavimentos.map((pav) => {
              const quantas =
                preparado.pecas.filter((x) => x.pavimento === pav.expressID).length +
                preparado.paredes.filter((x) => x.pavimento === pav.expressID).length;
              return (
                <label key={pav.expressID} className="flex items-center gap-1.5">
                  <span className="min-w-0 flex-1 truncate text-[11px] text-slate-600" title={pav.nome}>
                    {pav.nome}
                    {/* A COTA na tela não é enfeite: é o que deixa "um andar
                        fora" visível. Sem ela, um fator de unidade errado
                        sugere o par errado e nada na tela desmente. */}
                    {pav.elevacaoMm !== null && (
                      <span className="ml-1 text-slate-400">{m2(pav.elevacaoMm)} m</span>
                    )}
                    <span className="ml-1 text-slate-400">{quantas}</span>
                  </span>
                  <select
                    value={casamento[pav.expressID] ?? ''}
                    onChange={(e) =>
                      setCasamento((c) => ({ ...c, [pav.expressID]: e.target.value }))
                    }
                    aria-label={`Para qual pavimento do desenho vai "${pav.nome}"`}
                    className="h-7 max-w-36 rounded-[6px] border border-gray-300 px-1.5 text-[11px] text-slate-800 bg-white enabled:hover:border-gray-400"
                  >
                    <option value="">Não importar</option>
                    {pav.elevacaoMm !== null && (
                      <option value={NOVO_PAVIMENTO}>Criar «{nomeDoNovoPavimento(pav.elevacaoMm)}»</option>
                    )}
                    {model.levels.map((l) => (
                      <option key={l.id} value={l.id}>
                        {l.name} ({m2(l.elevationMm)} m)
                      </option>
                    ))}
                  </select>
                </label>
              );
            })}
          </div>

          {/* ── ONDE O MODELO CAI ──────────────────────────────────────────── */}
          {pegada && (
            <>
              <h5 className="mt-3 text-[11px] font-semibold text-slate-600">Posição</h5>
              <p className="text-[10px] text-slate-400">
                O modelo ocupa {m2(pegada.maxX - pegada.minX)} × {m2(pegada.maxY - pegada.minY)} m
                {distanciaMm !== null && distanciaMm > 1000 && (
                  <>
                    , a <strong>{m2(distanciaMm)} m</strong> do centro do que já está desenhado
                  </>
                )}
                .
              </p>
              <select
                value={ancoragem}
                onChange={(e) => setAncoragem(e.target.value as AncoragemIfc)}
                aria-label="Onde ancorar o modelo importado"
                className="mt-1 h-7 w-full rounded-[6px] border border-gray-300 px-1.5 text-[11px] text-slate-800 bg-white enabled:hover:border-gray-400"
              >
                <OpcaoPontoDeOrigem temOrigem={!!posicao.origem} />
                <option value="ARQUIVO">Manter as coordenadas do arquivo</option>
                <option value="ORIGEM">Encostar na origem do desenho</option>
                <option value="DESENHO" disabled={!doDesenho}>
                  Centralizar no que já está desenhado
                  {!doDesenho && ' (nada desenhado ainda)'}
                </option>
              </select>
              <DefinirOrigemDoProjeto o={posicao} />
              {(dx !== 0 || dy !== 0) && (
                <p className="mt-1 text-[10px] text-slate-400">
                  Desloca {m2(dx)} m em X e {m2(dy)} m em Y.
                </p>
              )}
            </>
          )}

          {/* ── Modelo por conjunto de camadas (13/12/2026) ─────────────────── */}
          {conjuntos.length > 0 && (
            <div className="mt-3" role="group" aria-label="Modelos das paredes" data-testid="modelos-dos-conjuntos">
              <p className="text-[11px] font-medium text-slate-600">Modelo das paredes, por composição do arquivo</p>
              {conjuntos.map((nome) => (
                <div key={nome} className="mt-1 flex items-center gap-2 text-xs text-slate-700">
                  <span className="min-w-0 flex-1 truncate" title={nome}>
                    {nome} <span className="text-slate-500">· {paredesAImportar.filter((p) => p.nomeDoConjunto === nome).length} parede(s)</span>
                  </span>
                  <select
                    value={modeloDoConjunto(nome)?.id ?? ''}
                    onChange={(e) => setEscolhaDoConjunto((atual) => ({ ...atual, [nome]: e.target.value }))}
                    aria-label={`Modelo do conjunto ${nome}`}
                    className="h-9 w-48 shrink-0 rounded-[6px] border border-gray-300 bg-white px-2 text-sm text-slate-800 enabled:hover:border-gray-400"
                  >
                    <option value="">— composição do arquivo</option>
                    {(modelosDeParede ?? []).map((m) => (
                      <option key={m.id} value={m.id}>{m.nome}</option>
                    ))}
                  </select>
                </div>
              ))}
              {paredeDivergente.length > 0 && (
                <p className="mt-0.5 text-[10px] text-amber-700" data-testid="resumo-parede-divergente">
                  {textoDaParedeDivergente(paredeDivergente)}
                </p>
              )}
            </div>
          )}

          {/* ── As recusas, ANTES de confirmar ────────────────────────────── */}
          {preparado.recusas.length > 0 && (
            <div className="mt-3 rounded-md border border-amber-200 bg-amber-50 px-2 py-1.5">
              <p className="flex items-start gap-1.5 text-[11px] font-medium text-amber-800">
                <AlertTriangle className="mt-0.5 h-3 w-3 shrink-0" aria-hidden />
                {preparado.recusas.length} peças não entram
              </p>
              <ul className="mt-1 max-h-28 space-y-0.5 overflow-y-auto">
                {[...new Set(preparado.recusas.map((r) => `${r.classe}|${r.motivo}`))].map((chave) => {
                  const [classe, motivo] = chave.split('|');
                  const n = preparado.recusas.filter(
                    (r) => r.classe === classe && r.motivo === motivo,
                  ).length;
                  return (
                    <li key={chave} className="text-[10px] text-amber-800">
                      <strong>{n}</strong> de {classe.replace('IFC', '')}: {motivo}
                    </li>
                  );
                })}
              </ul>
            </div>
          )}

          <div className="mt-3 flex gap-1.5">
            <button
              type="button"
              onClick={importar}
              disabled={totalAImportar === 0}
              title={totalAImportar === 0 ? 'Nada a importar: escolha o pavimento do desenho para ao menos um pavimento do arquivo (ou "Criar")' : undefined}
              className="inline-flex h-8 flex-1 items-center justify-center gap-1.5 rounded-[6px] bg-blue-600 px-2.5 text-[13px] font-medium text-white transition-all hover:bg-blue-700 active:scale-95 disabled:opacity-40"
            >
              <Check className="h-3.5 w-3.5" />
              Importar {totalAImportar}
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

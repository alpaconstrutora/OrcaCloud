/**
 * IMPORTAR DO SKETCHUP (COLLADA .dae) (21/09/2026, backlog P2): escolhe o
 * arquivo, mostra o que o leitor RECONHECEU como parede (e o que recusou, com
 * o motivo), deixa casar cada grupo de cota com um pavimento do desenho e
 * escolher onde cai; importa num lote só. Molde dos painéis de DXF e IFC.
 *
 * O `.skp` é lido DIRETO desde 16/12/2026, pela cena do OpenSKP, com os nomes
 * dos grupos (17/12/2026); o resto é o mesmo caminho do .dae — ver
 * `utils/lerSkp.ts`.
 *
 * EM SEGUNDO PLANO (F3, 17/12/2026): ler o arquivo, reconhecer as paredes e tirar
 * o contorno do lote rodam numa Web Worker que guarda o arquivo enquanto o painel
 * está aberto (`utils/reconhecimentoEmSegundoPlano.ts`). No TERRAÇO real o
 * reconhecimento travava a tela ~19 s, e de novo a cada hipótese mudada; agora a
 * tela diz que está reconhecendo, mantém o resultado anterior e o Importar espera.
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, Check, FileUp, Loader2 } from 'lucide-react';
import type { BlueprintModel, Command, Point } from '../../utils/blueprintKernel';
import { novoUid } from '../../utils/blueprintKernel';
import { caixaDePontos, caixaDoDesenho, deslocamentoDaImportacao, type AncoragemIfc } from '../../utils/ancoragemImportacao';
import { encostarNasFaces } from '../../utils/ifcEncostarParedes';
import { IGNORAR_NOS_PADRAO, OPCOES_PADRAO, type OpcoesDeReconhecimento } from '../../utils/colladaParaKernel';
import { comandosDoLoteImportado, NOME_DE_CAMADA_DE_LOTE } from '../../utils/blueprintLoteDeLinhas';
import { useEscolhaOuNulo } from '../ui/confirm';
import { DefinirOrigemDoProjeto, OpcaoPontoDeOrigem, useOrigemDaImportacao } from './OrigemDaImportacao';
import { decidirSobreOLote, loteDoEstudo, type DecisaoDoLote } from '../../utils/blueprintSubstituirLote';
import ContornosDoLoteImportado from './ContornosDoLoteImportado';
import { usePreviaDasParedes, type ParedeProposta } from './usePreviaDasParedes';
import PerguntaDoEsquadro, { grausDoEsquadro, MOTIVO_SEM_ESCOLHA_DO_ESQUADRO, type EscolhaDoEsquadro } from './PerguntaDoEsquadro';
import { esquadrejarParedes, LIMITE_DO_ESQUADRO_GRAUS } from '../../utils/blueprintEsquadrejar';
import { novaSessaoDoReconhecimento, type SessaoDoReconhecimento } from '../../utils/reconhecimentoEmSegundoPlano';
import type { Reconhecido } from '../../utils/reconhecimentoDoCollada';

interface Props {
  model: BlueprintModel;
  levelIdAtivo: string | null;
  onImportar: (comandos: Command[]) => void;
  /** LOTE (09/12/2026): os contornos do grupo Lote/Terreno, em mm do modelo, para a prévia tracejada; null = nada. */
  onPreviaDoLote?: (aneis: Point[][] | null) => void;
  /** A PRÉVIA DA IMPORTAÇÃO (09/12/2026): as paredes que o Importar traria, em coordenada do modelo. */
  onPreviaDasParedes?: (paredes: ParedeProposta[] | null) => void;
}

const m2 = (mm: number) => (mm / 1000).toFixed(2).replace('.', ',');
const NOVO_PAVIMENTO = 'NOVO';
/**
 * .skp GRANDE (17/12/2026): com a leitura pela cena instanciada (`utils/lerSkp.ts`), .skp reais de 187 a 480 MB abriram
 * no Chrome — o de 480 MB em ~4 min. (Na leitura antiga, via COLLADA, os de 183 MB já esgotavam a memória.) Acima de
 * 480 MB não foi medido; se faltar memória a ABA INTEIRA para — a Worker não salva a página disso, e não chega erro que
 * o app possa mostrar. A decisão é tentar sempre: daqui para cima o painel avisa antes de ler, nunca proíbe.
 */
const SKP_GRANDE_MB = 300;
/** Nome do pavimento criado na importação: "Pavimento +2,80". */
const nomeDoNovoPavimento = (elevacaoMm: number) => `Pavimento ${elevacaoMm < 0 ? '−' : '+'}${m2(Math.abs(elevacaoMm))}`;

export default function PainelImportarCollada({ model, levelIdAtivo, onImportar, onPreviaDoLote, onPreviaDasParedes }: Props) {
  const [lendo, setLendo] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  /** O .skp grande escolhido, à espera do "Ler mesmo assim". */
  const [grande, setGrande] = useState<File | null>(null);
  // O arquivo aberto na sessão. `avisos`: o que a leitura do .skp tem a dizer (tags ocultas deixadas de fora).
  const [arquivo, setArquivo] = useState<{ nome: string; avisos: string[] } | null>(null);
  const sessao = useRef<SessaoDoReconhecimento | null>(null);
  /** O último reconhecimento que chegou: fica na tela enquanto um novo (hipótese mudada) é calculado. */
  const [r, setR] = useState<Reconhecido | null>(null);
  const [aneisDoLote, setAneisDoLote] = useState<Point[][]>([]);
  /** Pedidos em curso na sessão, por tipo: a tela diz o que está calculando e o Importar espera. */
  const [emCurso, setEmCurso] = useState({ reconhecer: 0, contorno: 0 });
  const ocupado = emCurso.reconhecer + emCurso.contorno > 0;
  const [opcoes, setOpcoes] = useState<OpcoesDeReconhecimento>(OPCOES_PADRAO);
  // L3 (14/12/2026): com origem do projeto, a posição nasce nela; sem, a primeira importação a define.
  const posicao = useOrigemDaImportacao(model, 'ARQUIVO');
  const { ancoragem, setAncoragem } = posicao;
  /** ABERTURAS (P2.29): entram por padrão; desligar traz só as paredes. */
  const [importarAberturas, setImportarAberturas] = useState(true);
  /** Pavimento do desenho escolhido para cada grupo de cota lido (índice → levelId, ou `NOVO` para criar na cota — P2.32). */
  const [parPavimento, setParPavimento] = useState<Record<number, string>>({});
  /** LOTE: o papel escolhido à mão por grupo (vence o palpite pelo nome), o contorno do terreno e os demais como lotes. */
  const [papelDoGrupo, setPapelDoGrupo] = useState<Record<string, 'TERRENO' | ''>>({});
  const [terrenoEscolhido, setTerrenoEscolhido] = useState<number | null>(0);
  const [criarLotes, setCriarLotes] = useState(false);
  /** ESQUADREJAR (09/12/2026): a pessoa decide a cada arquivo — nada vem marcado. */
  const [escolhaDoEsquadro, setEscolhaDoEsquadro] = useState<EscolhaDoEsquadro>(null);
  const [limiteDoEsquadro, setLimiteDoEsquadro] = useState(LIMITE_DO_ESQUADRO_GRAUS);
  const graus = grausDoEsquadro(escolhaDoEsquadro, limiteDoEsquadro);
  const escolher = useEscolhaOuNulo();

  /** Fecha o arquivo: termina a Worker (e solta a memória dele) e volta à escolha do arquivo. */
  const fechar = useCallback(() => {
    sessao.current?.encerrar();
    sessao.current = null;
    setArquivo(null);
    setR(null);
    setAneisDoLote([]);
    setEmCurso({ reconhecer: 0, contorno: 0 });
  }, []);
  useEffect(() => () => sessao.current?.encerrar(), []);

  /**
   * Um pedido à sessão. Conta enquanto roda; resposta de sessão já fechada é descartada, e `null` (um pedido mais novo
   * tomou o lugar) não muda nada. Se falhar (a Worker caiu, o arquivo não se lê), volta à escolha do arquivo com o motivo.
   */
  const pedir = useCallback(<T,>(s: SessaoDoReconhecimento, tipo: 'reconhecer' | 'contorno', fazer: () => Promise<T | null>, usar: (v: T) => void) => {
    setEmCurso((n) => ({ ...n, [tipo]: n[tipo] + 1 }));
    fazer()
      .then(
        (v) => {
          if (sessao.current === s && v !== null) usar(v);
        },
        (e: unknown) => {
          if (sessao.current !== s) return;
          fechar();
          setErro(e instanceof Error ? e.message : String(e));
        },
      )
      .finally(() => {
        if (sessao.current === s) setEmCurso((n) => ({ ...n, [tipo]: Math.max(0, n[tipo] - 1) }));
      });
  }, [fechar]);

  const preparar = useCallback(async (escolhido: File) => {
    fechar();
    setLendo(true);
    setErro(null);
    setParPavimento({});
    setPapelDoGrupo({});
    setTerrenoEscolhido(0);
    setCriarLotes(false);
    setEscolhaDoEsquadro(null);
    const s = novaSessaoDoReconhecimento();
    sessao.current = s;
    try {
      const tagsOcultas = await s.abrir(escolhido.name, await escolhido.arrayBuffer());
      if (sessao.current !== s || tagsOcultas === null) return;
      setArquivo({ nome: escolhido.name, avisos: tagsOcultas.length > 0 ? [`Tag oculta no SketchUp, deixada de fora: ${tagsOcultas.join(', ')}.`] : [] });
    } catch (e) {
      if (sessao.current !== s) return;
      fechar();
      setErro(e instanceof Error ? e.message : String(e));
    } finally {
      setLendo(false);
    }
  }, [fechar]);

  // Reconhecer a cada hipótese mudada — na Worker; o resultado anterior fica na tela até o novo chegar.
  useEffect(() => {
    const s = sessao.current;
    if (!arquivo || !s) return;
    pedir(s, 'reconhecer', () => s.reconhecer(opcoes), setR);
  }, [arquivo, opcoes, pedir]);

  // ESQUADREJAR antes do encosto (mesma ordem de `r.paredes`): o encosto religa as pontas que o giro afastou.
  const esquadro = useMemo(() => (r && graus ? esquadrejarParedes(r.paredes, graus) : null), [r, graus]);
  const encostado = useMemo(() => (r ? encostarNasFaces((esquadro?.paredes ?? r.paredes).map((p) => ({ ...p }))) : null), [r, esquadro]);
  const paredes = encostado?.paredes ?? [];
  const faltaEscolherEsquadro = paredes.length > 0 && escolhaDoEsquadro === null;
  // LOTE PELO GRUPO (09/12/2026): o nome do grupo faz o papel do nome da camada no DXF. Os grupos e o contorno saem
  // dos triângulos, que ficam na Worker (F3).
  const grupos = r?.grupos ?? [];
  const papelDe = (nome: string): 'TERRENO' | '' => papelDoGrupo[nome] ?? (NOME_DE_CAMADA_DE_LOTE.test(nome) ? 'TERRENO' : '');
  const gruposDoLote = grupos.filter((g) => papelDe(g.nome) === 'TERRENO').map((g) => g.nome);
  const chaveDosGrupos = gruposDoLote.join('\u0000');
  useEffect(() => {
    const s = sessao.current;
    if (!r || !chaveDosGrupos || !s) {
      setAneisDoLote([]);
      return;
    }
    pedir(s, 'contorno', () => s.contorno(chaveDosGrupos.split('\u0000')), setAneisDoLote);
  }, [r, chaveDosGrupos, pedir]);
  const terrenoValido = terrenoEscolhido !== null && terrenoEscolhido < aneisDoLote.length ? terrenoEscolhido : null;
  const lotesQueEntram = criarLotes ? aneisDoLote.length - (terrenoValido !== null ? 1 : 0) : 0;
  const doLoteQueEntra = levelIdAtivo ? (terrenoValido !== null ? 1 : 0) + lotesQueEntram : 0;
  const pegada = caixaDePontos([...paredes.flatMap((p) => [p.a, p.b]), ...aneisDoLote.flat()]);
  const { dx, dy } = deslocamentoDaImportacao(ancoragem, pegada, caixaDoDesenho(model), posicao.origem);
  const aneisNoModelo = aneisDoLote.map((anel) => anel.map((p) => ({ x: Math.round(p.x + dx), y: Math.round(p.y + dy) })));
  const chaveDaPrevia = JSON.stringify(aneisNoModelo);
  // As paredes no lugar exato em que o Importar as põe (o mesmo arredondamento do `AddWall`).
  usePreviaDasParedes(paredes.map((q) => ({ a: { x: Math.round(q.a.x + dx), y: Math.round(q.a.y + dy) }, b: { x: Math.round(q.b.x + dx), y: Math.round(q.b.y + dy) }, espessuraMm: Math.max(1, Math.round(q.espessuraMm)) })), onPreviaDasParedes);
  useEffect(() => {
    if (!onPreviaDoLote) return;
    const aneis = JSON.parse(chaveDaPrevia) as Point[][];
    onPreviaDoLote(aneis.length > 0 ? aneis : null);
  }, [chaveDaPrevia, onPreviaDoLote]);
  useEffect(() => () => onPreviaDoLote?.(null), [onPreviaDoLote]);
  // O lote é do ESTUDO (L1, 14/12/2026): o de outro pavimento também conta.
  const jaTemTerreno = useMemo(() => loteDoEstudo(model) !== null, [model]);
  const longe = !!pegada && Math.max(Math.abs(pegada.minX), Math.abs(pegada.maxX), Math.abs(pegada.minY), Math.abs(pegada.maxY)) > 900_000;

  /** O pavimento do desenho a meio metro da cota lida (a sugestão); sem nenhum, CRIAR na cota (P2.32). Quem confirma é a pessoa. */
  const sugestaoDePavimento = (elevationMm: number): string => {
    const perto = [...model.levels].sort((a, b) => Math.abs(a.elevationMm - elevationMm) - Math.abs(b.elevationMm - elevationMm))[0];
    return perto && Math.abs(perto.elevationMm - elevationMm) <= 500 ? perto.id : NOVO_PAVIMENTO;
  };
  const pavimentoDe = (i: number, elevationMm: number) => parPavimento[i] ?? sugestaoDePavimento(elevationMm);

  async function importar() {
    if (!r || ocupado || paredes.length + doLoteQueEntra === 0 || faltaEscolherEsquadro) return;
    // LOTE (L1, 14/12/2026): a pergunta única, olhando o estudo inteiro, ANTES de qualquer coisa entrar (guia §14).
    // Sem provedor de escolha (painel sozinho, em teste) o lote atual fica e o do arquivo não entra.
    let decisaoDoLote: DecisaoDoLote = { substituir: false, apagarMuros: false };
    let semOLote = false;
    if (terrenoValido !== null && jaTemTerreno) {
      const d = await decidirSobreOLote(model, escolher, { levelIdNovo: levelIdAtivo, nomeDoPavimentoNovo: model.levels.find((l) => l.id === levelIdAtivo)?.name ?? null });
      if (d === null) return;
      if (d === 'MANTER') semOLote = true;
      else decisaoDoLote = d;
    }
    const comandos: Command[] = [];
    r.pavimentos.forEach((pav, i) => {
      const escolha = pavimentoDe(i, pav.elevationMm);
      // PAVIMENTO NOVO (P2.32): `AddLevel` com uid próprio, antes das paredes; as paredes apontam pelo `levelUid`.
      let levelId = escolha;
      let levelUid: string | undefined;
      if (escolha === NOVO_PAVIMENTO) {
        levelUid = novoUid();
        levelId = '';
        comandos.push({ type: 'AddLevel', name: nomeDoNovoPavimento(pav.elevationMm), elevationMm: pav.elevationMm, defaultHeightMm: pav.alturaMm || 2800, uid: levelUid });
      } else if (!model.levels.some((l) => l.id === levelId)) return;
      for (const p of pav.paredes) {
        // A parede depois de encostar (mesma ordem de `r.paredes`).
        const k = r.paredes.indexOf(p);
        const q = k >= 0 ? paredes[k] : p;
        // ABERTURAS (P2.29): o vão aponta para a parede pelo `uid` — o `id` só existe depois do lote (o mesmo truque do IFC).
        const uid = novoUid();
        comandos.push({
          type: 'AddWall',
          levelId,
          ...(levelUid ? { levelUid } : {}),
          a: { x: Math.round(q.a.x + dx), y: Math.round(q.a.y + dy) },
          b: { x: Math.round(q.b.x + dx), y: Math.round(q.b.y + dy) },
          thicknessMm: Math.max(1, Math.round(q.espessuraMm)),
          heightMm: Math.max(1, Math.round(q.alturaMm)),
          uid,
        });
        if (!importarAberturas) continue;
        // Encostar pode ter movido a ponta `a` ao longo do eixo: o offset lido era desde a ponta ORIGINAL.
        const ux = p.b.x - p.a.x;
        const uy = p.b.y - p.a.y;
        const Lp = Math.hypot(ux, uy) || 1;
        const desloc = ((q.a.x - p.a.x) * ux + (q.a.y - p.a.y) * uy) / Lp;
        const Lq = Math.hypot(q.b.x - q.a.x, q.b.y - q.a.y);
        for (const ab of p.aberturas) {
          const offsetMm = Math.round(ab.offsetMm - desloc);
          if (offsetMm < 0 || offsetMm + ab.widthMm > Lq) continue;
          comandos.push({ type: 'AddOpening', wallId: '', wallUid: uid, kind: ab.kind, offsetMm, widthMm: ab.widthMm, heightMm: Math.min(ab.heightMm, Math.max(1, Math.round(q.alturaMm))), sillMm: ab.sillMm });
        }
      }
    });
    if (doLoteQueEntra > 0 && levelIdAtivo && !semOLote) {
      comandos.push(...comandosDoLoteImportado(model, levelIdAtivo, aneisNoModelo, { terreno: terrenoValido, criarLotes, ...decisaoDoLote }));
    }
    // L3: a primeira importação define a origem do projeto.
    comandos.push(...posicao.comandosDaOrigem({ dx, dy }, `Importação SketchUp — ${arquivo?.nome ?? 'arquivo .dae'}`));
    onImportar(comandos);
    fechar();
  }

  const campo = 'w-20 rounded-md border border-gray-300 px-2 py-1 text-right text-xs text-slate-800 bg-white enabled:hover:border-gray-400';

  return (
    <div className="px-4 py-3" data-testid="painel-importar-collada">
      {!arquivo && (
        <>
          <p className="text-xs text-slate-500">
            Traz as paredes de um modelo do SketchUp exportado como <strong>COLLADA (.dae)</strong>: Arquivo › Exportar › Modelo 3D › COLLADA. O arquivo só tem faces; o leitor reconhece parede onde há duas faces verticais paralelas a uma distância de parede, com a altura que elas têm. Piso, laje, telhado, mobiliário, vidro e painéis finos ficam de fora, e o que foi recusado aparece com o motivo.
          </p>
          <p className="mt-1 text-[11px] text-slate-400" data-testid="aviso-skp">
            O .skp também é lido direto, sem as tags ocultas. Portas, janelas e vãos livres são reconhecidos onde as duas faces da parede não têm triângulo (retângulo de ao menos 300 mm); grupos com nome de móvel, instalação ou entorno são ignorados.
          </p>
          {grande ? (
            <div className="mt-2 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] text-amber-900" data-testid="aviso-arquivo-grande">
              <p>
                <strong>{grande.name}</strong> tem {Math.round(grande.size / 1048576)} MB e leva alguns minutos para abrir (nos testes, um de 480 MB levou uns 4). Se faltar memória ao navegador, o Chrome fecha a aba — o que a Planta já salvou não se perde, é só recarregar. Para ficar mais leve: numa cópia no SketchUp, apague o que não é parede (mobiliário, vegetação, entorno), ou exporte só a seleção em COLLADA (.dae).
              </p>
              <div className="mt-2 flex gap-2">
                <button
                  type="button"
                  onClick={() => {
                    const f = grande;
                    setGrande(null);
                    void preparar(f);
                  }}
                  className="h-8 rounded-[6px] bg-amber-600 px-2.5 text-[13px] font-medium text-white transition-colors hover:bg-amber-700"
                >
                  Ler mesmo assim
                </button>
                <button type="button" onClick={() => setGrande(null)} className="h-8 rounded-[6px] px-2.5 text-[13px] font-medium text-slate-600 transition-colors hover:text-slate-800">
                  Escolher outro
                </button>
              </div>
            </div>
          ) : (
          <label htmlFor="importar-collada-arquivo" className="mt-2 flex h-8 cursor-pointer items-center justify-center gap-1.5 rounded-[6px] border border-dashed border-slate-300 px-2.5 text-[13px] font-medium text-slate-600 transition-colors hover:border-slate-400 hover:text-slate-800">
            {lendo ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <FileUp className="h-3.5 w-3.5" />}
            {lendo ? 'Lendo…' : 'Escolher arquivo (.skp ou .dae)'}
          </label>
          )}
          <input
            id="importar-collada-arquivo"
            type="file"
            accept=".dae,.skp"
            className="hidden"
            data-testid="arquivo-collada"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f && /\.skp$/i.test(f.name) && f.size >= SKP_GRANDE_MB * 1048576) {
                setErro(null);
                setGrande(f);
              } else if (f) void preparar(f);
              e.target.value = '';
            }}
          />
        </>
      )}

      {erro && <p className="mt-2 text-[11px] text-red-700" data-testid="erro-collada">{erro}</p>}

      {arquivo && !r && (
        <>
          <h4 className="truncate text-xs font-semibold text-slate-700" title={arquivo.nome}>
            {arquivo.nome}
          </h4>
          <p className="mt-1 flex items-center gap-1.5 text-[11px] text-slate-500" data-testid="reconhecendo-collada">
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
            Reconhecendo as paredes… Num modelo grande leva alguns segundos; a tela segue livre.
          </p>
          <div className="mt-3 flex">
            <button type="button" onClick={fechar} className="h-8 rounded-[6px] px-2.5 text-[13px] font-medium text-slate-500 transition-colors hover:text-slate-700">
              Cancelar
            </button>
          </div>
        </>
      )}

      {arquivo && r && (
        <>
          <h4 className="truncate text-xs font-semibold text-slate-700" title={arquivo.nome}>
            {arquivo.nome}
          </h4>
          {ocupado && (
            <p className="flex items-center gap-1.5 text-[11px] text-slate-500" data-testid="reconhecendo-collada">
              <Loader2 className="h-3 w-3 animate-spin" />
              {emCurso.reconhecer > 0 ? 'Reconhecendo de novo com as hipóteses novas…' : 'Tirando o contorno do lote…'}
            </p>
          )}
          <p className="text-[11px] text-slate-500" data-testid="resumo-collada">
            {r.resumo.geometrias} geometria(s) · {r.resumo.instancias} instância(s) · {r.resumo.triangulos} triângulos ({r.resumo.verticais} verticais em {r.resumo.planos} planos) · unidade {r.resumo.unidadeM} m · eixo {r.resumo.upAxis}
          </p>

          {/* ── Hipóteses do reconhecimento ─────────────────────────────── */}
          <div className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1 text-[11px] text-slate-600">
            <label className="flex items-center justify-between gap-2">
              Espessura mín.
              <span className="flex items-center gap-1"><input type="number" value={opcoes.espessuraMinMm} min={1} aria-label="Espessura mínima de parede (mm)" onChange={(e) => setOpcoes({ ...opcoes, espessuraMinMm: Math.max(1, Number(e.target.value) || 0) })} className={campo} /><span className="w-6 text-slate-400">mm</span></span>
            </label>
            <label className="flex items-center justify-between gap-2">
              Espessura máx.
              <span className="flex items-center gap-1"><input type="number" value={opcoes.espessuraMaxMm} min={1} aria-label="Espessura máxima de parede (mm)" onChange={(e) => setOpcoes({ ...opcoes, espessuraMaxMm: Math.max(1, Number(e.target.value) || 0) })} className={campo} /><span className="w-6 text-slate-400">mm</span></span>
            </label>
            <label className="flex items-center justify-between gap-2">
              Comprimento mín.
              <span className="flex items-center gap-1"><input type="number" value={opcoes.comprimentoMinMm} min={1} aria-label="Comprimento mínimo de parede (mm)" onChange={(e) => setOpcoes({ ...opcoes, comprimentoMinMm: Math.max(1, Number(e.target.value) || 0) })} className={campo} /><span className="w-6 text-slate-400">mm</span></span>
            </label>
            <label className="flex items-center justify-between gap-2">
              Vão mín.
              <span className="flex items-center gap-1"><input type="number" value={opcoes.vaoMinMm} min={50} aria-label="Menor vão reconhecido (mm)" onChange={(e) => setOpcoes({ ...opcoes, vaoMinMm: Math.max(50, Number(e.target.value) || 0) })} className={campo} /><span className="w-6 text-slate-400">mm</span></span>
            </label>
            <label className="flex items-center justify-between gap-2">
              Emendar vão livre até
              <span className="flex items-center gap-1"><input type="number" value={opcoes.vaoLivreMaxMm} min={0} step={100} aria-label="Maior vão livre emendado entre duas paredes colineares (mm; 0 = nunca)" onChange={(e) => setOpcoes({ ...opcoes, vaoLivreMaxMm: Math.max(0, Number(e.target.value) || 0) })} className={campo} /><span className="w-6 text-slate-400">mm</span></span>
            </label>
            <label className="flex items-center justify-between gap-2">
              Altura mín.
              <span className="flex items-center gap-1"><input type="number" value={opcoes.alturaMinMm} min={1} aria-label="Altura mínima de parede (mm)" onChange={(e) => setOpcoes({ ...opcoes, alturaMinMm: Math.max(1, Number(e.target.value) || 0) })} className={campo} /><span className="w-6 text-slate-400">mm</span></span>
            </label>
          </div>

          <label className="mt-1.5 flex items-center gap-2 text-[11px] text-slate-600">
            <input type="checkbox" checked={opcoes.ignorarNos !== null} onChange={(e) => setOpcoes({ ...opcoes, ignorarNos: e.target.checked ? IGNORAR_NOS_PADRAO : null })} aria-label="Ignorar grupos com nome de móvel, instalação ou entorno" />
            Ignorar grupos com nome de móvel/instalação/entorno{r.resumo.triangulosIgnoradosPorNome > 0 ? ` (${r.resumo.triangulosIgnoradosPorNome} triângulos fora)` : ''}
          </label>
          <label className="mt-1 flex items-center gap-2 text-[11px] text-slate-600">
            <input type="checkbox" checked={importarAberturas} onChange={(e) => setImportarAberturas(e.target.checked)} aria-label="Importar as aberturas reconhecidas" data-testid="importar-aberturas" />
            Importar aberturas ({r.resumo.aberturas.portas} porta(s) · {r.resumo.aberturas.janelas} janela(s) · {r.resumo.aberturas.vaos} vão(s) livre(s))
          </label>

          {/* ── Pavimentos ──────────────────────────────────────────────── */}
          {r.pavimentos.length > 0 && (
            <div className="mt-2 space-y-1" data-testid="pavimentos-collada">
              <p className="text-[11px] font-semibold text-slate-600">Cota lida → pavimento do desenho</p>
              {r.pavimentos.map((pav, i) => (
                <label key={i} className="flex items-center justify-between gap-2 text-[11px] text-slate-600">
                  <span>
                    base {m2(pav.elevationMm)} m · {pav.paredes.length} parede(s) · h {m2(pav.alturaMm)} m
                  </span>
                  <select value={pavimentoDe(i, pav.elevationMm)} onChange={(e) => setParPavimento({ ...parPavimento, [i]: e.target.value })} aria-label={`Pavimento para a cota ${m2(pav.elevationMm)} m`} className="rounded-md border border-gray-300 px-2 py-1 text-xs text-slate-800 bg-white enabled:hover:border-gray-400">
                    <option value={NOVO_PAVIMENTO}>Criar «{nomeDoNovoPavimento(pav.elevationMm)}»</option>
                    {model.levels.map((l) => (
                      <option key={l.id} value={l.id}>
                        {l.name} ({m2(l.elevationMm)} m)
                      </option>
                    ))}
                  </select>
                </label>
              ))}
            </div>
          )}

          {/* ── Onde cai ────────────────────────────────────────────────── */}
          <label className="mt-2 block text-[11px] font-semibold text-slate-600">
            Posição
            <select value={ancoragem} onChange={(e) => setAncoragem(e.target.value as AncoragemIfc)} aria-label="Onde ancorar o modelo importado" className="mt-0.5 block w-full rounded-md border border-gray-300 px-2 py-1 text-xs text-slate-800 bg-white enabled:hover:border-gray-400">
              <OpcaoPontoDeOrigem temOrigem={!!posicao.origem} />
              <option value="ARQUIVO">Manter as coordenadas do arquivo</option>
              <option value="ORIGEM">Encostar na origem</option>
              <option value="DESENHO">Centralizar no desenho</option>
            </select>
          </label>
          <DefinirOrigemDoProjeto o={posicao} />
          {ancoragem === 'ARQUIVO' && longe && <p className="mt-0.5 text-[10px] text-amber-700">O modelo está a mais de 900 m da origem do arquivo: acima de 1.000 m o desenho recusa a importação. Escolha outra posição.</p>}

          {/* ── O que vai entrar ────────────────────────────────────────── */}
          <p className="mt-2 text-[11px] text-slate-500" data-testid="paredes-collada">
            {paredes.length === 0
              ? 'Nenhuma parede reconhecida.'
              : `${paredes.length} parede(s) · ${m2(paredes.reduce((s, p) => s + p.comprimentoMm, 0))} m no total · espessuras ${[...new Set(paredes.map((p) => p.espessuraMm))].sort((a, b) => a - b).join(', ')} mm`}
            {encostado && encostado.encostadas > 0 ? ` · ${encostado.encostadas} ponta(s) encostada(s) no eixo vizinho` : ''}
            {encostado && encostado.soltas > 0 ? ` · ${encostado.soltas} ponta(s) solta(s)` : ''}
          </p>
          {(r.resumo.paresRecusados.baixos > 0 || r.resumo.paresRecusados.curtos > 0 || r.resumo.planosSemPar > 0) && (
            <div className="mt-2 rounded-md bg-amber-50 px-2 py-1.5" data-testid="recusas-collada">
              <p className="flex items-center gap-1 text-[11px] font-medium text-amber-800">
                <AlertTriangle className="h-3 w-3" />
                Fora da importação
              </p>
              <ul className="mt-0.5 space-y-0.5 text-[10px] text-amber-700">
                {r.resumo.paresRecusados.baixos > 0 && <li>{r.resumo.paresRecusados.baixos} par(es) de faces mais baixo(s) que {opcoes.alturaMinMm} mm (viga, borda de laje, mureta)</li>}
                {r.resumo.paresRecusados.curtos > 0 && <li>{r.resumo.paresRecusados.curtos} par(es) mais curto(s) que {opcoes.comprimentoMinMm} mm ou que 2× a espessura (pilar, testa de parede)</li>}
                {r.resumo.planosSemPar > 0 && <li>{r.resumo.planosSemPar} plano(s) vertical(is) sem face oposta (painel, mobiliário, vidro, borda de laje)</li>}
              </ul>
            </div>
          )}
          {arquivo.avisos.length + r.avisos.length > 0 && (
            <ul className="mt-1 space-y-0.5 text-[10px] text-slate-500" data-testid="avisos-collada">
              {[...arquivo.avisos, ...r.avisos].map((a) => (
                <li key={a}>{a}</li>
              ))}
            </ul>
          )}

          {/* ── Lote / terreno pelo grupo (09/12/2026) ───────────────────── */}
          {grupos.length > 0 && (
            <div className="mt-2" data-testid="grupos-lote-collada">
              <p className="text-[11px] font-semibold text-slate-600">Grupos com superfície</p>
              <div className="mt-0.5 max-h-32 overflow-y-auto rounded-md border border-gray-300 bg-white px-2 py-1">
                {grupos.map((g) => (
                  <div key={g.nome} className="flex items-center gap-2 py-0.5 text-xs text-slate-800">
                    <span className="min-w-0 flex-1 truncate" title={g.nome}>{g.nome}</span>
                    <span className="shrink-0 tabular-nums text-[10px] text-slate-500">{g.areaM2.toFixed(0)} m²</span>
                    <select
                      value={papelDe(g.nome)}
                      onChange={(e) => setPapelDoGrupo((atual) => ({ ...atual, [g.nome]: e.target.value as 'TERRENO' | '' }))}
                      aria-label={`Grupo ${g.nome}`}
                      className="h-9 w-32 shrink-0 rounded-[6px] border border-gray-300 bg-white px-2 text-sm text-slate-800 enabled:hover:border-gray-400"
                    >
                      <option value="">—</option>
                      <option value="TERRENO">Lote/Terreno</option>
                    </select>
                  </div>
                ))}
              </div>
              <p className="mt-0.5 text-[10px] text-slate-400">O grupo marcado como Lote/Terreno vira o terreno do estudo pelo contorno da superfície (o nome com lote, terreno, divisa ou limite já chega marcado).</p>
              {gruposDoLote.length > 0 && (
                <ContornosDoLoteImportado
                  aneis={aneisNoModelo}
                  abertos={[]}
                  terreno={terrenoValido}
                  onTerreno={setTerrenoEscolhido}
                  criarLotes={criarLotes}
                  onCriarLotes={setCriarLotes}
                  jaTemTerreno={jaTemTerreno}
                />
              )}
            </div>
          )}

          {paredes.length > 0 && (
            <PerguntaDoEsquadro
              escolha={escolhaDoEsquadro}
              onEscolha={setEscolhaDoEsquadro}
              limiteGraus={limiteDoEsquadro}
              onLimiteGraus={setLimiteDoEsquadro}
              resultado={esquadro ? { esquadrejadas: esquadro.esquadrejadas, foraDoLimite: esquadro.foraDoLimite } : null}
            />
          )}

          <div className="mt-3 flex gap-1.5">
            <button
              type="button"
              onClick={() => void importar()}
              disabled={ocupado || paredes.length + doLoteQueEntra === 0 || (ancoragem === 'ARQUIVO' && longe) || faltaEscolherEsquadro}
              title={ocupado ? 'Aguarde: o reconhecimento das paredes ainda está rodando' : faltaEscolherEsquadro ? MOTIVO_SEM_ESCOLHA_DO_ESQUADRO : ancoragem === 'ARQUIVO' && longe ? 'O desenho está longe demais da origem — escolha outra posição' : paredes.length + doLoteQueEntra === 0 ? 'Nenhuma parede nem lote reconhecido no arquivo' : undefined}
              className="inline-flex h-8 flex-1 items-center justify-center gap-1.5 rounded-[6px] bg-blue-600 px-2.5 text-[13px] font-medium text-white transition-all hover:bg-blue-700 active:scale-95 disabled:opacity-40" data-testid="importar-collada">
              <Check className="h-3.5 w-3.5" />
              Importar {paredes.length}{doLoteQueEntra > 0 ? ` + ${doLoteQueEntra}` : ''}
            </button>
            <button type="button" onClick={fechar} className="h-8 rounded-[6px] px-2.5 text-[13px] font-medium text-slate-500 transition-colors hover:text-slate-700">
              Cancelar
            </button>
          </div>
        </>
      )}
    </div>
  );
}

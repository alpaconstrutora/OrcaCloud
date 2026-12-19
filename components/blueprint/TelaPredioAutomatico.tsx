/**
 * TELA "Prédio automático" (PA2 do plano docs/planos/2026-11-12-predio-automatico.md, 13/11/2026): do BLOCO da massa ao
 * prédio — o pavimento tipo com as cópias vivas, a planta das unidades e o tipo levando as instalações aos andares — numa
 * prévia gerada no Web Worker, com o resumo, a planta de cada pavimento, as etapas e o relatório, e as duas saídas:
 * "Lançar" (um lote, um Ctrl+Z — com a trava `conferirPlanoDoPredio` antes) e "Criar alternativa". Molde:
 * `TelaCasaAutomatica` (as mesmas abas, a barra com as ações e a faixa de estado).
 */
import React, { useEffect, useRef, useState } from 'react';
import { Building2, ChevronDown, ChevronRight, CircleDot, ClipboardList, Flame, MapPin, Play, Ruler, Settings2, Square, Wand2 } from 'lucide-react';

import Button from '../ui/Button';
import { SecaoTitulo } from '../ui/SecaoTitulo';
import { TabsBar, type TabsBarItem } from '../ui/TabsBar';
import PlantaDaPrevia, { type DisciplinaDaPrevia, type MarcaNaPrevia } from './PlantaDaPrevia';
import { Numero } from './TelaCasaAutomatica';
import { TabelaFurosPrevistos } from './TabelaFurosPrevistos';
import { disciplinaDoLocal } from '../../utils/blueprintLocalDaPendencia';
import { ROTULO_DA_PENDENCIA, type GrupoDaPendencia, type PendenciaDoPpci, type SituacaoDaEtapa } from '../../utils/blueprintGeradorPpci';
import { ROTULO_DO_ESQUEMA } from '../../utils/blueprintPavimentoTipoDaMassa';
import type { Produto, ProdutoDoBloco } from '../../utils/blueprintProduto';
import type { HipotesesDoPredio, PlanoDoPredio } from '../../utils/blueprintPredioAutomatico';
import type { EstadoDoPredioAutomatico } from '../../hooks/usePredioAutomatico';
import type { AndarDoEmpreendimento, PapelDoAndar } from '../../utils/predioAutomatico/andaresDoEmpreendimento';

const COR_DA_SITUACAO: Record<SituacaoDaEtapa, string> = {
  LANCOU: 'text-emerald-700',
  NADA_A_FAZER: 'text-slate-500',
  NAO_EXIGIDA: 'text-slate-400',
  NAO_RODOU: 'text-amber-700',
  CALCULOU: 'text-sky-700',
};
const ROTULO_DA_SITUACAO: Record<SituacaoDaEtapa, string> = { LANCOU: 'lança', NADA_A_FAZER: 'nada a fazer', NAO_EXIGIDA: 'desligada', NAO_RODOU: 'não rodou', CALCULOU: 'calcula' };
const ORDEM: GrupoDaPendencia[] = ['VERIFICACAO', 'PREMISSA', 'SEM_SOLUCAO', 'CONFLITO', 'NAO_DECIDIDO', 'CONFERIR'];

export const MOTIVO_GERANDO_PREDIO = 'Aguarde: o prédio está sendo gerado.';
/** PE3: o papel do andar da ficha, em texto. */
const PAPEL_DO_ANDAR: Record<PapelDoAndar, string> = { GARAGEM: 'garagem', TIPO: 'pavimento tipo', COPIA: 'cópia do tipo', PROPRIO: 'andar próprio' };

export const MOTIVO_PREVIA_VELHA_PREDIO = 'O produto ou as hipóteses mudaram depois da prévia — gere de novo.';

interface Props {
  predio: EstadoDoPredioAutomatico;
  /** O bloco de onde o prédio nasce. */
  bloco: { nome: string; pavimentos: number };
  produto: Produto;
  /** A distribuição do produto neste bloco (`null` = produto sem tipologia). */
  doBloco: ProdutoDoBloco | null;
  onEditarProduto: () => void;
  /**
   * PE3 (18/11/2026): o prédio sai das unidades do Empreendimento (a torre e os andares da ficha) — o Programa mostra a
   * torre e os apartamentos do andar tipo, e o produto do estudo não é pedido.
   */
  doEmpreendimento?: { torre: string; empreendimento: string; andares: AndarDoEmpreendimento[] } | null;
  hipoteses: HipotesesDoPredio;
  onHipoteses: (h: HipotesesDoPredio) => void;
  motivoParaNaoGerar: string | null;
  onGerar: () => void;
  /** A prévia é de outro produto ou de outras hipóteses (a assinatura do pedido mudou). */
  desatualizada?: boolean;
  /** `conferirPlanoDoPredio` sobre o desenho de agora; `null` sem prévia. */
  prova: { ok: true } | { ok: false; motivo: string } | null;
  onLancar: () => Promise<void>;
  onCriarAlternativa: () => Promise<void>;
  /** O que o último "Lançar" fez. */
  lancado: string | null;
  /** Abre a gaveta Pré-dimensionar no prédio lançado; `null` sem pilares e vigas no desenho. */
  onPreDimensionar?: (() => void) | null;
}

type Aba = 'programa' | 'hipoteses' | 'resultado' | 'ppci' | 'compatibilizacao' | 'relatorio';

const rotuloCls = 'text-xs font-semibold text-slate-500';
const cardCls = 'rounded-[10px] border border-gray-100 bg-white p-6 shadow-sm';
const f2 = (v: number) => v.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

function Dado({ rotulo, valor, nota }: { rotulo: string; valor: React.ReactNode; nota?: React.ReactNode }) {
  return (
    <div className="space-y-1">
      <dt className={rotuloCls}>{rotulo}</dt>
      <dd className="text-lg font-semibold text-gray-900 tabular-nums">{valor}</dd>
      {nota && <dd className="text-xs text-slate-500">{nota}</dd>}
    </div>
  );
}

/** PA10b: a aba Compatibilização — conflitos, encostos, passagens na laje e a lista de furos para o calculista. */
function PainelDaCompatibilizacao({ c, pavimentos }: { c: NonNullable<PlanoDoPredio['resumo']['compatibilizacao']>; pavimentos: ReadonlyMap<string, string> }) {
  const totalDeConflitos = Object.values(c.conflitos).reduce((s, n) => s + n, 0);
  const porTipo = [
    [c.conflitos.ABERTURA, 'em porta ou janela'],
    [c.conflitos.PILAR, 'em pilar'],
    [c.conflitos.REDE, 'encontro(s) entre redes'],
    [c.conflitos.EQUIPAMENTO, 'em equipamento'],
    [c.conflitos.OUTRO, 'em outra peça'],
  ]
    .filter(([n]) => (n as number) > 0)
    .map(([n, r]) => `${n} ${r}`)
    .join(' · ');
  return (
    <div role="tabpanel" aria-label="Compatibilização" className={`space-y-6 ${cardCls}`} data-testid="compatibilizacao-do-predio">
      <SecaoTitulo icon={CircleDot} titulo="Compatibilização" resumo={`${totalDeConflitos} conflito(s) · ${c.furos.lista.length} furo(s) para o calculista`} />
      <dl className="grid grid-cols-2 gap-x-6 gap-y-4 md:grid-cols-4">
        <Dado rotulo="Conflitos" valor={totalDeConflitos.toLocaleString('pt-BR')} nota={porTipo || 'nenhuma rede dentro de outro corpo, nem redes se cruzando'} />
        <Dado rotulo="Encostos" valor={c.encostos.toLocaleString('pt-BR')} nota="o tubo rente a pilar, vão ou equipamento: o eixo fora, a espessura alcança" />
        <Dado rotulo="Prumadas na laje" valor={`${c.passagens.furos.toLocaleString('pt-BR')} furo(s)`} nota={`${c.passagens.noNucleo} no shaft · ${c.passagens.embutidas} eletroduto(s) embutido(s)`} />
        <Dado rotulo="Furos para o calculista" valor={c.furos.lista.length.toLocaleString('pt-BR')} nota={`${c.furos.emViga} em viga (${c.furos.verificar} a verificar) · ${c.furos.emBaldrame} em baldrame · ${c.furos.emLaje} em laje`} />
      </dl>
      <p className="text-sm text-slate-600">Contados no prédio inteiro. A prumada que atravessa a laje é passagem, não conflito; a rede que atravessa viga ou laje vira furo previsto. Os locais de cada conflito estão no Relatório.</p>
      {c.porPavimento.length > 0 && (
        <section className="space-y-2">
          <h4 className={rotuloCls}>Por pavimento</h4>
          <ul className="divide-y divide-gray-100 text-sm" data-testid="compatibilizacao-por-pavimento">
            {c.porPavimento.map((p) => (
              <li key={p.nome} className="flex flex-wrap items-center justify-between gap-2 py-1.5">
                <span className="text-gray-700">{p.nome}</span>
                <span className={p.conflitos ? 'font-medium text-red-700' : 'text-gray-700'}>
                  {p.conflitos} conflito(s) · {p.encostos} encosto(s)
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}
      <section className="space-y-2">
        <h4 className={rotuloCls}>Furos previstos para o calculista (o tipo e os pavimentos únicos — cada andar copiado repete os do tipo)</h4>
        <TabelaFurosPrevistos furos={c.furos.lista} pavimentos={pavimentos} />
      </section>
    </div>
  );
}

export default function TelaPredioAutomatico(props: Props) {
  const { predio, prova, doBloco, produto } = props;
  const [ocupado, setOcupado] = useState<string | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [aberto, setAberto] = useState<GrupoDaPendencia | null>('SEM_SOLUCAO');
  const plano = predio.plano;
  const [nivelDaPrevia, setNivelDaPrevia] = useState<string | null>(null);
  const [disciplinaDaPrevia, setDisciplinaDaPrevia] = useState<DisciplinaDaPrevia>('ARQUITETURA');
  // A pendência escolhida no Relatório, marcada na planta — só vale para a prévia em que foi escolhida.
  const [marcado, setMarcado] = useState<{ plano: unknown; texto: string; marcas: MarcaNaPrevia[] } | null>(null);
  const marcadoAgora = marcado && marcado.plano === plano ? marcado : null;
  const plantaRef = useRef<HTMLElement | null>(null);
  const [aba, setAba] = useState<Aba>(plano ? 'resultado' : 'programa');

  const verNaPlanta = (x: PendenciaDoPpci) => {
    if (!plano || !x.locais?.length) return;
    const l = x.locais[0];
    setNivelDaPrevia(l.levelId);
    setDisciplinaDaPrevia(disciplinaDoLocal(plano.resultado, l));
    setMarcado({ plano, texto: x.texto, marcas: x.locais.flatMap((y) => (y.ponto ? [{ levelId: y.levelId, ponto: y.ponto }] : [])) });
    setAba('resultado');
  };
  useEffect(() => {
    if (marcadoAgora) plantaRef.current?.scrollIntoView?.({ behavior: 'smooth', block: 'center' });
  }, [marcadoAgora]);

  // Ao terminar de gerar, o resultado — a menos que se esteja lendo o relatório.
  const rodava = useRef(predio.rodando);
  useEffect(() => {
    if (rodava.current && !predio.rodando && predio.plano) setAba((a) => (a === 'relatorio' ? a : 'resultado'));
    rodava.current = predio.rodando;
  }, [predio.rodando, predio.plano]);

  // A prévia abre no pavimento tipo; o escolhido que a prévia nova não tem volta para ele.
  const niveis = plano?.resultado.levels ?? [];
  const nivelEfetivo = niveis.some((l) => l.id === nivelDaPrevia) ? nivelDaPrevia : (plano?.tipoLevelId ?? null);

  const motivoDeCriar = !plano
    ? 'Gere a prévia primeiro'
    : plano.comandos.length === 0
      ? 'A prévia não tem nada a lançar'
      : predio.rodando
        ? MOTIVO_GERANDO_PREDIO
        : props.desatualizada
          ? MOTIVO_PREVIA_VELHA_PREDIO
          : ocupado
            ? 'Aguarde a ação em curso'
            : undefined;
  const motivoDeLancar = motivoDeCriar ?? (prova && !prova.ok ? prova.motivo : undefined);
  const avisoDeLancar = plano && plano.comandos.length > 0 && !predio.rodando ? motivoDeLancar : undefined;

  const agir = async (nome: string, fn: () => Promise<void>) => {
    setOcupado(nome);
    setErro(null);
    try {
      await fn();
    } catch (e) {
      setErro(e instanceof Error ? e.message : String(e));
    } finally {
      setOcupado(null);
    }
  };

  // O andar tipo da distribuição: o piso com as unidades do tipo (o mesmo que o motor divide).
  const pisoTipo = doBloco ? (doBloco.pisos.find((x) => x.unidades === doBloco.unidadesPorPavimento) ?? null) : null;
  const tipologiasDoTipo = pisoTipo
    ? Object.entries(pisoTipo.porTipologia)
        .filter(([, n]) => n > 0)
        .map(([id, n]) => ({ id, n, t: produto.tipologias.find((x) => x.id === id) ?? null }))
    : [];
  const semSolucao = plano ? plano.pendencias.filter((x) => x.grupo === 'SEM_SOLUCAO').length : 0;

  const abas: TabsBarItem<Aba>[] = [
    { id: 'programa', label: 'Programa' },
    { id: 'hipoteses', label: 'Hipóteses' },
    ...(plano
      ? ([
          { id: 'resultado', label: 'Resultado' },
          ...(plano.resumo.incendio ? [{ id: 'ppci' as const, label: 'PPCI' }] : []),
          ...(plano.resumo.compatibilizacao ? [{ id: 'compatibilizacao' as const, label: 'Compatibilização' }] : []),
          {
            id: 'relatorio',
            label: 'Relatório',
            badge: plano.pendencias.length,
            badgeTom: semSolucao > 0 ? 'alerta' : undefined,
            badgeTitulo: `${plano.pendencias.length} item(ns)`,
          },
        ] as TabsBarItem<Aba>[])
      : []),
  ];
  const abaEfetiva: Aba = abas.some((a) => a.id === aba) ? aba : plano ? 'resultado' : 'programa';

  return (
    <div className="space-y-6" data-testid="tela-predio">
      {/* ── Abas + as ações da tela: Gerar, Criar alternativa e Lançar à vista em qualquer aba ── */}
      <div>
        <TabsBar tabs={abas} value={abaEfetiva} onChange={setAba}>
          {predio.rodando ? (
            <Button variant="secondary" onClick={predio.cancelar} data-testid="parar-predio" className="border-red-200 text-red-700 hover:bg-red-50">
              <Square className="h-4 w-4" /> Parar
            </Button>
          ) : (
            <Button variant={plano ? 'secondary' : 'primary'} onClick={props.onGerar} disabled={!!props.motivoParaNaoGerar} title={props.motivoParaNaoGerar ?? undefined} data-testid="gerar-predio">
              <Play className="h-4 w-4" /> {plano ? 'Gerar de novo' : 'Gerar prévia'}
            </Button>
          )}
          {plano && (
            <>
              <Button variant="secondary" onClick={() => agir('criar', props.onCriarAlternativa)} disabled={!!motivoDeCriar} title={motivoDeCriar} data-testid="criar-alternativa-predio">
                {ocupado === 'criar' ? 'Criando…' : 'Criar alternativa'}
              </Button>
              <Button onClick={() => agir('lancar', props.onLancar)} disabled={!!motivoDeLancar} title={motivoDeLancar} data-testid="lancar-predio">
                {ocupado === 'lancar' ? 'Lançando…' : `Lançar os ${plano.resumo.pavimentosLancados} pavimentos`}
              </Button>
            </>
          )}
        </TabsBar>

        {((props.motivoParaNaoGerar && !predio.rodando) || predio.rodando || erro || predio.erro || props.lancado || avisoDeLancar) && (
          <div className="mb-3 space-y-2">
            {props.motivoParaNaoGerar && !predio.rodando && (
              <p className="text-xs text-amber-700" data-testid="motivo-gerar-predio">
                {props.motivoParaNaoGerar}
              </p>
            )}
            {predio.rodando && (
              <p className="text-sm text-slate-600" data-testid="progresso-predio">
                {predio.progresso ? `Etapa ${predio.progresso.indice} de ${predio.progresso.total}: ${predio.progresso.rotulo}` : 'Gerando o prédio…'}
              </p>
            )}
            {(erro || predio.erro) && (
              <p role="alert" className="text-sm text-red-700">
                {erro ?? predio.erro}
              </p>
            )}
            {props.lancado && (
              <div className="flex flex-wrap items-center gap-3 rounded-[6px] border border-emerald-200 bg-emerald-50 px-3 py-2">
                <p className="min-w-0 flex-1 text-sm text-emerald-800">{props.lancado}</p>
                {props.onPreDimensionar && (
                  <Button variant="secondary" onClick={props.onPreDimensionar} title="Ajusta as seções e as estacas pela carga do prédio, com prévia antes de gravar">
                    <Ruler className="h-4 w-4" /> Pré-dimensionar
                  </Button>
                )}
              </div>
            )}
            {avisoDeLancar && <p className="text-xs text-amber-700">{avisoDeLancar}</p>}
          </div>
        )}
      </div>

      {/* ── Programa: o que o motor lê — o bloco e o produto distribuído nele ── */}
      {abaEfetiva === 'programa' && props.doEmpreendimento && (
        <div role="tabpanel" aria-label="Programa" className={`space-y-6 ${cardCls}`} data-testid="programa-do-predio">
          <SecaoTitulo
            icon={Building2}
            titulo={`${props.doEmpreendimento.torre} — pelo Empreendimento "${props.doEmpreendimento.empreendimento}"`}
            resumo="os andares e os apartamentos saem de Torres & Unidades (o produto do estudo não entra)"
          />
          <section className="space-y-2">
            <h4 className={rotuloCls}>Andares da torre</h4>
            <ul className="space-y-1 text-sm text-gray-700" data-testid="andares-da-torre">
              {[...props.doEmpreendimento.andares].reverse().map((a) => (
                <li key={a.numero}>
                  <span className="font-medium text-gray-900">{a.nome}</span> · {PAPEL_DO_ANDAR[a.papel]}
                  {a.unidades.length > 0 ? ` · ${a.unidades.length} apartamento(s)` : ''}
                  {a.comuns.length > 0 ? ` · ${a.comuns.map((c) => c.nome).join(', ')}` : ''}
                </li>
              ))}
            </ul>
          </section>
          <section className="space-y-2">
            <h4 className={rotuloCls}>Apartamentos do andar tipo</h4>
            <ul className="space-y-1 text-sm text-gray-700" data-testid="apartamentos-do-tipo">
              {(props.doEmpreendimento.andares.find((a) => a.papel === 'TIPO')?.unidades ?? []).map((u) => (
                <li key={u.id ?? u.nome}>
                  {u.nome}
                  {u.tipologia ? ` · ${u.tipologia}` : ''} · {f2(u.areaPrivativaM2 ?? 0)} m²{u.dormitorios ? ` · ${u.dormitorios} dorm.` : ''}
                  {u.posicao ? ` · ${u.posicao.toLowerCase()}` : ''}
                </li>
              ))}
            </ul>
          </section>
        </div>
      )}
      {abaEfetiva === 'programa' && !props.doEmpreendimento && (
        <div role="tabpanel" aria-label="Programa" className={`space-y-6 ${cardCls}`} data-testid="programa-do-predio">
          <SecaoTitulo
            icon={Building2}
            titulo={`Bloco "${props.bloco.nome}"`}
            resumo={`produto "${produto.nome}" distribuído no bloco (Terreno › Massa › Produto)`}
            acoes={
              <Button variant="secondary" onClick={props.onEditarProduto} data-testid="editar-produto-do-predio">
                Editar o produto
              </Button>
            }
          />
          {doBloco && doBloco.unidades > 0 ? (
            <>
              <dl className="grid grid-cols-2 gap-x-6 gap-y-4 md:grid-cols-4">
                <Dado rotulo="Pavimentos do bloco" valor={props.bloco.pavimentos} />
                <Dado rotulo="Unidades por andar" valor={doBloco.unidadesPorPavimento} nota={`${doBloco.unidades} no bloco`} />
                <Dado rotulo="Núcleo" valor={`${f2(doBloco.nucleo.m2)} m²`} nota={`${doBloco.nucleo.elevadores} elevador(es) · ${doBloco.nucleo.explicacao}`} />
                <Dado rotulo="Eficiência do andar" valor={doBloco.eficienciaDoPavimentoPct != null ? `${f2(doBloco.eficienciaDoPavimentoPct)} %` : '—'} nota="privativa ÷ bruta" />
              </dl>
              <section className="space-y-2">
                <h4 className={rotuloCls}>Tipologias no andar tipo</h4>
                <ul className="space-y-1 text-sm text-gray-700" data-testid="tipologias-do-tipo">
                  {tipologiasDoTipo.map(({ id, n, t }) => (
                    <li key={id}>
                      {n} × {t?.nome ?? id}
                      {t ? ` · ${f2(t.areaPrivativaM2)} m² · ${t.dormitorios} dorm.` : ''}
                    </li>
                  ))}
                </ul>
              </section>
            </>
          ) : (
            <p className="text-sm text-amber-700">Sem unidade neste bloco: defina as tipologias do produto.</p>
          )}
        </div>
      )}

      {/* ── Hipóteses ── */}
      {abaEfetiva === 'hipoteses' && (
        <div role="tabpanel" aria-label="Hipóteses" className={`space-y-4 ${cardCls}`} data-testid="hipoteses-do-predio">
          <SecaoTitulo icon={Settings2} titulo="Hipóteses" resumo="o que o prédio leva" />
          <label className="flex items-start gap-2 text-sm text-gray-700">
            <input type="checkbox" className="mt-0.5 h-4 w-4 rounded border-gray-300" checked={props.hipoteses.plantas} onChange={(e) => props.onHipoteses({ ...props.hipoteses, plantas: e.target.checked })} data-testid="hipotese-plantas" />
            <span>
              Gerar a planta interna das unidades (cômodos, portas e janelas)
              <span className="block text-xs text-slate-500">Desligado, cada unidade sai só com o perímetro — para desenhar à mão.</span>
            </span>
          </label>
          <label className="flex items-start gap-2 text-sm text-gray-700">
            <input type="checkbox" className="mt-0.5 h-4 w-4 rounded border-gray-300" checked={props.hipoteses.terreo} onChange={(e) => props.onHipoteses({ ...props.hipoteses, terreo: e.target.checked })} data-testid="hipotese-terreo" />
            <span>
              Montar o térreo (hall e portaria, centro de medição, casa de bombas e áreas comuns) e o núcleo desde ele
              <span className="block text-xs text-slate-500">As fatias das unidades viram as salas do condomínio; a porta de entrada vai na fachada do hall voltada para a rua.</span>
            </span>
          </label>
          <label className="flex items-start gap-2 text-sm text-gray-700">
            <input type="checkbox" className="mt-0.5 h-4 w-4 rounded border-gray-300" checked={props.hipoteses.cobertura} onChange={(e) => props.onHipoteses({ ...props.hipoteses, cobertura: e.target.checked })} data-testid="hipotese-cobertura" />
            <span>
              Montar a cobertura (laje, platibanda e área técnica) e os reservatórios
              <span className="block text-xs text-slate-500">O inferior na casa de bombas, o superior sobre o núcleo — pela população contada nos dormitórios de todos os andares.</span>
            </span>
          </label>
          <label className="flex items-start gap-2 text-sm text-gray-700">
            <input type="checkbox" className="mt-0.5 h-4 w-4 rounded border-gray-300" checked={props.hipoteses.estrutura} onChange={(e) => props.onHipoteses({ ...props.hipoteses, estrutura: e.target.checked })} data-testid="hipotese-estrutura" />
            <span>
              Lançar a estrutura (pilares, vigas, lajes, eixos) e as fundações
              <span className="block text-xs text-slate-500">No tipo, com as hipóteses padrão das gavetas de lançamento — vai às cópias; a mesma malha no térreo, com os pilares em prumada. A fundação é pré-dimensionamento: o prédio exige cálculo.</span>
            </span>
          </label>
          <label className="flex items-start gap-2 text-sm text-gray-700">
            <input type="checkbox" className="mt-0.5 h-4 w-4 rounded border-gray-300" checked={props.hipoteses.eletrica} onChange={(e) => props.onHipoteses({ ...props.hipoteses, eletrica: e.target.checked })} data-testid="hipotese-eletrica" />
            <span>
              Lançar a elétrica coletiva (pontos, QD por unidade, QGBT e medidores, quadro de serviço)
              <span className="block text-xs text-slate-500">O QD de cada unidade no tipo vai às cópias; no térreo, um medidor por unidade de cada andar e o do condomínio. A demanda do QGBT soma as unidades pela diversidade.</span>
            </span>
          </label>
          <label className="flex items-start gap-2 text-sm text-gray-700">
            <input type="checkbox" className="mt-0.5 h-4 w-4 rounded border-gray-300" checked={props.hipoteses.climatizacao} disabled={!props.hipoteses.eletrica} title={props.hipoteses.eletrica ? undefined : 'A climatização liga os splits no QD da unidade — ligue a elétrica'} onChange={(e) => props.onHipoteses({ ...props.hipoteses, climatizacao: e.target.checked })} data-testid="hipotese-climatizacao" />
            <span>
              Climatizar as unidades (splits, linhas e drenos; o circuito no QD da unidade)
              <span className="block text-xs text-slate-500">Pelo catálogo de evaporadoras da organização e as premissas de climatização do estudo; os eletrodutos e a prumada no shaft vêm junto.</span>
            </span>
          </label>
          <label className="flex items-start gap-2 text-sm text-gray-700">
            <input type="checkbox" className="mt-0.5 h-4 w-4 rounded border-gray-300" checked={props.hipoteses.agua} disabled={!props.hipoteses.plantas} title={props.hipoteses.plantas ? undefined : 'A água chega às louças dos cômodos — ligue a planta das unidades'} onChange={(e) => props.onHipoteses({ ...props.hipoteses, agua: e.target.checked })} data-testid="hipotese-agua" />
            <span>
              Lançar a água fria (louças, hidrômetro por unidade, coluna no shaft, recalque e barrilete)
              <span className="block text-xs text-slate-500">Um hidrômetro por unidade na parede do hall; a pressão é conferida no prédio inteiro — pressurizador no superior se o último andar não chega à mínima, VRP no ramal das unidades se a estática passa de 400 kPa.</span>
            </span>
          </label>
          <label className="flex items-start gap-2 text-sm text-gray-700">
            <input type="checkbox" className="mt-0.5 h-4 w-4 rounded border-gray-300" checked={props.hipoteses.esgoto} disabled={!props.hipoteses.agua} title={props.hipoteses.agua ? undefined : 'O esgoto liga as louças, que vêm com a água — ligue a água fria'} onChange={(e) => props.onHipoteses({ ...props.hipoteses, esgoto: e.target.checked })} data-testid="hipotese-esgoto" />
            <span>
              Lançar o esgoto e a ventilação (ramais, tubo de queda por grupo molhado, desvio no térreo, coletor)
              <span className="block text-xs text-slate-500">O tubo de queda de cada unidade empilha pelos andares e sobe 2 m acima da cobertura, com a coluna de ventilação ao lado; o DN sai das UHC acumuladas (NBR 8160).</span>
            </span>
          </label>
          <label className="flex items-start gap-2 text-sm text-gray-700">
            <input type="checkbox" className="mt-0.5 h-4 w-4 rounded border-gray-300" checked={props.hipoteses.incendio} onChange={(e) => props.onHipoteses({ ...props.hipoteses, incendio: e.target.checked })} data-testid="hipotese-incendio" />
            <span>
              Conferir o incêndio (classificação, exigências e a rota de fuga de todos os andares)
              <span className="block text-xs text-slate-500">Pelas premissas de incêndio do estudo; sem a ocupação, A-2. A altura vai até o último andar com unidades — a cobertura técnica não conta.</span>
            </span>
          </label>
          <label className="flex items-start gap-2 text-sm text-gray-700">
            <input type="checkbox" className="mt-0.5 h-4 w-4 rounded border-gray-300" checked={props.hipoteses.pluvial} disabled={!props.hipoteses.cobertura} title={props.hipoteses.cobertura ? undefined : 'O pluvial drena a cobertura — ligue a cobertura'} onChange={(e) => props.onHipoteses({ ...props.hipoteses, pluvial: e.target.checked })} data-testid="hipotese-pluvial" />
            <span>
              Lançar o pluvial da cobertura (ralos, condutores na fachada, caixas de areia, saída na frente)
              <span className="block text-xs text-slate-500">A vazão pela área do bloco e a intensidade da cidade das premissas pluviais do estudo (NBR 10844); no mínimo dois condutores.</span>
            </span>
          </label>
          <label className="flex items-start gap-2 text-sm text-gray-700">
            <input type="checkbox" className="mt-0.5 h-4 w-4 rounded border-gray-300" checked={props.hipoteses.garagem} disabled={!props.hipoteses.terreo} title={props.hipoteses.terreo ? undefined : 'O subsolo desce do térreo (o núcleo e a malha vêm dele) — ligue o térreo'} onChange={(e) => props.onHipoteses({ ...props.hipoteses, garagem: e.target.checked })} data-testid="hipotese-garagem" />
            <span>
              Lançar a garagem do subsolo (núcleo descendo, malha da torre, rampa, laje e vagas)
              <span className="block text-xs text-slate-500">O bloco de garagem abaixo do solo que contém a torre vira os subsolos; a rampa sai junto à frente e as vagas contornam pilares, núcleo e rampa. Sem esse bloco no estudo, nada muda.</span>
            </span>
          </label>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <Numero rotulo="Porta de entrada (mm)" valor={props.hipoteses.larguraDoAcessoMm} min={900} max={3000} passo={50} onValor={(v) => v != null && props.onHipoteses({ ...props.hipoteses, larguraDoAcessoMm: v })} />
            <Numero rotulo="Pé-direito da cobertura (mm)" valor={props.hipoteses.peDireitoDaCoberturaMm} min={2200} max={6000} passo={50} onValor={(v) => v != null && props.onHipoteses({ ...props.hipoteses, peDireitoDaCoberturaMm: v })} />
            <Numero rotulo="Laje de cobertura (mm)" valor={props.hipoteses.espessuraDaLajeMm} min={80} max={400} passo={10} onValor={(v) => v != null && props.onHipoteses({ ...props.hipoteses, espessuraDaLajeMm: v })} />
            <Numero rotulo="Rampa de veículos (% máx.)" valor={props.hipoteses.rampaDeVeiculosMaxPct} min={8} max={25} passo={0.5} onValor={(v) => v != null && props.onHipoteses({ ...props.hipoteses, rampaDeVeiculosMaxPct: v })} />
            <Numero rotulo="Largura da rampa (mm)" valor={props.hipoteses.larguraDaRampaMm} min={2750} max={6000} passo={50} onValor={(v) => v != null && props.onHipoteses({ ...props.hipoteses, larguraDaRampaMm: v })} />
            <Numero rotulo="Vão da malha da garagem (mm)" valor={props.hipoteses.vaoDaGaragemMm} min={4000} max={10000} passo={100} onValor={(v) => v != null && props.onHipoteses({ ...props.hipoteses, vaoDaGaragemMm: v })} />
            <Numero rotulo="Platibanda (mm)" valor={props.hipoteses.alturaDaPlatibandaMm} min={300} max={3000} passo={50} onValor={(v) => v != null && props.onHipoteses({ ...props.hipoteses, alturaDaPlatibandaMm: v })} />
            <Numero
              rotulo="Reservatório superior acima da laje (mm)"
              valor={props.hipoteses.cotaDoReservatorioSuperiorMm}
              min={0}
              max={8000}
              passo={100}
              title="Sobre a casa de máquinas e a caixa de escada"
              onValor={(v) => v != null && props.onHipoteses({ ...props.hipoteses, cotaDoReservatorioSuperiorMm: v })}
            />
          </div>
          <p className="text-sm text-slate-600">Os andares acima do tipo entram como cópias vivas — o que se edita no tipo, inclusive as instalações, vai para eles.</p>
        </div>
      )}

      {/* ── Resultado ── */}
      {abaEfetiva === 'resultado' && plano && (
        <div role="tabpanel" aria-label="Resultado" className={`space-y-6 ${cardCls}`} data-testid="previa-do-predio">
          <SecaoTitulo icon={Wand2} titulo="Resultado" resumo={`${plano.comandos.length} comando(s) num lote só`} />
          <dl className="grid grid-cols-2 gap-x-6 gap-y-4 md:grid-cols-4" data-testid="resumo-do-predio">
            <Dado rotulo="Unidades no prédio" valor={plano.resumo.unidades} nota={`${plano.resumo.unidadesPorAndar} por andar × ${plano.resumo.pavimentos} pavimento(s)${plano.resumo.unidades > plano.resumo.unidadesPorAndar * plano.resumo.pavimentos ? ` + ${plano.resumo.unidades - plano.resumo.unidadesPorAndar * plano.resumo.pavimentos} no térreo` : ''}`} />
            <Dado rotulo="Pavimento tipo" valor={`1 + ${plano.resumo.copias} cópia(s)`} nota={`${ROTULO_DO_ESQUEMA[plano.resumo.esquema]}${plano.resumo.copiasDesvinculadas ? ` · + ${plano.resumo.copiasDesvinculadas} desvinculada(s) (o andar 0)` : ''}`} />
            <Dado rotulo="Eficiência desenhada" valor={plano.resumo.eficienciaDesenhadaPct != null ? `${f2(plano.resumo.eficienciaDesenhadaPct)} %` : '—'} nota={plano.resumo.elevadores ? `${plano.resumo.elevadores} elevador(es)` : 'sem elevador'} />
            <Dado
              rotulo="Plantas das unidades"
              valor={plano.resumo.plantas ? `${plano.resumo.plantas.comodos} cômodo(s)` : 'só o perímetro'}
              nota={plano.resumo.plantas ? `${plano.resumo.plantas.unidades} unidade(s)${plano.resumo.plantas.grupos ? ` · ${plano.resumo.plantas.grupos} grupo(s) de iguais` : ''}` : undefined}
            />
            <Dado
              rotulo="Térreo"
              valor={plano.resumo.terreo ? `${plano.resumo.terreo.salas.length} sala(s)` : 'com o projetista'}
              nota={plano.resumo.terreo ? `${plano.resumo.terreo.salas.join(' · ')}${plano.resumo.terreo.acesso ? '' : ' · sem porta de entrada'}` : undefined}
            />
            <Dado rotulo="Cobertura" valor={plano.resumo.cobertura ? `+${f2(plano.resumo.cobertura.cotaM)} m` : '—'} nota={plano.resumo.cobertura ? 'laje, platibanda e área técnica' : undefined} />
            <Dado
              rotulo="Elétrica"
              valor={plano.resumo.eletrica ? `${plano.resumo.eletrica.medidores} medidor(es)` : '—'}
              nota={
                plano.resumo.eletrica
                  ? `${plano.resumo.eletrica.quadros} QD(s) e ${plano.resumo.eletrica.circuitos} circuito(s) por andar · ${plano.resumo.eletrica.unidadesMedidas} de ${plano.resumo.eletrica.unidadesAtendidas} unidade(s) medidas${plano.resumo.eletrica.demandaKva != null ? ` · ${plano.resumo.eletrica.demandaKva.toLocaleString('pt-BR')} kVA no QGBT` : ''}${plano.resumo.eletrica.splits != null ? ` · ${plano.resumo.eletrica.splits} split(s) por andar` : ''} · ${plano.resumo.eletrica.eletrodutos} trecho(s) de eletroduto`
                  : 'desligada nas hipóteses'
              }
            />
            <Dado
              rotulo="Estrutura por andar"
              valor={plano.resumo.estrutura ? `${plano.resumo.estrutura.pilares} pilar(es)` : '—'}
              nota={
                plano.resumo.estrutura
                  ? `${plano.resumo.estrutura.vigas} viga(s) · ${plano.resumo.estrutura.lajes} laje(s)${plano.resumo.estrutura.blocos ? ` · ${plano.resumo.estrutura.blocos} bloco(s) de fundação` : ''}`
                  : 'desligada nas hipóteses'
              }
            />
            <Dado
              rotulo="Garagem"
              valor={plano.resumo.garagem ? `${plano.resumo.garagem.vagas} vaga(s)` : '—'}
              nota={
                plano.resumo.garagem
                  ? `${plano.resumo.garagem.subsolos.length} subsolo(s) · ${plano.resumo.garagem.rampas} rampa(s)${plano.resumo.garagem.escadasDeEmergencia ? ` · ${plano.resumo.garagem.escadasDeEmergencia} escada(s) de emergência` : ''}${plano.resumo.garagem.exaustores ? ` · ${plano.resumo.garagem.exaustores} exaustor(es)` : ''}${plano.resumo.garagem.drenagem ? ` · ${plano.resumo.garagem.drenagem.ralos} ralo(s)${plano.resumo.garagem.drenagem.bombas ? `, poço com ${plano.resumo.garagem.drenagem.bombas} bombas` : ''}` : ''} · o contorno livre levaria ${plano.resumo.garagem.teto}`
                  : props.hipoteses.garagem
                    ? 'sem bloco de garagem abaixo do solo no estudo'
                    : 'desligada nas hipóteses'
              }
            />
            <Dado
              rotulo="Reservação"
              valor={plano.resumo.reservacao ? `${plano.resumo.reservacao.totalL.toLocaleString('pt-BR')} L` : '—'}
              nota={
                plano.resumo.reservacao
                  ? `${plano.resumo.reservacao.pessoas} pessoa(s)${plano.resumo.reservacao.inferiorL != null ? ` · inferior ${plano.resumo.reservacao.inferiorL.toLocaleString('pt-BR')} L` : ''}${plano.resumo.reservacao.superiorL != null ? ` · superior ${plano.resumo.reservacao.superiorL.toLocaleString('pt-BR')} L` : ''}${plano.resumo.agua?.rtiL ? ` + ${(plano.resumo.agua.rtiL / 1000).toLocaleString('pt-BR')} m³ de reserva de incêndio` : ''}`
                  : undefined
              }
            />
            <Dado
              rotulo="Pluvial"
              valor={plano.resumo.pluvial ? `${plano.resumo.pluvial.condutores} condutor(es)` : '—'}
              nota={plano.resumo.pluvial ? `DN ${plano.resumo.pluvial.dnVerticalMm} · ${plano.resumo.pluvial.vazaoLMin.toLocaleString('pt-BR')} L/min a ${plano.resumo.pluvial.intensidadeMmH} mm/h` : 'desligado nas hipóteses'}
            />
            <Dado
              rotulo="Esgoto"
              valor={plano.resumo.esgoto ? `${plano.resumo.esgoto.tubosDeQueda} tubo(s) de queda por andar` : '—'}
              nota={
                plano.resumo.esgoto
                  ? `DN ${plano.resumo.esgoto.dnTuboDeQuedaMm} · ${plano.resumo.esgoto.uhcPorAndar} UHC por andar · ventilação DN ${plano.resumo.esgoto.dnVentilacaoMm}${plano.resumo.esgoto.coletor ? ` · coletor DN ${plano.resumo.esgoto.coletor.dnMm}` : ''}`
                  : 'desligado nas hipóteses'
              }
            />
            <Dado
              rotulo="Água fria"
              valor={plano.resumo.agua ? `${plano.resumo.agua.unidadesMedidas} hidrômetro(s)` : '—'}
              nota={
                plano.resumo.agua
                  ? `${plano.resumo.agua.hidrometros} por andar · coluna DN ${plano.resumo.agua.colunaDnMm ?? '—'}${plano.resumo.agua.recalque ? ` · recalque DN ${plano.resumo.agua.recalque.dnMm}, ${plano.resumo.agua.recalque.motorCv.toLocaleString('pt-BR')} cv` : ''}${plano.resumo.agua.dinamicaMinKpa != null ? ` · pressão de ${plano.resumo.agua.dinamicaMinKpa} a ${plano.resumo.agua.estaticaMaxKpa} kPa` : ''}${plano.resumo.agua.pressurizador ? ' · pressurizador' : ''}${plano.resumo.agua.vrp ? ' · VRP' : ''}`
                  : 'desligada nas hipóteses'
              }
            />
          </dl>

          {nivelEfetivo && (
            <section className="space-y-2" ref={plantaRef}>
              <h4 className={rotuloCls}>Planta de cada pavimento</h4>
              {marcadoAgora && (
                <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-gray-700" data-testid="marcado-na-planta-predio">
                  <MapPin className="h-4 w-4 shrink-0 text-red-600" aria-hidden />
                  <span className="min-w-0">Marcado na planta: {marcadoAgora.texto}</span>
                  <button type="button" className="font-medium text-blue-600 hover:text-blue-800" onClick={() => setMarcado(null)}>
                    Limpar marcas
                  </button>
                </p>
              )}
              <PlantaDaPrevia modelo={plano.resultado} levelId={nivelEfetivo} onLevelId={setNivelDaPrevia} disciplina={disciplinaDaPrevia} onDisciplina={setDisciplinaDaPrevia} marcas={marcadoAgora?.marcas} />
            </section>
          )}

          <section className="space-y-2">
            <h4 className={rotuloCls}>Etapas ({plano.etapas.length})</h4>
            <ul className="grid grid-cols-1 gap-x-8 lg:grid-cols-2" data-testid="etapas-do-predio">
              {plano.etapas.map((e) => (
                <li key={e.id} className="border-b border-gray-100 py-1.5 text-sm">
                  <span className="flex items-baseline justify-between gap-3">
                    <span className="min-w-0 text-gray-700">{e.rotulo}</span>
                    <span className={`shrink-0 text-xs ${COR_DA_SITUACAO[e.situacao]}`}>
                      {ROTULO_DA_SITUACAO[e.situacao]}
                      {e.comandos > 0 ? ` · ${e.comandos}` : ''}
                    </span>
                  </span>
                  {e.nota && <span className="block text-xs text-slate-500">{e.nota}</span>}
                </li>
              ))}
            </ul>
          </section>

          {plano.decisoes.length > 0 && (
            <section className="space-y-2">
              <h4 className={rotuloCls}>Decisões</h4>
              <ul className="list-disc space-y-1 pl-5 text-sm text-slate-600">
                {plano.decisoes.map((d) => (
                  <li key={d}>{d}</li>
                ))}
              </ul>
            </section>
          )}
        </div>
      )}

      {/* ── PPCI (PA9a): a classificação, as exigências e a rota de fuga de cada andar ── */}
      {abaEfetiva === 'ppci' && plano?.resumo.incendio && (
        <div role="tabpanel" aria-label="PPCI" className={`space-y-6 ${cardCls}`} data-testid="ppci-do-predio">
          <SecaoTitulo icon={Flame} titulo="PPCI" resumo={`${plano.resumo.incendio.exigidas.length} medida(s) exigida(s)`} />
          <dl className="grid grid-cols-2 gap-x-6 gap-y-4 md:grid-cols-4">
            <Dado rotulo="Ocupação" valor={plano.resumo.incendio.divisao ?? '—'} nota={plano.resumo.incendio.grupo ? `grupo ${plano.resumo.incendio.grupo}` : undefined} />
            <Dado rotulo="Altura" valor={`${plano.resumo.incendio.alturaM.toLocaleString('pt-BR')} m`} nota="do piso de descarga ao último andar com unidades" />
            <Dado rotulo="Área construída" valor={`${plano.resumo.incendio.areaM2.toLocaleString('pt-BR')} m²`} />
            <Dado rotulo="Medidas" valor={`${plano.resumo.incendio.exigidas.length} exigida(s)`} nota={`${plano.resumo.incendio.condicionais.length} condicional(is) · ${plano.resumo.incendio.dispensadas} dispensada(s)`} />
          </dl>
          <section className="space-y-2">
            <h4 className={rotuloCls}>Medidas exigidas</h4>
            <ul className="flex flex-wrap gap-2" data-testid="medidas-exigidas-do-predio">
              {plano.resumo.incendio.exigidas.map((x) => (
                <li key={x} className="rounded-md border border-gray-200 bg-gray-50 px-2 py-1 text-sm text-gray-700">
                  {x}
                </li>
              ))}
            </ul>
          </section>
          <section className="space-y-2">
            <h4 className={rotuloCls}>Rota de fuga por andar (até o exterior no térreo, pela escada · limite de {plano.resumo.incendio.limiteM} m)</h4>
            <ul className="divide-y divide-gray-100 text-sm" data-testid="rota-por-andar">
              {plano.resumo.incendio.andares.map((a) => (
                <li key={a.nome} className="flex flex-wrap items-center justify-between gap-2 py-1.5">
                  <span className="text-gray-700">{a.nome}</span>
                  <span className={a.semRota || a.naoAtendem ? 'font-medium text-red-700' : 'text-gray-700'}>
                    {a.semRota ? `${a.semRota} de ${a.ambientes} ambiente(s) sem rota` : `${a.ambientes} ambiente(s) com rota`}
                    {a.naoAtendem ? ` · ${a.naoAtendem} acima do limite` : ''}
                    {a.piorM != null ? ` · a pior a ${a.piorM.toLocaleString('pt-BR')} m` : ''}
                  </span>
                </li>
              ))}
            </ul>
          </section>
          {plano.resumo.incendio.equipamentos && (
            <section className="space-y-2">
              <h4 className={rotuloCls}>Equipamentos nas áreas comuns (o tipo, o térreo e a cobertura — cada andar repete os do tipo)</h4>
              <ul className="flex flex-wrap gap-2" data-testid="equipamentos-de-incendio-do-predio">
                {Object.entries(plano.resumo.incendio.equipamentos).map(([tipo, n]) => (
                  <li key={tipo} className="rounded-md border border-gray-200 bg-gray-50 px-2 py-1 text-sm text-gray-700">
                    {n} · {tipo.toLowerCase().replace(/_/g, ' ')}
                  </li>
                ))}
              </ul>
            </section>
          )}
          {plano.resumo.incendio.hidrantes && (
            <p className="text-sm text-gray-700" data-testid="hidrantes-do-predio">
              Hidrantes: {plano.resumo.incendio.hidrantes.tipo} por andar, {plano.resumo.incendio.hidrantes.terreo} no térreo e {plano.resumo.incendio.hidrantes.cobertura} na cobertura · coluna de incêndio ao lado do hidrante do tipo
              {plano.resumo.incendio.hidrantes.bomba ? ' · bomba na cobertura, ao lado do reservatório superior (a reserva técnica)' : ''}
              {plano.resumo.incendio.hidrantes.recalque ? ' · registro de recalque no passeio' : ''}
            </p>
          )}
        </div>
      )}

      {/* ── Compatibilização (PA10b): conflitos, encostos, passagens na laje e os furos para o calculista ── */}
      {abaEfetiva === 'compatibilizacao' && plano?.resumo.compatibilizacao && (
        <PainelDaCompatibilizacao c={plano.resumo.compatibilizacao} pavimentos={new Map(plano.resultado.levels.map((l) => [l.id, l.name]))} />
      )}

      {/* ── Relatório: as pendências por grupo ── */}
      {abaEfetiva === 'relatorio' && plano && (
        <div role="tabpanel" aria-label="Relatório" className={`space-y-4 ${cardCls}`} data-testid="pendencias-do-predio">
          <SecaoTitulo icon={ClipboardList} titulo="Relatório" resumo={`${plano.pendencias.length} item(ns)`} />
          {plano.pendencias.length === 0 && <p className="text-sm text-emerald-700">Nada pendente no resultado.</p>}
          <div className="space-y-2">
            {ORDEM.map((grupo) => {
              const lista = plano.pendencias.filter((x) => x.grupo === grupo);
              if (!lista.length) return null;
              return (
                <div key={grupo}>
                  <button
                    type="button"
                    onClick={() => setAberto(aberto === grupo ? null : grupo)}
                    aria-expanded={aberto === grupo}
                    aria-controls={`pendencias-predio-${grupo}`}
                    className="flex w-full items-center gap-1 text-left text-sm font-medium text-gray-700 hover:text-gray-900"
                  >
                    {aberto === grupo ? <ChevronDown className="h-4 w-4 shrink-0" aria-hidden /> : <ChevronRight className="h-4 w-4 shrink-0" aria-hidden />}
                    {ROTULO_DA_PENDENCIA[grupo]} ({lista.length})
                  </button>
                  {aberto === grupo && (
                    <ul id={`pendencias-predio-${grupo}`} className="mt-1 space-y-1 pl-5">
                      {lista.map((x, i) => (
                        <li key={i} className={`break-words text-sm ${grupo === 'VERIFICACAO' || grupo === 'SEM_SOLUCAO' || grupo === 'CONFLITO' ? 'text-red-700' : 'text-slate-600'}`}>
                          {x.locais?.length ? (
                            <button type="button" onClick={() => verNaPlanta(x)} className="text-left hover:underline">
                              {x.texto}
                              <span className="ml-2 inline-flex items-center gap-1 whitespace-nowrap font-medium text-blue-600">
                                <MapPin className="h-3.5 w-3.5" aria-hidden />
                                ver na planta
                              </span>
                            </button>
                          ) : (
                            x.texto
                          )}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}

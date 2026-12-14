import React from 'react';
import { Ruler, DollarSign, Home, Clock } from 'lucide-react';
import {
  BarChart, Bar, Cell, XAxis, YAxis, CartesianGrid, Tooltip as RechartsTooltip, ResponsiveContainer,
} from 'recharts';
import type { OpuraMarketListing, OpuraMarketNeighborhood, PrecoObservado, OpuraMarketCityConfig } from '../../types';
import { KpiCard } from '../ui/KpiCard';
import { usePersistedState } from '../ui/TableUtils';
import {
  moneyBRL, compactAxis, niceTicks, percent1, decimalBR, orDash, plural,
  GRID, TICK, CATEGORY_TICK, TOOLTIP_STYLE, TOOLTIP_CURSOR, INITIAL_DIMENSION, END_LABEL,
  SERIE_PRINCIPAL, SERIE_CONTEXTO, AGING_COLORS,
  ChartCard, ChartEmpty, ChartSourceState, Legend, type AnalysisSourceState,
} from '../analysis/chartKit';
import { PADROES_CONSTRUTIVOS } from './MarketTabelaOcorrencias';
import { opuraMarketService } from '../../services/opuraMarketService';
import { cubDoPadrao } from '../../services/cubService';
import MarketCruzamentos, { useEscolhaDoCruzamento } from './MarketCruzamentos';
import MarketEnviarAoEstudoSheet from './MarketEnviarAoEstudoSheet';
import MarketEnviarComparaveisSheet from './MarketEnviarComparaveisSheet';
import ActionIconButton from '../ui/ActionIconButton';
import Button from '../ui/Button';
import type { IdDaLeitura, RecorteDaLeitura } from '../../utils/opuraMarketLeituras';
import { nomeDaFonte } from '../../utils/marketConcorrentes';
import {
  calcularPainel, rotuloDaFaixa, tipoDoPainel, areaDo, LIMITE_DE_PRECO_SUSPEITO,
  CASA_AREA_GRANDE, AREA_DE_CASA_GRANDE, AMOSTRA_MINIMA, LIMIAR_DIAS_NO_AR, MESES_DE_SAIDAS, SEM_BAIRRO, SEM_PADRAO, TODOS,
  type LinhaDeProduto, type GrupoRepetido, type MesDoHistorico, type LinhaDaRegua, type CubsDoPainel,
} from '../../utils/opuraMarketPainel';

/**
 * Aba "Painel do mercado" do ÒPURA Market (plano
 * docs/planos/2026-12-13-opura-market-painel-do-mercado.md): leitura dos
 * anúncios coletados, com as métricas que o FipeZap e os estudos de viabilidade
 * usam e que os nossos dados permitem medir. As contas moram em
 * utils/opuraMarketPainel.ts; aqui só se desenha.
 *
 * Painel analítico (guia §4.5): indicadores neutros, sem cor por gosto — nenhum
 * limiar de gestão foi decidido para o mercado, então nenhum `tom` acende.
 * Gráficos no vocabulário do §28 (`chartKit`).
 */

interface Props {
  /** Anúncios ativos da praça, já recortados pela fonte escolhida (o mesmo `daFonte` da Tabela). */
  listings: OpuraMarketListing[];
  neighborhoods: OpuraMarketNeighborhood[];
  cityId: string;
  /** Nome da praça, para o recorte das leituras enviadas ao estudo de viabilidade. */
  nomeDaPraca: string;
  /** Fonte escolhida no seletor (null = todas), para o recorte das leituras. */
  fonte: string | null;
  /** UF da praça, para o CUB. */
  uf: string | null;
  /** Regras da Praça da organização selecionada (null = nenhuma salva, ou "Todas" no topo). */
  cityConfig: OpuraMarketCityConfig | null;
  /** Seletor de fonte, o mesmo da Tabela. */
  filtroFonte: React.ReactNode;
  onDetalhes: (l: OpuraMarketListing) => void;
  /** Abre a Tabela de Ocorrências com o recorte do painel. */
  onVerNaTabela: (f: { tipo: string; padrao: string; soSemBairro: boolean }) => void;
  /** Pergunta ao usuário e remove as cópias repetidas (quem chama confirma e grava). */
  onRemoverRepetidos: (grupos: GrupoRepetido[]) => void;
  /** Por que a remoção está desligada (ex.: "Todas as organizações" no topo); ausente = ligada. */
  motivoSemRemover?: string;
}

const CAMPO = 'h-9 px-3 bg-white border border-gray-300 enabled:hover:border-gray-400 rounded-[6px] text-xs font-semibold text-slate-600 focus:outline-none';
const MAX_BAIRROS_NO_GRAFICO = 15;

const m2BRL = (v: number) => `${moneyBRL(v)}/m²`;
const areaBR = (v: number) => `${decimalBR(v, 0)} m²`;
/** Rótulo de eixo com no máximo `max` letras: o nome inteiro fica no tooltip (o eixo cortava à esquerda). */
const curto = (t: string, max = 26) => (t.length > max ? `${t.slice(0, max - 1)}…` : t);
/** Altura de gráfico de barras horizontais: por linha, nunca fixa (§28.2). */
const alturaPorLinhas = (n: number) => n * 32 + 16;

const MarketPainelMercado: React.FC<Props> = ({ listings, neighborhoods, cityId, nomeDaPraca, fonte, uf, cityConfig, filtroFonte, onDetalhes, onVerNaTabela, onRemoverRepetidos, motivoSemRemover }) => {
  const [tipo, setTipo] = usePersistedState<string>('opuraMarket:painel:tipo', 'Apartamento');
  const [padrao, setPadrao] = usePersistedState<string>('opuraMarket:painel:padrao', TODOS);
  const [bairroId, setBairroId] = usePersistedState<string>('opuraMarket:painel:bairro', TODOS);
  const agora = React.useMemo(() => new Date(), []);

  const nomes = React.useMemo(() => new Map(neighborhoods.map(n => [n.id, n.name])), [neighborhoods]);
  const tipos = React.useMemo(
    () => [...new Set([...listings.map(tipoDoPainel), tipo])].filter(t => t !== TODOS && t !== 'Sem tipo').sort((a, b) => a.localeCompare(b, 'pt-BR')),
    [listings, tipo],
  );
  const bairrosComAnuncio = React.useMemo(() => {
    const ids = new Set(listings.map(l => l.neighborhoodId).filter(Boolean) as string[]);
    if (bairroId !== TODOS && bairroId !== SEM_BAIRRO) ids.add(bairroId);
    return [...ids].map(id => ({ id, nome: nomes.get(id) ?? 'Bairro sem nome' })).sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
  }, [listings, nomes, bairroId]);

  // ── Saídas do ar (consulta própria: falha sozinha) ──
  const [saidas, setSaidas] = React.useState<OpuraMarketListing[]>([]);
  const [estadoSaidas, setEstadoSaidas] = React.useState<AnalysisSourceState>('loading');
  const [tentativa, setTentativa] = React.useState(0);
  React.useEffect(() => {
    if (!cityId) return;
    let vivo = true;
    setEstadoSaidas('loading');
    const desde = new Date(agora.getFullYear(), agora.getMonth() - (MESES_DE_SAIDAS - 1), 1);
    opuraMarketService.listarSaidasDoAr(cityId, desde)
      .then(ls => { if (vivo) { setSaidas(ls); setEstadoSaidas('ready'); } })
      .catch(err => { console.error(err); if (vivo) setEstadoSaidas('error'); });
    return () => { vivo = false; };
  }, [cityId, agora, tentativa]);

  // ── Histórico de preço (consulta própria: falha sozinha) ──
  const [fotos, setFotos] = React.useState<PrecoObservado[]>([]);
  const [estadoFotos, setEstadoFotos] = React.useState<AnalysisSourceState>('loading');
  const [tentativaFotos, setTentativaFotos] = React.useState(0);
  React.useEffect(() => {
    if (!cityId) return;
    let vivo = true;
    setEstadoFotos('loading');
    opuraMarketService.listarHistoricoDePreco(cityId)
      .then(fs => { if (vivo) { setFotos(fs); setEstadoFotos('ready'); } })
      .catch(err => { console.error(err); if (vivo) setEstadoFotos('error'); });
    return () => { vivo = false; };
  }, [cityId, tentativaFotos]);

  // ── CUB (consulta própria): os três padrões, porque em "Todos os padrões" cada
  // bairro usa o do padrão em que o R$/m² de venda dele cai na régua da praça. ──
  const [cubs, setCubs] = React.useState<CubsDoPainel>({});
  React.useEffect(() => {
    if (!uf) { setCubs({}); return; }
    let vivo = true;
    const codigos = ['R8-B', 'R8-N', 'R8-A'] as const;
    Promise.all(codigos.map(c => cubDoPadrao(uf, c).catch(() => null)))
      .then(vs => { if (vivo) setCubs(Object.fromEntries(codigos.flatMap((c, i) => (vs[i] ? [[c, vs[i]]] : [])))); });
    return () => { vivo = false; };
  }, [uf]);
  // ── Séries: todas as contas do recorte numa função só (utils/opuraMarketPainel.ts),
  // a mesma que as leituras do estudo de viabilidade usam. ──
  const dados = React.useMemo(
    () => ({ listings, nomes, cityConfig, saidas: estadoSaidas === 'ready' ? saidas : null, fotos, cubs, agora }),
    [listings, nomes, cityConfig, saidas, estadoSaidas, fotos, cubs, agora],
  );
  const calc = React.useMemo(() => calcularPainel(dados, { tipo, padrao, bairroId }), [dados, tipo, padrao, bairroId]);

  // ── Enviar ao estudo de viabilidade (plano 2026-12-14, F2): o recorte é o da tela,
  // inclusive o cruzamento como está. undefined = fechado; null = aberto pelo topo. ──
  const escolha = useEscolhaDoCruzamento();
  const [enviar, setEnviar] = React.useState<Exclude<IdDaLeitura, 'posicao_do_estudo'> | null | undefined>(undefined);
  // F3: anúncio das Oportunidades vira comparável de um estudo.
  const [comoComparavel, setComoComparavel] = React.useState<OpuraMarketListing[] | null>(null);
  const recorteDaLeitura = React.useMemo<RecorteDaLeitura>(() => ({
    praca: { id: cityId, nome: nomeDaPraca },
    bairro: bairroId === TODOS ? null
      : { id: bairroId, nome: bairroId === SEM_BAIRRO ? 'Sem bairro' : nomes.get(bairroId) ?? 'Bairro sem nome' },
    tipo, padrao, fonte,
    cruzamento: { linha: escolha.linha, coluna: escolha.col, medida: escolha.medida },
  }), [cityId, nomeDaPraca, bairroId, nomes, tipo, padrao, fonte, escolha.linha, escolha.col, escolha.medida]);
  const enviarCard = (id: Exclude<IdDaLeitura, 'posicao_do_estudo'>) => (
    <ActionIconButton kind="send" title="Enviar ao estudo de viabilidade" onClick={() => setEnviar(id)} />
  );
  const {
    reguaApto, reguaCasa, reguas, reguaDoRecorte, recorte, r, todosOsTipos, ehTerreno, codigoCub, cub,
    bairros, oferta, faixas, produto, regraDoProduto, porRegua, viabilidade, suspeitos, tempo, reducoes, meses,
    fontes, comodidades, qualidade, foraDaFaixa, repetidos,
  } = calc;
  const ops = calc.oportunidades;
  const vel = calc.velocidade;
  const [verSuspeitos, setVerSuspeitos] = React.useState(false);
  const [verForaDaFaixa, setVerForaDaFaixa] = React.useState(false);
  const ofertadoPorDormitorio = React.useMemo(() => {
    const total = produto.reduce((s, p) => s + p.n, 0);
    return total ? produto.map(p => `${p.rotulo} ${percent1(p.n / total)}`).join(' · ') : '';
  }, [produto]);

  const doTipo = todosOsTipos ? 'todos os tipos' : tipo.toLowerCase();
  // A Tabela filtra pelo tipo gravado: "Casa com terreno acima de 1.000 m²" é casa lá.
  const tipoNaTabela = tipo === CASA_AREA_GRANDE ? 'Casa' : tipo;
  const m2DosTipos = todosOsTipos ? produto.filter(p => p.m2Mediano != null) : [];

  return (
    <div className="space-y-3">
      {/* Recorte: vale para todos os cards abaixo. */}
      <div className="flex flex-wrap items-center gap-3">
        {filtroFonte}
        <select aria-label="Tipo de imóvel" value={tipo} onChange={e => setTipo(e.target.value)} className={CAMPO}>
          <option value={TODOS}>Todos os tipos</option>
          {tipos.map(t => <option key={t} value={t}>{t}</option>)}
        </select>
        <select aria-label="Padrão construtivo" title="Em casa e apartamento, o padrão pela régua da praça (faixa de R$/m²); nos outros tipos, o informado pela fonte." value={padrao} onChange={e => setPadrao(e.target.value)} className={CAMPO}>
          <option value={TODOS}>Todos os padrões</option>
          {PADROES_CONSTRUTIVOS.map(p => <option key={p} value={p}>{p}</option>)}
          <option value={SEM_PADRAO}>Sem padrão</option>
        </select>
        <select aria-label="Bairro" value={bairroId} onChange={e => setBairroId(e.target.value)} className={CAMPO}>
          <option value={TODOS}>Todos os bairros</option>
          {bairrosComAnuncio.map(b => <option key={b.id} value={b.id}>{b.nome}</option>)}
          <option value={SEM_BAIRRO}>Sem bairro</option>
        </select>
        <Button variant="secondary" onClick={() => setEnviar(null)}>Enviar ao estudo…</Button>
        <p className="text-xs text-gray-500">
          {plural(recorte.length, 'anúncio ativo', 'anúncios ativos')}. Preços pela mediana, nunca pela média; grupo com menos de {AMOSTRA_MINIMA} anúncios não vira número.
          {(tipo === 'Casa' || tipo === CASA_AREA_GRANDE) && ` Casa em terreno de mais de ${decimalBR(AREA_DE_CASA_GRANDE, 0)} m² (chácara, sítio) fica num tipo à parte: o preço dela é sobretudo terra.`}
        </p>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3">
        {todosOsTipos ? (
          <KpiCard destaque label="R$/m² mediano" icon={<Ruler />}
            value="por tipo"
            sub={m2DosTipos.length > 0
              ? m2DosTipos.map(p => `${p.rotulo} ${moneyBRL(p.m2Mediano!)}`).join(' · ')
              : `nenhum tipo tem ${AMOSTRA_MINIMA} anúncios com preço e área`} />
        ) : (
          <KpiCard destaque label="R$/m² mediano" icon={<Ruler />}
            value={orDash(r.m2Mediano, moneyBRL)}
            sub={r.m2Mediano != null ? `metade entre ${moneyBRL(r.m2P25!)} e ${moneyBRL(r.m2P75!)} · ${r.comM2} com R$/m²` : 'nenhum anúncio com preço e área'} />
        )}
        <KpiCard destaque label="Preço mediano" icon={<DollarSign />}
          value={orDash(r.precoMediano, moneyBRL)}
          sub={todosOsTipos ? 'de todos os tipos juntos: o ticket da oferta' : r.areaMediana != null ? `área mediana ${areaBR(r.areaMediana)}` : undefined} />
        <KpiCard destaque label="Anúncios ativos" icon={<Home />}
          value={r.total}
          sub={`${plural(r.bairros, 'bairro', 'bairros')} · ${plural(r.fontes, 'fonte', 'fontes')} · ${r.semBairro} sem bairro`} />
        <KpiCard destaque label={`Mais de ${LIMIAR_DIAS_NO_AR} dias no ar`} icon={<Clock />}
          value={r.comData > 0 ? percent1(r.acimaDoLimiar / r.comData) : '—'}
          sub={r.comData > 0
            ? `${r.acimaDoLimiar} de ${r.comData} que publicam a data · mediana de ${r.diasMedianos} dias`
            : 'nenhuma fonte deste recorte publica a data do anúncio'} />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
        {/* R$/m² por bairro ("Todos os tipos": quantos anúncios por bairro) */}
        {todosOsTipos ? (
        <ChartCard acao={enviarCard('anuncios_por_bairro')} title="Anúncios por bairro"
          subtitle={`Quantos anúncios de todos os tipos cada bairro tem${oferta.length > MAX_BAIRROS_NO_GRAFICO ? ` (os ${MAX_BAIRROS_NO_GRAFICO} com mais)` : ''}. O R$/m² por bairro aparece ao escolher um tipo: terreno e apartamento não se medem juntos. Clique na barra para recortar o painel pelo bairro.`}>
          {oferta.length === 0 ? (
            <ChartEmpty>Nenhum anúncio deste recorte tem bairro.{r.semBairro ? ` ${plural(r.semBairro, 'anúncio está', 'anúncios estão')} sem bairro.` : ''}</ChartEmpty>
          ) : (() => {
            const linhas = oferta.slice(0, MAX_BAIRROS_NO_GRAFICO);
            return (
              <div style={{ height: alturaPorLinhas(linhas.length) }} role="img"
                aria-label={`Anúncios por bairro: ${linhas.map(b => `${b.nome}, ${b.n}`).join('; ')}.`}>
                <ResponsiveContainer width="100%" height="100%" initialDimension={INITIAL_DIMENSION}>
                  <BarChart accessibilityLayer={false} data={linhas} layout="vertical" margin={{ top: 0, right: 48, bottom: 0, left: 0 }}>
                    <CartesianGrid horizontal={false} stroke={GRID} />
                    <XAxis type="number" hide />
                    <YAxis type="category" dataKey="nome" width={140} axisLine={false} tickLine={false} tick={CATEGORY_TICK} />
                    <RechartsTooltip cursor={TOOLTIP_CURSOR} contentStyle={TOOLTIP_STYLE} formatter={v => [Number(v), 'Anúncios']} />
                    <Bar dataKey="n" fill={SERIE_PRINCIPAL} radius={[0, 4, 4, 0]} barSize={16} isAnimationActive={false}
                      cursor="pointer" onClick={(d: { payload?: { bairroId?: string } }) => d?.payload?.bairroId && setBairroId(d.payload.bairroId)}
                      label={END_LABEL} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            );
          })()}
        </ChartCard>
        ) : (
        <ChartCard acao={enviarCard('m2_por_bairro')} title="R$/m² por bairro"
          subtitle={`Mediana do R$/m² de ${doTipo} em cada bairro com ${AMOSTRA_MINIMA} ou mais anúncios${bairros.pequenos ? `; ${plural(bairros.pequenos, 'bairro com menos ficou', 'bairros com menos ficaram')} de fora` : ''}. Clique na barra para recortar o painel pelo bairro.`}>
          {bairros.linhas.length === 0 ? (
            <ChartEmpty>Nenhum bairro tem {AMOSTRA_MINIMA} anúncios de {doTipo} com R$/m².{r.semBairro ? ` ${plural(r.semBairro, 'anúncio ainda está', 'anúncios ainda estão')} sem bairro.` : ''}</ChartEmpty>
          ) : (() => {
            const linhas = bairros.linhas.slice(0, MAX_BAIRROS_NO_GRAFICO);
            return (
              <div style={{ height: alturaPorLinhas(linhas.length) }} role="img"
                aria-label={`R$/m² mediano por bairro: ${linhas.map(b => `${b.nome}, ${moneyBRL(b.m2Mediano)} em ${b.n} anúncios`).join('; ')}.`}>
                <ResponsiveContainer width="100%" height="100%" initialDimension={INITIAL_DIMENSION}>
                  <BarChart accessibilityLayer={false} data={linhas} layout="vertical" margin={{ top: 0, right: 84, bottom: 0, left: 0 }}>
                    <CartesianGrid horizontal={false} stroke={GRID} />
                    <XAxis type="number" hide />
                    <YAxis type="category" dataKey="nome" width={140} axisLine={false} tickLine={false} tick={CATEGORY_TICK} />
                    <RechartsTooltip cursor={TOOLTIP_CURSOR} contentStyle={TOOLTIP_STYLE}
                      formatter={(v, _n, item) => {
                        const b = (item as { payload?: { n: number; p25: number; p75: number } }).payload;
                        return [`${m2BRL(Number(v))}${b ? ` · ${b.n} anúncios · metade entre ${moneyBRL(b.p25)} e ${moneyBRL(b.p75)}` : ''}`, 'Mediana'];
                      }} />
                    <Bar dataKey="m2Mediano" fill={SERIE_PRINCIPAL} radius={[0, 4, 4, 0]} barSize={16} isAnimationActive={false}
                      cursor="pointer" onClick={(d: { payload?: { bairroId?: string } }) => d?.payload?.bairroId && setBairroId(d.payload.bairroId)}
                      label={{ ...END_LABEL, formatter: (v: unknown) => moneyBRL(Number(v)) }} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            );
          })()}
        </ChartCard>
        )}

        {/* Faixas de preço */}
        <ChartCard acao={enviarCard('faixas_de_preco')} title="Faixas de preço" subtitle={`Quantos anúncios de ${doTipo} em cada faixa de preço pedido: mostra onde a oferta se concentra.`}>
          {faixas.length === 0 ? <ChartEmpty>Nenhum anúncio de {doTipo} neste recorte.</ChartEmpty> : (
            <div style={{ height: alturaPorLinhas(faixas.length) }} role="img"
              aria-label={`Anúncios por faixa de preço: ${faixas.map(f => `${f.rotulo}, ${f.n}`).join('; ')}.`}>
              <ResponsiveContainer width="100%" height="100%" initialDimension={INITIAL_DIMENSION}>
                <BarChart accessibilityLayer={false} data={faixas} layout="vertical" margin={{ top: 0, right: 48, bottom: 0, left: 0 }}>
                  <CartesianGrid horizontal={false} stroke={GRID} />
                  <XAxis type="number" hide />
                  <YAxis type="category" dataKey="rotulo" width={120} axisLine={false} tickLine={false} tick={CATEGORY_TICK} />
                  <RechartsTooltip cursor={TOOLTIP_CURSOR} contentStyle={TOOLTIP_STYLE} formatter={v => [Number(v), 'Anúncios']} />
                  <Bar dataKey="n" fill={SERIE_PRINCIPAL} radius={[0, 4, 4, 0]} barSize={16} isAnimationActive={false} label={END_LABEL} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </ChartCard>

        {/* Produto típico */}
        <ChartCard acao={enviarCard('produto_tipico')} title={todosOsTipos ? 'Produto típico por tipo' : ehTerreno ? 'Terrenos por tamanho do lote' : 'Produto típico por dormitórios'}
          subtitle={todosOsTipos
            ? 'Quantidade, área, preço e R$/m² medianos de cada tipo de imóvel, cada um com a sua mediana.'
            : ehTerreno
            ? 'Quantidade, área, preço e R$/m² medianos de cada faixa de lote.'
            : `Quantidade, área, preço e R$/m² medianos de ${doTipo} por número de dormitórios. Quem não informa dormitório fica de fora.`}>
          {produto.length === 0 ? (
            <ChartEmpty>{todosOsTipos ? 'Nenhum anúncio neste recorte.' : `Nenhum anúncio de ${doTipo} informa ${ehTerreno ? 'a área' : 'dormitórios'} neste recorte.`}</ChartEmpty>
          ) : (
            <>
              {regraDoProduto && regraDoProduto.tipologias.length > 0 && (
                <p className="text-xs text-gray-600 mb-2">
                  <span className="font-medium text-gray-800">Mix sugerido para {regraDoProduto.standard}</span>{' '}
                  (o R$/m² mediano de {moneyBRL(r.m2Mediano!)} cai em {rotuloDaFaixa(regraDoProduto)} na régua {reguaApto?.origem === 'praca' ? 'da praça' : 'padrão'}):{' '}
                  {regraDoProduto.tipologias.map(t => `${t.tipo}, ${areaBR(t.area)} (${t.mix}%)`).join(' · ')}.
                  {ofertadoPorDormitorio && <> Ofertado: {ofertadoPorDormitorio}.</>}
                </p>
              )}
              <TabelaDeProduto linhas={produto} rotuloDaFaixa={todosOsTipos ? 'Tipo' : 'Faixa'} />
            </>
          )}
        </ChartCard>

        {/* Padrão pela régua da praça (+ lacuna de produto) */}
        <ChartCard acao={enviarCard('padrao_pela_regua')} title="Padrão pela régua da praça"
          subtitle={reguaDoRecorte
            ? `${tipo} por faixa de R$/m² da régua ${reguaDoRecorte.origem === 'praca' ? 'salva nas Regras da Praça' : 'padrão do sistema (nenhuma salva nas Regras da Praça desta organização)'}. Faixa com pouca oferta e pouco tempo no ar aponta produto que falta na praça.${tipo === 'Apartamento' ? ' Abaixo do ticket, o sugerido pela regra: R$/m² mediano da faixa × área média das tipologias.' : ''} Não segue o filtro de padrão acima.`
            : 'Oferta por padrão construtivo, classificada pelo R$/m² na régua das Regras da Praça.'}>
          {tipo !== 'Apartamento' && tipo !== 'Casa' ? (
            <ChartEmpty>Escolha Apartamento ou Casa: cada um tem a sua régua, e {todosOsTipos ? 'os tipos juntos não se medem pelo mesmo R$/m²' : `${tipo.toLowerCase()} não tem régua de padrão construtivo`}.</ChartEmpty>
          ) : !porRegua ? (
            <ChartEmpty>A régua de casa ainda não foi definida. Abra ⚙️ Regras da Praça, escolha Casa e use a sugestão pelos anúncios (ou digite os limites). A régua padrão do sistema é de apartamento: aplicada a casas, jogaria quase metade delas em Econômico.</ChartEmpty>
          ) : (
            <TabelaDaRegua linhas={porRegua.linhas} semM2={porRegua.semM2} comTicketSugerido={tipo === 'Apartamento'} />
          )}
        </ChartCard>

        {/* Viabilidade por bairro */}
        <ChartCard acao={enviarCard('viabilidade_por_bairro')} className="lg:col-span-2" title="Viabilidade por bairro: terreno × produto pronto × custo"
          subtitle={`R$/m² mediano de cada tipo no bairro (${AMOSTRA_MINIMA}+ anúncios). Venda ÷ CUB = R$/m² do apartamento (ou da casa, sem apartamento) dividido pelo CUB ${padrao === TODOS
            ? `do padrão em que esse R$/m² cai na régua da praça (R8-B, R8-N ou R8-A${reguaCasa ? '' : '; casa sem régua usa R8-N'})${cubs['R8-N']?.referencia ? `, referência ${cubs['R8-N'].referencia}` : ''}`
            : `${codigoCub}${cub ? ` de ${m2BRL(cub.valorM2)}${cub.referencia ? ` (${cub.referencia})` : ' (estimado)'}` : ''}`}. É um indicador de margem bruta: não desconta terreno, impostos, projeto nem corretagem.`}>
          {viabilidade.length === 0 ? (
            <ChartEmpty>Nenhum bairro tem {AMOSTRA_MINIMA} anúncios de casa ou apartamento com R$/m² neste recorte.</ChartEmpty>
          ) : (
            <div className="text-sm" role="table" aria-label="Viabilidade por bairro">
              <div role="row" className="grid grid-cols-[minmax(0,1.6fr)_repeat(4,minmax(0,1fr))] gap-x-4 pb-2 border-b border-gray-100 text-xs text-gray-500">
                <span role="columnheader">Bairro</span>
                <span role="columnheader" className="text-right">Terreno</span>
                <span role="columnheader" className="text-right">Casa</span>
                <span role="columnheader" className="text-right">Apartamento</span>
                <span role="columnheader" className="text-right">Venda ÷ CUB</span>
              </div>
              {viabilidade.map(v => (
                <div role="row" key={v.bairroId} className="grid grid-cols-[minmax(0,1.6fr)_repeat(4,minmax(0,1fr))] gap-x-4 py-2 border-b border-gray-50 last:border-b-0 text-gray-800">
                  <span role="cell" className="truncate" title={v.nome}>{v.nome}</span>
                  <ValorComAmostra valor={v.terrenoM2} n={v.nTerreno} />
                  <ValorComAmostra valor={v.casaM2} n={v.nCasa} />
                  <ValorComAmostra valor={v.apartamentoM2} n={v.nApartamento} />
                  <span role="cell" className="text-right tabular-nums">
                    {v.vendaSobreCub != null ? <>{decimalBR(v.vendaSobreCub, 1)}×{padrao === TODOS && v.cubCodigo && <span className="text-xs text-gray-500"> ({v.cubCodigo})</span>}</> : '—'}
                  </span>
                </div>
              ))}
            </div>
          )}
        </ChartCard>

        {/* Cruzamentos: o usuário escolhe linha × coluna × medida */}
        <MarketCruzamentos anuncios={recorte} reguas={reguas} nomes={nomes} agora={agora} todosOsTipos={todosOsTipos} doTipo={doTipo}
          escolha={escolha} acao={enviarCard('cruzamento')} />

        {/* Oportunidades */}
        <ChartCard acao={enviarCard('oportunidades')} title="Oportunidades"
          subtitle={`Os ${ops.length || 10} anúncios de ${doTipo} com R$/m² mais abaixo da mediana do mesmo bairro${todosOsTipos ? ' e do mesmo tipo' : ''}: terreno na mesma faixa de lote; casa e apartamento com o mesmo número de dormitórios quando há ${AMOSTRA_MINIMA}+ para comparar. Mais de ${percent1(LIMITE_DE_PRECO_SUSPEITO)} abaixo vai para "conferir preço" em Qualidade dos dados. Clique para abrir o anúncio.`}>
          {ops.length === 0 ? (
            <ChartEmpty>Nenhum bairro tem {AMOSTRA_MINIMA} anúncios de {doTipo} para comparar.{r.semBairro ? ` Anúncio sem bairro não entra: ${r.semBairro} neste recorte.` : ''}</ChartEmpty>
          ) : (
            <ul className="divide-y divide-gray-50">
              {ops.map(o => (
                <li key={o.anuncio.id} className="flex items-center gap-1">
                  <button type="button" onClick={() => onDetalhes(o.anuncio)}
                    className="flex-1 min-w-0 flex items-center justify-between gap-3 py-2 text-left hover:bg-gray-50 rounded-[6px] px-1">
                    <span className="min-w-0">
                      <span className="block text-sm text-gray-800 truncate">
                        {nomes.get(o.anuncio.neighborhoodId!) ?? 'Bairro sem nome'} · {moneyBRL(o.anuncio.price)}
                        {areaDo(o.anuncio) != null ? ` · ${areaBR(areaDo(o.anuncio)!)}` : ''}
                      </span>
                      <span className="block text-xs text-gray-500 truncate">{nomeDaFonte(o.anuncio.source)}{o.anuncio.sourceCode ? ` · código ${o.anuncio.sourceCode}` : ''}</span>
                    </span>
                    <span className="shrink-0 text-right">
                      <span className="block text-sm font-medium text-gray-900 tabular-nums">{m2BRL(o.m2)}</span>
                      <span className="block text-xs text-gray-500 tabular-nums">{percent1(o.abaixo)} abaixo de {moneyBRL(o.m2MedianoDoGrupo)}{o.comparadoCom ? ` (${o.comparadoCom})` : ''}</span>
                    </span>
                  </button>
                  <ActionIconButton kind="send" size="sm" title="Enviar como comparável a um estudo de viabilidade" onClick={() => setComoComparavel([o.anuncio])} />
                </li>
              ))}
            </ul>
          )}
        </ChartCard>

        {/* Tempo no ar */}
        <ChartCard acao={enviarCard('tempo_no_ar')} title="Tempo no ar"
          subtitle={`Dias desde a publicação na imobiliária; ${r.comData} de ${plural(recorte.length, 'anúncio informa', 'anúncios informam')} a data. Pesquisa FipeZap: oferta com mais de ${LIMIAR_DIAS_NO_AR} dias tende a fechar com desconto maior.`}>
          {tempo.length === 0 ? <ChartEmpty>Nenhuma fonte deste recorte publica a data do anúncio, então não dá para medir o tempo no ar.</ChartEmpty> : (
            <>
              <Legend items={[{ label: `Até ${LIMIAR_DIAS_NO_AR} dias`, color: SERIE_CONTEXTO }, { label: `Mais de ${LIMIAR_DIAS_NO_AR} dias`, color: AGING_COLORS[2] }]} />
              <div style={{ height: alturaPorLinhas(tempo.length) }} role="img"
                aria-label={`Anúncios por tempo no ar: ${tempo.map(t => `${t.rotulo}, ${t.n}`).join('; ')}.`}>
                <ResponsiveContainer width="100%" height="100%" initialDimension={INITIAL_DIMENSION}>
                  <BarChart accessibilityLayer={false} data={tempo} layout="vertical" margin={{ top: 0, right: 48, bottom: 0, left: 0 }}>
                    <CartesianGrid horizontal={false} stroke={GRID} />
                    <XAxis type="number" hide />
                    <YAxis type="category" dataKey="rotulo" width={110} axisLine={false} tickLine={false} tick={CATEGORY_TICK} />
                    <RechartsTooltip cursor={TOOLTIP_CURSOR} contentStyle={TOOLTIP_STYLE} formatter={v => [Number(v), 'Anúncios']} />
                    <Bar dataKey="n" radius={[0, 4, 4, 0]} barSize={16} isAnimationActive={false} label={END_LABEL}>
                      {/* Até 90 dias neutro; depois, a rampa de atraso (§28.4), clara → escura. */}
                      {tempo.map((t, i) => <Cell key={t.rotulo} fill={t.acimaDoLimiar ? AGING_COLORS[Math.min(i - 1, AGING_COLORS.length - 1)] : SERIE_CONTEXTO} />)}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </>
          )}
        </ChartCard>

        {/* Velocidade aproximada */}
        <ChartCard acao={enviarCard('velocidade')} title="Velocidade de saída (aproximada)"
          subtitle={`Anúncios de ${doTipo} que saíram do ar por mês, nos últimos ${MESES_DE_SAIDAS} meses. Sair do ar não é vender: o anúncio pode ter sido retirado. É a aproximação possível do VSO (vendas ÷ oferta).`}>
          {estadoSaidas !== 'ready' ? (
            <ChartSourceState state={estadoSaidas} onRetry={() => setTentativa(t => t + 1)} what="os anúncios que saíram do ar" />
          ) : vel == null ? (
            <ChartEmpty>Nenhum anúncio deste recorte saiu do ar nos últimos {MESES_DE_SAIDAS} meses. A conta começa sozinha: a cada importação, o anúncio que some da fonte é marcado.</ChartEmpty>
          ) : (
            <>
              <p className="text-sm text-gray-700 mb-2">
                {decimalBR(vel.mediaMensal, 1)} saídas por mês
                {vel.vsoMensal != null && <> · {percent1(vel.vsoMensal)} da oferta por mês</>}
                {vel.mesesDeEstoque != null && <> · oferta atual dura {decimalBR(vel.mesesDeEstoque, 0)} meses nesse ritmo</>}
              </p>
              <div style={{ height: 200 }} role="img" aria-label={`Saídas do ar por mês: ${vel.meses.map(m => `${m.rotulo}, ${m.n}`).join('; ')}.`}>
                <ResponsiveContainer width="100%" height="100%" initialDimension={INITIAL_DIMENSION}>
                  <BarChart accessibilityLayer={false} data={vel.meses} margin={{ top: 16, right: 8, bottom: 0, left: 0 }}>
                    <CartesianGrid vertical={false} stroke={GRID} />
                    <XAxis dataKey="rotulo" axisLine={false} tickLine={false} tick={TICK} />
                    {(() => {
                      const ticks = niceTicks(Math.max(...vel.meses.map(m => m.n)));
                      return <YAxis axisLine={false} tickLine={false} tick={TICK} tickFormatter={compactAxis} width={40} ticks={ticks} domain={[0, ticks[ticks.length - 1]]} allowDecimals={false} />;
                    })()}
                    <RechartsTooltip cursor={TOOLTIP_CURSOR} contentStyle={TOOLTIP_STYLE} formatter={v => [Number(v), 'Saíram do ar']} />
                    <Bar dataKey="n" fill={SERIE_PRINCIPAL} radius={[4, 4, 0, 0]} maxBarSize={24} isAnimationActive={false}
                      label={{ position: 'top', fontSize: 11, fill: '#64748b' }} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </>
          )}
        </ChartCard>

        {/* Reduções de preço */}
        <ChartCard acao={enviarCard('reducoes_de_preco')} title="Reduções de preço"
          subtitle={`Anúncios de ${doTipo} cujo preço mudou desde que o histórico começou${meses[0] ? ` (${meses[0].rotulo})` : ''}: o preço atual contra o anterior. É o desconto no preço pedido que o FipeZap acompanha. Clique para abrir o anúncio.`}>
          {estadoFotos !== 'ready' ? (
            <ChartSourceState state={estadoFotos} onRetry={() => setTentativaFotos(t => t + 1)} what="o histórico de preço" />
          ) : reducoes.mudaram === 0 ? (
            <ChartEmpty>
              {reducoes.acompanhados === 0
                ? `Nenhum anúncio de ${doTipo} deste recorte tem histórico de preço ainda.`
                : `Nenhum dos ${reducoes.acompanhados} anúncios de ${doTipo} acompanhados mudou de preço até agora.`}
              {' '}A cada importação, a mudança de preço fica gravada.
            </ChartEmpty>
          ) : (
            <>
              <p className="text-sm text-gray-700 mb-2">
                {plural(reducoes.reduziram, 'reduziu', 'reduziram')} · {plural(reducoes.subiram, 'subiu', 'subiram')} · de {plural(reducoes.acompanhados, 'anúncio acompanhado', 'anúncios acompanhados')}
                {reducoes.quedaMediana != null && <> · queda mediana de {percent1(reducoes.quedaMediana)}</>}
              </p>
              {reducoes.maiores.length > 0 && (
                <ul className="divide-y divide-gray-50">
                  {reducoes.maiores.map(q => (
                    <li key={q.anuncio.id}>
                      <button type="button" onClick={() => onDetalhes(q.anuncio)}
                        className="w-full flex items-center justify-between gap-3 py-2 text-left hover:bg-gray-50 rounded-[6px] px-1">
                        <span className="min-w-0">
                          <span className="block text-sm text-gray-800 truncate">
                            {q.anuncio.neighborhoodId ? nomes.get(q.anuncio.neighborhoodId) ?? 'Bairro sem nome' : 'Sem bairro'} · {nomeDaFonte(q.anuncio.source)}
                          </span>
                          <span className="block text-xs text-gray-500 truncate tabular-nums">
                            de {moneyBRL(q.anterior)} para {moneyBRL(q.atual)} em {new Date(q.quando).toLocaleDateString('pt-BR')}
                          </span>
                        </span>
                        <span className="shrink-0 text-sm font-medium text-gray-900 tabular-nums">−{percent1(q.queda)}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </>
          )}
        </ChartCard>

        {/* Variação mensal */}
        <ChartCard acao={enviarCard('m2_mes_a_mes')} title="R$/m² mediano mês a mês"
          subtitle={`Mediana do R$/m² de ${doTipo} em cada mês, com o último preço visto até o fim do mês; entra quem estava no ar no mês. A série começa na primeira foto de preço guardada: antes dela o preço não foi registrado.`}>
          {estadoFotos !== 'ready' ? (
            <ChartSourceState state={estadoFotos} onRetry={() => setTentativaFotos(t => t + 1)} what="o histórico de preço" />
          ) : todosOsTipos ? (
            <ChartEmpty>Escolha um tipo de imóvel. Com todos juntos, a mediana mudaria só porque mudou a proporção de terrenos e apartamentos no mês, e não o preço.</ChartEmpty>
          ) : meses.length === 0 ? (
            <ChartEmpty>Nenhum anúncio de {doTipo} deste recorte tem histórico de preço ainda.</ChartEmpty>
          ) : meses.filter(m => m.m2Mediano != null).length < 4 ? (
            <>
              <div className="text-sm" role="table" aria-label="R$/m² mediano por mês">
                <div role="row" className="grid grid-cols-[minmax(0,1fr)_repeat(3,minmax(0,1fr))] gap-x-3 pb-2 border-b border-gray-100 text-xs text-gray-500">
                  <span role="columnheader">Mês</span>
                  <span role="columnheader" className="text-right">Anúncios</span>
                  <span role="columnheader" className="text-right">R$/m²</span>
                  <span role="columnheader" className="text-right">Variação</span>
                </div>
                {meses.map(m => (
                  <div role="row" key={m.rotulo} className="grid grid-cols-[minmax(0,1fr)_repeat(3,minmax(0,1fr))] gap-x-3 py-2 border-b border-gray-50 last:border-b-0 text-gray-800">
                    <span role="cell">{m.rotulo}</span>
                    <span role="cell" className="text-right tabular-nums">{m.n}</span>
                    <span role="cell" className="text-right tabular-nums">{m.m2Mediano != null ? moneyBRL(m.m2Mediano) : <span className="text-xs text-gray-500">amostra pequena</span>}</span>
                    <span role="cell" className="text-right tabular-nums">{m.variacao != null ? `${m.variacao > 0 ? '+' : ''}${percent1(m.variacao)}` : '—'}</span>
                  </div>
                ))}
              </div>
              <p className="text-xs text-gray-500 mt-2">As colunas aparecem a partir de 4 meses com número; até lá, a lista.</p>
            </>
          ) : (() => {
            const comNumero = meses.filter(m => m.m2Mediano != null);
            const ticks = niceTicks(Math.max(...comNumero.map(m => m.m2Mediano!)));
            return (
              <div style={{ height: 220 }} role="img"
                aria-label={`R$/m² mediano por mês: ${comNumero.map(m => `${m.rotulo}, ${moneyBRL(m.m2Mediano!)}`).join('; ')}.`}>
                <ResponsiveContainer width="100%" height="100%" initialDimension={INITIAL_DIMENSION}>
                  <BarChart accessibilityLayer={false} data={meses} margin={{ top: 16, right: 8, bottom: 0, left: 0 }}>
                    <CartesianGrid vertical={false} stroke={GRID} />
                    <XAxis dataKey="rotulo" axisLine={false} tickLine={false} tick={TICK} />
                    <YAxis axisLine={false} tickLine={false} tick={TICK} tickFormatter={compactAxis} width={48} ticks={ticks} domain={[0, ticks[ticks.length - 1]]} />
                    <RechartsTooltip cursor={TOOLTIP_CURSOR} contentStyle={TOOLTIP_STYLE}
                      formatter={(v, _n, item) => {
                        const m = (item as { payload?: MesDoHistorico }).payload;
                        return [`${m2BRL(Number(v))}${m ? ` · ${m.n} anúncios${m.variacao != null ? ` · ${m.variacao > 0 ? '+' : ''}${percent1(m.variacao)} no mês` : ''}` : ''}`, 'Mediana'];
                      }} />
                    <Bar dataKey="m2Mediano" fill={SERIE_PRINCIPAL} radius={[4, 4, 0, 0]} maxBarSize={24} isAnimationActive={false}
                      label={{ position: 'top', fontSize: 11, fill: '#64748b', formatter: (v: unknown) => (v == null ? '' : compactAxis(Number(v))) }} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            );
          })()}
        </ChartCard>

        {/* Fontes */}
        <ChartCard acao={enviarCard('participacao_por_fonte')} title="Participação por fonte" subtitle={todosOsTipos
          ? 'Quantos anúncios de todos os tipos cada imobiliária publica. O R$/m² de cada uma aparece ao escolher um tipo.'
          : `Quantos anúncios de ${doTipo} cada imobiliária publica; o R$/m² mediano de cada uma aparece ao passar o mouse.`}>
          {fontes.length === 0 ? <ChartEmpty>Nenhum anúncio de {doTipo} neste recorte.</ChartEmpty> : (() => {
            const linhas = fontes.map(f => ({ ...f, m2Mediano: todosOsTipos ? null : f.m2Mediano, rotulo: curto(nomeDaFonte(f.fonte)) }));
            return (
              <div style={{ height: alturaPorLinhas(linhas.length) }} role="img"
                aria-label={`Anúncios por fonte: ${linhas.map(f => `${nomeDaFonte(f.fonte)}, ${f.n}${f.m2Mediano != null ? `, ${moneyBRL(f.m2Mediano)} por m²` : ''}`).join('; ')}.`}>
                <ResponsiveContainer width="100%" height="100%" initialDimension={INITIAL_DIMENSION}>
                  <BarChart accessibilityLayer={false} data={linhas} layout="vertical" margin={{ top: 0, right: 48, bottom: 0, left: 0 }}>
                    <CartesianGrid horizontal={false} stroke={GRID} />
                    <XAxis type="number" hide />
                    <YAxis type="category" dataKey="rotulo" width={190} axisLine={false} tickLine={false} tick={CATEGORY_TICK} />
                    <RechartsTooltip cursor={TOOLTIP_CURSOR} contentStyle={TOOLTIP_STYLE}
                      formatter={(v, _n, item) => {
                        const f = (item as { payload?: { fonte: string; m2Mediano: number | null } }).payload;
                        return [`${Number(v)} anúncios${f?.m2Mediano != null ? ` · ${m2BRL(f.m2Mediano)} mediano` : ''}`, f ? nomeDaFonte(f.fonte) : 'Fonte'];
                      }} />
                    <Bar dataKey="n" fill={SERIE_PRINCIPAL} radius={[0, 4, 4, 0]} barSize={16} isAnimationActive={false} label={END_LABEL} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            );
          })()}
        </ChartCard>

        {/* Comodidades */}
        <ChartCard acao={enviarCard('comodidades')} title="Comodidades mais frequentes"
          subtitle={`${comodidades.base} de ${plural(recorte.length, 'anúncio publica', 'anúncios publicam')} comodidades; a barra conta em quantos deles cada uma aparece.`}>
          {comodidades.linhas.length === 0 ? <ChartEmpty>Nenhuma fonte deste recorte publica comodidades.</ChartEmpty> : (
            <div style={{ height: alturaPorLinhas(comodidades.linhas.length) }} role="img"
              aria-label={`Comodidades: ${comodidades.linhas.map(c => `${c.rotulo}, ${c.n}`).join('; ')}.`}>
              <ResponsiveContainer width="100%" height="100%" initialDimension={INITIAL_DIMENSION}>
                <BarChart accessibilityLayer={false} data={comodidades.linhas} layout="vertical" margin={{ top: 0, right: 48, bottom: 0, left: 0 }}>
                  <CartesianGrid horizontal={false} stroke={GRID} />
                  <XAxis type="number" hide />
                  <YAxis type="category" dataKey="rotulo" width={140} axisLine={false} tickLine={false} tick={CATEGORY_TICK} />
                  <RechartsTooltip cursor={TOOLTIP_CURSOR} contentStyle={TOOLTIP_STYLE} formatter={v => [Number(v), 'Anúncios']} />
                  <Bar dataKey="n" fill={SERIE_PRINCIPAL} radius={[0, 4, 4, 0]} barSize={16} isAnimationActive={false} label={END_LABEL} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </ChartCard>

        {/* Qualidade dos dados */}
        <ChartCard title="Qualidade dos dados" subtitle={`O que falta nos ${plural(qualidade.total, 'anúncio', 'anúncios')} deste recorte e pesa nas contas acima.`}>
          {qualidade.total === 0 ? <ChartEmpty>Nenhum anúncio de {doTipo} neste recorte.</ChartEmpty> : (
            <ul className="divide-y divide-gray-50 text-sm">
              {qualidade.copiasRepetidas > 0 && (
                <LinhaDeQualidade n={qualidade.copiasRepetidas} total={qualidade.total} rotulo="cópias repetidas do mesmo anúncio"
                  efeito={motivoSemRemover ?? `${plural(repetidos.length, 'anúncio aparece', 'anúncios aparecem')} mais de uma vez e pesa${repetidos.length === 1 ? '' : 'm'} dobrado nas medianas`}
                  acao={{ label: 'Revisar e remover', onClick: () => onRemoverRepetidos(repetidos), motivo: motivoSemRemover }} />
              )}
              <LinhaDeQualidade n={qualidade.semBairro} total={qualidade.total} rotulo="sem bairro"
                efeito="ficam fora do R$/m² por bairro, da viabilidade e das oportunidades"
                acao={qualidade.semBairro > 0 ? { label: 'Preencher na tabela', onClick: () => onVerNaTabela({ tipo: tipoNaTabela, padrao, soSemBairro: true }) } : undefined} />
              {foraDaFaixa.length > 0 && (
                <LinhaDeQualidade n={foraDaFaixa.length} total={qualidade.total} rotulo="com padrão informado fora da faixa de preço"
                  efeito="a fonte diz um padrão e o R$/m² cai em outra faixa da régua: a classificação da fonte ou o preço merece revisão"
                  acao={{ label: verForaDaFaixa ? 'Esconder' : 'Ver quais', onClick: () => setVerForaDaFaixa(v => !v) }} />
              )}
              {verForaDaFaixa && foraDaFaixa.length > 0 && (
                <li className="py-2">
                  <ul className="space-y-1">
                    {foraDaFaixa.slice(0, 20).map(f => (
                      <li key={f.anuncio.id}>
                        <button type="button" onClick={() => onDetalhes(f.anuncio)}
                          className="w-full flex items-center justify-between gap-3 text-left text-xs hover:bg-gray-50 rounded-[6px] px-1 py-1">
                          <span className="min-w-0 truncate text-gray-800">
                            {tipoDoPainel(f.anuncio)} · {f.anuncio.neighborhoodId ? nomes.get(f.anuncio.neighborhoodId) ?? 'Bairro sem nome' : 'Sem bairro'} · {nomeDaFonte(f.anuncio.source)}
                          </span>
                          <span className="shrink-0 text-gray-600 tabular-nums">informado {f.informado} · pelo preço {f.pelaRegua} ({m2BRL(f.anuncio.pricePerM2!)})</span>
                        </button>
                      </li>
                    ))}
                  </ul>
                  {foraDaFaixa.length > 20 && <p className="text-xs text-gray-500 mt-1">E mais {foraDaFaixa.length - 20}.</p>}
                </li>
              )}
              {suspeitos.length > 0 && (
                <LinhaDeQualidade n={suspeitos.length} total={qualidade.total} rotulo="com preço a conferir"
                  efeito={`mais de ${percent1(LIMITE_DE_PRECO_SUSPEITO)} abaixo da mediana dos comparáveis: mais provável erro de cadastro do que oportunidade`}
                  acao={{ label: verSuspeitos ? 'Esconder' : 'Ver quais', onClick: () => setVerSuspeitos(v => !v) }} />
              )}
              {verSuspeitos && suspeitos.length > 0 && (
                <li className="py-2">
                  <ul className="space-y-1">
                    {suspeitos.slice(0, 20).map(o => (
                      <li key={o.anuncio.id}>
                        <button type="button" onClick={() => onDetalhes(o.anuncio)}
                          className="w-full flex items-center justify-between gap-3 text-left text-xs hover:bg-gray-50 rounded-[6px] px-1 py-1">
                          <span className="min-w-0 truncate text-gray-800">
                            {tipoDoPainel(o.anuncio)} · {nomes.get(o.anuncio.neighborhoodId!) ?? 'Bairro sem nome'} · {moneyBRL(o.anuncio.price)} · {nomeDaFonte(o.anuncio.source)}
                          </span>
                          <span className="shrink-0 text-gray-600 tabular-nums">{m2BRL(o.m2)} · {percent1(o.abaixo)} abaixo de {moneyBRL(o.m2MedianoDoGrupo)}</span>
                        </button>
                      </li>
                    ))}
                  </ul>
                  {suspeitos.length > 20 && <p className="text-xs text-gray-500 mt-1">E mais {suspeitos.length - 20}.</p>}
                </li>
              )}
              <LinhaDeQualidade n={qualidade.semPadrao} total={qualidade.total} rotulo="sem padrão construtivo informado"
                efeito="em casa e apartamento, o padrão vem da régua de preço; nos outros tipos, ficam fora do filtro por padrão"
                acao={qualidade.semPadrao > 0 ? { label: 'Ver na tabela', onClick: () => onVerNaTabela({ tipo: tipoNaTabela, padrao: SEM_PADRAO, soSemBairro: false }) } : undefined} />
              <LinhaDeQualidade n={qualidade.semM2} total={qualidade.total} rotulo="sem R$/m² (falta área)" efeito="entram na contagem e no preço, não no R$/m²" />
              {!ehTerreno && (
                <LinhaDeQualidade n={qualidade.semDormitorios} total={qualidade.total} rotulo="sem dormitórios informados" efeito="ficam fora do produto típico" />
              )}
              <LinhaDeQualidade n={qualidade.semDataNaFonte} total={qualidade.total} rotulo="sem data de publicação na fonte" efeito="ficam fora do tempo no ar" />
              <LinhaDeQualidade n={qualidade.precoOculto} total={qualidade.total} rotulo="com preço escondido no site"
                efeito="o valor veio dos dados da página e entra nas contas" />
            </ul>
          )}
        </ChartCard>
      </div>

      {enviar !== undefined && (
        <MarketEnviarAoEstudoSheet dados={dados} recorte={recorteDaLeitura} calc={calc} inicial={enviar} onClose={() => setEnviar(undefined)} />
      )}
      {comoComparavel && (
        <MarketEnviarComparaveisSheet anuncios={comoComparavel} nomes={nomes} onClose={() => setComoComparavel(null)} />
      )}
    </div>
  );
};

/** Mediana com a amostra ao lado; amostra pequena aparece como tal, sem número. */
const ValorComAmostra: React.FC<{ valor: number | null; n: number }> = ({ valor, n }) => (
  <span role="cell" className="text-right tabular-nums">
    {valor != null ? (
      <>{moneyBRL(valor)}<span className="text-xs text-gray-500"> ({n})</span></>
    ) : n > 0 ? (
      <span className="text-xs text-gray-500" title={`Só ${plural(n, 'anúncio', 'anúncios')}: a mediana precisa de ${AMOSTRA_MINIMA}.`}>amostra pequena ({n})</span>
    ) : '—'}
  </span>
);

const TabelaDeProduto: React.FC<{ linhas: LinhaDeProduto[]; rotuloDaFaixa?: string }> = ({ linhas, rotuloDaFaixa = 'Faixa' }) => (
  <div className="text-sm" role="table" aria-label="Produto típico">
    <div role="row" className="grid grid-cols-[minmax(0,1.3fr)_repeat(4,minmax(0,1fr))] gap-x-3 pb-2 border-b border-gray-100 text-xs text-gray-500">
      <span role="columnheader">{rotuloDaFaixa}</span>
      <span role="columnheader" className="text-right">Anúncios</span>
      <span role="columnheader" className="text-right">Área</span>
      <span role="columnheader" className="text-right">Preço</span>
      <span role="columnheader" className="text-right">R$/m²</span>
    </div>
    {linhas.map(l => (
      <div role="row" key={l.rotulo} className="grid grid-cols-[minmax(0,1.3fr)_repeat(4,minmax(0,1fr))] gap-x-3 py-2 border-b border-gray-50 last:border-b-0 text-gray-800">
        <span role="cell">{l.rotulo}</span>
        <span role="cell" className="text-right tabular-nums">{l.n}</span>
        {l.amostraPequena ? (
          <span role="cell" className="col-span-3 text-right text-xs text-gray-500">amostra pequena: a mediana precisa de {AMOSTRA_MINIMA}</span>
        ) : (
          <>
            <span role="cell" className="text-right tabular-nums">{orDash(l.areaMediana, areaBR)}</span>
            <span role="cell" className="text-right tabular-nums">{orDash(l.precoMediano, moneyBRL)}</span>
            <span role="cell" className="text-right tabular-nums">{orDash(l.m2Mediano, moneyBRL)}</span>
          </>
        )}
      </div>
    ))}
  </div>
);

/** Oferta por faixa da régua: quanto há, a que preço, há quanto tempo no ar e o ticket que a regra sugere. */
const TabelaDaRegua: React.FC<{ linhas: LinhaDaRegua[]; semM2: number; comTicketSugerido: boolean }> = ({ linhas, semM2, comTicketSugerido }) => {
  const colunas = 'grid-cols-[minmax(0,1.5fr)_repeat(4,minmax(0,1fr))]';
  return (
    <>
      {semM2 > 0 && <p className="text-xs text-gray-500 mb-2">{plural(semM2, 'anúncio sem R$/m² fica', 'anúncios sem R$/m² ficam')} fora das faixas.</p>}
      <div className="text-sm" role="table" aria-label="Oferta por padrão da régua">
        <div role="row" className={`grid ${colunas} gap-x-3 pb-2 border-b border-gray-100 text-xs text-gray-500`}>
          <span role="columnheader">Padrão (faixa)</span>
          <span role="columnheader" className="text-right">Anúncios</span>
          <span role="columnheader" className="text-right">R$/m²</span>
          <span role="columnheader" className="text-right">{comTicketSugerido ? 'Ticket (sugerido)' : 'Ticket'}</span>
          <span role="columnheader" className="text-right">Dias no ar</span>
        </div>
        {linhas.map(l => (
          <div role="row" key={l.padrao} className={`grid ${colunas} gap-x-3 py-2 border-b border-gray-50 last:border-b-0 text-gray-800`}>
            <span role="cell" className="min-w-0">
              <span className="block truncate">{l.padrao}</span>
              <span className="block text-xs text-gray-500 truncate" title={l.faixa}>{l.faixa}</span>
            </span>
            <span role="cell" className="text-right tabular-nums">
              {l.n}<span className="block text-xs text-gray-500">{percent1(l.participacao)}</span>
            </span>
            {l.amostraPequena ? (
              <span role="cell" className="col-span-3 text-right text-xs text-gray-500">
                {l.n === 0 ? 'nenhum anúncio nesta faixa' : `amostra pequena: a mediana precisa de ${AMOSTRA_MINIMA}`}
              </span>
            ) : (
              <>
                <span role="cell" className="text-right tabular-nums">{orDash(l.m2Mediano, moneyBRL)}</span>
                <span role="cell" className="text-right tabular-nums">
                  {orDash(l.precoMediano, moneyBRL)}
                  {comTicketSugerido && <span className="block text-xs text-gray-500">{l.ticketSugerido != null ? moneyBRL(l.ticketSugerido) : '—'}</span>}
                </span>
                <span role="cell" className="text-right tabular-nums">
                  {l.diasMedianos != null
                    ? <>{decimalBR(l.diasMedianos, 0)}<span className="block text-xs text-gray-500">{percent1(l.acimaDoLimiar / l.comData)} +{LIMIAR_DIAS_NO_AR}</span></>
                    : <span className="text-xs text-gray-500" title={`Só a data publicada pela fonte conta; menos de ${AMOSTRA_MINIMA} anúncios desta faixa a publicam.`}>sem data</span>}
                </span>
              </>
            )}
          </div>
        ))}
      </div>
    </>
  );
};

const LinhaDeQualidade: React.FC<{
  n: number; total: number; rotulo: string; efeito: string;
  /** `motivo` presente = ação desligada; o motivo aparece no `title` e no texto da linha. */
  acao?: { label: string; onClick: () => void; motivo?: string };
}> = ({ n, total, rotulo, efeito, acao }) => (
  <li className="flex items-center justify-between gap-3 py-2">
    <span className="min-w-0">
      <span className="block text-gray-800"><span className="font-medium tabular-nums">{n}</span> {rotulo} <span className="text-gray-500">({percent1(total ? n / total : 0)})</span></span>
      <span className="block text-xs text-gray-500">{efeito}</span>
    </span>
    {acao && (
      <button type="button" onClick={acao.onClick} disabled={!!acao.motivo} title={acao.motivo}
        className="shrink-0 text-xs font-medium text-blue-600 enabled:hover:text-blue-800 disabled:text-gray-400 disabled:cursor-not-allowed">
        {acao.label} →
      </button>
    )}
  </li>
);

export default MarketPainelMercado;

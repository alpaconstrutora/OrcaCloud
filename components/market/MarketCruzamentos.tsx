import React from 'react';
import type { OpuraMarketListing } from '../../types';
import { usePersistedState } from '../ui/TableUtils';
import { moneyBRL, decimalBR, plural, ChartCard, ChartEmpty } from '../analysis/chartKit';
import { AMOSTRA_MINIMA, type ReguaDoTipo } from '../../utils/opuraMarketPainel';
import {
  cruzar, DIMENSOES, MEDIDAS, MEDIDAS_POR_TIPO, type Dimensao, type Medida, type Celula,
} from '../../utils/opuraMarketCruzamento';

/**
 * Card "Cruzamentos" do Painel do mercado: o usuário escolhe linha × coluna ×
 * medida (bairro × padrão em R$/m², ticket por dormitório, tempo no ar por faixa
 * de preço…). As contas moram em utils/opuraMarketCruzamento.ts.
 */

interface Props {
  /** O recorte do painel (fonte, tipo, padrão e bairro já aplicados). */
  anuncios: readonly OpuraMarketListing[];
  reguas: readonly ReguaDoTipo[];
  nomes: ReadonlyMap<string, string>;
  agora: Date;
  todosOsTipos: boolean;
  /** "apartamento", "todos os tipos"… para os textos. */
  doTipo: string;
  /** Linha × coluna × medida: mora no Painel, que envia o cruzamento como está na tela. */
  escolha: EscolhaDoCruzamento;
  /** Ação do card (ex.: "Enviar ao estudo de viabilidade"). */
  acao?: React.ReactNode;
}

const CAMPO = 'h-9 px-3 bg-white border border-gray-300 enabled:hover:border-gray-400 rounded-[6px] text-xs font-semibold text-slate-600 focus:outline-none';
const SEM_COLUNA = 'nenhuma';

function formatar(m: Medida, v: number): string {
  if (m === 'm2' || m === 'preco') return moneyBRL(v);
  if (m === 'area') return `${decimalBR(v, 0)} m²`;
  return decimalBR(v, 0);
}

/** A escolha do cruzamento do Painel, guardada por usuário neste navegador. `col` = a coluna efetiva (null = só o total). */
export function useEscolhaDoCruzamento() {
  const [linha, setLinha] = usePersistedState<Dimensao>('opuraMarket:painel:cruzamento:linha', 'bairro');
  const [coluna, setColuna] = usePersistedState<Dimensao | typeof SEM_COLUNA>('opuraMarket:painel:cruzamento:coluna', 'padrao');
  const [medida, setMedida] = usePersistedState<Medida>('opuraMarket:painel:cruzamento:medida', 'm2');
  const col: Dimensao | null = coluna === SEM_COLUNA || coluna === linha ? null : coluna;
  return { linha, setLinha, coluna, setColuna, medida, setMedida, col };
}
export type EscolhaDoCruzamento = ReturnType<typeof useEscolhaDoCruzamento>;

const MarketCruzamentos: React.FC<Props> = ({ anuncios, reguas, nomes, agora, todosOsTipos, doTipo, escolha, acao }) => {
  const { linha, setLinha, coluna, setColuna, medida, setMedida, col } = escolha;

  // "Todos os tipos" com R$/m² ou área: só se o tipo for linha ou coluna (senão a mediana mistura terreno e apartamento).
  const misturaTipos = todosOsTipos && MEDIDAS_POR_TIPO.includes(medida) && linha !== 'tipo' && col !== 'tipo';
  const c = React.useMemo(
    () => (misturaTipos ? null : cruzar(anuncios, linha, col, medida, { reguas, nomes, agora })),
    [anuncios, linha, col, medida, reguas, nomes, agora, misturaTipos],
  );
  const rotuloDe = (d: Dimensao) => DIMENSOES.find(x => x.valor === d)?.rotulo ?? d;
  const nomeDaMedida = MEDIDAS.find(x => x.valor === medida)?.rotulo ?? medida;
  const colunas = c ? [...c.colunas.map(x => ({ ...x, total: false })), { chave: '\u0000total', rotulo: col ? 'Total' : nomeDaMedida, total: true }] : [];
  const grade = { gridTemplateColumns: `minmax(140px,1.6fr) repeat(${colunas.length}, minmax(92px,1fr))` };

  const celula = (x: Celula, destaque = false) => (
    <span role="cell" className={`text-right tabular-nums ${destaque ? 'font-medium text-gray-900' : ''}`}>
      {x.n === 0 ? '' : x.valor == null ? (
        <span className="text-xs text-gray-400" title={`Só ${plural(x.n, 'anúncio', 'anúncios')} com o dado: a mediana precisa de ${AMOSTRA_MINIMA}.`}>— <span className="text-gray-500">({x.n})</span></span>
      ) : medida === 'n' ? formatar(medida, x.valor) : (
        <>{formatar(medida, x.valor)}<span className="block text-xs text-gray-500">{x.n}</span></>
      )}
    </span>
  );

  return (
    <ChartCard className="lg:col-span-2" title="Cruzamentos" acao={acao}
      subtitle={`Escolha a linha, a coluna e a medida. Agora: ${nomeDaMedida} de ${doTipo} por ${rotuloDe(linha).toLowerCase()}${col ? ` e ${rotuloDe(col).toLowerCase()}` : ''}. Segue os filtros do topo. Embaixo de cada número, quantos anúncios; célula com menos de ${AMOSTRA_MINIMA} com o dado mostra só a contagem. Padrão de casa e apartamento = faixa da régua da praça.`}>
      <div className="flex flex-wrap items-center gap-3 mb-3">
        <label className="flex items-center gap-2 text-xs text-gray-600">Linhas
          <select aria-label="Linhas do cruzamento" value={linha} onChange={e => setLinha(e.target.value as Dimensao)} className={CAMPO}>
            {DIMENSOES.map(d => <option key={d.valor} value={d.valor}>{d.rotulo}</option>)}
          </select>
        </label>
        <label className="flex items-center gap-2 text-xs text-gray-600">Colunas
          <select aria-label="Colunas do cruzamento" value={coluna} onChange={e => setColuna(e.target.value as Dimensao | typeof SEM_COLUNA)} className={CAMPO}>
            <option value={SEM_COLUNA}>Nenhuma (só o total)</option>
            {DIMENSOES.filter(d => d.valor !== linha).map(d => <option key={d.valor} value={d.valor}>{d.rotulo}</option>)}
          </select>
        </label>
        <label className="flex items-center gap-2 text-xs text-gray-600">Medida
          <select aria-label="Medida do cruzamento" value={medida} onChange={e => setMedida(e.target.value as Medida)} className={CAMPO}>
            {MEDIDAS.map(m => <option key={m.valor} value={m.valor}>{m.rotulo}</option>)}
          </select>
        </label>
      </div>
      {misturaTipos ? (
        <ChartEmpty>Com todos os tipos juntos, a medida {nomeDaMedida} misturaria terreno e apartamento. Escolha um tipo no topo, ou use "Tipo de imóvel" como linha ou coluna.</ChartEmpty>
      ) : !c || c.total.n === 0 ? (
        <ChartEmpty>Nenhum anúncio de {doTipo} neste recorte.</ChartEmpty>
      ) : (
        <>
          {(c.linhasOcultas > 0 || c.colunasOcultas > 0) && (
            <p className="text-xs text-gray-500 mb-2">
              {c.linhasOcultas > 0 && `${plural(c.linhasOcultas, 'linha com menos anúncios ficou', 'linhas com menos anúncios ficaram')} de fora. `}
              {c.colunasOcultas > 0 && `${plural(c.colunasOcultas, 'coluna com menos anúncios ficou', 'colunas com menos anúncios ficaram')} de fora.`}
            </p>
          )}
          <div className="overflow-x-auto">
            <div className="text-sm min-w-fit" role="table" aria-label="Cruzamento">
              <div role="row" className="grid gap-x-3 pb-2 border-b border-gray-100 text-xs text-gray-500" style={grade}>
                <span role="columnheader">{rotuloDe(linha)}</span>
                {colunas.map(x => <span key={x.chave} role="columnheader" className={`text-right ${x.total ? 'font-medium text-gray-700' : ''}`}>{x.rotulo}</span>)}
              </div>
              {c.linhas.map(l => (
                <div role="row" key={l.chave} className="grid gap-x-3 py-2 border-b border-gray-50 text-gray-800" style={grade}>
                  <span role="cell" className="truncate" title={l.rotulo}>{l.rotulo}</span>
                  {c.colunas.map(x => <React.Fragment key={x.chave}>{celula(l.celulas[x.chave])}</React.Fragment>)}
                  {celula(l.total, true)}
                </div>
              ))}
              {col && (
                <div role="row" className="grid gap-x-3 pt-2 border-t border-gray-200 text-gray-800" style={grade}>
                  <span role="cell" className="font-medium">Total</span>
                  {c.colunas.map(x => <React.Fragment key={x.chave}>{celula(c.totalDaColuna[x.chave], true)}</React.Fragment>)}
                  {celula(c.total, true)}
                </div>
              )}
            </div>
          </div>
        </>
      )}
    </ChartCard>
  );
};

export default MarketCruzamentos;

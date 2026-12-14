import React from 'react';
import { PADROES_DO_MARKET } from '../../supabase/functions/opura-market-import/logica';
import type { OpuraMarketListing, OpuraMarketNeighborhood } from '../../types';
import { StandardTable, type StandardTableColumn } from '../ui/StandardTable';
import { CHAVE_VAZIA, type ChaveDeGrupo } from '../../utils/agruparLinhas';
import Button from '../ui/Button';
import MarketEnviarComparaveisSheet from './MarketEnviarComparaveisSheet';

/**
 * Tabela de ocorrências (anúncios de concorrência da praça) do ÒPURA Market.
 * Fase 6 do plano 2026-10-07-opura-market-intelligence.md: saiu do módulo e
 * passou para o StandardTable (§5.2 + §6.1 do guia), com a busca acoplada.
 */
const COLUNAS: StandardTableColumn[] = [
  { key: 'propertyType', label: 'Tipo', sortable: true, width: 130 },
  { key: 'neighborhood', label: 'Bairro', sortable: true, width: 150 },
  { key: 'price', label: 'Preço', sortable: true, width: 130, align: 'right' },
  { key: 'pricePerM2', label: 'R$/m²', sortable: true, width: 110, align: 'right' },
  { key: 'areaPrivate', label: 'Área priv.', sortable: true, width: 110, align: 'right' },
  { key: 'bedrooms', label: 'Dormitórios', sortable: true, width: 110, align: 'right' },
  // Escondidas por padrão: com todas visíveis a tabela não cabe na largura da tela
  // e as células estreitas quebravam o valor em duas linhas. A engrenagem mostra.
  { key: 'suites', label: 'Suítes', sortable: true, width: 80, align: 'right', defaultHidden: true },
  { key: 'bathrooms', label: 'Banheiros', sortable: true, width: 100, align: 'right', defaultHidden: true },
  { key: 'parkingSpaces', label: 'Vagas', sortable: true, width: 80, align: 'right' },
  { key: 'source', label: 'Fonte', sortable: true, width: 140 },
  { key: 'constructionStandard', label: 'Padrão', sortable: true, width: 140 },
  { key: 'publishedAt', label: 'Publicado em', sortable: true, width: 160 },
  { key: 'sourceCode', label: 'Código', sortable: true, width: 130, defaultHidden: true },
];

/** Escala do padrão construtivo, do mais simples ao mais alto (ordem dos grupos). */
// Uma lista só: a mesma das Regras da Praça e da importação (normalizarPadrao).
export const PADROES_CONSTRUTIVOS = PADROES_DO_MARKET;

/**
 * Data de publicação do anúncio: a da FONTE quando ela publica (Sul Minas); sem
 * ela, a 1ª captura pelo Market, marcada como captura (a Arbo não publica data).
 */
export function dataDePublicacao(l: Pick<OpuraMarketListing, 'publishedAt' | 'capturedAt'>): { data: string | null; captura: boolean } {
  if (l.publishedAt) return { data: l.publishedAt, captura: false };
  return { data: l.capturedAt || null, captura: true };
}

/**
 * Há quantos dias o anúncio está no ar, contando da data de publicação (ou da 1ª
 * captura): até hoje se ativo; até a última vez visto na fonte se já saiu.
 */
export function diasNoAr(l: Pick<OpuraMarketListing, 'publishedAt' | 'capturedAt' | 'lastSeenAt' | 'listingStatus'>, agora = new Date()): number | null {
  const { data } = dataDePublicacao(l);
  if (!data) return null;
  const fim = l.listingStatus === 'active' || !l.lastSeenAt ? agora : new Date(l.lastSeenAt);
  const dias = Math.floor((fim.getTime() - new Date(data).getTime()) / 86_400_000);
  return Number.isFinite(dias) ? Math.max(0, dias) : null;
}

const dataBr = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString('pt-BR') : '-');

/** Campos do "Agrupar" — a chave é o MESMO texto que a célula mostra. */
const OPCOES_AGRUPAR = [
  { value: 'propertyType', label: 'Tipo' },
  { value: 'neighborhood', label: 'Bairro' },
  { value: 'source', label: 'Fonte' },
  { value: 'constructionStandard', label: 'Padrão' },
];
const SEM_ROTULO: Record<string, string> = { propertyType: 'Sem tipo', neighborhood: 'Sem bairro', source: 'Sem fonte', constructionStandard: 'Sem padrão' };

function chaveDoGrupo(campo: string, l: OpuraMarketListing, bairros: OpuraMarketNeighborhood[]): ChaveDeGrupo {
  const v = campo === 'propertyType' ? l.propertyType
    : campo === 'neighborhood' ? (l.neighborhoodId || l.neighborhoodNameRaw ? nomeDoBairro(l, bairros) : null)
    : campo === 'source' ? l.source
    : campo === 'constructionStandard' ? l.constructionStandard
    : null;
  return v ? { key: v, label: v } : null;
}

/**
 * Médias do grupo para o cabeçalho do "Agrupar": preço médio e R$/m² médio (só
 * de quem tem R$/m²). Grupo "Sem …" na mesma chave do agrupador (CHAVE_VAZIA).
 */
export function mediasDosGrupos(campo: string, linhas: OpuraMarketListing[], bairros: OpuraMarketNeighborhood[]): Map<string, { preco: number; m2: number | null }> {
  const soma = new Map<string, { preco: number; n: number; m2: number; nM2: number }>();
  for (const l of linhas) {
    const k = chaveDoGrupo(campo, l, bairros)?.key ?? CHAVE_VAZIA;
    const g = soma.get(k) ?? { preco: 0, n: 0, m2: 0, nM2: 0 };
    g.preco += l.price; g.n++;
    if (l.pricePerM2) { g.m2 += l.pricePerM2; g.nM2++; }
    soma.set(k, g);
  }
  return new Map([...soma].map(([k, g]) => [k, { preco: g.preco / g.n, m2: g.nM2 ? g.m2 / g.nM2 : null }]));
}

export const nomeDoBairro = (l: OpuraMarketListing, bairros: OpuraMarketNeighborhood[]): string =>
  bairros.find(n => n.id === l.neighborhoodId)?.name || l.neighborhoodNameRaw || 'Não informado';

/** Texto em que a busca procura (tabela e painel de ofertas usam o mesmo). */
export const textoDeBusca = (l: OpuraMarketListing): string =>
  [l.address, l.propertyType, l.description, l.source, l.sourceCode].filter(Boolean).join(' ');

interface Props {
  rows: OpuraMarketListing[];
  neighborhoods: OpuraMarketNeighborhood[];
  search: string;
  onSearchChange: (v: string) => void;
  filtroFonte: React.ReactNode;
  onVerNoMapa: (l: OpuraMarketListing) => void;
  /** Abre o detalhe do anúncio (onde se escolhe o bairro). */
  onDetalhes: (l: OpuraMarketListing) => void;
}

export default function MarketTabelaOcorrencias({ rows, neighborhoods, search, onSearchChange, filtroFonte, onVerNoMapa, onDetalhes }: Props) {
  // F3 do plano 2026-12-14-imovib-mercado-do-painel: anúncios marcados viram comparáveis de um estudo.
  const [selecionados, setSelecionados] = React.useState<Set<string>>(new Set());
  const [enviando, setEnviando] = React.useState<OpuraMarketListing[] | null>(null);
  const nomes = React.useMemo(() => new Map(neighborhoods.map(n => [n.id, n.name])), [neighborhoods]);
  const marcados = rows.filter(l => selecionados.has(l.id));
  // O agrupador agrupa as linhas DEPOIS da busca: as médias saem das mesmas linhas.
  const visiveis = React.useMemo(() => {
    const t = search.trim().toLowerCase();
    return t ? rows.filter(l => textoDeBusca(l).toLowerCase().includes(t)) : rows;
  }, [rows, search]);
  const medias = React.useMemo(
    () => new Map(OPCOES_AGRUPAR.map(o => [o.value, mediasDosGrupos(o.value, visiveis, neighborhoods)])),
    [visiveis, neighborhoods],
  );
  const celula = (key: string, l: OpuraMarketListing): React.ReactNode => {
    const n = (v: number | null | undefined) => <span className="text-sm font-normal text-gray-600">{v || '-'}</span>;
    switch (key) {
      case 'propertyType': return <span className="block text-sm font-normal text-gray-700 truncate" title={l.propertyType}>{l.propertyType}</span>;
      case 'neighborhood': return <span className="block text-sm font-normal text-gray-700 truncate" title={nomeDoBairro(l, neighborhoods)}>{nomeDoBairro(l, neighborhoods)}</span>;
      case 'price': return <span className="text-sm font-medium text-gray-800">R$ {l.price.toLocaleString('pt-BR')}</span>;
      case 'pricePerM2': return <span className="text-sm font-medium text-gray-800">{l.pricePerM2 ? `R$ ${Math.round(l.pricePerM2).toLocaleString('pt-BR')}` : '-'}</span>;
      case 'areaPrivate': return <span className="text-sm font-normal text-gray-600">{l.areaPrivate ? `${l.areaPrivate} m²` : '-'}</span>;
      case 'bedrooms': return n(l.bedrooms);
      case 'suites': return n(l.suites);
      case 'bathrooms': return n(l.bathrooms);
      case 'parkingSpaces': return n(l.parkingSpaces);
      case 'source': return <span className="block text-sm font-normal text-slate-500 truncate" title={l.source}>{l.source}</span>;
      case 'publishedAt': {
        const p = dataDePublicacao(l);
        return (
          <span className="block text-sm font-normal text-gray-600 truncate"
            title={p.captura ? 'A fonte não publica a data: é a data em que o Market capturou o anúncio pela 1ª vez.' : 'Data de publicação do anúncio na fonte.'}>
            {dataBr(p.data)}{p.captura && p.data ? ' (captura)' : ''}
          </span>
        );
      }
      case 'sourceCode': return <span className="block text-sm font-normal text-gray-600 truncate" title={l.sourceCode || undefined}>{l.sourceCode || '-'}</span>;
      case 'constructionStandard':
        return <span title={l.constructionStandard || undefined} className={`block text-sm font-medium truncate ${l.constructionStandard ? 'text-indigo-700' : 'text-gray-600'}`}>{l.constructionStandard || '-'}</span>;
      default: return null;
    }
  };

  return (
    <>
    <StandardTable<OpuraMarketListing>
      columns={COLUNAS}
      storageKey="opuraMarketOcorrencias"
      rows={rows}
      rowKey={l => l.id}
      renderCell={celula}
      sortValue={(key, l) => key === 'neighborhood' ? nomeDoBairro(l, neighborhoods)
        : key === 'publishedAt' ? dataDePublicacao(l).data
        : (l[key as keyof OpuraMarketListing] as string | number | null)}
      searchText={textoDeBusca}
      searchPlaceholder="Buscar por endereço, tipo, descrição ou fonte..."
      search={search}
      onSearchChange={onSearchChange}
      filters={filtroFonte}
      onRowClick={onVerNoMapa}
      selection={{ selected: selecionados, onChange: setSelecionados, label: l => `Selecionar ${l.propertyType} ${l.address ?? l.sourceCode ?? ''}`.trim() }}
      toolbarRight={
        <span className="inline-flex" title={marcados.length ? 'Os anúncios marcados viram comparáveis de um estudo de viabilidade.' : 'Marque os anúncios na tabela.'}>
          <Button variant="secondary" disabled={!marcados.length} onClick={() => setEnviando(marcados)}>
            Enviar como comparável{marcados.length ? ` (${marcados.length})` : ''}…
          </Button>
        </span>
      }
      agrupamento={{
        opcoes: OPCOES_AGRUPAR,
        chave: (campo, l) => chaveDoGrupo(campo, l, neighborhoods),
        semRotulo: campo => SEM_ROTULO[campo] ?? 'Sem grupo',
        ordem: campo => (campo === 'constructionStandard' ? [...PADROES_CONSTRUTIVOS] : 'rotulo'),
        rotuloDaContagem: n => `${n} ${n === 1 ? 'anúncio' : 'anúncios'}`,
        totalExtra: (campo, chave) => {
          const m = medias.get(campo)?.get(chave);
          if (!m) return null;
          const preco = `preço médio R$ ${Math.round(m.preco).toLocaleString('pt-BR')}`;
          return {
            texto: m.m2 != null ? `${preco} · R$ ${Math.round(m.m2).toLocaleString('pt-BR')}/m² médio` : preco,
            titulo: 'Média do preço dos anúncios do grupo e média do R$/m² dos que têm área.',
          };
        },
        title: 'Agrupar os anúncios',
      }}
      actions={{
        width: 190,
        render: l => (
          <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={(e) => { e.stopPropagation(); onDetalhes(l); }}
            className="text-blue-600 hover:text-blue-800 text-sm font-medium whitespace-nowrap"
          >
            Detalhes
          </button>
          <button
            type="button"
            onClick={(e) => { e.stopPropagation(); onVerNoMapa(l); }}
            disabled={l.latitude == null || l.longitude == null}
            title={l.latitude == null || l.longitude == null ? 'Anúncio sem coordenada: não aparece no mapa.' : undefined}
            className="text-blue-600 hover:text-blue-800 text-sm font-medium whitespace-nowrap disabled:text-slate-300 disabled:cursor-not-allowed"
          >
            Ver no mapa
          </button>
          </div>
        ),
      }}
      empty={{ icon: <span className="text-3xl">📂</span>, title: 'Nenhum anúncio encontrado', subtitle: 'Tente ajustar a busca ou a fonte.' }}
    />
    {enviando && (
      <MarketEnviarComparaveisSheet anuncios={enviando} nomes={nomes} onClose={() => setEnviando(null)} onEnviados={() => setSelecionados(new Set())} />
    )}
    </>
  );
}

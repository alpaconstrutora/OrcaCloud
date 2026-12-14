import React from 'react';
import { opuraMarketService } from '../services/opuraMarketService';
import { criarViabilidadeImovib } from '../services/opuraMarketViabilidadeService';
import { supabase } from '../lib/supabase';
import { useStore } from '../store/useStore';
import { useToast } from '../hooks/useToast';
import { useMarketVocacao, type Ponto } from '../hooks/useMarketVocacao';
import { useMarketLeaflet, type CamadaMercado } from '../hooks/useMarketLeaflet';
import { useMarketIndicadores } from '../hooks/useMarketIndicadores';
import { gerarRelatorioVocacaoPdf } from '../utils/opuraMarketRelatorioPdf';
import { pacoteDoHash, type CapturaDoNavegador } from '../utils/opuraMarketCaptura';
import { TIPOS_DE_IMOVEL, TIPOS_PADRAO, normalizarTipos, resumoDosTipos, type TipoDeImovel } from '../utils/opuraMarketTipos';
import { FilterPopover } from './ui/FilterPopover';
import type {
  OpuraMarketCity,
  OpuraMarketNeighborhood,
  OpuraMarketListing,
  OpuraMarketNeighborhoodStats,
  OpuraMarketCityConfig,
  OpuraMarketTerrainStudy,
} from '../types';
import { ImportListingsModal } from './ImportListingsModal';
import { CityRulesModal } from './CityRulesModal';
import MarketPracaSheet from './market/MarketPracaSheet';
import MarketMapaPanel from './market/MarketMapaPanel';
import MarketBairroDna from './market/MarketBairroDna';
import MarketHipotesesIndicadores from './market/MarketHipotesesIndicadores';
import MarketOfertasPanel from './market/MarketOfertasPanel';
import MarketTabelaOcorrencias, { textoDeBusca, PADROES_CONSTRUTIVOS } from './market/MarketTabelaOcorrencias';
import MarketPainelMercado from './market/MarketPainelMercado';
import MarketFeedPanel from './market/MarketFeedPanel';
import MarketEstudosPanel from './market/MarketEstudosPanel';
import MarketAnuncioDetalhe from './market/MarketAnuncioDetalhe';
import Button from './ui/Button';
import { TabsBar } from './ui/TabsBar';
import { useConfirm } from './ui/confirm';
import { usePersistedState } from './ui/TableUtils';
// Valor do filtro de padrão para "sem padrão" (anúncio ainda não classificado): o
// mesmo na Tabela e no Painel, que leva à Tabela já filtrada.
import { SEM_PADRAO, idsParaRemover, type GrupoRepetido } from '../utils/opuraMarketPainel';
import { normalizarPadrao } from '../supabase/functions/opura-market-import/logica';

/**
 * ÒPURA Market Intelligence — orquestrador. Até a Fase 5 do plano
 * docs/planos/2026-10-07-opura-market-intelligence.md este arquivo tinha ~2.400
 * linhas; na Fase 6 cada painel foi para components/market/, o mapa para
 * hooks/useMarketLeaflet (agora persistente entre abas), o estudo de vocação para
 * hooks/useMarketVocacao, o PDF para utils/opuraMarketRelatorioPdf e a ponte com o
 * IMOVIB para services/opuraMarketViabilidadeService.
 *
 * Aqui ficam: a praça (cidade, bairros, anúncios, regras), a aba ativa, a busca
 * compartilhada entre tabela e painel de ofertas, e as ações que cruzam painéis.
 */
interface OpuraMarketModuleProps {
  organizationId: string;
  onBack?: () => void;
  setActiveView?: (view: string) => void;
}

type Aba = 'map' | 'table' | 'panel' | 'feed' | 'studies';

const ABAS: { id: Aba; label: string }[] = [
  { id: 'map', label: '🗺️ Mapa de Inteligência' },
  { id: 'table', label: '📋 Tabela de Ocorrências' },
  { id: 'panel', label: '📈 Painel do mercado' },
  { id: 'feed', label: '📡 Fontes' },
  { id: 'studies', label: '📊 Estudos & Análise' },
];

/** Em "Todas" o topo não tem organização: nada que grava pode ficar ligado. */
const SEM_ORG = 'Selecione uma organização no topo da tela: o registro é gravado nela.';

/** Bairro com ponto mais perto do clique (distância plana basta para escolher o bairro). */
function bairroMaisProximo(bairros: OpuraMarketNeighborhood[], p: Ponto): OpuraMarketNeighborhood | null {
  let melhor: OpuraMarketNeighborhood | null = null;
  let menor = Infinity;
  bairros.forEach(n => {
    if (n.centroidLat == null || n.centroidLng == null) return;
    const d = Math.hypot(p.lat - n.centroidLat, p.lng - n.centroidLng);
    if (d < menor) { menor = d; melhor = n; }
  });
  return melhor;
}

const OpuraMarketModule: React.FC<OpuraMarketModuleProps> = ({ organizationId, onBack, setActiveView }) => {
  const { showToast } = useToast();
  const confirm = useConfirm();
  const organizations = useStore(s => s.organizations);

  // Praça
  const [loading, setLoading] = React.useState(true);
  const [cities, setCities] = React.useState<OpuraMarketCity[]>([]);
  const [selectedCityId, setSelectedCityId] = React.useState('');
  const [neighborhoods, setNeighborhoods] = React.useState<OpuraMarketNeighborhood[]>([]);
  const [selectedNeighborhood, setSelectedNeighborhood] = React.useState<OpuraMarketNeighborhood | null>(null);
  const [listings, setListings] = React.useState<OpuraMarketListing[]>([]);
  // DNA do bairro calculado na leitura (Fase 4.5), por id do bairro.
  const [statsPorBairro, setStatsPorBairro] = React.useState<Record<string, OpuraMarketNeighborhoodStats>>({});
  const [cityConfig, setCityConfig] = React.useState<OpuraMarketCityConfig | null>(null);

  // Tela
  const [aba, setAba] = React.useState<Aba>('map');
  // Fase C do plano 2026-10-10-opura-market-fontes: o favorito "Enviar ao ÒPURA"
  // abre o app com o anúncio no hash (#/opura-market?anuncio=…). Lido uma vez, sai
  // do endereço (recarregar não reabre) e vai para a aba Fontes, que abre a conferência.
  const [captura, setCaptura] = React.useState<CapturaDoNavegador | null>(() =>
    typeof window !== 'undefined' ? pacoteDoHash(window.location.hash) : null
  );
  React.useEffect(() => {
    const aoMudar = () => {
      const c = pacoteDoHash(window.location.hash);
      if (c) setCaptura(c);
    };
    window.addEventListener('hashchange', aoMudar);
    return () => window.removeEventListener('hashchange', aoMudar);
  }, []);
  React.useEffect(() => {
    if (!captura) return;
    setAba('feed');
    if (window.location.hash.startsWith('#/opura-market?')) window.history.replaceState(null, '', '#/opura-market');
  }, [captura]);
  const [camada, setCamada] = React.useState<CamadaMercado>('preco');
  // Mesmo termo na tabela e no painel de ofertas; sobrevive à navegação (§3).
  const [busca, setBusca] = usePersistedState<string>('opuraMarket:busca', '');
  // Tipos de imóvel nas médias do bairro: DNA, cor do mapa, Saturação/Score e
  // série (plano 2026-10-19-opura-market-media-por-tipo). Padrão sem terreno. O
  // estudo de vocação tem o seletor dele, gravado no próprio estudo.
  const [tiposGuardados, setTiposGuardados] = usePersistedState<string[]>('opuraMarket:tiposDoMercado', [...TIPOS_PADRAO]);
  const chaveTipos = normalizarTipos(tiposGuardados).join('|');
  const tiposDoMercado = React.useMemo(() => chaveTipos.split('|') as TipoDeImovel[], [chaveTipos]);
  const [filterSource, setFilterSource] = React.useState('Todos');
  const [detalhe, setDetalhe] = React.useState<OpuraMarketListing | null>(null);
  // Tabela: só os anúncios sem bairro (preenchimento à mão; a Sul Minas não publica bairro).
  const [soSemBairro, setSoSemBairro] = React.useState(false);
  // Filtros da tabela de ocorrências (12/12/2026): tipo do imóvel e padrão construtivo.
  const [filtroTipo, setFiltroTipo] = React.useState('Todos');
  const [filtroPadrao, setFiltroPadrao] = React.useState('Todos');
  // Anúncio esperando o clique no mapa para ganhar posição manual (plano 2026-10-10, item 2).
  const [posicionando, setPosicionando] = React.useState<OpuraMarketListing | null>(null);
  const [importAberto, setImportAberto] = React.useState(false);
  const [regrasAbertas, setRegrasAbertas] = React.useState(false);
  // Cadastro de praça (Fase 4.4): só o superadministrador da plataforma.
  const [ehSuperadmin, setEhSuperadmin] = React.useState(false);
  const [pracaAberta, setPracaAberta] = React.useState(false);

  const v = useMarketVocacao(organizationId, cityConfig?.rules);
  const ind = useMarketIndicadores({
    organizationId, cityId: selectedCityId, cityConfig, onConfigSalva: setCityConfig, listings, tipos: tiposDoMercado, motivoSemOrg: SEM_ORG,
  });

  const cidadeAtual = cities.find(c => c.id === selectedCityId) ?? null;
  const nomeDaCidade = cidadeAtual ? `${cidadeAtual.name} - ${cidadeAtual.state}` : '';
  const nomeOrganizacao = organizations.find(o => o.id === organizationId)?.name
    ?? (organizationId ? 'Organização não identificada' : 'Todas as organizações');

  // ── Carga ────────────────────────────────────────────────────────────────
  const loadListings = React.useCallback(async (cityId: string) => {
    try {
      setListings(await opuraMarketService.listListings(cityId));
    } catch (err) {
      console.error('Erro ao buscar anúncios:', err);
    }
  }, []);

  // DNA dos bairros: relê quando muda a praça, os tipos ou a lista de anúncios
  // (importar, excluir, posicionar). Fora do loadListings para trocar os tipos
  // não recarregar a praça inteira.
  React.useEffect(() => {
    if (!selectedCityId) return;
    let vivo = true;
    opuraMarketService.getNeighborhoodStats(selectedCityId, tiposDoMercado)
      .then(stats => { if (vivo) setStatsPorBairro(Object.fromEntries(stats.map(s => [s.neighborhoodId, s]))); })
      .catch(err => console.error('Erro ao calcular o DNA dos bairros:', err));
    return () => { vivo = false; };
  }, [selectedCityId, tiposDoMercado, listings]);

  const loadNeighborhoods = React.useCallback(async (cityId: string) => {
    try {
      const lista = await opuraMarketService.listNeighborhoods(cityId);
      setNeighborhoods(lista);
      setSelectedNeighborhood(lista[0] ?? null);
    } catch (err) {
      console.error('Erro ao buscar bairros:', err);
    }
  }, []);

  const loadCityRules = React.useCallback(async (cityId: string) => {
    if (!cityId || !organizationId) { setCityConfig(null); return; }
    try {
      setCityConfig(await opuraMarketService.getCityConfig(organizationId, cityId));
    } catch (err) {
      console.error('Erro ao buscar configurações da cidade:', err);
    }
  }, [organizationId]);

  const carregarCidade = React.useCallback(async (cityId: string) => {
    setSelectedCityId(cityId);
    await Promise.all([loadNeighborhoods(cityId), loadListings(cityId), loadCityRules(cityId)]);
  }, [loadNeighborhoods, loadListings, loadCityRules]);

  React.useEffect(() => {
    let vivo = true;
    (async () => {
      try {
        setLoading(true);
        const lista = await opuraMarketService.listCities();
        if (!vivo) return;
        setCities(lista);
        if (lista.length > 0) await carregarCidade(lista[0].id);
      } catch (err) {
        console.error('Erro ao carregar cidades do ÒPURA Market:', err);
      } finally {
        if (vivo) setLoading(false);
      }
    })();
    return () => { vivo = false; };
  }, [carregarCidade]);

  // Superadministrador vê "Cadastrar praça". O botão é só conveniência: quem barra
  // a escrita é a policy com is_superadmin().
  React.useEffect(() => {
    supabase.auth.getUser()
      .then(({ data }) => opuraMarketService.ehSuperadmin(data.user?.email))
      .then(setEhSuperadmin)
      .catch(() => setEhSuperadmin(false));
  }, []);

  // ── Mapa ─────────────────────────────────────────────────────────────────
  const mapContainerRef = React.useRef<HTMLDivElement>(null);
  const { focar } = useMarketLeaflet({
    containerRef: mapContainerRef,
    pronto: !loading,
    visivel: aba === 'map',
    cidadeAtual,
    neighborhoods,
    listings,
    statsPorBairro,
    indicadoresPorBairro: ind.indicadores,
    camada,
    terrainPin: v.terrainPin,
    raioMetros: v.analysisRadius,
    isDrawingPolygon: v.isDrawingPolygon,
    drawingPoints: v.drawingPoints,
    polygonPoints: v.polygonPoints,
    onClique: (p) => {
      if (posicionando) { gravarPosicaoManual(posicionando, p); return; }
      if (v.isDrawingPolygon) { v.adicionarVertice(p); return; }
      v.marcarPonto(p);
      const bairro = bairroMaisProximo(neighborhoods, p);
      if (bairro) setSelectedNeighborhood(bairro);
    },
  });

  /** Foca o anúncio no mapa. Da tabela, também abre a aba do mapa (o foco espera ela aparecer). */
  const focarAnuncio = (l: OpuraMarketListing, abrirMapa: boolean) => {
    if (l.latitude == null || l.longitude == null) {
      showToast('Este anúncio não tem coordenada: não aparece no mapa.', 'error');
      return;
    }
    focar({ lat: l.latitude, lng: l.longitude }, 17);
    setCamada('concorrencia');
    if (abrirMapa) setAba('map');
  };

  /** Por que este anúncio não pode ter a posição ajustada (ou undefined se pode). */
  const motivoSemAjuste = (l: OpuraMarketListing): string | undefined =>
    l.organizationId == null ? 'Anúncio global: não pertence a nenhuma organização, não é editável.'
      : !organizationId ? SEM_ORG
      : l.organizationId !== organizationId ? 'Este anúncio é de outra organização: selecione-a no topo da tela.'
      : undefined;

  const ajustarPosicao = (l: OpuraMarketListing) => {
    setDetalhe(null);
    setPosicionando(l);
    setCamada('concorrencia');
    setAba('map');
    if (l.latitude != null && l.longitude != null) focar({ lat: l.latitude, lng: l.longitude }, 17);
  };

  const gravarBairro = async (l: OpuraMarketListing, b: OpuraMarketNeighborhood) => {
    try {
      await opuraMarketService.atualizarBairroDoAnuncio(l, b);
      const semPonto = b.centroidLat == null || b.centroidLng == null;
      const posicaoDoBairro = l.latitude == null || l.geoPrecision === 'bairro' || l.geoPrecision === 'nao_encontrado';
      showToast(semPonto && posicaoDoBairro
        ? `Bairro gravado: ${b.name}. Ele ainda não tem ponto: o anúncio fica fora do mapa até o bairro ser marcado em "Cadastrar praça".`
        : `Bairro gravado: ${b.name}.`);
      setDetalhe(null);
      if (selectedCityId) await loadListings(selectedCityId);
    } catch (err: any) {
      console.error('Falha ao gravar o bairro:', err);
      showToast(err.message || 'Falha ao gravar o bairro.', 'error');
    }
  };

  const gravarPosicaoManual = async (l: OpuraMarketListing, p: Ponto) => {
    try {
      await opuraMarketService.atualizarPosicaoDoAnuncio(l.id, p.lat, p.lng);
      showToast('Posição do anúncio gravada.');
      setPosicionando(null);
      if (selectedCityId) await loadListings(selectedCityId);
    } catch (err: any) {
      console.error('Falha ao gravar a posição:', err);
      showToast(err.message || 'Falha ao gravar a posição.', 'error');
    }
  };

  const desenharLote = () => {
    setAba('map');
    v.iniciarDesenho();
  };

  const concluirDesenho = async () => {
    const centro = await v.concluirDesenho();
    if (!centro) return;
    focar(centro, 16);
    setTimeout(() => setAba('studies'), 1000);
  };

  // ── Ações ────────────────────────────────────────────────────────────────
  const excluirAnuncio = async (l: OpuraMarketListing) => {
    const ok = await confirm({
      title: 'Excluir anúncio?',
      message: `O anúncio "${l.propertyType} — ${l.address || 'sem endereço'}" sai da base da organização.`,
      confirmLabel: 'Excluir',
      variant: 'danger',
    });
    if (!ok) return;
    try {
      await opuraMarketService.deleteListing(l.id);
      showToast('Anúncio excluído.');
      if (selectedCityId) await loadListings(selectedCityId);
    } catch (err: any) {
      console.error(err);
      showToast('Erro ao excluir anúncio: ' + err.message, 'error');
    }
  };

  /**
   * Remove as cópias repetidas que o Painel achou, depois de mostrar ao usuário o
   * que sai e o que fica. Só as da organização do topo: as de outra organização ou
   * da base comum não são dela para apagar.
   */
  const removerRepetidos = async (grupos: GrupoRepetido[]) => {
    // Sem organização no topo nada é dela para apagar (o botão já vem desligado com o motivo).
    const daOrg = organizationId ? grupos.filter(g => g.manter.organizationId === organizationId) : [];
    const deFora = grupos.length - daOrg.length;
    if (daOrg.length === 0) {
      showToast('As cópias repetidas deste recorte não são da organização selecionada no topo.', 'error');
      return;
    }
    let ids: string[];
    try {
      const monitorados = await opuraMarketService.anunciosMonitorados(daOrg.flatMap(g => [g.manter.id, ...g.remover.map(l => l.id)]));
      ids = idsParaRemover(daOrg, monitorados);
    } catch (err: any) {
      console.error(err);
      showToast(err.message, 'error');
      return;
    }
    if (ids.length === 0) {
      showToast('Nenhuma cópia pode sair: todas estão em uso como concorrente num estudo.', 'error');
      return;
    }
    const linhas = daOrg.slice(0, 12).map(g =>
      `• ${g.manter.propertyType} · ${g.manter.address || 'sem endereço'} · ${g.manter.price.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 })} · ${g.remover.length + 1} vezes`);
    if (daOrg.length > 12) linhas.push(`… e mais ${daOrg.length - 12}`);
    const ok = await confirm({
      title: `Remover ${ids.length} ${ids.length === 1 ? 'cópia repetida' : 'cópias repetidas'}?`,
      message: [
        `${daOrg.length} ${daOrg.length === 1 ? 'anúncio aparece' : 'anúncios aparecem'} mais de uma vez, com todos os dados iguais. Fica uma cópia de cada (a que já tem bairro ou posição no mapa); as outras saem da base da organização.`,
        '',
        ...linhas,
        '',
        deFora ? `${deFora} ${deFora === 1 ? 'grupo é' : 'grupos são'} de outra organização e não ${deFora === 1 ? 'entra' : 'entram'}.` : '',
        'Não dá para desfazer: para ter as cópias de volta, seria preciso importar de novo.',
      ].filter((l, i, a) => l !== '' || a[i - 1] !== '').join('\n'),
      confirmLabel: `Remover ${ids.length}`,
      variant: 'danger',
    });
    if (!ok) return;
    try {
      const apagados = await opuraMarketService.excluirAnuncios(ids);
      if (apagados < ids.length) {
        showToast(`${apagados} de ${ids.length} cópias removidas; as outras foram recusadas pelo banco (sem permissão de exclusão nesta organização).`, 'error');
      } else {
        showToast(`${apagados} ${apagados === 1 ? 'cópia repetida removida' : 'cópias repetidas removidas'}.`);
      }
      if (selectedCityId) await loadListings(selectedCityId);
    } catch (err: any) {
      console.error(err);
      showToast('Erro ao remover as cópias: ' + err.message, 'error');
    }
  };

  const abrirEstudo = (study: OpuraMarketTerrainStudy) => {
    v.abrirEstudo(study);
    focar({ lat: study.latitude, lng: study.longitude }, 15);
  };

  const exportarPdf = async () => {
    if (!v.terrainPin || !v.analysisResult) return;
    try {
      v.setAnalyzing(true);
      await gerarRelatorioVocacaoPdf({
        nomeEstudo: v.studyName,
        nomeOrganizacao,
        nomeBairro: selectedNeighborhood?.name ?? null,
        ponto: v.terrainPin,
        areaTerreno: parseFloat(v.terrainArea),
        raioMetros: v.analysisRadius,
        resultado: v.analysisResult,
        hipoteses: v.analysisResult.hipoteses,
        mapaEl: mapContainerRef.current,
      });
    } catch (err) {
      console.error('Erro ao gerar relatório em PDF:', err);
      showToast('Erro ao gerar o relatório em PDF.', 'error');
    } finally {
      v.setAnalyzing(false);
    }
  };

  const criarViabilidade = async () => {
    if (!v.terrainPin || !v.analysisResult || !organizationId) return;
    try {
      v.setAnalyzing(true);
      const { data: { user } } = await supabase.auth.getUser();
      await criarViabilidadeImovib({
        organizationId,
        nomeEstudo: v.studyName,
        emailUsuario: user?.email || 'sistema@opura.com.br',
        nomeBairro: selectedNeighborhood?.name ?? null,
        areaTerreno: parseFloat(v.terrainArea),
        resultado: v.analysisResult,
        // Só se o estudo ainda está na lista da organização atual: apagado ou de outra org, nasce sem o vínculo.
        estudoDeTerrenoId: v.estudoDeOrigemId,
      });
      showToast('Estudo de viabilidade criado no IMOVIB com as premissas territoriais.');
      setActiveView?.('imovib');
    } catch (err: any) {
      console.error('Erro ao integrar com o IMOVIB:', err);
      showToast('Erro ao criar a viabilidade: ' + err.message, 'error');
    } finally {
      v.setAnalyzing(false);
    }
  };

  // ── Listas derivadas ─────────────────────────────────────────────────────
  const fontes = React.useMemo(
    () => Array.from(new Set(listings.map(l => l.source).filter(Boolean))),
    [listings],
  );
  const daFonte = React.useMemo(
    () => (filterSource === 'Todos' ? listings : listings.filter(l => l.source === filterSource)),
    [listings, filterSource],
  );
  const tiposDaFonte = React.useMemo(
    () => [...new Set(daFonte.map(l => l.propertyType).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'pt-BR')),
    [daFonte],
  );
  const daTabela = React.useMemo(() => daFonte.filter(l =>
    (filtroTipo === 'Todos' || l.propertyType === filtroTipo)
    && (filtroPadrao === 'Todos' || (filtroPadrao === SEM_PADRAO ? !l.constructionStandard : normalizarPadrao(l.constructionStandard) === filtroPadrao))),
  [daFonte, filtroTipo, filtroPadrao]);
  const filtrados = React.useMemo(() => {
    const t = busca.trim().toLowerCase();
    return t ? daFonte.filter(l => textoDeBusca(l).toLowerCase().includes(t)) : daFonte;
  }, [daFonte, busca]);

  const seletorFonte = (className: string) => (
    <select value={filterSource} onChange={(e) => setFilterSource(e.target.value)} className={className}>
      <option value="Todos">Todas as fontes</option>
      {fontes.map(src => <option key={src} value={src}>{src}</option>)}
    </select>
  );

  return (
    <div className="space-y-6 pb-20">
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div className="flex items-center gap-3">
          {onBack && (
            <Button variant="secondary" size="icon" onClick={onBack} className="w-9 h-9 rounded-xl shadow-sm text-button active:scale-95 transition-transform">
              ⬅
            </Button>
          )}
          <div>
            <h1 className="text-xl font-black text-slate-900 tracking-tight">🗺️ ÒPURA Market Intelligence</h1>
            <p className="text-xs font-semibold text-slate-500">Atlas Dinâmico e Recomendações de Produto Imobiliário por Inteligência Territorial</p>
          </div>
        </div>

        <div className="flex items-center gap-3">
          {cities.length > 0 && (
            <select
              value={selectedCityId}
              onChange={(e) => carregarCidade(e.target.value)}
              className="px-3 py-1.5 bg-white border border-gray-300 text-slate-700 rounded-xl text-form-input font-bold uppercase tracking-wider shadow-xs focus:outline-none focus:ring-1 focus:ring-slate-500 cursor-pointer enabled:hover:border-gray-400"
            >
              {cities.map(city => <option key={city.id} value={city.id}>📍 {city.name} - {city.state}</option>)}
            </select>
          )}
          <Button
            variant="secondary"
            size="sm"
            onClick={() => setRegrasAbertas(true)}
            disabled={!organizationId || !selectedCityId}
            className="rounded-xl text-button font-black uppercase tracking-wider shadow-xs transition-all flex items-center gap-1.5"
            title={!organizationId
              ? 'As regras da praça são guardadas por organização: selecione uma no topo da tela.'
              : !selectedCityId ? 'Nenhuma praça cadastrada.'
              : 'Configurar regras de padrão construtivo e tipologias da praça ativa'}
          >
            ⚙️ Regras da Praça
          </Button>
          {ehSuperadmin && (
            <Button
              variant="secondary"
              size="sm"
              onClick={() => setPracaAberta(true)}
              className="rounded-xl text-button font-black uppercase tracking-wider shadow-xs transition-all flex items-center gap-1.5"
              title="Cadastrar cidades e bairros. Vale para todas as organizações: só o superadministrador da plataforma vê este botão."
            >
              📍 Cadastrar praça
            </Button>
          )}
        </div>
      </div>

      {!loading && <TabsBar tabs={ABAS} value={aba} onChange={setAba} />}

      {loading ? (
        <div className="flex flex-col items-center justify-center py-20 bg-white border border-slate-200/50 rounded-3xl">
          <div className="w-8 h-8 border-4 border-slate-950 border-t-transparent rounded-full animate-spin mb-3" />
          <span className="text-xs font-bold uppercase tracking-widest text-slate-400">Construindo Atlas Dinâmico...</span>
        </div>
      ) : (
        <>
          {aba === 'table' && (
            <MarketTabelaOcorrencias
              rows={soSemBairro ? daTabela.filter(l => !l.neighborhoodId) : daTabela}
              neighborhoods={neighborhoods}
              search={busca}
              onSearchChange={setBusca}
              filtroFonte={
                <div className="flex items-center gap-3">
                  {seletorFonte('h-9 px-3 bg-white border border-gray-300 rounded-[6px] text-xs font-semibold text-slate-600 focus:outline-none')}
                  <select aria-label="Filtrar por tipo" value={filtroTipo} onChange={(e) => setFiltroTipo(e.target.value)}
                    className="h-9 px-3 bg-white border border-gray-300 rounded-[6px] text-xs font-semibold text-slate-600 focus:outline-none">
                    <option value="Todos">Todos os tipos</option>
                    {/* O escolhido segue na lista mesmo se a fonte trocada não o tiver. */}
                    {[...new Set([...tiposDaFonte, ...(filtroTipo === 'Todos' ? [] : [filtroTipo])])].map(t => <option key={t} value={t}>{t}</option>)}
                  </select>
                  <select aria-label="Filtrar por padrão construtivo" value={filtroPadrao} onChange={(e) => setFiltroPadrao(e.target.value)}
                    className="h-9 px-3 bg-white border border-gray-300 rounded-[6px] text-xs font-semibold text-slate-600 focus:outline-none">
                    <option value="Todos">Todos os padrões</option>
                    {PADROES_CONSTRUTIVOS.map(p => <option key={p} value={p}>{p}</option>)}
                    <option value={SEM_PADRAO}>Sem padrão</option>
                  </select>
                  <label className="flex items-center gap-1.5 text-xs font-medium text-slate-600 whitespace-nowrap cursor-pointer">
                    <input type="checkbox" checked={soSemBairro} onChange={(e) => setSoSemBairro(e.target.checked)} className="rounded border-gray-300" />
                    Só sem bairro ({daTabela.filter(l => !l.neighborhoodId).length})
                  </label>
                </div>
              }
              onVerNoMapa={(l) => focarAnuncio(l, true)}
              onDetalhes={setDetalhe}
            />
          )}

          {aba === 'panel' && (
            <MarketPainelMercado
              listings={daFonte}
              neighborhoods={neighborhoods}
              cityId={selectedCityId}
              nomeDaPraca={cidadeAtual?.name ?? ''}
              fonte={filterSource === 'Todos' ? null : filterSource}
              uf={cidadeAtual?.state ?? null}
              cityConfig={cityConfig}
              filtroFonte={seletorFonte('h-9 px-3 bg-white border border-gray-300 enabled:hover:border-gray-400 rounded-[6px] text-xs font-semibold text-slate-600 focus:outline-none')}
              onDetalhes={setDetalhe}
              onRemoverRepetidos={removerRepetidos}
              motivoSemRemover={organizationId ? undefined : SEM_ORG}
              onVerNaTabela={(f) => {
                setFiltroTipo(f.tipo);
                setFiltroPadrao(f.padrao);
                setSoSemBairro(f.soSemBairro);
                setAba('table');
              }}
            />
          )}

          {aba === 'feed' && (
            <MarketFeedPanel
              organizationId={organizationId}
              cityId={selectedCityId}
              cidade={cidadeAtual}
              listings={listings}
              onAtualizado={() => loadListings(selectedCityId)}
              captura={captura}
              onCapturaUsada={() => setCaptura(null)}
            />
          )}

          {aba === 'studies' && (
            <MarketEstudosPanel
              v={v}
              motivoSemOrg={organizationId ? undefined : SEM_ORG}
              onDesenharLote={desenharLote}
              onSalvar={() => v.salvar(selectedNeighborhood ? `Bairro ${selectedNeighborhood.name}, ${nomeDaCidade}` : (nomeDaCidade || null))}
              onExportarPdf={exportarPdf}
              onCriarViabilidade={setActiveView ? criarViabilidade : undefined}
              onAbrirEstudo={abrirEstudo}
            />
          )}

          {/* O mapa nunca desmonta: nas outras abas só fica escondido (Fase 6.2). */}
          <div className={aba === 'map' ? 'grid grid-cols-1 lg:grid-cols-3 gap-8' : 'hidden'}>
            <div className="lg:col-span-2 space-y-6">
              <MarketMapaPanel
                containerRef={mapContainerRef}
                camada={camada}
                onCamada={setCamada}
                desenhando={v.isDrawingPolygon}
                vertices={v.drawingPoints.length}
                ocupado={v.analyzing}
                onConcluirDesenho={concluirDesenho}
                onCancelarDesenho={v.cancelarDesenho}
                temTerreno={!!v.terrainPin}
                avisoDeClique={posicionando ? {
                  texto: `Clique no mapa onde fica o imóvel: ${posicionando.propertyType} — ${posicionando.address || 'sem endereço'}`,
                  onCancelar: () => setPosicionando(null),
                } : null}
                onIrParaEstudo={() => setAba('studies')}
                seletorDeTipos={
                  <FilterPopover<TipoDeImovel>
                    multiple
                    label="Tipos"
                    options={TIPOS_DE_IMOVEL.map(t => ({ value: t, label: t }))}
                    value={tiposDoMercado}
                    onChange={(t) => setTiposGuardados(normalizarTipos(t))}
                    resumo={resumoDosTipos}
                    padrao={TIPOS_PADRAO}
                  />
                }
              />
              {selectedNeighborhood && (
                <MarketBairroDna
                  tipos={tiposDoMercado}
                  bairro={selectedNeighborhood}
                  stats={statsPorBairro[selectedNeighborhood.id]}
                  indicadores={ind.indicadores[selectedNeighborhood.id] ?? null}
                >
                  <MarketHipotesesIndicadores ind={ind} />
                </MarketBairroDna>
              )}
            </div>
            <MarketOfertasPanel
              total={listings.length}
              filtrados={filtrados}
              busca={busca}
              onBusca={setBusca}
              filtroFonte={seletorFonte('w-full h-9 px-3 bg-slate-50 border border-slate-200 rounded-[6px] text-xs font-semibold text-slate-600 focus:outline-none focus:ring-1 focus:ring-slate-500')}
              motivoImportarDesligado={!organizationId ? SEM_ORG : !selectedCityId ? 'Nenhuma praça cadastrada.' : undefined}
              onImportar={() => setImportAberto(true)}
              onAbrirTabela={() => setAba('table')}
              onFocar={(l) => focarAnuncio(l, false)}
              onDetalhes={setDetalhe}
              onExcluir={excluirAnuncio}
            />
          </div>
        </>
      )}

      {importAberto && (
        <ImportListingsModal
          isOpen={importAberto}
          onClose={() => setImportAberto(false)}
          onSuccess={async () => {
            if (selectedCityId) await carregarCidade(selectedCityId);
            v.setAnalysisResult(null);
            setCamada('concorrencia'); // mostra os pinos importados
          }}
          cityId={selectedCityId}
          organizationId={organizationId}
        />
      )}

      <MarketPracaSheet
        open={pracaAberta}
        onClose={() => setPracaAberta(false)}
        cidades={cities}
        cidadeInicialId={selectedCityId || null}
        onSalvo={async (cidadeId) => {
          setCities(await opuraMarketService.listCities());
          await carregarCidade(cidadeId);
        }}
      />

      {regrasAbertas && (
        <CityRulesModal
          isOpen={regrasAbertas}
          onClose={() => setRegrasAbertas(false)}
          onSave={async (config) => {
            try {
              setCityConfig(await opuraMarketService.saveCityConfig(config));
              showToast('Regras da praça salvas.');
            } catch (err: any) {
              console.error(err);
              showToast('Erro ao salvar as regras da praça: ' + err.message, 'error');
            }
          }}
          organizationId={organizationId}
          cityId={selectedCityId}
          cityName={cidadeAtual?.name ?? ''}
          initialConfig={cityConfig}
          anuncios={listings}
        />
      )}

      <MarketAnuncioDetalhe
        anuncio={detalhe}
        cities={cities}
        neighborhoods={neighborhoods}
        onClose={() => setDetalhe(null)}
        onAjustarPosicao={ajustarPosicao}
        onGravarBairro={gravarBairro}
        motivoSemAjuste={detalhe ? motivoSemAjuste(detalhe) : undefined}
      />
    </div>
  );
};

export default OpuraMarketModule;

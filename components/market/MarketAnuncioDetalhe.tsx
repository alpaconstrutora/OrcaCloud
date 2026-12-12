import React from 'react';
import { Modal, ModalHeader, ModalBody, ModalFooter } from '../ui/modal';
import type { OpuraMarketCity, OpuraMarketListing, OpuraMarketNeighborhood } from '../../types';
import { nomeDoBairro, dataDePublicacao, diasNoAr } from './MarketTabelaOcorrencias';

/** Detalhe de um anúncio de concorrência. Fase 6: passou para o Modal padrão. */
interface Props {
  anuncio: OpuraMarketListing | null;
  cities: OpuraMarketCity[];
  neighborhoods: OpuraMarketNeighborhood[];
  onClose: () => void;
  /** Abre o mapa para o usuário clicar onde fica o imóvel (precisão 'manual'). */
  onAjustarPosicao?: (a: OpuraMarketListing) => void;
  /** Grava o bairro escolhido à mão (regra em utils/opuraMarketBairroDoAnuncio). */
  onGravarBairro?: (a: OpuraMarketListing, bairro: OpuraMarketNeighborhood) => Promise<void>;
  /** Por que não pode ajustar posição nem bairro (anúncio global, de outra organização, "Todas"…). */
  motivoSemAjuste?: string;
}

const POSICAO: Record<string, string> = {
  fonte: 'Informada pela origem do anúncio',
  manual: 'Marcada por um usuário no mapa',
  endereco: 'Localizada pelo endereço',
  rua: 'Aproximada: só a rua foi encontrada',
  bairro: 'Aproximada: só o bairro era conhecido',
  nao_encontrado: 'Endereço não encontrado: fora do mapa e da análise de raio',
};

function Ficha({ rotulo, valor }: { rotulo: string; valor: React.ReactNode }) {
  return (
    <div className="p-3 bg-white border border-slate-100 rounded-xl flex flex-col justify-between">
      <span className="text-[9px] font-black text-slate-400 uppercase tracking-wider">{rotulo}</span>
      <span className="text-xs font-extrabold text-slate-800 mt-1">{valor}</span>
    </div>
  );
}

export default function MarketAnuncioDetalhe({ anuncio: a, cities, neighborhoods, onClose, onAjustarPosicao, onGravarBairro, motivoSemAjuste }: Props) {
  const [bairroId, setBairroId] = React.useState('');
  const [gravando, setGravando] = React.useState(false);
  React.useEffect(() => { setBairroId(a?.neighborhoodId ?? ''); }, [a?.id, a?.neighborhoodId]);
  if (!a) return null;
  const bairrosDaCidade = neighborhoods
    .filter(n => n.cityId === a.cityId)
    .sort((x, y) => x.name.localeCompare(y.name, 'pt-BR'));
  const escolhido = bairrosDaCidade.find(n => n.id === bairroId) ?? null;
  const motivoSemGravarBairro = motivoSemAjuste
    ?? (gravando ? 'Gravando…'
      : !escolhido ? 'Escolha o bairro na lista.'
      : escolhido.id === a.neighborhoodId ? 'Este já é o bairro do anúncio.'
      : undefined);
  const gravarBairro = async () => {
    if (!onGravarBairro || !escolhido || motivoSemGravarBairro) return;
    setGravando(true);
    try {
      await onGravarBairro(a, escolhido);
    } finally {
      setGravando(false);
    }
  };
  const cidade = cities.find(c => c.id === a.cityId);
  const publicacao = dataDePublicacao(a);
  const dias = diasNoAr(a);
  const posicao = a.geoPrecision ? POSICAO[a.geoPrecision] ?? 'Origem da posição não registrada'
    : a.latitude != null ? 'Origem da posição não registrada'
    : 'Ainda não localizado';

  return (
    <Modal open onClose={onClose} size="lg">
      <ModalHeader
        title={`${a.propertyType} em ${cidade?.name ?? 'cidade não informada'}`}
        description="Detalhes do anúncio"
        onClose={onClose}
      />
      <ModalBody className="space-y-5 max-h-[70vh] overflow-y-auto">
        <div className="p-4 bg-slate-50 border border-slate-100 rounded-2xl flex items-center justify-between">
          <div>
            <span className="block text-[9px] font-black text-slate-400 uppercase tracking-widest">Preço de Venda</span>
            <span className="block font-black text-slate-900 text-lg">R$ {a.price.toLocaleString('pt-BR')}</span>
          </div>
          <div className="text-right">
            <span className="block text-[9px] font-black text-slate-400 uppercase tracking-widest">Fonte do Anúncio</span>
            <span className="block font-semibold text-indigo-700 text-sm mt-0.5">{a.source}</span>
          </div>
        </div>

        <div className="space-y-3">
          <span className="block text-[9px] font-black text-slate-400 uppercase tracking-widest">Localização</span>
          <div className="bg-slate-50/50 p-4 rounded-2xl border border-slate-100 space-y-3">
            <div className="grid grid-cols-2 gap-3 text-xs">
              <div>
                <span className="block text-[9px] text-slate-400 font-bold uppercase">Cidade</span>
                <span className="block font-extrabold text-slate-700 mt-0.5">{cidade ? `${cidade.name} - ${cidade.state}` : 'Não informada'}</span>
              </div>
              <div>
                <span className="block text-[9px] text-slate-400 font-bold uppercase">Bairro</span>
                <span className="block font-extrabold text-slate-700 mt-0.5">{nomeDoBairro(a, neighborhoods)}</span>
              </div>
            </div>
            {onGravarBairro && !motivoSemAjuste && (
              <div className="border-t border-slate-100/70 pt-2 space-y-1.5">
                <label htmlFor="bairro-do-anuncio" className="block text-xs font-semibold text-slate-500">
                  {a.neighborhoodId ? 'Trocar o bairro' : 'Escolher o bairro'}
                </label>
                <div className="flex items-center gap-2">
                  <select
                    id="bairro-do-anuncio"
                    value={bairroId}
                    onChange={(e) => setBairroId(e.target.value)}
                    className="flex-1 min-w-0 px-3 h-9 bg-white border border-gray-300 rounded-[6px] text-sm text-gray-800 outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
                  >
                    <option value="">Selecione…</option>
                    {bairrosDaCidade.map(n => (
                      <option key={n.id} value={n.id}>{n.name}{n.centroidLat == null ? ' (sem ponto)' : ''}</option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={gravarBairro}
                    disabled={!!motivoSemGravarBairro}
                    title={motivoSemGravarBairro ?? 'Grava o bairro. Sem posição exata, o anúncio vai para o ponto do bairro.'}
                    className="h-9 px-3.5 bg-blue-600 text-white rounded-[6px] hover:bg-blue-700 font-medium text-[13px] shrink-0 disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    {gravando ? 'Gravando…' : 'Gravar bairro'}
                  </button>
                </div>
                <p className="text-xs text-slate-500">
                  Use o link original para conferir onde fica. Sem posição exata, o anúncio passa para o ponto do bairro; posição marcada à mão ou vinda da fonte não muda.
                </p>
              </div>
            )}
            {a.address && (
              <div className="border-t border-slate-100/70 pt-2">
                <span className="block text-[9px] text-slate-400 font-bold uppercase">Endereço</span>
                <span className="block text-xs font-semibold text-slate-600 mt-0.5 leading-normal">📍 {a.address}</span>
              </div>
            )}
            <div className="border-t border-slate-100/70 pt-2">
              <span className="block text-[9px] text-slate-400 font-bold uppercase">Posição no mapa</span>
              <span className="block text-xs font-semibold text-slate-600 mt-0.5 leading-normal">{posicao}</span>
            </div>
          </div>
        </div>

        <div className="space-y-2">
          <span className="block text-[9px] font-black text-slate-400 uppercase tracking-widest">Ficha Técnica</span>
          <div className="grid grid-cols-2 gap-3">
            {a.areaPrivate && <Ficha rotulo="Área Privativa" valor={`📐 ${a.areaPrivate} m²`} />}
            {a.constructionStandard && <Ficha rotulo="Padrão Construtivo" valor={`✨ ${a.constructionStandard}`} />}
            <Ficha rotulo="Dormitórios" valor={`🛏️ ${a.bedrooms || 0} Dormitório(s)`} />
            <Ficha rotulo="Banheiros" valor={`🚿 ${a.bathrooms || 0} Banheiro(s)`} />
            {a.suites != null && <Ficha rotulo="Suítes" valor={`🔑 ${a.suites} Suíte(s)`} />}
            {a.parkingSpaces != null && <Ficha rotulo="Vagas de Garagem" valor={`🚗 ${a.parkingSpaces} Vaga(s)`} />}
            {a.sourceCode && <Ficha rotulo="Código na imobiliária" valor={a.sourceCode} />}
            <Ficha
              rotulo={publicacao.captura ? 'No Market desde' : 'Publicado na fonte'}
              valor={publicacao.data
                ? `${new Date(publicacao.data).toLocaleDateString('pt-BR')}${dias != null ? ` · ${a.listingStatus === 'active' ? 'há' : 'ficou'} ${dias} ${dias === 1 ? 'dia' : 'dias'} no ar` : ''}`
                : 'Sem data'}
            />
          </div>
          {publicacao.captura && (
            <p className="text-xs text-slate-500">A fonte não publica a data do anúncio: a contagem vale da 1ª captura pelo Market.</p>
          )}
        </div>

        {!!a.amenities?.length && (
          <div className="space-y-1">
            <span className="block text-[9px] font-black text-slate-400 uppercase tracking-widest">Comodidades</span>
            <div className="flex flex-wrap gap-1.5">
              {a.amenities.map(c => (
                <span key={c} className="text-xs font-medium text-slate-700 bg-slate-100 border border-slate-200 px-2 py-0.5 rounded-[6px]">{c}</span>
              ))}
            </div>
          </div>
        )}

        {a.description && (
          <div className="space-y-1">
            <span className="block text-[9px] font-black text-slate-400 uppercase tracking-widest">Descrição do Anúncio</span>
            <div className="p-3 bg-slate-50/50 border border-slate-100 rounded-xl max-h-[120px] overflow-y-auto">
              <p className="text-[11px] text-slate-600 font-semibold leading-relaxed whitespace-pre-line italic">"{a.description}"</p>
            </div>
          </div>
        )}

        <div className="grid grid-cols-2 gap-4 text-[10px] text-slate-400 font-bold bg-slate-50 p-3 rounded-xl border border-slate-100/60">
          <div>
            <span className="block text-[8px] uppercase tracking-wider">Capturado em</span>
            <span className="text-slate-600 font-extrabold">{a.capturedAt ? new Date(a.capturedAt).toLocaleString('pt-BR') : 'Sem data'}</span>
          </div>
          <div>
            <span className="block text-[8px] uppercase tracking-wider">Última Atualização</span>
            <span className="text-slate-600 font-extrabold">{a.lastSeenAt ? new Date(a.lastSeenAt).toLocaleString('pt-BR') : 'Sem data'}</span>
          </div>
        </div>
      </ModalBody>
      <ModalFooter>
        {onAjustarPosicao && (
          <button
            onClick={() => onAjustarPosicao(a)}
            disabled={!!motivoSemAjuste}
            title={motivoSemAjuste ?? 'Abre o mapa: clique onde fica o imóvel.'}
            className="h-9 px-4 border border-slate-200 hover:bg-slate-100 text-slate-700 rounded-[6px] text-[13px] font-medium transition-all mr-auto disabled:text-slate-400 disabled:cursor-not-allowed disabled:hover:bg-transparent"
          >
            📍 Ajustar posição no mapa
          </button>
        )}
        <button
          onClick={onClose}
          className="h-9 px-4 border border-slate-200 hover:bg-slate-100 text-slate-700 rounded-[6px] text-[13px] font-medium transition-all"
        >
          Fechar
        </button>
        {/* O link vem do feed de terceiros: só http(s), nunca javascript: ou data:. */}
        {a.sourceUrl && /^https?:\/\//i.test(a.sourceUrl) && (
          <a
            href={a.sourceUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="h-9 px-4 bg-indigo-600 hover:bg-indigo-500 text-white rounded-[6px] text-[13px] font-medium transition-all inline-flex items-center gap-1.5"
          >
            🔗 Acessar link original
          </a>
        )}
      </ModalFooter>
    </Modal>
  );
}

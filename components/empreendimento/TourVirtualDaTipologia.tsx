// components/empreendimento/TourVirtualDaTipologia.tsx
//
// TOUR VIRTUAL — APROVAÇÃO ANTES DE PUBLICAR (T7 de docs/planos/2026-11-28-tour-virtual.md, 28/11/2026).
//
// O tour que a Planta gera chega OCULTO: nada vai aos portais (ficha da unidade, vitrine da oportunidade) sem alguém
// escolher aqui o que entra. Por item: o passeio (vídeo) e cada ambiente — a maquete cinza vai e volta junto com o
// ambiente dela. O tour que está no ar fica até um novo ser publicado; publicar o novo tira o antigo. Gerar e regerar
// continua só na Planta (guia §18.1): aqui se aprova, não se gera.
//
// O vídeo próprio (MP4 da incorporadora) entra no lugar do passeio gerado: com ele, a ficha não mostra o gerado.
import React from 'react';
import { Check, Clapperboard, Loader2, Play, Upload } from 'lucide-react';
import Button from '../ui/Button';
import ActionIconButton from '../ui/ActionIconButton';
import TableSwitch from '../ui/TableSwitch';
import StandardTable, { type StandardTableColumn } from '../ui/StandardTable';
import VisualizadorDeImagens, { baixarArquivo, type ImagemDoVisualizador } from '../ui/VisualizadorDeImagens';
import { useConfirm } from '../ui/confirm';
import { useToast } from '../../hooks/useToast';
import { empreendimentoTipologiaDecoradoService } from '../../services/empreendimentoTipologiaDecoradoService';
import { tourDoCadastro, type GeracaoDoTour, type ImagemDoDecorado } from '../../utils/espelhoDecoradoDaTipologia';

interface Props {
  empreendimentoId: string;
  organizationId: string;
  tipologia: { chave: string; rotulo: string };
  imagens: readonly ImagemDoDecorado[];
  /** A lista inteira do decorado relida depois de publicar (o banco apaga a geração substituída). */
  aoMudar: (imagens: ImagemDoDecorado[]) => void;
  somenteLeitura?: string;
}

const rotuloCls = 'text-xs font-semibold text-slate-500';
const dataHora = (iso: string | null) => (iso ? new Date(iso).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }) : 'data desconhecida');

/** Os itens que se aprovam numa geração: o passeio e os ambientes (a maquete segue o ambiente). */
const itensDe = (g: GeracaoDoTour) => [...(g.passeio ? [g.passeio] : []), ...g.ambientes.map((a) => a.ambiente)];
const noArDe = (g: GeracaoDoTour) => new Set(itensDe(g).filter((i) => i.publicado !== false && i.id).map((i) => i.id!));
/** A proposta inicial: o que está no ar; numa geração nova (nada no ar), tudo — conferir e clicar em Publicar. */
/** Uma linha da tabela: o item que se aprova (passeio ou ambiente) e a maquete que vai junto. */
interface LinhaDoTour { item: ImagemDoDecorado; titulo: string; maquete: ImagemDoDecorado | null }
const linhasDe = (g: GeracaoDoTour): LinhaDoTour[] => [
  ...(g.passeio ? [{ item: g.passeio, titulo: 'Passeio (vídeo)', maquete: null }] : []),
  ...g.ambientes.map(({ ambiente, maquete }) => ({ item: ambiente, titulo: ambiente.legenda ?? 'Ambiente', maquete })),
];
/** O que o visualizador passa, na ordem da tabela: o passeio, e cada ambiente seguido da maquete dele. */
const paraVer = (linhas: readonly LinhaDoTour[]): ImagemDoVisualizador[] => linhas.flatMap((l) => [
  { url: l.item.imagem_url, legenda: l.titulo, tipo: l.item.papel === 'PASSEIO' ? 'VIDEO' as const : 'IMAGEM' as const },
  ...(l.maquete ? [{ url: l.maquete.imagem_url, legenda: `${l.titulo} · maquete` }] : []),
]);
const COLUNAS: StandardTableColumn[] = [
  { key: 'item', label: 'Item', sortable: true, width: 380 },
  { key: 'tipo', label: 'Tipo', sortable: true, width: 160 },
  { key: 'situacao', label: 'Situação', sortable: true, width: 130 },
];
const propostaDe = (g: GeracaoDoTour) => (g.noAr ? noArDe(g) : new Set(itensDe(g).filter((i) => i.id).map((i) => i.id!)));

const GeracaoParaAprovar: React.FC<{
  geracao: GeracaoDoTour;
  outraNoAr: boolean;
  temVideoProprio: boolean;
  somenteLeitura?: string;
  publicando: boolean;
  aoPublicar: (g: GeracaoDoTour, ids: string[]) => void;
  aoAmpliar: (g: GeracaoDoTour, linha: LinhaDoTour) => void;
  aoExcluir: (linha: LinhaDoTour) => void;
}> = ({ geracao, outraNoAr, temVideoProprio, somenteLeitura, publicando, aoPublicar, aoAmpliar, aoExcluir }) => {
  const [escolhidos, setEscolhidos] = React.useState<Set<string>>(() => propostaDe(geracao));
  // Relida do banco (publicou, outra aba mudou): a escolha volta a ser o que está gravado.
  const assinatura = itensDe(geracao).map((i) => `${i.id}:${i.publicado}`).join('|');
  React.useEffect(() => { setEscolhidos(propostaDe(geracao)); }, [assinatura]); // eslint-disable-line react-hooks/exhaustive-deps

  const gravados = noArDe(geracao);
  const mudou = escolhidos.size !== gravados.size || [...escolhidos].some((id) => !gravados.has(id));
  const alternar = (id: string) => setEscolhidos((atual) => {
    const novo = new Set(atual);
    if (novo.has(id)) novo.delete(id);
    else novo.add(id);
    return novo;
  });
  const motivo = somenteLeitura ?? (!mudou ? 'Nada mudou: ligue ou desligue os itens que vão aos portais.' : undefined);
  const situacao = geracao.noAr
    ? { texto: 'No ar nos portais', cor: 'text-emerald-700' }
    : { texto: outraNoAr ? 'Aguardando aprovação — o tour anterior continua no ar' : 'Aguardando aprovação — ainda não aparece nos portais', cor: 'text-amber-700' };

  const linhas = linhasDe(geracao);
  const renderCell = (key: string, l: LinhaDoTour) => {
    if (key === 'item') return (
      <div className="flex items-center gap-3 min-w-0" data-testid="tour-item">
        {l.item.papel === 'PASSEIO'
          ? <span className="relative w-24 h-16 shrink-0 rounded-[6px] border border-gray-100 bg-gray-900 overflow-hidden">
              <video src={l.item.imagem_url} muted preload="metadata" className="w-full h-full object-cover" aria-label={`Vídeo: ${l.titulo}`} />
              <Play className="absolute inset-0 m-auto w-5 h-5 text-white" aria-hidden />
            </span>
          : <img src={l.item.imagem_url} alt={`Ambiente: ${l.titulo}`} className="w-24 h-16 object-cover rounded-[6px] border border-gray-100 shrink-0" />}
        {l.maquete && <img src={l.maquete.imagem_url} alt={`Maquete: ${l.titulo}`} className="w-16 h-11 object-cover rounded-[6px] border border-gray-100 shrink-0" />}
        <div className="min-w-0">
          <p className="text-sm text-gray-900 truncate" title={l.titulo}>{l.titulo}</p>
          {l.item.papel === 'PASSEIO' && temVideoProprio && <p className="text-xs text-gray-600">Com vídeo próprio, a ficha mostra o próprio no lugar deste.</p>}
          {l.maquete && <p className="text-xs text-gray-600">A maquete vai junto com o ambiente.</p>}
        </div>
      </div>
    );
    if (key === 'tipo') return <span className="text-sm text-gray-700">{l.item.papel === 'PASSEIO' ? 'Vídeo' : 'Ambiente + maquete'}</span>;
    const id = l.item.id;
    return (
      <TableSwitch
        checked={!!id && escolhidos.has(id)}
        onChange={() => id && alternar(id)}
        onLabel="No ar"
        offLabel="Oculto"
        ariaLabel={`Publicar ${l.titulo}`}
        disabled={!!somenteLeitura || publicando}
        destaque={!!id && escolhidos.has(id) !== gravados.has(id)}
      />
    );
  };

  return (
    <div className="space-y-2 rounded-[6px] border border-gray-200 p-3" data-testid="tour-geracao">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-gray-900">Gerado em {dataHora(geracao.geradoEm)}</p>
        <p className={`text-xs font-medium ${situacao.cor}`} data-testid="tour-situacao">{situacao.texto}</p>
      </div>
      <StandardTable<LinhaDoTour>
        storageKey="empreendimento:tourVirtual:itens"
        searchScope={geracao.pedidoId}
        columns={COLUNAS}
        rows={linhas}
        rowKey={(l) => l.item.id ?? l.item.imagem_url}
        renderCell={renderCell}
        sortValue={(key, l) => (key === 'item' ? l.titulo : key === 'tipo' ? l.item.papel : !!l.item.id && escolhidos.has(l.item.id))}
        searchText={(l) => l.titulo}
        searchPlaceholder="Buscar ambiente..."
        onRowClick={(l) => aoAmpliar(geracao, l)}
        rowLabel={(l) => `${l.titulo}: ampliar`}
        bare
        actions={{
          width: 100,
          render: (l) => (
            <div className="flex items-center justify-end gap-1.5" onClick={(e) => e.stopPropagation()}>
              <ActionIconButton kind="download" title={`Baixar ${l.titulo}`} aria-label={`Baixar ${l.titulo}`} onClick={() => baixarArquivo(l.item.imagem_url, l.titulo)} />
              {!somenteLeitura && <ActionIconButton kind="delete" title={`Excluir ${l.titulo}`} aria-label={`Excluir ${l.titulo}`} disabled={publicando} onClick={() => aoExcluir(l)} />}
            </div>
          ),
        }}
        empty={{ title: 'Nenhum item nesta geração.' }}
      />
      {!somenteLeitura && (
        <div className="flex flex-wrap items-center justify-end gap-3">
          {mudou && <p className="text-xs font-medium text-amber-700" data-testid="tour-por-publicar">A escolha ainda não foi gravada. Clique em Publicar.</p>}
          <span title={motivo}>
            <Button type="button" disabled={!!motivo || publicando} onClick={() => aoPublicar(geracao, [...escolhidos])}>
              {publicando ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-[15px] h-[15px]" />}
              Publicar
            </Button>
          </span>
        </div>
      )}
    </div>
  );
};

export const TourVirtualDaTipologia: React.FC<Props> = ({ empreendimentoId, organizationId, tipologia, imagens, aoMudar, somenteLeitura }) => {
  const { showToast } = useToast();
  const confirm = useConfirm();
  const [publicando, setPublicando] = React.useState(false);
  const [enviandoVideo, setEnviandoVideo] = React.useState(false);
  const arquivoRef = React.useRef<HTMLInputElement>(null);
  const [vendo, setVendo] = React.useState<{ itens: ImagemDoVisualizador[]; inicial: number } | null>(null);
  const { geracoes, videoProprio } = tourDoCadastro(imagens, tipologia.chave);

  const ampliar = (g: GeracaoDoTour, linha: LinhaDoTour) => {
    const itens = paraVer(linhasDe(g));
    setVendo({ itens, inicial: Math.max(0, itens.findIndex((i) => i.url === linha.item.imagem_url)) });
  };

  const excluir = async (linha: LinhaDoTour) => {
    const noAr = linha.item.publicado !== false;
    const ok = await confirm({
      title: `Excluir ${linha.titulo} do tour da tipologia ${tipologia.rotulo}?`,
      message: [
        noAr ? 'Está no ar: sai da ficha das unidades e da vitrine agora.' : null,
        linha.maquete ? 'A maquete deste ambiente é excluída junto.' : null,
        'O arquivo é apagado e não tem como desfazer — para ter de novo, gere o tour outra vez na Planta.',
      ].filter(Boolean).join(' '),
      confirmLabel: 'Excluir',
      variant: 'danger',
    });
    if (!ok) return;
    const saem = [linha.item, ...(linha.maquete ? [linha.maquete] : [])];
    try {
      await empreendimentoTipologiaDecoradoService.removerVarios(saem, linha.titulo);
      const ids = new Set(saem.map((i) => i.id));
      aoMudar(imagens.filter((i) => !ids.has(i.id)));
      showToast(`${linha.titulo} excluído do tour.`);
    } catch (e) {
      showToast(e instanceof Error ? e.message : 'Não foi possível excluir.', 'error');
      aoMudar(await empreendimentoTipologiaDecoradoService.listar(empreendimentoId).catch(() => [...imagens]));
    }
  };

  const publicar = async (g: GeracaoDoTour, ids: string[]) => {
    const outraNoAr = geracoes.some((o) => o.pedidoId !== g.pedidoId && o.noAr);
    if (ids.length > 0 && outraNoAr) {
      const ok = await confirm({
        title: `Publicar o tour novo da tipologia ${tipologia.rotulo}?`,
        message: 'O tour que está no ar sai dos portais e é apagado; o novo entra no lugar.',
        confirmLabel: 'Publicar tour novo',
        variant: 'danger',
      });
      if (!ok) return;
    }
    if (ids.length === 0 && g.noAr) {
      const ok = await confirm({
        title: `Tirar o tour da tipologia ${tipologia.rotulo} dos portais?`,
        message: 'A ficha das unidades e a vitrine deixam de mostrar este tour. Ele fica aqui, oculto, e pode voltar ao ar.',
        confirmLabel: 'Ocultar tour',
        variant: 'danger',
      });
      if (!ok) return;
    }
    setPublicando(true);
    try {
      const n = await empreendimentoTipologiaDecoradoService.publicarTour(g.pedidoId, ids);
      aoMudar(await empreendimentoTipologiaDecoradoService.listar(empreendimentoId));
      showToast(n > 0 ? `Tour da tipologia ${tipologia.rotulo} publicado.` : `Tour da tipologia ${tipologia.rotulo} oculto.`);
    } catch (e) {
      showToast(e instanceof Error ? e.message : 'Não foi possível publicar o tour.', 'error');
    } finally {
      setPublicando(false);
    }
  };

  const enviarVideo = async (f: File | undefined) => {
    if (!f) return;
    setEnviandoVideo(true);
    try {
      const salvo = await empreendimentoTipologiaDecoradoService.salvarVideoProprio({ organizationId, empreendimentoId, tipologia: tipologia.rotulo, arquivo: f, anterior: videoProprio });
      aoMudar([...imagens.filter((i) => i.id !== videoProprio?.id), salvo]);
      showToast(`Vídeo próprio da tipologia ${tipologia.rotulo} gravado.`);
    } catch (e) {
      showToast(e instanceof Error ? e.message : 'Não foi possível gravar o vídeo.', 'error');
    } finally {
      setEnviandoVideo(false);
      if (arquivoRef.current) arquivoRef.current.value = '';
    }
  };

  const removerVideo = async () => {
    if (!videoProprio) return;
    const ok = await confirm({
      title: `Remover o vídeo próprio da tipologia ${tipologia.rotulo}?`,
      message: 'A ficha das unidades deixa de mostrar este vídeo; o passeio gerado, se estiver publicado, volta a aparecer.',
      confirmLabel: 'Remover vídeo',
      variant: 'danger',
    });
    if (!ok) return;
    try {
      await empreendimentoTipologiaDecoradoService.remover(videoProprio);
      aoMudar(imagens.filter((i) => i.id !== videoProprio.id));
      showToast('Vídeo próprio removido.');
    } catch (e) {
      showToast(e instanceof Error ? e.message : 'Não foi possível remover o vídeo.', 'error');
    }
  };

  return (
    <div className="space-y-3" data-testid="tour-da-tipologia">
      <p className={rotuloCls}>Tour virtual · {tipologia.rotulo}</p>
      <p className="text-xs text-gray-500">
        O tour gerado pela Planta chega oculto: escolha o que vai à ficha da unidade e à vitrine e clique em Publicar. O tour no ar continua até um novo ser publicado. Para gerar de novo: Planta › estudo › Analisar › Unidades › botão "Enviar o corte 3D" na linha da unidade › Gerar de novo.
      </p>
      {geracoes.length === 0 && <p className="text-sm text-gray-500">Nenhum tour gerado para esta tipologia.</p>}
      {geracoes.map((g) => (
        <GeracaoParaAprovar
          key={g.pedidoId}
          geracao={g}
          outraNoAr={geracoes.some((o) => o.pedidoId !== g.pedidoId && o.noAr)}
          temVideoProprio={!!videoProprio}
          somenteLeitura={somenteLeitura}
          publicando={publicando}
          aoPublicar={publicar}
          aoAmpliar={ampliar}
          aoExcluir={(l) => void excluir(l)}
        />
      ))}

      <div className="flex flex-wrap items-center gap-3 rounded-[6px] border border-gray-100 bg-gray-50/40 p-3" data-testid="tour-video-proprio">
        {videoProprio
          ? <video src={videoProprio.imagem_url} controls muted preload="metadata" className="w-48 h-28 object-cover rounded-[6px] border border-gray-100 bg-gray-900" aria-label="Vídeo próprio do passeio" />
          : <Clapperboard className="w-5 h-5 text-gray-500" aria-hidden />}
        <div className="min-w-0 flex-1">
          <p className="text-sm text-gray-900">{videoProprio ? 'Vídeo próprio no ar' : 'Vídeo próprio do passeio'}</p>
          <p className="text-xs text-gray-600">MP4, até 5 MB. No ar assim que enviado, no lugar do passeio gerado.</p>
        </div>
        {videoProprio && (
          <div className="flex items-center gap-1.5">
            <ActionIconButton kind="view" title="Ampliar o vídeo próprio" onClick={() => setVendo({ itens: [{ url: videoProprio.imagem_url, legenda: 'Vídeo próprio', tipo: 'VIDEO' }], inicial: 0 })} />
            <ActionIconButton kind="download" title="Baixar o vídeo próprio" aria-label="Baixar o vídeo próprio" onClick={() => baixarArquivo(videoProprio.imagem_url, `Vídeo próprio ${tipologia.rotulo}`)} />
          </div>
        )}
        {!somenteLeitura && (
          <div className="flex items-center gap-1.5">
            <input ref={arquivoRef} type="file" accept="video/mp4" className="sr-only" aria-label="Arquivo do vídeo próprio" data-testid="tour-video-arquivo" onChange={(e) => enviarVideo(e.target.files?.[0])} />
            <Button type="button" variant="secondary" disabled={enviandoVideo} onClick={() => arquivoRef.current?.click()}>
              {enviandoVideo ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Upload className="w-[15px] h-[15px]" />}
              {videoProprio ? 'Trocar vídeo' : 'Enviar vídeo próprio'}
            </Button>
            {videoProprio && <ActionIconButton kind="delete" title="Remover o vídeo próprio" onClick={removerVideo} />}
          </div>
        )}
      </div>
      {vendo && <VisualizadorDeImagens imagens={vendo.itens} inicial={vendo.inicial} onFechar={() => setVendo(null)} baixar />}
    </div>
  );
};

export default TourVirtualDaTipologia;

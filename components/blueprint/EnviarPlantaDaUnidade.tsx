/**
 * ENVIAR A PLANTA DA UNIDADE AO ESPELHO (P1 de docs/planos/2026-12-11-planta-inteligente-no-espelho.md, 12/12/2026).
 *
 * A Planta desenha SÓ a unidade (`plantaParaOEspelho`) nos três estilos — humanizada, técnica e com medidas — no mesmo
 * enquadramento, e marca um pino por cômodo. O que se vê é o que vai: os mesmos PNGs da prévia são gravados como a
 * planta da tipologia no Empreendimento (origem PLANTA). Nos portais, quem vê escolhe o estilo e toca nos cômodos.
 *
 * P1b (12/12/2026): a HUMANIZADA pode ser uma imagem feita fora (um render de alta qualidade) — a que a tipologia já
 * tem, ou outra enviada aqui. A técnica e a "com medidas" seguem geradas (a exatidão é delas). Os pinos na externa são
 * opcionais (padrão: com pinos): quem envia marca o mesmo lugar nas duas imagens — 2 pontos, dois cantos opostos da
 * unidade — e os pinos da gerada vão para a externa por essa semelhança. A externa mantida nunca é apagada.
 * Diálogo central, nunca tela cheia.
 */
import React from 'react';
import { Loader2, RotateCcw, Send, X } from 'lucide-react';
import { Modal } from '../ui/modal';
import Button from '../ui/Button';
import ImagemComPinos from '../ui/ImagemComPinos';
import ImageDropzone from '../ui/ImageDropzone';
import { useConfirm } from '../ui/confirm';
import { useToast } from '../../hooks/useToast';
import type { BlueprintModel } from '../../utils/blueprintKernel';
import type { RotuloDoUsoNoDesenho } from '../../utils/blueprintUsosDaOrganizacao';
import { textoDaSituacao, type SituacaoDoCorte } from '../../utils/espelhoDecoradoDaPlanta';
import { pinosNaHumanizadaExterna, plantaParaOEspelho, pontoDaImagemNoDesenho, pontoDoDesenhoNaImagem } from '../../utils/espelhoPlantaDaPlanta';
import {
  alinhamentoGravadoDa,
  ESTILOS_DA_PLANTA,
  humanizadaExternaDa,
  ROTULO_DO_ESTILO,
  type EstiloDaPlanta,
  type PlantaDaTipologia,
} from '../../utils/espelhoPlantaDaTipologia';
import {
  empreendimentoTipologiaPlantasService,
  TAMANHO_MAXIMO_DA_PLANTA,
  TIPOS_DE_IMAGEM_DA_PLANTA,
  type HumanizadaDoEnvio,
} from '../../services/empreendimentoTipologiaPlantasService';
import { pngDaPlanta } from './plantaEmPng';

type Imagens = Record<EstiloDaPlanta, { blob: Blob; url: string }>;
type Ponto = { x: number; y: number };

export interface Props {
  model: BlueprintModel;
  unidadeId: string;
  /** O Empreendimento ligado ao estudo — para onde a planta vai. */
  empreendimento: { id: string; nome: string; organizationId: string };
  estudoId: string | null;
  /** A planta que a tipologia tem hoje (de qualquer origem), para trocar no lugar dela. */
  plantaAtual: PlantaDaTipologia | null;
  situacao: SituacaoDoCorte;
  /** Os nomes dos usos da organização (o cômodo "Ambiente 12" sai com o nome do uso). */
  rotuloDoUso?: RotuloDoUsoNoDesenho;
  onFechar: () => void;
  /** Depois de gravada: quem chamou relê as plantas do banco. */
  onEnviado: () => void;
}

/** O tamanho natural da imagem (px) — a conta do alinhamento é em pixel da externa. */
function useTamanhoDaImagem(url: string | null): { largura: number; altura: number } | null {
  const [tamanho, setTamanho] = React.useState<{ url: string; largura: number; altura: number } | null>(null);
  React.useEffect(() => {
    if (!url) return;
    let vivo = true;
    const img = new Image();
    img.onload = () => vivo && setTamanho({ url, largura: img.naturalWidth, altura: img.naturalHeight });
    img.src = url;
    return () => {
      vivo = false;
    };
  }, [url]);
  return tamanho && tamanho.url === url ? { largura: tamanho.largura, altura: tamanho.altura } : null;
}

const preso = (v: number) => Math.min(1, Math.max(0, v));

/** Um botão de um grupo de escolha (o mesmo desenho do seletor de estilo). */
const Opcao: React.FC<{ ativo: boolean; onClick: () => void; children: React.ReactNode }> = ({ ativo, onClick, children }) => (
  <button
    type="button"
    aria-pressed={ativo}
    onClick={onClick}
    className={`h-7 px-2.5 rounded-[4px] text-[13px] focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/40 ${ativo ? 'bg-gray-900 text-white' : 'text-gray-700 hover:bg-gray-100'}`}
  >
    {children}
  </button>
);

export const EnviarPlantaDaUnidade: React.FC<Props> = ({ model, unidadeId, empreendimento, estudoId, plantaAtual, situacao, rotuloDoUso, onFechar, onEnviado }) => {
  const { showToast } = useToast();
  const confirm = useConfirm();
  const [mobiliar, setMobiliar] = React.useState<boolean | null>(null);
  const [estilo, setEstilo] = React.useState<EstiloDaPlanta>('HUMANIZADA');
  const [imagens, setImagens] = React.useState<Imagens | null>(null);
  const [erroDaImagem, setErroDaImagem] = React.useState<string | null>(null);
  const [enviando, setEnviando] = React.useState(false);

  // A humanizada (P1b): a externa que a tipologia já tem abre escolhida — ela não se perde por engano.
  const atual = React.useMemo(() => humanizadaExternaDa(plantaAtual), [plantaAtual]);
  const gravado = React.useMemo(() => alinhamentoGravadoDa(plantaAtual), [plantaAtual]);
  const [humanizada, setHumanizada] = React.useState<'GERADA' | 'EXTERNA'>(atual ? 'EXTERNA' : 'GERADA');
  const [fonte, setFonte] = React.useState<'ATUAL' | 'NOVA'>(atual ? 'ATUAL' : 'NOVA');
  const [arquivo, setArquivo] = React.useState<{ file: File; url: string } | null>(null);
  const [erroDoArquivo, setErroDoArquivo] = React.useState<string | null>(null);
  const [comPinos, setComPinos] = React.useState(true);
  // Os 2 pontos: no desenho em mm reais (sobrevivem à mudança do enquadramento); na externa em fração dela.
  const [pontosDoDesenho, setPontosDoDesenho] = React.useState<Ponto[]>(gravado ? [...gravado.desenho] : []);
  const [pontosDaExterna, setPontosDaExterna] = React.useState<Ponto[]>(gravado ? [...gravado.imagem] : []);
  const externa = humanizada === 'EXTERNA';
  const urlDaExterna = !externa ? null : fonte === 'ATUAL' ? atual?.url ?? null : arquivo?.url ?? null;
  const tamanho = useTamanhoDaImagem(urlDaExterna);

  React.useEffect(() => () => {
    if (arquivo) URL.revokeObjectURL(arquivo.url);
  }, [arquivo]);

  const resultado = React.useMemo(
    () => plantaParaOEspelho(model, unidadeId, { rotuloDoUso, ...(mobiliar === null ? {} : { mobiliarSugerido: mobiliar }) }),
    [model, unidadeId, rotuloDoUso, mobiliar],
  );
  const planta = resultado.ok ? resultado.planta : null;
  // O kit sugerido nasce ligado só na unidade sem móvel; o que a pessoa marcou vale daí em diante.
  const mobiliado = mobiliar ?? (planta ? planta.moveisDoEstudo === 0 : false);

  // Os três PNGs, gerados de novo a cada mudança do desenho; a prévia mostra exatamente eles.
  React.useEffect(() => {
    if (!planta) return;
    let vivo = true;
    const urls: string[] = [];
    setImagens(null);
    setErroDaImagem(null);
    Promise.all(ESTILOS_DA_PLANTA.map(async (e) => [e, await pngDaPlanta(planta.desenhos[e])] as const))
      .then((pares) => {
        if (!vivo) return;
        const saida = {} as Imagens;
        for (const [e, blob] of pares) {
          const url = URL.createObjectURL(blob);
          urls.push(url);
          saida[e] = { blob, url };
        }
        setImagens(saida);
      })
      .catch((e: unknown) => vivo && setErroDaImagem(e instanceof Error ? e.message : 'Não foi possível desenhar a planta.'));
    return () => {
      vivo = false;
      urls.forEach((u) => URL.revokeObjectURL(u));
    };
  }, [planta]);

  const escolherFonte = (f: 'ATUAL' | 'NOVA') => {
    setFonte(f);
    // Os pontos da externa são DAQUELA imagem: outra imagem = marcar de novo.
    setPontosDaExterna(f === 'ATUAL' && gravado ? [...gravado.imagem] : []);
  };
  const escolherArquivo = (file: File) => {
    if (!TIPOS_DE_IMAGEM_DA_PLANTA.includes(file.type)) return setErroDoArquivo('A humanizada precisa ser uma imagem JPG, PNG ou WebP.');
    if (file.size > TAMANHO_MAXIMO_DA_PLANTA) return setErroDoArquivo('A imagem da humanizada passa de 5 MB.');
    setErroDoArquivo(null);
    setArquivo({ file, url: URL.createObjectURL(file) });
    setPontosDaExterna([]);
  };
  const refazerPontos = () => {
    setPontosDoDesenho([]);
    setPontosDaExterna([]);
  };

  const alinhados =
    planta && externa && comPinos && tamanho
      ? pinosNaHumanizadaExterna(planta.desenhos.HUMANIZADA, planta.pinos, { desenho: pontosDoDesenho, imagem: pontosDaExterna }, tamanho)
      : null;
  const pontosCompletos = pontosDoDesenho.length === 2 && pontosDaExterna.length === 2;

  const motivo = !resultado.ok
    ? resultado.motivo
    : situacao.tipo === 'SEM_EMPREENDIMENTO' || situacao.tipo === 'TIPOLOGIA_FORA'
      ? textoDaSituacao(situacao)
      : erroDaImagem
        ? erroDaImagem
        : !imagens
          ? 'Desenhando a planta…'
          : !externa
            ? null
            : erroDoArquivo
              ? erroDoArquivo
              : !urlDaExterna
                ? 'Escolha a imagem externa da humanizada (JPG, PNG ou WebP, até 5 MB).'
                : !comPinos
                  ? null
                  : !pontosCompletos
                    ? 'Marque os 2 pontos nas duas imagens para levar os pinos à humanizada externa — ou desmarque "Pinos na humanizada".'
                    : !tamanho
                      ? 'Carregando a imagem externa…'
                      : alinhados && !alinhados.ok
                        ? alinhados.motivo
                        : null;

  const enviar = async () => {
    if (!planta || !imagens || motivo) return;
    // A humanizada externa de hoje só se perde se outra entrar no lugar: pergunta antes. Trocar a de outra unidade também.
    const apagaExterna = !!atual && !(externa && fonte === 'ATUAL');
    if (apagaExterna || situacao.tipo === 'DE_OUTRA_UNIDADE') {
      const ok = await confirm({
        title: `Substituir a planta da tipologia ${planta.tipologia}?`,
        message: [
          textoDaSituacao(situacao),
          apagaExterna ? 'A humanizada de hoje (a imagem feita fora) será apagada.' : null,
          `A planta desta unidade (${planta.numero}) passa a ser a da tipologia nos portais do Corretor, do Investidor e do comprador.`,
        ]
          .filter(Boolean)
          .join(' '),
        confirmLabel: 'Substituir planta',
        variant: 'danger',
      });
      if (!ok) return;
    }
    const h: HumanizadaDoEnvio = !externa
      ? { tipo: 'GERADA', imagem: imagens.HUMANIZADA.blob }
      : fonte === 'ATUAL'
        ? { tipo: 'EXTERNA_ATUAL' }
        : { tipo: 'EXTERNA_NOVA', arquivo: arquivo!.file };
    setEnviando(true);
    try {
      await empreendimentoTipologiaPlantasService.gravarPlantaDaPlanta({
        organizationId: empreendimento.organizationId,
        empreendimentoId: empreendimento.id,
        tipologia: planta.tipologia,
        humanizada: h,
        imagens: { TECNICA: imagens.TECNICA.blob, COM_MEDIDAS: imagens.COM_MEDIDAS.blob },
        pinos: planta.pinos,
        pinosDaHumanizada: externa && comPinos && alinhados?.ok ? alinhados.pinos : [],
        // Os pontos ficam gravados (mesmo sem pinos) para o próximo envio não pedir de novo.
        alinhamento: externa && pontosCompletos ? { desenho: [pontosDoDesenho[0], pontosDoDesenho[1]], imagem: [pontosDaExterna[0], pontosDaExterna[1]] } : null,
        assinatura: planta.assinatura,
        estudoId,
        anterior: plantaAtual,
      });
      showToast(`Planta da unidade ${planta.numero} enviada: é a planta da tipologia ${planta.tipologia} no Espelho de Vendas de "${empreendimento.nome}".`);
      onEnviado();
      onFechar();
    } catch (e) {
      showToast(e instanceof Error ? e.message : 'Não foi possível enviar a planta.', 'error');
    } finally {
      setEnviando(false);
    }
  };

  const rotuloDoPino = (p: { nome: string; area_m2: number }) => `${p.nome} · ${p.area_m2.toLocaleString('pt-BR')} m²`;
  const previaExterna = estilo === 'HUMANIZADA' && externa && urlDaExterna;
  const pinosDaPrevia = !planta
    ? []
    : previaExterna
      ? comPinos && alinhados?.ok
        ? alinhados.pinos
        : []
      : planta.pinos;
  const desenhoDosPontos = planta?.desenhos.TECNICA;
  const naoPoe = 'Os 2 pontos já estão marcados: arraste para ajustar, ou refaça.';

  return (
    <Modal open onClose={onFechar} size="2xl" className="!max-w-[min(1100px,95vw)] !rounded-[10px]">
      <div className="flex items-center justify-between gap-3 px-4 py-3 border-b border-gray-100">
        <div className="min-w-0">
          <p className="text-sm font-semibold text-gray-900 truncate">Planta da unidade {planta?.numero ?? ''} para o Espelho de Vendas</p>
          <p className="text-[13px] text-gray-500 truncate">{planta ? `Tipologia ${planta.tipologia} · ${empreendimento.nome}` : empreendimento.nome}</p>
        </div>
        <button
          type="button"
          onClick={onFechar}
          aria-label="Fechar"
          title="Fechar"
          className="shrink-0 w-8 h-8 inline-flex items-center justify-center rounded-[6px] text-gray-500 hover:bg-gray-100 hover:text-gray-900 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/40"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <div className="p-4 space-y-3 overflow-auto bg-white">
        <p className="text-[13px] text-gray-600" data-testid="planta-situacao">Situação nos portais: {textoDaSituacao(situacao)}</p>

        {planta && (
          <section className="rounded-[6px] border border-gray-200 p-3 space-y-3" aria-label="Humanizada">
            <div className="flex flex-wrap items-center gap-3">
              <span className="text-sm font-medium text-gray-900">Humanizada</span>
              <div className="inline-flex rounded-[6px] border border-gray-200 bg-white p-0.5" role="group" aria-label="Humanizada">
                <Opcao ativo={!externa} onClick={() => setHumanizada('GERADA')}>Gerada pela Planta</Opcao>
                <Opcao ativo={externa} onClick={() => setHumanizada('EXTERNA')}>Imagem externa</Opcao>
              </div>
              {externa && atual && (
                <div className="inline-flex rounded-[6px] border border-gray-200 bg-white p-0.5" role="group" aria-label="Qual imagem externa">
                  <Opcao ativo={fonte === 'ATUAL'} onClick={() => escolherFonte('ATUAL')}>A atual da tipologia</Opcao>
                  <Opcao ativo={fonte === 'NOVA'} onClick={() => escolherFonte('NOVA')}>Outra imagem</Opcao>
                </div>
              )}
              {externa && (
                <label className="inline-flex items-center gap-2 h-9 text-sm text-gray-700">
                  <input type="checkbox" checked={comPinos} onChange={(e) => setComPinos(e.target.checked)} className="w-4 h-4 rounded border-gray-300" />
                  Pinos na humanizada
                </label>
              )}
            </div>
            <p className="text-xs text-gray-500">
              {externa
                ? 'A Técnica e a Com medidas continuam geradas pela Planta. A imagem externa aparece nos portais com o selo "Imagem ilustrativa".'
                : atual
                  ? 'A humanizada desenhada pela Planta entra no lugar da imagem externa de hoje, que é apagada.'
                  : 'A humanizada desenhada pela Planta, com o mobiliário.'}
            </p>

            {externa && fonte === 'NOVA' && (
              <div className="max-w-md">
                <ImageDropzone
                  value={arquivo?.url ?? null}
                  onSelect={escolherArquivo}
                  onRemove={arquivo ? () => { setArquivo(null); setPontosDaExterna([]); } : undefined}
                  hint="Arraste a humanizada feita fora ou clique para selecionar"
                />
              </div>
            )}

            {externa && comPinos && urlDaExterna && imagens && desenhoDosPontos && (
              <div className="space-y-2" data-testid="alinhamento">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-[13px] text-gray-700">
                    Marque o <strong>mesmo lugar</strong> nas duas imagens — dois cantos opostos da unidade: o ponto 1 e depois o ponto 2. Arraste um ponto para ajustar.
                    {gravado && fonte === 'ATUAL' && pontosCompletos ? ' Os pontos do último envio já estão marcados.' : ''}
                  </p>
                  <span title={pontosDoDesenho.length === 0 && pontosDaExterna.length === 0 ? 'Ainda não há ponto marcado.' : undefined}>
                    <Button type="button" variant="secondary" onClick={refazerPontos} disabled={pontosDoDesenho.length === 0 && pontosDaExterna.length === 0}>
                      <RotateCcw className="w-[15px] h-[15px]" />
                      Refazer os pontos
                    </Button>
                  </span>
                </div>
                <div className="grid gap-3 md:grid-cols-2">
                  <figure className="space-y-1">
                    <figcaption className="text-xs font-medium text-gray-600">Planta gerada ({pontosDoDesenho.length}/2)</figcaption>
                    <ImagemComPinos
                      imagemUrl={imagens.TECNICA.url}
                      alt="Planta gerada, para marcar os pontos do alinhamento"
                      pinos={pontosDoDesenho.map((p, i) => {
                        const f = pontoDoDesenhoNaImagem(desenhoDosPontos, p);
                        return { id: String(i), x: preso(f.x), y: preso(f.y), rotulo: `Ponto ${i + 1}` };
                      })}
                      edicao={{
                        motivo: pontosDoDesenho.length >= 2 ? naoPoe : null,
                        onCriar: (pos) => setPontosDoDesenho((l) => (l.length >= 2 ? l : [...l, pontoDaImagemNoDesenho(desenhoDosPontos, pos)])),
                        onMover: (id, pos) => setPontosDoDesenho((l) => l.map((p, i) => (String(i) === id ? pontoDaImagemNoDesenho(desenhoDosPontos, pos) : p))),
                      }}
                      className="rounded-[6px] border border-gray-200"
                    />
                  </figure>
                  <figure className="space-y-1">
                    <figcaption className="text-xs font-medium text-gray-600">Imagem externa ({pontosDaExterna.length}/2)</figcaption>
                    <ImagemComPinos
                      imagemUrl={urlDaExterna}
                      alt="Imagem externa, para marcar os pontos do alinhamento"
                      pinos={pontosDaExterna.map((p, i) => ({ id: String(i), x: p.x, y: p.y, rotulo: `Ponto ${i + 1}` }))}
                      edicao={{
                        motivo: pontosDaExterna.length >= 2 ? naoPoe : null,
                        onCriar: (pos) => setPontosDaExterna((l) => (l.length >= 2 ? l : [...l, pos])),
                        onMover: (id, pos) => setPontosDaExterna((l) => l.map((p, i) => (String(i) === id ? pos : p))),
                      }}
                      className="rounded-[6px] border border-gray-200"
                    />
                  </figure>
                </div>
                {alinhados?.ok && alinhados.fora.length > 0 && (
                  <p className="text-xs text-amber-700" data-testid="pinos-fora">
                    {alinhados.fora.length} cômodo(s) caem fora da imagem externa e ficam sem pino nela: {alinhados.fora.join(', ')}. Confira os pontos.
                  </p>
                )}
              </div>
            )}
          </section>
        )}

        {planta && (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="inline-flex rounded-[6px] border border-gray-200 bg-white p-0.5" role="group" aria-label="Estilo da prévia">
              {ESTILOS_DA_PLANTA.map((e) => (
                <Opcao key={e} ativo={estilo === e} onClick={() => setEstilo(e)}>
                  {ROTULO_DO_ESTILO[e]}
                </Opcao>
              ))}
            </div>
            <label className="inline-flex items-center gap-2 h-9 text-sm text-gray-700">
              <input type="checkbox" checked={mobiliado} onChange={(e) => setMobiliar(e.target.checked)} className="w-4 h-4 rounded border-gray-300" />
              Mobiliar com o kit sugerido
            </label>
          </div>
        )}

        {planta && (
          <div className="rounded-[6px] border border-gray-200 bg-white p-2 min-h-40 flex items-center justify-center" data-testid="planta-previa">
            {imagens ? (
              <ImagemComPinos
                imagemUrl={previaExterna ? urlDaExterna : imagens[estilo].url}
                alt={`Planta da unidade ${planta.numero} · ${ROTULO_DO_ESTILO[estilo]}${previaExterna ? ' (imagem externa)' : ''}`}
                pinos={pinosDaPrevia.map((p, i) => ({ id: String(i), x: p.x, y: p.y, rotulo: rotuloDoPino(p) }))}
                className="w-full max-w-3xl"
              />
            ) : erroDaImagem ? null : (
              <p className="flex items-center gap-2 text-sm text-gray-500"><Loader2 className="w-4 h-4 animate-spin" /> Desenhando a planta…</p>
            )}
          </div>
        )}

        {planta && (
          <p className="text-xs text-gray-500" data-testid="planta-resumo">
            {planta.pinos.length} cômodo(s) com pino (nome e área útil).{' '}
            {planta.moveisDoEstudo > 0 ? `${planta.moveisDoEstudo} móvel(is) do estudo` : 'Nenhum móvel no estudo'}
            {planta.moveisSugeridos > 0 ? ` + ${planta.moveisSugeridos} do kit sugerido (só na imagem; o estudo não muda)` : ''}.
            {' '}Nos portais, a planta gerada aparece com o selo "Gerada do projeto · mobiliário ilustrativo".
          </p>
        )}

        <div className="flex flex-wrap items-center justify-end gap-3 pt-1">
          {motivo && <p className="text-xs text-gray-600" data-testid="planta-motivo">{motivo}</p>}
          <Button type="button" variant="secondary" onClick={onFechar}>Cancelar</Button>
          <span title={motivo ?? undefined}>
            <Button type="button" disabled={!!motivo || enviando} onClick={enviar}>
              {enviando ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-[15px] h-[15px]" />}
              Enviar ao Espelho
            </Button>
          </span>
        </div>
      </div>
    </Modal>
  );
};

export default EnviarPlantaDaUnidade;

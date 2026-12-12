/**
 * ENVIAR A PLANTA DA UNIDADE AO ESPELHO (P1 de docs/planos/2026-12-11-planta-inteligente-no-espelho.md, 12/12/2026).
 *
 * A Planta desenha SÓ a unidade (`plantaParaOEspelho`) nos três estilos — humanizada, técnica e com medidas — no mesmo
 * enquadramento, e marca um pino por cômodo. O que se vê é o que vai: os mesmos PNGs da prévia são gravados como a
 * planta da tipologia no Empreendimento (origem PLANTA). Nos portais, quem vê escolhe o estilo e toca nos cômodos.
 *
 * P1b (12/12/2026): a HUMANIZADA pode ser uma imagem feita fora (um render de alta qualidade) — a que a tipologia já
 * tem, ou outra enviada aqui. A técnica e a "com medidas" seguem geradas (a exatidão é delas). Os pinos na externa são
 * opcionais (padrão: com pinos) e já vêm POSTOS: a caixa da unidade na gerada é encaixada na caixa do desenho dentro do
 * render (o que não é o fundo liso); "Espelhar" vira a posição quando o render está invertido; quem envia arrasta na
 * prévia os que ficaram fora do lugar. Com a mesma imagem, o próximo envio começa de onde os pinos ficaram. A externa
 * mantida nunca é apagada.
 * Diálogo central, nunca tela cheia.
 */
import React from 'react';
import { FlipHorizontal2, FlipVertical2, Loader2, RotateCcw, Send, X } from 'lucide-react';
import { Modal } from '../ui/modal';
import Button from '../ui/Button';
import ImagemComPinos from '../ui/ImagemComPinos';
import ImageDropzone from '../ui/ImageDropzone';
import { useConfirm } from '../ui/confirm';
import { useToast } from '../../hooks/useToast';
import type { BlueprintModel } from '../../utils/blueprintKernel';
import type { RotuloDoUsoNoDesenho } from '../../utils/blueprintUsosDaOrganizacao';
import { textoDaSituacao, type SituacaoDoCorte } from '../../utils/espelhoDecoradoDaPlanta';
import {
  CAIXA_DA_IMAGEM_INTEIRA,
  caixaDaUnidadeNaImagem,
  caixaDoConteudo,
  pinosNaCaixa,
  plantaParaOEspelho,
  type CaixaNaImagem,
} from '../../utils/espelhoPlantaDaPlanta';
import {
  ESTILOS_DA_PLANTA,
  humanizadaExternaDa,
  pinosGravadosDaExterna,
  ROTULO_DO_ESTILO,
  type EstiloDaPlanta,
  type PinoDoComodo,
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
  /** O desenho parece OUTRA tipologia do cadastro (`textoDaTipologiaParecida`): aviso, não impede o envio. */
  avisoDaTipologia?: string | null;
  /** A área privativa do desenho (m²), gravada com a planta para o Empreendimento comparar com o cadastro. */
  areaDoDesenhoM2?: number;
  /** Os nomes dos usos da organização (o cômodo "Ambiente 12" sai com o nome do uso). */
  rotuloDoUso?: RotuloDoUsoNoDesenho;
  onFechar: () => void;
  /** Depois de gravada: quem chamou relê as plantas do banco. */
  onEnviado: () => void;
}

/** O lado maior da cópia reduzida em que o render é lido (o suficiente para achar o fundo; rápido). */
const LADO_DA_LEITURA = 400;

/**
 * Onde está o desenho dentro do render (`caixaDoConteudo`). Sem dar para ler os pixels (o navegador recusa, a imagem
 * não carrega), a imagem inteira com folga — os pinos aparecem do mesmo jeito, só menos no lugar. null = lendo.
 */
function useCaixaDoRender(url: string | null): CaixaNaImagem | null {
  const [lida, setLida] = React.useState<{ url: string; caixa: CaixaNaImagem } | null>(null);
  React.useEffect(() => {
    if (!url) return;
    let vivo = true;
    const fim = (caixa: CaixaNaImagem | null) => vivo && setLida({ url, caixa: caixa ?? CAIXA_DA_IMAGEM_INTEIRA });
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      try {
        const f = Math.min(1, LADO_DA_LEITURA / Math.max(img.naturalWidth, img.naturalHeight, 1));
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(img.naturalWidth * f));
        canvas.height = Math.max(1, Math.round(img.naturalHeight * f));
        const ctx = canvas.getContext('2d');
        if (!ctx) return fim(null);
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        const { data, width, height } = ctx.getImageData(0, 0, canvas.width, canvas.height);
        fim(caixaDoConteudo({ data, width, height }));
      } catch {
        fim(null);
      }
    };
    img.onerror = () => fim(null);
    img.src = url;
    return () => {
      vivo = false;
    };
  }, [url]);
  return lida && lida.url === url ? lida.caixa : null;
}

/** A chave de um pino: o nome e a ordem entre os de mesmo nome ("Banheiro#0", "Banheiro#1"). */
const chavesDosPinos = (pinos: readonly { nome: string }[]) => {
  const vistos = new Map<string, number>();
  return pinos.map((p) => {
    const n = vistos.get(p.nome) ?? 0;
    vistos.set(p.nome, n + 1);
    return `${p.nome}#${n}`;
  });
};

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

export const EnviarPlantaDaUnidade: React.FC<Props> = ({ model, unidadeId, empreendimento, estudoId, plantaAtual, situacao, avisoDaTipologia, areaDoDesenhoM2, rotuloDoUso, onFechar, onEnviado }) => {
  const { showToast } = useToast();
  const confirm = useConfirm();
  const [mobiliar, setMobiliar] = React.useState<boolean | null>(null);
  const [estilo, setEstilo] = React.useState<EstiloDaPlanta>('HUMANIZADA');
  const [imagens, setImagens] = React.useState<Imagens | null>(null);
  const [erroDaImagem, setErroDaImagem] = React.useState<string | null>(null);
  const [enviando, setEnviando] = React.useState(false);

  // A humanizada (P1b): a externa que a tipologia já tem abre escolhida — ela não se perde por engano.
  const atual = React.useMemo(() => humanizadaExternaDa(plantaAtual), [plantaAtual]);
  const [humanizada, setHumanizada] = React.useState<'GERADA' | 'EXTERNA'>(atual ? 'EXTERNA' : 'GERADA');
  const [fonte, setFonte] = React.useState<'ATUAL' | 'NOVA'>(atual ? 'ATUAL' : 'NOVA');
  const [arquivo, setArquivo] = React.useState<{ file: File; url: string } | null>(null);
  const [erroDoArquivo, setErroDoArquivo] = React.useState<string | null>(null);
  const [comPinos, setComPinos] = React.useState(true);
  const [espelho, setEspelho] = React.useState({ h: false, v: false });
  // As posições que quem envia arrastou (pela chave do pino). Começa de onde ficaram no último envio, na MESMA imagem.
  const gravados = React.useMemo(() => {
    const pinos = pinosGravadosDaExterna(plantaAtual);
    const chaves = chavesDosPinos(pinos);
    return Object.fromEntries(pinos.map((p, i) => [chaves[i], { x: p.x, y: p.y }])) as Record<string, Ponto>;
  }, [plantaAtual]);
  const [ajustados, setAjustados] = React.useState<Record<string, Ponto>>(atual ? gravados : {});
  const externa = humanizada === 'EXTERNA';
  const urlDaExterna = !externa ? null : fonte === 'ATUAL' ? atual?.url ?? null : arquivo?.url ?? null;
  const caixaDoRender = useCaixaDoRender(externa && comPinos ? urlDaExterna : null);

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
    // As posições são DAQUELA imagem: outra imagem = os pinos voltam ao automático.
    setAjustados(f === 'ATUAL' ? gravados : {});
  };
  const escolherArquivo = (file: File) => {
    if (!TIPOS_DE_IMAGEM_DA_PLANTA.includes(file.type)) return setErroDoArquivo('A humanizada precisa ser uma imagem JPG, PNG ou WebP.');
    if (file.size > TAMANHO_MAXIMO_DA_PLANTA) return setErroDoArquivo('A imagem da humanizada passa de 5 MB.');
    setErroDoArquivo(null);
    setArquivo({ file, url: URL.createObjectURL(file) });
    setAjustados({});
  };
  // Espelhar refaz a posição automática de todos (o ajuste à mão de antes não valeria mais).
  const espelhar = (eixo: 'h' | 'v') => {
    setEspelho((e) => ({ ...e, [eixo]: !e[eixo] }));
    setAjustados({});
  };

  // Os pinos na externa: os da gerada encaixados na caixa do desenho do render (espelhados se pedido), e por cima o
  // que quem envia arrastou.
  const chaves = React.useMemo(() => (planta ? chavesDosPinos(planta.pinos) : []), [planta]);
  const pinosNaExterna: PinoDoComodo[] | null = React.useMemo(() => {
    if (!planta || !caixaDoRender) return null;
    const de = caixaDaUnidadeNaImagem(planta.desenhos.HUMANIZADA);
    if (!de) return null;
    const c = caixaDoRender;
    return pinosNaCaixa(planta.pinos, de, c).map((p, i) => {
      const feito = ajustados[chaves[i]];
      if (feito) return { ...p, ...feito };
      return { ...p, x: espelho.h ? Math.round((c.x0 + c.x1 - p.x) * 10000) / 10000 : p.x, y: espelho.v ? Math.round((c.y0 + c.y1 - p.y) * 10000) / 10000 : p.y };
    });
  }, [planta, caixaDoRender, ajustados, chaves, espelho]);
  const algumAjuste = Object.keys(ajustados).length > 0;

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
                : comPinos && !pinosNaExterna
                  ? 'Pondo os pinos na imagem externa…'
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
        pinosDaHumanizada: externa && comPinos && pinosNaExterna ? pinosNaExterna : [],
        assinatura: planta.assinatura,
        estudoId,
        anterior: plantaAtual,
        areaDoDesenhoM2,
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
  const pinosDaPrevia = !planta ? [] : previaExterna ? (comPinos ? pinosNaExterna ?? [] : []) : planta.pinos;
  // Na externa com pinos, a prévia é onde se ajusta: arrastar (ou as setas com o pino em foco) move o pino.
  const ajustaNaPrevia = !!previaExterna && comPinos && !!pinosNaExterna;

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
        {avisoDaTipologia && (
          <p role="status" className="rounded-[6px] border border-amber-200 bg-amber-50 px-3 py-2 text-[13px] text-amber-800" data-testid="planta-aviso-tipologia">
            {avisoDaTipologia}
          </p>
        )}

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
                  onRemove={arquivo ? () => { setArquivo(null); setAjustados({}); } : undefined}
                  hint="Arraste a humanizada feita fora ou clique para selecionar"
                />
              </div>
            )}

            {externa && comPinos && urlDaExterna && (
              <div className="flex flex-wrap items-center justify-between gap-2" data-testid="ajuste-dos-pinos">
                <p className="text-[13px] text-gray-700">
                  Os pinos já vêm postos pela forma da planta. Na prévia abaixo, <strong>arraste</strong> os que ficaram fora do lugar (ou selecione o pino e use as setas).
                  {fonte === 'ATUAL' && Object.keys(gravados).length > 0 && algumAjuste ? ' Os pinos começam onde ficaram no último envio.' : ''}
                </p>
                <div className="flex flex-wrap items-center gap-2">
                  <Button type="button" variant="secondary" onClick={() => espelhar('h')} aria-pressed={espelho.h} title="O render está invertido da esquerda para a direita: vira a posição automática dos pinos">
                    <FlipHorizontal2 className="w-[15px] h-[15px]" />
                    Espelhar ↔
                  </Button>
                  <Button type="button" variant="secondary" onClick={() => espelhar('v')} aria-pressed={espelho.v} title="O render está invertido de cima para baixo: vira a posição automática dos pinos">
                    <FlipVertical2 className="w-[15px] h-[15px]" />
                    Espelhar ↕
                  </Button>
                  <span title={algumAjuste ? undefined : 'Nenhum pino foi arrastado.'}>
                    <Button type="button" variant="secondary" onClick={() => setAjustados({})} disabled={!algumAjuste}>
                      <RotateCcw className="w-[15px] h-[15px]" />
                      Recolocar automaticamente
                    </Button>
                  </span>
                </div>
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
                pinos={pinosDaPrevia.map((p, i) => ({ id: ajustaNaPrevia ? chaves[i] : String(i), x: p.x, y: p.y, rotulo: rotuloDoPino(p) }))}
                {...(ajustaNaPrevia
                  ? {
                      edicao: {
                        motivo: 'Os pinos são os cômodos da planta: arraste para ajustar.',
                        onCriar: () => undefined,
                        onMover: (id: string, pos: Ponto) => setAjustados((a) => ({ ...a, [id]: pos })),
                      },
                    }
                  : {})}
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

/**
 * ENVIAR A PLANTA DA UNIDADE AO ESPELHO (P1 de docs/planos/2026-12-11-planta-inteligente-no-espelho.md, 12/12/2026).
 *
 * A Planta desenha SÓ a unidade (`plantaParaOEspelho`) nos três estilos — humanizada, técnica e com medidas — no mesmo
 * enquadramento, e marca um pino por cômodo. O que se vê é o que vai: os mesmos PNGs da prévia são gravados como a
 * planta da tipologia no Empreendimento (origem PLANTA), no lugar da imagem enviada à mão. Nos portais, quem vê escolhe
 * o estilo e toca nos cômodos. Diálogo central, nunca tela cheia.
 */
import React from 'react';
import { Loader2, Send, X } from 'lucide-react';
import { Modal } from '../ui/modal';
import Button from '../ui/Button';
import ImagemComPinos from '../ui/ImagemComPinos';
import { useConfirm } from '../ui/confirm';
import { useToast } from '../../hooks/useToast';
import type { BlueprintModel } from '../../utils/blueprintKernel';
import type { RotuloDoUsoNoDesenho } from '../../utils/blueprintUsosDaOrganizacao';
import { textoDaSituacao, type SituacaoDoCorte } from '../../utils/espelhoDecoradoDaPlanta';
import { plantaParaOEspelho } from '../../utils/espelhoPlantaDaPlanta';
import { ESTILOS_DA_PLANTA, ROTULO_DO_ESTILO, type EstiloDaPlanta, type PlantaDaTipologia } from '../../utils/espelhoPlantaDaTipologia';
import { empreendimentoTipologiaPlantasService } from '../../services/empreendimentoTipologiaPlantasService';
import { pngDaPlanta } from './plantaEmPng';

type Imagens = Record<EstiloDaPlanta, { blob: Blob; url: string }>;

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

export const EnviarPlantaDaUnidade: React.FC<Props> = ({ model, unidadeId, empreendimento, estudoId, plantaAtual, situacao, rotuloDoUso, onFechar, onEnviado }) => {
  const { showToast } = useToast();
  const confirm = useConfirm();
  const [mobiliar, setMobiliar] = React.useState<boolean | null>(null);
  const [estilo, setEstilo] = React.useState<EstiloDaPlanta>('HUMANIZADA');
  const [imagens, setImagens] = React.useState<Imagens | null>(null);
  const [erroDaImagem, setErroDaImagem] = React.useState<string | null>(null);
  const [enviando, setEnviando] = React.useState(false);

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

  const motivo = !resultado.ok
    ? resultado.motivo
    : situacao.tipo === 'SEM_EMPREENDIMENTO' || situacao.tipo === 'TIPOLOGIA_FORA'
      ? textoDaSituacao(situacao)
      : erroDaImagem
        ? erroDaImagem
        : !imagens
          ? 'Desenhando a planta…'
          : null;

  const enviar = async () => {
    if (!planta || !imagens || motivo) return;
    // Trocar uma planta de outra origem (imagem enviada à mão, ou de outra unidade) pede confirmação.
    if (situacao.tipo === 'IMAGEM_ENVIADA' || situacao.tipo === 'DE_OUTRA_UNIDADE') {
      const ok = await confirm({
        title: `Substituir a planta da tipologia ${planta.tipologia}?`,
        message: `${textoDaSituacao(situacao)} A planta desta unidade (${planta.numero}) passa a ser a da tipologia nos portais do Corretor, do Investidor e do comprador.`,
        confirmLabel: 'Substituir planta',
        variant: 'danger',
      });
      if (!ok) return;
    }
    setEnviando(true);
    try {
      await empreendimentoTipologiaPlantasService.gravarPlantaDaPlanta({
        organizationId: empreendimento.organizationId,
        empreendimentoId: empreendimento.id,
        tipologia: planta.tipologia,
        imagens: { HUMANIZADA: imagens.HUMANIZADA.blob, TECNICA: imagens.TECNICA.blob, COM_MEDIDAS: imagens.COM_MEDIDAS.blob },
        pinos: planta.pinos,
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
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="inline-flex rounded-[6px] border border-gray-200 bg-white p-0.5" role="group" aria-label="Estilo da prévia">
              {ESTILOS_DA_PLANTA.map((e) => (
                <button
                  key={e}
                  type="button"
                  aria-pressed={estilo === e}
                  onClick={() => setEstilo(e)}
                  className={`h-7 px-2.5 rounded-[4px] text-[13px] focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/40 ${estilo === e ? 'bg-gray-900 text-white' : 'text-gray-700 hover:bg-gray-100'}`}
                >
                  {ROTULO_DO_ESTILO[e]}
                </button>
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
                imagemUrl={imagens[estilo].url}
                alt={`Planta da unidade ${planta.numero} · ${ROTULO_DO_ESTILO[estilo]}`}
                pinos={planta.pinos.map((p, i) => ({ id: String(i), x: p.x, y: p.y, rotulo: `${p.nome} · ${p.area_m2.toLocaleString('pt-BR')} m²` }))}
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
            {' '}Nos portais, a planta aparece com o selo "Gerada do projeto · mobiliário ilustrativo".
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

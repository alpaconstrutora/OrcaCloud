/**
 * ENVIAR O PRÉDIO AO ESPELHO (P2 de docs/planos/2026-12-11-planta-inteligente-no-espelho.md, 12/12/2026).
 *
 * A Planta desenha cada pavimento com unidade ligada (o pavimento-tipo uma vez só, para os andares das cópias) nos três
 * estilos, no navegador, e grava em cada torre do Empreendimento as imagens e os polígonos das unidades em fração da
 * imagem. Nos portais, "Planta do andar" mostra o andar com as unidades pintadas pela situação.
 *
 * Antes de enviar, o diálogo diz o que fica de fora e por quê: as unidades sem ligação (com o caminho para ligar), as
 * duplex e os pavimentos sem nenhuma ligada. O que se vê é o que vai: as prévias são os mesmos PNGs gravados.
 * Diálogo central, nunca tela cheia.
 */
import React from 'react';
import { Loader2, Send, X } from 'lucide-react';
import { Modal } from '../ui/modal';
import Button from '../ui/Button';
import { useToast } from '../../hooks/useToast';
import type { BlueprintModel } from '../../utils/blueprintKernel';
import type { RotuloDoUsoNoDesenho } from '../../utils/blueprintUsosDaOrganizacao';
import {
  desenharPavimentoNoEspelho,
  MOTIVO_SEM_LIGACAO,
  MOTIVO_SEM_UNIDADE_LIGADA,
  pxPorMmDoPavimento,
  situacaoDoPredioNoEspelho,
  textoDosAndares,
  type PavimentoDesenhado,
  type PlanoDoPredio,
} from '../../utils/espelhoPlantaDaPlanta';
import { ESTILOS_DA_PLANTA, ROTULO_DO_ESTILO, type EstiloDaPlanta } from '../../utils/espelhoPlantaDaTipologia';
import { espelhoDeVendasService, type PlantaDoPredioGravada } from '../../services/espelhoDeVendasService';
import { pngDaPlanta } from './plantaEmPng';

type Imagens = Record<EstiloDaPlanta, { blob: Blob; url: string }>;
/** Um pavimento do plano já desenhado: as imagens e o que vai para a coluna. */
interface PavimentoPronto {
  imagens: Imagens;
  unidades: PavimentoDesenhado['unidades'];
  comuns: PavimentoDesenhado['comuns'];
  comunsMm: PavimentoDesenhado['comunsMm'];
}

export interface Props {
  model: BlueprintModel;
  /** `planoDoPredioNoEspelho` do desenho (o mesmo que o painel do bloco usa para a situação). */
  plano: PlanoDoPredio;
  /** O Empreendimento ligado ao estudo — para onde a planta vai. */
  empreendimento: { id: string; nome: string; organizationId: string };
  estudoId: string | null;
  /** O que cada torre já tem no Espelho (`plantasDoPredioGravadas`): a assinatura e os arquivos a apagar depois. */
  gravadas: ReadonlyMap<string, PlantaDoPredioGravada>;
  rotuloDoUso?: RotuloDoUsoNoDesenho;
  onFechar: () => void;
  onEnviado: () => void;
}

const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;
const chaveDe = (ti: number, pi: number) => `${ti}:${pi}`;
/** Quantos nomes de unidade a lista mostra antes do "e mais N". */
const LISTA_CURTA = 24;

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

/** "101 (1º), 102 (1º) e mais 3". */
const nomesCurtos = (lista: readonly { numero: string; pavimento: string }[]) => {
  const nomes = lista.slice(0, LISTA_CURTA).map((u) => `${u.numero} (${u.pavimento})`).join(', ');
  return lista.length > LISTA_CURTA ? `${nomes} e mais ${lista.length - LISTA_CURTA}` : nomes;
};

export const EnviarPredioAoEspelho: React.FC<Props> = ({ model, plano, empreendimento, estudoId, gravadas, rotuloDoUso, onFechar, onEnviado }) => {
  const { showToast } = useToast();
  const [estilo, setEstilo] = React.useState<EstiloDaPlanta>('HUMANIZADA');
  const [prontos, setProntos] = React.useState<Map<string, PavimentoPronto>>(new Map());
  /** Os pavimentos que não têm o que desenhar (nem parede nem cômodo): ficam fora do envio. */
  const [vazios, setVazios] = React.useState<string[]>([]);
  const [gerando, setGerando] = React.useState(false);
  const [erro, setErro] = React.useState<string | null>(null);
  const [enviando, setEnviando] = React.useState(false);
  const total = plano.torres.reduce((t, x) => t + x.pavimentos.length, 0);

  // Um pavimento por vez (a imagem do andar inteiro é grande): desenha os três estilos e guarda as prévias.
  React.useEffect(() => {
    if (total === 0) return;
    let vivo = true;
    const urls: string[] = [];
    setProntos(new Map());
    setVazios([]);
    setErro(null);
    setGerando(true);
    (async () => {
      for (const [ti, torre] of plano.torres.entries()) {
        for (const [pi, pav] of torre.pavimentos.entries()) {
          // Cede a vez à tela entre um pavimento e outro (o desenho é síncrono).
          await new Promise((ok) => setTimeout(ok, 0));
          if (!vivo) return;
          const d = desenharPavimentoNoEspelho(model, pav, rotuloDoUso);
          if (!d) {
            setVazios((v) => [...v, `${torre.torre} · ${pav.nome}`]);
            continue;
          }
          const px = pxPorMmDoPavimento(d.desenhos.HUMANIZADA);
          const imagens = {} as Imagens;
          for (const e of ESTILOS_DA_PLANTA) {
            const blob = await pngDaPlanta(d.desenhos[e], px);
            if (!vivo) return;
            const url = URL.createObjectURL(blob);
            urls.push(url);
            imagens[e] = { blob, url };
          }
          setProntos((m) => new Map(m).set(chaveDe(ti, pi), { imagens, unidades: d.unidades, comuns: d.comuns, comunsMm: d.comunsMm }));
        }
      }
    })()
      .catch((e: unknown) => vivo && setErro(e instanceof Error ? e.message : 'Não foi possível desenhar os pavimentos.'))
      .finally(() => vivo && setGerando(false));
    return () => {
      vivo = false;
      urls.forEach((u) => URL.revokeObjectURL(u));
    };
  }, [model, plano, rotuloDoUso, total]);

  const situacao = situacaoDoPredioNoEspelho(plano, gravadas);
  const motivo =
    total === 0
      ? MOTIVO_SEM_UNIDADE_LIGADA
      : erro
        ? `As imagens não foram geradas: ${erro}`
        : gerando
          ? 'Aguarde: os pavimentos ainda estão sendo desenhados.'
          : prontos.size === 0
            ? 'Nenhum pavimento com unidade ligada tem o que desenhar (parede ou cômodo).'
            : null;

  const enviar = async () => {
    setEnviando(true);
    const enviadas: string[] = [];
    try {
      for (const [ti, torre] of plano.torres.entries()) {
        const pavimentos = torre.pavimentos.flatMap((pav, pi) => {
          const p = prontos.get(chaveDe(ti, pi));
          if (!p) return [];
          const imagens = Object.fromEntries(ESTILOS_DA_PLANTA.map((e) => [e, p.imagens[e].blob])) as Record<EstiloDaPlanta, Blob>;
          return [{ andares: pav.andares, nome: pav.nome, elevacaoMm: pav.elevacaoMm, alturaMm: pav.alturaMm, imagens, unidades: p.unidades, comuns: p.comuns, comunsMm: p.comunsMm }];
        });
        if (pavimentos.length === 0) continue;
        await espelhoDeVendasService.gravarPlantaDoPredio({
          organizationId: empreendimento.organizationId,
          empreendimentoId: empreendimento.id,
          torreId: torre.torreId,
          torre: torre.torre,
          estudoId,
          assinatura: torre.assinatura,
          pavimentos,
          anteriores: gravadas.get(torre.torreId)?.arquivos ?? [],
        });
        enviadas.push(torre.torre);
      }
      showToast(`Planta dos andares enviada ao Espelho de Vendas de "${empreendimento.nome}": ${enviadas.join(', ')}.`);
      onEnviado();
      onFechar();
    } catch (e) {
      const texto = e instanceof Error ? e.message : 'Não foi possível enviar a planta dos andares.';
      showToast(enviadas.length ? `${texto} (já enviadas: ${enviadas.join(', ')})` : texto, 'error');
      if (enviadas.length) onEnviado();
    } finally {
      setEnviando(false);
    }
  };

  const situacaoDaTorre = (torreId: string, assinatura: string) => {
    const g = gravadas.get(torreId);
    if (!g) return 'nunca enviada';
    return g.assinatura === assinatura ? 'no Espelho, em dia' : 'no Espelho, desatualizada';
  };

  return (
    <Modal open onClose={onFechar} size="2xl" className="!max-w-[min(1100px,95vw)] !rounded-[10px]">
      <div className="flex items-center justify-between gap-3 px-4 py-3 border-b border-gray-100">
        <div className="min-w-0">
          <p className="text-sm font-semibold text-gray-900 truncate">Planta dos andares para o Espelho de Vendas</p>
          <p className="text-[13px] text-gray-500 truncate">{empreendimento.nome}</p>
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
        <p className="text-[13px] text-gray-600">
          Nos portais, cada andar ganha o botão "Planta do andar": a imagem do pavimento com as unidades pintadas pela situação (disponível, reservada, vendida). O pavimento-tipo é desenhado uma vez e serve a todos os andares dele.
          {situacao.tipo === 'MUDOU' ? ` Desatualizada no Espelho: ${situacao.desatualizadas.join(', ')}.` : ''}
        </p>

        {plano.torres.length > 0 && (
          <ul className="space-y-0.5 text-[13px] text-gray-800" data-testid="predio-resumo">
            {plano.torres.map((t) => {
              const andares = [...new Set(t.pavimentos.flatMap((p) => p.andares))];
              const unidades = t.pavimentos.reduce((s, p) => s + p.unidades.length, 0);
              return (
                <li key={t.torreId}>
                  <span className="font-medium">{t.torre}</span>: {t.pavimentos.length === 1 ? '1 pavimento desenhado' : `${t.pavimentos.length} pavimentos desenhados`} para {plural(andares.length, 'andar', 'andares')} ({textoDosAndares(andares)}), {plural(unidades, 'unidade', 'unidades')}
                  <span className="text-gray-500"> · {situacaoDaTorre(t.torreId, t.assinatura)}</span>
                </li>
              );
            })}
          </ul>
        )}

        {plano.semLigacao.length > 0 && (
          <div className="rounded-[6px] border border-amber-200 bg-amber-50 px-3 py-2 text-[13px] text-amber-900" data-testid="predio-sem-ligacao">
            <p className="font-medium">{plural(plano.semLigacao.length, 'unidade sem ligação', 'unidades sem ligação')} — fica{plano.semLigacao.length === 1 ? '' : 'm'} fora do Espelho:</p>
            <p>{nomesCurtos(plano.semLigacao)}.</p>
            <p className="text-xs">Motivo: {MOTIVO_SEM_LIGACAO}.</p>
          </div>
        )}
        {(plano.foraDoEnvio.length > 0 || plano.pavimentosFora.length > 0 || vazios.length > 0) && (
          <ul className="space-y-0.5 rounded-[6px] border border-gray-200 bg-gray-50 px-3 py-2 text-[13px] text-gray-700" data-testid="predio-fora-do-envio">
            {plano.foraDoEnvio.map((u) => (
              <li key={u.chave}>Unidade {u.numero} ({u.pavimento}): {u.motivo}.</li>
            ))}
            {plano.pavimentosFora.map((p) => (
              <li key={p.pavimento}>Pavimento {p.pavimento}: {p.motivo}.</li>
            ))}
            {vazios.map((v) => (
              <li key={v}>{v}: nada a desenhar (sem parede nem cômodo) — fica fora.</li>
            ))}
          </ul>
        )}

        {total > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="inline-flex rounded-[6px] border border-gray-200 bg-white p-0.5" role="group" aria-label="Estilo da prévia">
              {ESTILOS_DA_PLANTA.map((e) => (
                <Opcao key={e} ativo={estilo === e} onClick={() => setEstilo(e)}>
                  {ROTULO_DO_ESTILO[e]}
                </Opcao>
              ))}
            </div>
            {gerando && (
              <p className="flex items-center gap-2 text-[13px] text-gray-500" role="status">
                <Loader2 className="w-4 h-4 animate-spin" /> Desenhando os pavimentos… {prontos.size + vazios.length} de {total}
              </p>
            )}
          </div>
        )}

        {total > 0 && (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {plano.torres.flatMap((t, ti) =>
              t.pavimentos.map((pav, pi) => {
                const p = prontos.get(chaveDe(ti, pi));
                if (!p) return null;
                return (
                  <figure key={chaveDe(ti, pi)} className="rounded-[6px] border border-gray-200 bg-white p-2 space-y-1.5" data-testid="previa-do-pavimento">
                    <div className="relative">
                      <img src={p.imagens[estilo].url} alt={`${t.torre} · ${pav.nome} · ${ROTULO_DO_ESTILO[estilo]}`} className="block w-full h-auto" />
                      <svg viewBox="0 0 1 1" preserveAspectRatio="none" className="absolute inset-0 w-full h-full pointer-events-none" aria-hidden="true">
                        {p.unidades.flatMap((u, k) =>
                          u.poligonos.map((anel, j) => (
                            <polygon key={`${k}-${j}`} points={anel.map(([x, y]) => `${x},${y}`).join(' ')} fill="#2563eb" fillOpacity={0.12} stroke="#2563eb" strokeWidth={1} vectorEffect="non-scaling-stroke" />
                          )),
                        )}
                      </svg>
                    </div>
                    <figcaption className="text-xs text-gray-600">
                      <span className="font-medium text-gray-900">{t.torre} · {pav.nome}</span> — andares {textoDosAndares(pav.andares)} · {plural(pav.unidades.length, 'unidade marcada', 'unidades marcadas')}
                    </figcaption>
                  </figure>
                );
              }),
            )}
          </div>
        )}

        <div className="flex flex-wrap items-center justify-end gap-3 pt-1">
          {motivo && <p className="text-xs text-gray-600" data-testid="predio-motivo">{motivo}</p>}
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

export default EnviarPredioAoEspelho;

import React, { useMemo, useState } from 'react';
import DatabasePickerModal from '../DatabasePickerModal';
import {
  fasesDaEap,
  itemServeParaMedida,
  temPreco,
  type CandidatoDoCatalogo,
  type ResultadoDaSugestao,
  type SugestaoDoDePara,
} from '../../utils/blueprintSugestaoDeItem';
import { termoDeBuscaDaMedida } from '../../utils/blueprintCoberturaOrcamento';
import type { SugestaoConfirmada } from '../../services/blueprintBudgetService';
import type { WBSGroup } from '../../types';

const CAMPO = 'h-9 min-w-0 rounded-[6px] border border-gray-300 bg-white px-2 text-sm enabled:hover:border-gray-400';
const BOTAO = 'inline-flex h-9 items-center rounded-[6px] border border-gray-300 bg-white px-3 text-sm font-medium text-gray-700 hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-40';
const PRIMARIO = 'inline-flex h-9 items-center rounded-[6px] bg-blue-600 px-3 text-sm font-medium text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-40';

/** Chave do `<option>` de etapa: grupo e fase juntos (o mesmo nome de fase pode existir em dois grupos). */
const chaveDaEtapa = (budget_group: string, phase: string) => `${budget_group}\u0000${phase}`;

interface Escolha {
  marcada: boolean;
  item: CandidatoDoCatalogo | null;
  etapa: string;
  /** O item veio do catálogo pela mão do engenheiro — deixa de ser palpite. */
  aMao: boolean;
}

const fmtQtd = (n: number) => n.toLocaleString('pt-BR', { maximumFractionDigits: 2 });
const fmtPreco = (n: number | null | undefined) => (n == null ? '' : ` · ${n.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}`);

/**
 * SUGERIR E CONFIRMAR O DE-PARA (F3): a lista que o engenheiro confere. Cada medida chega com item (o primeiro
 * candidato do catálogo com unidade compatível) e etapa (a fase da EAP do orçamento pela família da medida); ele
 * desmarca, troca o item ou a etapa e confirma as marcadas de uma vez. Nada é gravado antes de "Confirmar".
 */
export default function SugestoesDoDePara({
  resultado,
  ocupado,
  onConfirmar,
  onFechar,
}: {
  resultado: ResultadoDaSugestao & { wbs: WBSGroup[] };
  ocupado: boolean;
  onConfirmar: (confirmadas: SugestaoConfirmada[]) => void;
  onFechar: () => void;
}) {
  const { sugestoes, puladas, wbs } = resultado;
  const [escolhas, setEscolhas] = useState<Record<string, Escolha>>(() =>
    Object.fromEntries(
      // Só o palpite FORTE já vem marcado; o fraco aparece para conferir, desmarcado.
      sugestoes.map((s) => [s.medidaId, { marcada: s.palpite === 'FORTE', item: s.item, etapa: chaveDaEtapa(s.etapa.budget_group, s.etapa.phase), aMao: false }]),
    ),
  );
  const [trocando, setTrocando] = useState<SugestaoDoDePara | null>(null);

  // As fases da EAP + as fases NOVAS sugeridas (a família, quando a EAP não tem equivalente).
  const etapas = useMemo(() => {
    const lista = fasesDaEap(wbs);
    for (const s of sugestoes) {
      if (s.etapa.nova && !lista.some((f) => f.budget_group === s.etapa.budget_group && f.phase === s.etapa.phase)) {
        lista.push({ budget_group: s.etapa.budget_group, phase: s.etapa.phase });
      }
    }
    return lista;
  }, [wbs, sugestoes]);
  const novas = new Set(sugestoes.filter((s) => s.etapa.nova).map((s) => chaveDaEtapa(s.etapa.budget_group, s.etapa.phase)));

  const mudar = (medidaId: string, parte: Partial<Escolha>) => setEscolhas((e) => ({ ...e, [medidaId]: { ...e[medidaId], ...parte } }));
  const marcadas = sugestoes.filter((s) => escolhas[s.medidaId]?.marcada && escolhas[s.medidaId]?.item);

  function confirmar() {
    onConfirmar(
      marcadas.map((s) => {
        const e = escolhas[s.medidaId];
        const [budget_group, phase] = e.etapa.split('\u0000');
        return { medidaId: s.medidaId, itemCode: e.item!.code, budget_group, phase };
      }),
    );
  }

  const motivoSemConfirmar = ocupado ? 'Aguarde: gravando' : marcadas.length === 0 ? 'Marque ao menos uma sugestão com item' : null;

  return (
    <div className="mt-2 rounded-[6px] border border-blue-200 bg-white p-3" data-testid="sugestoes-do-de-para">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-semibold text-slate-700">Sugestões de item · {sugestoes.length}</h3>
        <div className="flex items-center gap-2">
          <button type="button" className={BOTAO} onClick={onFechar} disabled={ocupado} title={ocupado ? 'Aguarde: gravando' : undefined}>
            Descartar
          </button>
          <span title={motivoSemConfirmar ?? 'Grava o de-para da organização com a etapa e refaz a prévia'}>
            <button type="button" className={PRIMARIO} onClick={confirmar} disabled={!!motivoSemConfirmar}>
              Confirmar selecionadas ({marcadas.length})
            </button>
          </span>
        </div>
      </div>
      <p className="mt-1 text-xs text-slate-500">
        Item: o primeiro do catálogo com unidade que casa com a medida, no preço do orçamento de destino. Etapa: a fase da
        EAP do orçamento pela família da medida. Confira antes — o de-para vale para a organização inteira.
      </p>

      {sugestoes.length === 0 ? (
        <p className="mt-2 text-xs text-slate-500">Nenhuma medida para sugerir.</p>
      ) : (
        <ul className="mt-2 divide-y divide-slate-100">
          {sugestoes.map((s) => {
            const e = escolhas[s.medidaId];
            const naoCasa = e.item && !itemServeParaMedida(e.item, s.dimensao);
            return (
              <li key={s.medidaId} className="flex flex-wrap items-center gap-2 py-2" data-testid={`sugestao-${s.medidaId}`}>
                <span title={e.item ? undefined : 'Sem item: escolha um em "Escolher item"'}>
                  <input
                    type="checkbox"
                    className="h-4 w-4"
                    checked={e.marcada && !!e.item}
                    disabled={!e.item || ocupado}
                    onChange={(ev) => mudar(s.medidaId, { marcada: ev.target.checked })}
                    aria-label={`Confirmar ${s.rotulo}`}
                  />
                </span>
                <div className="min-w-0 flex-[1_1_16rem]">
                  <p className="text-sm font-medium text-slate-800">
                    {s.rotulo}{' '}
                    <span className="font-normal tabular-nums text-slate-600">
                      {fmtQtd(s.quantidade)} {s.dimensao.toLowerCase()}
                    </span>
                  </p>
                  {e.item ? (
                    <p className="truncate text-xs text-slate-700" title={e.item.description}>
                      {e.item.code} · {e.item.description} · {e.item.unit}
                      {fmtPreco(e.item.price)}
                    </p>
                  ) : (
                    <p className="text-xs text-amber-700">Sem sugestão: {s.semItemPorque}.</p>
                  )}
                  {e.item && s.palpite === 'FRACO' && !e.aMao && (
                    <p className="text-xs text-slate-500">Palpite fraco: {s.fracoPorque ?? 'confira o item'} — confira antes de marcar.</p>
                  )}
                  {e.item && !temPreco(e.item) && (
                    <p className="text-xs text-amber-700">Sem preço na referência do orçamento: a linha entraria com R$ 0.</p>
                  )}
                  {naoCasa && (
                    <p className="text-xs text-amber-700">
                      O item é cotado em {e.item!.unit} e a medida em {s.dimensao.toLowerCase()}: sem equivalência cadastrada, a
                      prévia recusa a linha.
                    </p>
                  )}
                </div>
                <button type="button" className={BOTAO} onClick={() => setTrocando(s)} disabled={ocupado} title={ocupado ? 'Aguarde: gravando' : undefined}>
                  {e.item ? 'Trocar item' : 'Escolher item'}
                </button>
                <select
                  className={`${CAMPO} w-full`}
                  value={e.etapa}
                  onChange={(ev) => mudar(s.medidaId, { etapa: ev.target.value })}
                  disabled={ocupado}
                  aria-label={`Etapa de ${s.rotulo}`}
                >
                  {etapas.map((f) => {
                    const k = chaveDaEtapa(f.budget_group, f.phase);
                    return (
                      <option key={k} value={k}>
                        {f.budget_group} › {f.phase}
                        {novas.has(k) ? ' (nova)' : ''}
                      </option>
                    );
                  })}
                </select>
              </li>
            );
          })}
        </ul>
      )}

      {puladas.length > 0 && (
        <p className="mt-2 text-xs text-slate-500" data-testid="sugestoes-puladas">
          Fora da sugestão, para não contar duas vezes:{' '}
          {puladas.map((p) => `${p.rotulo} (${p.porque})`).join('; ')}.
        </p>
      )}

      <DatabasePickerModal
        isOpen={trocando !== null}
        onClose={() => setTrocando(null)}
        title={trocando ? `Item para "${trocando.rotulo}"` : 'Item'}
        subtitle="A unidade do item tem de casar com a dimensão da medida — a prévia recusa o que não casar."
        termoInicial={trocando ? termoDeBuscaDaMedida(trocando.medidaId, trocando.rotulo) : undefined}
        onSelect={(item) => {
          const alvo = trocando;
          setTrocando(null);
          if (alvo) {
            mudar(alvo.medidaId, {
              item: { code: item.code, description: item.description, unit: item.unit, price: item.price, type: item.type },
              marcada: true,
              aMao: true,
            });
          }
        }}
      />
    </div>
  );
}

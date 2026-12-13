/**
 * O CARTÃO DO PRÉDIO DO MAPA (13/12/2026, fase 3 de docs/planos/2026-12-13-vizinhos-do-mapa-overture.md): clicar num
 * prédio do mapa no 3D da Planta (o da Maquete ou o do sol) abre isto sobre o 3D — a altura que ele tem e de onde
 * veio, o campo para corrigir à mão e "Voltar à do mapa". É o ÚNICO lugar onde se corrige a altura de um prédio do
 * mapa; a gaveta de Insolação só conta quantos foram corrigidos.
 */
import React, { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import { ALTURA_MAXIMA_M, ALTURA_MINIMA_M, type OrigemDaAltura, type PredioDoMapa } from '../../utils/blueprintPrediosDoMapa';

const m = (v: number) => `${String(Math.round(v * 10) / 10).replace('.', ',')} m`;

const DE_ONDE: Record<Exclude<OrigemDaAltura, 'MANUAL'>, string> = {
  MAPA: 'a altura do mapa',
  ANDARES: 'pelos andares do mapa',
  ESTIMADA: 'estimada pela área (o mapa não tem a altura)',
};
const CURTO: Record<Exclude<OrigemDaAltura, 'MANUAL'>, string> = { MAPA: 'do mapa', ANDARES: 'pelos andares', ESTIMADA: 'estimada' };

/** O número digitado ("12,5" ou "12.5") → metros; vazio ou torto = null. */
const lerMetros = (t: string): number | null => {
  const n = Number(t.trim().replace(',', '.'));
  return t.trim() && Number.isFinite(n) ? n : null;
};

export interface CartaoDoPredioDoMapaProps {
  predio: PredioDoMapa;
  /** Área do contorno (todas as peças), m². */
  areaM2: number;
  /** Grava (`null` = voltar à do mapa) e devolve; lança com a frase para a tela. */
  onCorrigir: (alturaM: number | null) => Promise<unknown>;
  onFechar: () => void;
}

export default function CartaoDoPredioDoMapa({ predio, areaM2, onCorrigir, onFechar }: CartaoDoPredioDoMapaProps) {
  const [texto, setTexto] = useState(String(predio.alturaM).replace('.', ','));
  const [gravando, setGravando] = useState(false);
  const [resultado, setResultado] = useState<{ ok: boolean; texto: string } | null>(null);
  // Outro prédio clicado (ou a altura gravada voltou do banco): o campo mostra a de agora.
  useEffect(() => setTexto(String(predio.alturaM).replace('.', ',')), [predio.id, predio.alturaM]);
  useEffect(() => setResultado(null), [predio.id]);

  const manual = predio.origemDaAltura === 'MANUAL';
  const origem = predio.origemDaAltura === 'MANUAL'
    ? `corrigida à mão${predio.alturaDoMapa ? `; o mapa dá ${m(predio.alturaDoMapa.alturaM)}, ${CURTO[predio.alturaDoMapa.origem]}` : ''}`
    : DE_ONDE[predio.origemDaAltura];
  const nova = lerMetros(texto);
  const motivoGravar =
    nova == null
      ? 'Digite a altura em metros.'
      : nova < ALTURA_MINIMA_M || nova > ALTURA_MAXIMA_M
        ? `A altura precisa estar entre ${ALTURA_MINIMA_M} e ${ALTURA_MAXIMA_M} m.`
        : Math.round(nova * 10) / 10 === predio.alturaM
          ? 'É a altura que ele já tem.'
          : null;

  const corrigir = async (alturaM: number | null) => {
    setGravando(true);
    setResultado(null);
    try {
      await onCorrigir(alturaM);
      setResultado({ ok: true, texto: alturaM == null ? 'Voltou à altura do mapa.' : `Altura gravada: ${m(alturaM)}.` });
    } catch (e) {
      setResultado({ ok: false, texto: `Não gravou: ${e instanceof Error ? e.message : String(e)}.` });
    } finally {
      setGravando(false);
    }
  };

  return (
    <div
      className="rounded-[8px] border border-slate-200 bg-white p-3 text-xs shadow-lg"
      role="dialog"
      aria-label="Prédio do mapa"
      data-testid="cartao-predio-do-mapa"
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          e.stopPropagation();
          onFechar();
        }
      }}
    >
      <div className="flex items-start justify-between gap-2">
        <div>
          <p className="text-sm font-medium text-slate-800">{predio.nome ?? 'Prédio do mapa'}</p>
          <p className="text-slate-600">
            {areaM2 > 0 ? `${Math.round(areaM2)} m² de contorno` : 'Contorno do mapa'}
            {predio.classe ? ` · ${predio.classe}` : ''}
          </p>
        </div>
        <button type="button" onClick={onFechar} aria-label="Fechar" title="Fechar (Esc)" className="rounded p-0.5 text-slate-500 hover:bg-slate-100 hover:text-slate-800">
          <X className="h-4 w-4" />
        </button>
      </div>
      <p className="mt-2 text-slate-700" data-testid="altura-do-predio">
        Altura: <strong>{m(predio.alturaM)}</strong> — {origem}.
      </p>
      <form
        className="mt-2 flex items-end gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (!motivoGravar && nova != null) void corrigir(nova);
        }}
      >
        <label className="flex flex-1 flex-col gap-1 text-slate-700">
          Altura (m)
          <input
            type="text"
            inputMode="decimal"
            value={texto}
            onChange={(e) => setTexto(e.target.value)}
            className="h-9 w-full rounded-[6px] border border-gray-300 bg-white px-2 text-sm text-slate-900 outline-none focus:border-blue-500"
            data-testid="campo-altura-do-predio"
            autoFocus
          />
        </label>
        <button
          type="submit"
          disabled={gravando || !!motivoGravar}
          title={motivoGravar ?? 'Grava esta altura no estudo: vale na Maquete, no sol e no próximo envio ao Espelho'}
          className="h-9 rounded-[6px] bg-blue-600 px-3 text-xs font-medium text-white hover:bg-blue-700 disabled:opacity-50"
          data-testid="gravar-altura-do-predio"
        >
          {gravando ? 'Gravando…' : 'Gravar altura'}
        </button>
      </form>
      <button
        type="button"
        disabled={gravando || !manual}
        title={manual ? 'Desfaz a correção e volta à altura que o mapa dá' : 'A altura não foi corrigida à mão: já é a do mapa.'}
        onClick={() => void corrigir(null)}
        className="mt-2 h-7 rounded-[6px] border border-slate-300 bg-white px-2 text-xs font-medium text-gray-700 hover:bg-slate-50 disabled:opacity-50"
        data-testid="voltar-altura-do-mapa"
      >
        Voltar à do mapa
      </button>
      {resultado && (
        <p className={`mt-2 text-[11px] ${resultado.ok ? 'text-slate-700' : 'text-red-700'}`} role={resultado.ok ? 'status' : 'alert'} data-testid="resultado-altura-do-predio">
          {resultado.texto}
        </p>
      )}
      <p className="mt-2 text-[11px] text-slate-500">Vale na Maquete e no sol da Planta; no Espelho 3D, depois de enviar o entorno de novo.</p>
    </div>
  );
}

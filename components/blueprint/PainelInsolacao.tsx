/**
 * GAVETA "Insolação e ventilação" (19/09/2026, E5.1). Controles do instante
 * (data de referência ou data livre, HORA SOLAR, latitude — da georreferência
 * ou suposta), o entorno (vizinhos por divisa: altura, afastamento,
 * profundidade), o toggle do sol no 3D, e a tabela por ambiente: fachadas com
 * janela e horas de sol em 21/06, 21/03 e 21/12, horas do ambiente, ventilação
 * cruzada e "sol agora". Clique na linha seleciona a etiqueta. Só leitura do
 * desenho; data, hora e latitude suposta são do navegador — os VIZINHOS são do
 * ESTUDO desde a M5b do Estudo de Massa (`blueprint_study_entorno`).
 *
 * ESPELHO DE VENDAS 3D (E4, 04/12/2026): "Enviar entorno ao Espelho 3D" grava no Empreendimento a latitude, o norte
 * e os vizinhos já resolvidos em prismas — o sol do lugar e os vizinhos que o corretor, o investidor e o comprador
 * veem. Mostra a situação (nunca enviado / em dia / o desenho mudou), como o contorno da torre (F1b).
 *
 * PRÉDIOS DO MAPA (13/12/2026, fase 1 de docs/planos/2026-12-13-vizinhos-do-mapa-overture.md): "Buscar prédios do
 * mapa" traz do Overture Maps os contornos em volta do terreno, com a altura do mapa ou estimada, e grava no estudo.
 */
import React, { useMemo, useState } from 'react';
import { AlertTriangle, Plus, Sun, Trash2 } from 'lucide-react';
import type { BoundaryPapel, ObjectId } from '../../utils/blueprintKernel';
import {
  DATAS_DE_REFERENCIA,
  diaDoAno,
  LATITUDE_PADRAO,
  orientacaoDoSol,
  posicaoSolar,
  resumirInsolacao,
  ROTULO_DO_LADO,
  type DataDeReferencia,
  type InsolacaoDoAmbiente,
  type VizinhoDoEntorno,
} from '../../utils/blueprintInsolacao';
import {
  ALTURA_ESTIMADA_GRANDE_M,
  ALTURA_ESTIMADA_M,
  ALTURA_ESTIMADA_PEQUENO_M,
  AREA_GRANDE_M2,
  AREA_PEQUENO_M2,
  contarPorOrigem,
  RAIO_DOS_PREDIOS_M,
  RAIO_NO_ESPELHO_M,
  RAIO_NO_SOL_DA_PLANTA_M,
  type PrediosDoMapa,
} from '../../utils/blueprintPrediosDoMapa';

export interface HipotesesDeInsolacao {
  /** 'YYYY-MM-DD'. */
  data: string;
  horaSolar: number;
  /** Latitude usada quando o estudo não tem georreferência. */
  latitudeManual: number;
  vizinhos: VizinhoDoEntorno[];
  solNo3d: boolean;
}

export const HIPOTESES_DE_INSOLACAO_PADRAO: HipotesesDeInsolacao = {
  data: DATAS_DE_REFERENCIA.INVERNO.data,
  horaSolar: 9,
  latitudeManual: LATITUDE_PADRAO,
  vizinhos: [],
  solNo3d: true,
};

interface Props {
  hipoteses: HipotesesDeInsolacao;
  onHipoteses: (h: HipotesesDeInsolacao) => void;
  /** Latitude da georreferência do estudo, quando há. */
  latitudeDoEstudo: number | null;
  norteGraus: number | null;
  analise: InsolacaoDoAmbiente[];
  /** Mínimo de horas de sol da zona (E3.1), quando declarado. */
  insolacaoMinimaH: number | null;
  temLote: boolean;
  nomeDoPavimento: string;
  onSelecionar: (etiquetaId: ObjectId) => void;
  /** M5b: de onde vêm os vizinhos — gravados no estudo, ou só nesta sessão (sem a tabela). */
  entorno?: { gravadoNoEstudo: boolean; persistenciaIndisponivel: boolean; erroDeGravacao: string | null };
  /** Vizinhos que este navegador guardava do jeito antigo (chave global), para trazer ao estudo. */
  vizinhosDoNavegador?: number;
  onTrazerDoNavegador?: () => void;
  /** E4: o entorno no Espelho de Vendas 3D do Empreendimento ligado ao estudo. Ausente = a seção não aparece. */
  espelho?: EntornoNoEspelho;
  /** Os prédios do mapa (Overture) gravados no estudo e a busca. Ausente = a seção não aparece. */
  prediosDoMapa?: PrediosDoMapaNoEntorno;
}

export interface PrediosDoMapaNoEntorno {
  dados: PrediosDoMapa | null;
  /** Por que não dá para buscar (sem georreferência, carregando…); null = dá. */
  motivo: string | null;
  /** Busca, grava e devolve a frase do resultado. */
  onBuscar: () => Promise<string>;
}

export interface EntornoNoEspelho {
  /** O Empreendimento que recebe; null = o estudo não está ligado a nenhum. */
  empreendimento: string | null;
  /** Por que não dá para enviar (sem norte, sem latitude, carregando…); null = dá. */
  motivo: string | null;
  situacao: 'NUNCA' | 'EM_DIA' | 'MUDOU' | 'CARREGANDO';
  enviadoEm: string | null;
  vizinhos: number;
  onEnviar: () => Promise<string>;
}

/** "04/12/2026 14:32". */
const quandoFoi = (iso: string) => {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
};

function EntornoNoEspelho3D({ espelho }: { espelho: EntornoNoEspelho }) {
  const [enviando, setEnviando] = useState(false);
  const [resultado, setResultado] = useState<{ ok: boolean; texto: string } | null>(null);
  const emDia = espelho.situacao === 'EM_DIA';
  const motivo = espelho.motivo ?? (emDia ? 'O Espelho 3D já tem o entorno deste desenho — nada a enviar.' : null);
  const situacao = !espelho.empreendimento
    ? 'o estudo não está ligado a um Empreendimento.'
    : espelho.situacao === 'CARREGANDO'
      ? 'conferindo o que o Empreendimento tem gravado…'
      : espelho.situacao === 'EM_DIA'
        ? `o "${espelho.empreendimento}" tem o sol e os ${espelho.vizinhos} vizinho(s) deste desenho${espelho.enviadoEm ? ` (enviado em ${quandoFoi(espelho.enviadoEm)})` : ''}.`
        : espelho.situacao === 'MUDOU'
          ? `o desenho mudou desde o último envio${espelho.enviadoEm ? ` (${quandoFoi(espelho.enviadoEm)})` : ''} — os portais mostram o entorno antigo.`
          : `o entorno nunca foi enviado ao "${espelho.empreendimento}" — os portais não oferecem o sol do lugar.`;
  return (
    <div className="rounded-[6px] border border-slate-200 px-3 py-2 text-xs" data-testid="entorno-no-espelho">
      <p className="text-slate-700">
        <span className="font-medium">Espelho de Vendas 3D:</span> {situacao}
      </p>
      <button
        type="button"
        disabled={enviando || !!motivo}
        title={motivo ?? 'Grava no Empreendimento a latitude, o norte e os vizinhos: o sol do lugar e os prédios vizinhos no espelho dos portais'}
        onClick={async () => {
          setEnviando(true);
          setResultado(null);
          try {
            setResultado({ ok: true, texto: await espelho.onEnviar() });
          } catch (e) {
            setResultado({ ok: false, texto: e instanceof Error ? e.message : String(e) });
          } finally {
            setEnviando(false);
          }
        }}
        className="mt-1.5 rounded-md border border-slate-300 bg-white px-2 py-1 text-xs font-medium text-slate-800 hover:border-slate-500 disabled:border-slate-200 disabled:text-slate-400"
        data-testid="enviar-entorno"
      >
        {enviando ? 'Enviando…' : 'Enviar entorno ao Espelho 3D'}
      </button>
      {espelho.motivo && <p className="mt-1 text-[11px] text-amber-800" data-testid="enviar-entorno-motivo">{espelho.motivo}</p>}
      {resultado && (
        <p className={`mt-1 text-[11px] ${resultado.ok ? 'text-slate-700' : 'text-red-700'}`} role={resultado.ok ? 'status' : 'alert'} data-testid="entorno-resultado">
          {resultado.texto}
        </p>
      )}
    </div>
  );
}

const m = (v: number) => `${String(v).replace('.', ',')} m`;

function PrediosDoMapaNoEntornoBloco({ predios }: { predios: PrediosDoMapaNoEntorno }) {
  const [buscando, setBuscando] = useState(false);
  const [resultado, setResultado] = useState<{ ok: boolean; texto: string } | null>(null);
  const d = predios.dados;
  const c = d ? contarPorOrigem(d) : null;
  const regra = `${m(ALTURA_ESTIMADA_M)}; ${m(ALTURA_ESTIMADA_PEQUENO_M)} abaixo de ${AREA_PEQUENO_M2} m²; ${m(ALTURA_ESTIMADA_GRANDE_M)} acima de ${AREA_GRANDE_M2} m²`;
  return (
    <div className="mt-1 rounded-[6px] bg-slate-50 px-2 py-1.5 text-xs" data-testid="predios-do-mapa">
      <div className="flex items-center justify-between gap-2">
        <p className="font-medium text-slate-700">Prédios do mapa</p>
        <button
          type="button"
          disabled={buscando || !!predios.motivo}
          title={predios.motivo ?? `Busca no Overture Maps os prédios num raio de ${RAIO_DOS_PREDIOS_M} m em volta do terreno e grava no estudo`}
          onClick={async () => {
            setBuscando(true);
            setResultado(null);
            try {
              setResultado({ ok: true, texto: await predios.onBuscar() });
            } catch (e) {
              setResultado({ ok: false, texto: `Os prédios não vieram: ${e instanceof Error ? e.message : String(e)}.` });
            } finally {
              setBuscando(false);
            }
          }}
          className="inline-flex h-7 items-center gap-1 rounded-[6px] border border-slate-300 bg-white px-2 text-xs font-medium text-gray-700 hover:bg-slate-50 disabled:opacity-50"
          data-testid="buscar-predios-do-mapa"
        >
          {buscando ? 'Buscando…' : d ? 'Buscar de novo' : 'Buscar prédios do mapa'}
        </button>
      </div>
      {d && c ? (
        <>
          <p className="mt-1 text-slate-700" data-testid="predios-do-mapa-resumo">
            <strong>{d.predios.length}</strong> prédio(s) num raio de {d.raioM} m: {c.MAPA} com a altura do mapa, {c.ANDARES} pelos andares, {c.ESTIMADA} com a altura estimada ({regra})
            {c.MANUAL > 0 ? `, ${c.MANUAL} corrigido(s) à mão` : ''}. Overture {d.release}, buscados em {quandoFoi(d.buscadoEm)}.
          </p>
          <p className="mt-1 text-slate-600" data-testid="predios-do-mapa-uso">
            Usados na Maquete (todos), no sol desta gaveta (até {RAIO_NO_SOL_DA_PLANTA_M} m do lote) e no Espelho 3D (até {RAIO_NO_ESPELHO_M} m, ao enviar o entorno). O prédio de dentro do lote fica de fora. Para corrigir a altura de um, clique nele no 3D.
          </p>
        </>
      ) : (
        <p className="mt-1 text-slate-600">
          Nenhum prédio do mapa neste estudo. A busca traz os contornos do Overture Maps num raio de {RAIO_DOS_PREDIOS_M} m em volta do terreno, com a altura do mapa ou estimada ({regra}), e grava no estudo.
        </p>
      )}
      {predios.motivo && <p className="mt-1 text-[11px] text-amber-800" data-testid="buscar-predios-motivo">{predios.motivo}</p>}
      {resultado && (
        <p className={`mt-1 text-[11px] ${resultado.ok ? 'text-slate-700' : 'text-red-700'}`} role={resultado.ok ? 'status' : 'alert'} data-testid="predios-do-mapa-resultado">
          {resultado.texto}
        </p>
      )}
      {d && <p className="mt-1 text-[11px] text-slate-500">{d.atribuicao}</p>}
    </div>
  );
}

const h = (v: number) => `${v.toFixed(2).replace('.', ',')} h`;
const LADOS: BoundaryPapel[] = ['FRENTE', 'FUNDOS', 'LATERAL_DIREITA', 'LATERAL_ESQUERDA'];

export default function PainelInsolacao({ hipoteses, onHipoteses, latitudeDoEstudo, norteGraus, analise, insolacaoMinimaH, temLote, nomeDoPavimento, onSelecionar, entorno, vizinhosDoNavegador = 0, onTrazerDoNavegador, espelho, prediosDoMapa }: Props) {
  const latitude = latitudeDoEstudo ?? hipoteses.latitudeManual;
  const dia = diaDoAno(hipoteses.data);
  const sol = useMemo(() => posicaoSolar(latitude, dia, hipoteses.horaSolar), [latitude, dia, hipoteses.horaSolar]);
  const resumo = useMemo(() => resumirInsolacao(analise, insolacaoMinimaH), [analise, insolacaoMinimaH]);
  const set = (mudanca: Partial<HipotesesDeInsolacao>) => onHipoteses({ ...hipoteses, ...mudanca });
  const dataDeReferencia = (Object.keys(DATAS_DE_REFERENCIA) as DataDeReferencia[]).find((k) => DATAS_DE_REFERENCIA[k].data === hipoteses.data) ?? '';
  const campo = 'h-8 rounded-[6px] border border-gray-300 bg-white px-2 text-xs enabled:hover:border-gray-400';

  return (
    <div className="space-y-4" data-testid="tarefa-insolacao">
      {/* ── Instante ── */}
      <div className="rounded-[6px] border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-700" data-testid="instante-solar">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          <label className="flex items-center gap-1">
            Data
            <select value={dataDeReferencia} onChange={(e) => e.target.value && set({ data: DATAS_DE_REFERENCIA[e.target.value as DataDeReferencia].data })} aria-label="Data de referência" className={campo}>
              <option value="">outra…</option>
              {(Object.keys(DATAS_DE_REFERENCIA) as DataDeReferencia[]).map((k) => (
                <option key={k} value={k}>{DATAS_DE_REFERENCIA[k].rotulo}</option>
              ))}
            </select>
            <input type="date" value={hipoteses.data} onChange={(e) => e.target.value && set({ data: e.target.value })} aria-label="Data da insolação" className={campo} />
          </label>
          <label className="flex items-center gap-1">
            Hora solar
            <input type="range" min={5} max={19} step={0.5} value={hipoteses.horaSolar} onChange={(e) => set({ horaSolar: Number(e.target.value) })} aria-label="Hora solar" className="w-32" />
            <span className="w-12 tabular-nums" data-testid="hora-solar">{hipoteses.horaSolar.toFixed(1).replace('.', ',')} h</span>
          </label>
          <label className="flex items-center gap-1">
            Latitude
            <input
              type="number"
              step={0.01}
              value={latitude}
              disabled={latitudeDoEstudo != null}
              onChange={(e) => Number.isFinite(Number(e.target.value)) && set({ latitudeManual: Number(e.target.value) })}
              aria-label="Latitude (graus, negativa ao sul)"
              className={`${campo} w-24 text-right tabular-nums disabled:bg-slate-100`}
            />
          </label>
          <label className="ml-auto inline-flex items-center gap-1">
            <input type="checkbox" checked={hipoteses.solNo3d} onChange={(e) => set({ solNo3d: e.target.checked })} aria-label="Sol e sombras no 3D" className="h-3.5 w-3.5 rounded border-slate-300" />
            <Sun className="h-3.5 w-3.5 text-amber-500" /> Sol e sombras no 3D
          </label>
        </div>
        <p className="mt-1.5" data-testid="posicao-do-sol">
          {sol.alturaGraus >= 0 ? (
            <>
              Sol a <strong>{sol.alturaGraus.toFixed(0)}°</strong> de altura, azimute <strong>{sol.azimuteGraus.toFixed(0)}°</strong> ({orientacaoDoSol(sol)})
            </>
          ) : (
            <>Sol abaixo do horizonte a esta hora.</>
          )}
          {' · '}
          {latitudeDoEstudo != null ? `latitude da georreferência (${latitudeDoEstudo.toFixed(2).replace('.', ',')}°)` : <span className="text-amber-800">latitude SUPOSTA — georreferencie o estudo (Terreno › Dados do lote)</span>}
          {' · '}
          {norteGraus == null ? 'norte = +Y do desenho' : `norte girado ${norteGraus}°`}
        </p>
        <p className="mt-0.5 text-[11px] text-slate-500">
          Hora SOLAR (meio-dia = sol no meridiano), não a do relógio. Horas de sol contadas a cada 15 min em cada fachada com janela, a 1,20 m do piso, descontando a sombra do entorno declarado e dos prédios do mapa (até {RAIO_NO_SOL_DA_PLANTA_M} m do lote); a sombra
          da própria edificação não entra na conta (o 3D a mostra).
        </p>
      </div>

      {/* ── Resumo ── */}
      <div className="text-xs text-slate-700" data-testid="resumo-da-insolacao">
        <strong>{resumo.ambientes} ambiente(s)</strong>, {resumo.comJanela} com janela · ventilação cruzada em <strong>{resumo.comVentilacaoCruzada}</strong>
        {insolacaoMinimaH != null && <> · mínimo da zona: {insolacaoMinimaH} h de sol no inverno</>}
        {resumo.semSolNoInverno.length > 0 && (
          <p className="mt-1 flex items-center gap-1 text-red-700">
            <AlertTriangle className="h-3.5 w-3.5" /> {insolacaoMinimaH != null ? `Abaixo do mínimo em 21/06` : 'Sem sol algum em 21/06'}: {resumo.semSolNoInverno.map((a) => `${a.rotulo} (${h(a.horas.INVERNO)})`).join(', ')}.
          </p>
        )}
        {resumo.semVentilacaoCruzada.length > 0 && (
          <p className="mt-1 flex items-center gap-1 text-amber-800">
            <AlertTriangle className="h-3.5 w-3.5" /> Sem ventilação cruzada: {resumo.semVentilacaoCruzada.map((a) => `${a.rotulo} (${a.ventilacao.motivo})`).join('; ')}.
          </p>
        )}
      </div>

      {/* ── Por ambiente ── */}
      <div className="overflow-x-auto">
        <table className="w-full text-xs" data-testid="tabela-de-insolacao">
          <thead>
            <tr className="text-left text-slate-500">
              <th className="py-1 pr-2 font-medium">Ambiente</th>
              <th className="py-1 pr-2 font-medium">Fachadas com janela (h de sol 21/06 · 21/03 · 21/12)</th>
              <th className="py-1 pr-2 text-right font-medium">Sol 21/06</th>
              <th className="py-1 pr-2 text-right font-medium">Sol 21/12</th>
              <th className="py-1 pr-2 font-medium">Ventilação cruzada</th>
              <th className="py-1 pr-2 font-medium">Agora</th>
            </tr>
          </thead>
          <tbody>
            {analise.map((a) => {
              const comJanela = a.fachadas.filter((f) => f.janelas > 0);
              const abaixo = a.temJanela && (insolacaoMinimaH != null ? a.horas.INVERNO < insolacaoMinimaH : a.horas.INVERNO === 0);
              return (
                <tr key={a.spaceId} className={`border-t border-slate-100 ${a.etiquetaId ? 'cursor-pointer hover:bg-blue-50' : ''}`} onClick={() => a.etiquetaId && onSelecionar(a.etiquetaId)} aria-label={`Ambiente ${a.rotulo}`}>
                  <td className="py-1 pr-2 font-medium text-gray-800">{a.rotulo}</td>
                  <td className="py-1 pr-2 text-slate-700">
                    {comJanela.length === 0 ? <span className="text-slate-400">sem janela</span> : comJanela.map((f) => `${f.orientacao} (${f.janelas} jan.): ${f.horas.INVERNO.toFixed(1).replace('.', ',')} · ${f.horas.EQUINOCIO.toFixed(1).replace('.', ',')} · ${f.horas.VERAO.toFixed(1).replace('.', ',')}`).join(' — ')}
                  </td>
                  <td className={`py-1 pr-2 text-right tabular-nums ${abaixo ? 'font-medium text-red-700' : 'text-slate-700'}`}>{a.temJanela ? h(a.horas.INVERNO) : '—'}</td>
                  <td className="py-1 pr-2 text-right tabular-nums text-slate-700">{a.temJanela ? h(a.horas.VERAO) : '—'}</td>
                  <td className={`py-1 pr-2 ${a.ventilacao.cruzada ? 'text-emerald-700' : 'text-slate-600'}`} title={a.ventilacao.motivo}>
                    {a.ventilacao.cruzada ? `sim (${a.ventilacao.orientacoes.join('/')})` : `não — ${a.ventilacao.motivo}`}
                  </td>
                  <td className="py-1 pr-2">
                    {a.agora === 'SOL' ? <span className="rounded bg-amber-100 px-1 text-amber-800">sol</span> : a.agora === 'SOMBRA' ? <span className="rounded bg-slate-200 px-1 text-slate-700">sombra</span> : a.agora === 'NOITE' ? <span className="text-slate-400">noite</span> : <span className="text-slate-400">—</span>}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        {analise.length === 0 && <p className="py-3 text-xs text-slate-500">Sem ambientes fechados em {nomeDoPavimento}.</p>}
      </div>

      {/* ── Entorno ── */}
      <div className="rounded-[6px] border border-slate-200 px-3 py-2" data-testid="entorno">
        <div className="flex items-center justify-between">
          <p className="text-xs font-medium text-slate-700">Entorno — vizinhos que fazem sombra</p>
          <button
            type="button"
            disabled={!temLote}
            title={temLote ? undefined : 'Desenhe as divisas do lote primeiro'}
            onClick={() => set({ vizinhos: [...hipoteses.vizinhos, { id: `v${Date.now().toString(36)}`, lado: 'LATERAL_DIREITA', alturaM: 9, afastamentoM: 1.5, profundidadeM: 12 }] })}
            className="inline-flex h-7 items-center gap-1 rounded-[6px] border border-slate-300 bg-white px-2 text-xs font-medium text-gray-700 hover:bg-slate-50 disabled:opacity-50"
            data-testid="novo-vizinho"
          >
            <Plus className="h-3.5 w-3.5" /> Vizinho
          </button>
        </div>
        {!temLote && <p className="mt-1 text-[11px] text-amber-800">Desenhe as divisas do lote (Terreno) para posicionar vizinhos por lado.</p>}
        {prediosDoMapa && <PrediosDoMapaNoEntornoBloco predios={prediosDoMapa} />}
        {entorno && (
          <p className="mt-1 text-[11px] text-slate-500" data-testid="origem-do-entorno">
            {entorno.persistenciaIndisponivel
              ? 'Os vizinhos valem só nesta sessão: a tabela do entorno não está disponível.'
              : entorno.erroDeGravacao
                ? <span className="text-red-700">Os vizinhos não foram gravados: {entorno.erroDeGravacao}</span>
                : 'Os vizinhos são do estudo: quem abrir o estudo vê os mesmos, e o Estudo de massa os usa na sombra.'}
          </p>
        )}
        {vizinhosDoNavegador > 0 && hipoteses.vizinhos.length === 0 && onTrazerDoNavegador && (
          <p className="mt-1 rounded-[6px] bg-amber-50 px-2 py-1 text-[11px] text-amber-900" data-testid="vizinhos-do-navegador">
            Este navegador guardava {vizinhosDoNavegador} vizinho(s) do jeito antigo (valiam para todos os estudos).{' '}
            <button type="button" onClick={onTrazerDoNavegador} className="font-medium text-blue-700 hover:underline">
              Trazer para este estudo
            </button>
          </p>
        )}
        {hipoteses.vizinhos.length > 0 && (
          <table className="mt-1 w-full text-xs">
            <thead>
              <tr className="text-left text-slate-500">
                <th className="py-0.5 pr-2 font-medium">Lado</th>
                <th className="py-0.5 pr-2 font-medium">Altura (m)</th>
                <th className="py-0.5 pr-2 font-medium">Afast. da divisa (m)</th>
                <th className="py-0.5 pr-2 font-medium">Profundidade (m)</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {hipoteses.vizinhos.map((v, i) => {
                const mudar = (m: Partial<VizinhoDoEntorno>) => set({ vizinhos: hipoteses.vizinhos.map((x, k) => (k === i ? { ...x, ...m } : x)) });
                return (
                  <tr key={v.id} className="border-t border-slate-100">
                    <td className="py-0.5 pr-2">
                      <select value={v.lado} onChange={(e) => mudar({ lado: e.target.value as BoundaryPapel })} aria-label={`Lado do vizinho ${i + 1}`} className={campo}>
                        {LADOS.map((l) => (
                          <option key={l} value={l}>{ROTULO_DO_LADO[l]}</option>
                        ))}
                      </select>
                    </td>
                    <td className="py-0.5 pr-2">
                      <input type="number" min={0} step={0.5} value={v.alturaM} onChange={(e) => mudar({ alturaM: Math.max(0, Number(e.target.value)) })} aria-label={`Altura do vizinho ${i + 1} (m)`} className={`${campo} w-20 text-right`} />
                    </td>
                    <td className="py-0.5 pr-2">
                      <input type="number" min={0} step={0.5} value={v.afastamentoM} onChange={(e) => mudar({ afastamentoM: Math.max(0, Number(e.target.value)) })} aria-label={`Afastamento do vizinho ${i + 1} (m)`} className={`${campo} w-20 text-right`} />
                    </td>
                    <td className="py-0.5 pr-2">
                      <input type="number" min={1} step={1} value={v.profundidadeM} onChange={(e) => mudar({ profundidadeM: Math.max(1, Number(e.target.value)) })} aria-label={`Profundidade do vizinho ${i + 1} (m)`} className={`${campo} w-20 text-right`} />
                    </td>
                    <td className="py-0.5 text-right">
                      <button type="button" onClick={() => set({ vizinhos: hipoteses.vizinhos.filter((_, k) => k !== i) })} aria-label={`Remover o vizinho ${i + 1}`} className="rounded-md p-1 pointer-coarse:p-2 text-slate-400 hover:bg-red-50 hover:text-red-700">
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
        <p className="mt-1 text-[11px] text-slate-500">Cada vizinho é um bloco ao longo da divisa escolhida, do lado de fora do lote. Entra na conta das horas e na sombra do 3D.</p>
      </div>

      {espelho && <EntornoNoEspelho3D espelho={espelho} />}
    </div>
  );
}

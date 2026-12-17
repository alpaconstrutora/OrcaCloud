/**
 * PISO, FORRO E RODAPÉ por ambiente (19/09/2026, roadmap E7.2) — a gaveta. Desde 13/12/2026 "Piso, forro e paredes":
 * o revestimento de parede do ambiente (modelo da família REVESTIMENTO, faixa base–topo) e "Gerar trechos", que vira a
 * declaração em trechos editáveis no desenho (`utils/blueprintRevestimento.ts`). Piso e forro aplicam MODELO (o nome
 * vai ao ambiente: `modeloDoPiso`/`modeloDoForro`), e nenhuma edição derruba o que os outros escopos tinham.
 *
 * Lista os ambientes do pavimento com o que cada um declarou, um editor por
 * ambiente (camadas do piso de baixo para cima, forro com rebaixo, rodapé pela
 * política / declarado / sem), presets com espessuras reais, tipos da
 * organização (famílias PISO e FORRO do catálogo de tipos, E1.1) e "aplicar a
 * todos do mesmo tipo de ambiente". Cada mudança é UM comando no kernel — um
 * Ctrl+Z por gesto, como o resto do editor.
 *
 * O material é código opaco de catálogo (`DatabasePickerModal`, o mesmo das
 * camadas de parede); a medida (m², m³, m) é do quantitativo e aparece aqui só
 * para conferir — a conta mora em `quantities.ts`.
 */
import React, { useState } from 'react';
import { ArrowDown, ArrowUp, Layers, Plus, Trash2, Wand2 } from 'lucide-react';
import type { AcabamentosDoAmbiente, CamadaParede, FuncaoCamada, ObjectId, TipoDeAmbiente } from '../../utils/blueprintKernel';
import { FUNCOES_DE_CAMADA, MAX_ALTURA_DE_RODAPE_MM, MAX_REBAIXO_DE_FORRO_MM, clonarAcabamentos } from '../../utils/blueprintKernel';
import type { QuantidadePorAcabamento } from '../../utils/blueprintKernel/quantities';
import { PRESETS_DE_ACABAMENTO, aplicarPreset, peDireitoUtilMm, presetDeAcabamento, presetsSugeridos, resumirAcabamentos, resumirAcabamentosDoNivel, semMaterial } from '../../utils/blueprintAcabamentos';
import {
  aplicarTipoDeForro,
  aplicarTipoDePiso,
  aplicarTipoDeRevestimento,
  propriedadesDoForro,
  propriedadesDoPiso,
  propriedadesDoRevestimento,
  type PropriedadesDeForro,
  type PropriedadesDePiso,
  type PropriedadesDeRevestimento,
} from '../../utils/blueprintTipos';
import DatabasePickerModal from '../DatabasePickerModal';
import SeletorDeTipo from './SeletorDeTipo';
import SeletorDeMaterial from './SeletorDeMaterial';
import EditorDeCamadas from './EditorDeCamadas';
import { camadaDoMaterial, desempenhoTermico, type Material } from '../../utils/blueprintMateriais';

export interface AmbienteComAcabamento {
  spaceId: ObjectId;
  rotulo: string;
  tipoDeAmbiente: TipoDeAmbiente | null;
  areaPisoM2: number;
  comprimentoRodapeM: number;
  peDireitoMm: number;
  acabamentos?: AcabamentosDoAmbiente;
  /** Trechos de revestimento já no desenho para este ambiente (13/12/2026) — com eles, "Gerar trechos" desliga. */
  trechosDeRevestimento?: number;
  /** Ambiente vazio — buraco (kernel 0.132.0): sem piso, forro nem rodapé; só as paredes. */
  semPiso?: boolean;
}

interface Props {
  ambientes: AmbienteComAcabamento[];
  nomeDoPavimento: string;
  alturaRodapePoliticaMm: number;
  porAcabamento: QuantidadePorAcabamento[];
  /** Ambiente que abre já expandido (vindo do cartão do navegador). */
  foco?: ObjectId | null;
  /** `null` limpa os acabamentos do ambiente. */
  onAplicar: (spaceId: ObjectId, acabamentos: AcabamentosDoAmbiente | null) => void;
  onAplicarEmVarios: (spaceIds: ObjectId[], acabamentos: AcabamentosDoAmbiente) => void;
  onSelecionar?: (spaceId: ObjectId) => void;
  /** BIBLIOTECA (E7.4): materiais da organização — escolha rápida e desempenho térmico do piso/forro. */
  materiais?: readonly Material[];
  /** Os ambientes selecionados no desenho — "Aplicar aos N selecionados" (13/12/2026). */
  selecionados?: readonly ObjectId[];
  /** Gera os trechos de revestimento do ambiente a partir da declaração (um lote, um Ctrl+Z). */
  onGerarTrechos?: (spaceId: ObjectId) => void;
}

const ROTULO_FUNCAO: Record<FuncaoCamada, string> = { ESTRUTURAL: 'Estrutural', VEDACAO: 'Vedação', REVESTIMENTO: 'Revestimento', ISOLAMENTO: 'Isolamento', ACABAMENTO: 'Acabamento', CAMARA_AR: 'Câmara de ar' };
const ROTULO_TIPO: Record<TipoDeAmbiente, string> = { BANHEIRO: 'banheiro', COZINHA_SERVICO: 'cozinha / serviço', VARANDA: 'varanda', SALA_DORMITORIO: 'sala / dormitório', OUTRO: 'outro' };
const fmt = (n: number) => n.toFixed(2).replace('.', ',');
const cm = (mm: number) => (mm / 10).toFixed(mm % 10 === 0 ? 0 : 1).replace('.', ',');
const campo = 'h-7 rounded-[6px] border border-gray-300 bg-white px-1.5 text-xs text-slate-800 enabled:hover:border-gray-400';

type EscopoDoMaterial = 'PISO' | 'FORRO' | 'RODAPE' | 'REVESTIMENTO';
type AlvoDoMaterial = { spaceId: ObjectId; escopo: EscopoDoMaterial; indice: number };
const ROTULO_DO_ESCOPO: Record<EscopoDoMaterial, string> = { PISO: 'Piso', FORRO: 'Forro', RODAPE: 'Rodapé', REVESTIMENTO: 'Paredes' };
/** A faixa do revestimento em palavras: "até o teto" ou "0–150 cm". */
const faixa = (p: { baseMm: number; topoMm: number | null }) => (p.topoMm === null ? (p.baseMm ? `de ${cm(p.baseMm)} cm até o teto` : 'até o teto') : `${cm(p.baseMm)}–${cm(p.topoMm)} cm`);
/** O nome do modelo só vale com a composição dele: sem piso (ou forro), o nome sai junto — o kernel recusaria. */
function semNomeOrfao(a: AcabamentosDoAmbiente): AcabamentosDoAmbiente {
  const out = { ...a };
  if (!out.piso) delete out.modeloDoPiso;
  if (!out.forro) delete out.modeloDoForro;
  return out;
}

export default function PainelAcabamentos({ ambientes, nomeDoPavimento, alturaRodapePoliticaMm, porAcabamento, foco = null, onAplicar, onAplicarEmVarios, onSelecionar, materiais = [], selecionados = [], onGerarTrechos }: Props) {
  const [aberto, setAberto] = useState<ObjectId | null>(foco);
  const [alvo, setAlvo] = useState<AlvoDoMaterial | null>(null);
  const resumo = resumirAcabamentosDoNivel(ambientes);
  const semDeclaracao = ambientes.filter((a) => !a.acabamentos);

  const sugerirParaTodos = () => {
    for (const a of semDeclaracao) {
      const s = presetsSugeridos(a.tipoDeAmbiente);
      onAplicar(a.spaceId, aplicarPreset(aplicarPreset(undefined, s.piso), s.forro));
    }
  };

  // A cópia é a do kernel (`clonarAcabamentos`): leva TODOS os campos — antes, a cópia à mão daqui esquecia os
  // que nasceram depois dela, e qualquer edição apagava o revestimento e os nomes dos modelos.
  const mudar = (a: AmbienteComAcabamento, f: (atual: AcabamentosDoAmbiente) => AcabamentosDoAmbiente) => {
    const novo = semNomeOrfao(f(clonarAcabamentos(a.acabamentos) ?? {}));
    onAplicar(a.spaceId, novo.piso || novo.forro || novo.rodape !== undefined || novo.parede ? novo : null);
  };

  const escolherMaterial = (item: { code: string; description: string }) => {
    if (!alvo) return;
    const a = ambientes.find((x) => x.spaceId === alvo.spaceId);
    if (a) {
      mudar(a, (atual) => {
        if (alvo.escopo === 'PISO' && atual.piso?.[alvo.indice]) atual.piso[alvo.indice] = { ...atual.piso[alvo.indice], itemCode: item.code, descricao: item.description };
        if (alvo.escopo === 'FORRO' && atual.forro?.camadas[alvo.indice]) atual.forro.camadas[alvo.indice] = { ...atual.forro.camadas[alvo.indice], itemCode: item.code, descricao: item.description };
        if (alvo.escopo === 'RODAPE' && atual.rodape) atual.rodape = { ...atual.rodape, itemCode: item.code, descricao: item.description };
        if (alvo.escopo === 'REVESTIMENTO' && atual.parede?.camadas[alvo.indice]) atual.parede.camadas[alvo.indice] = { ...atual.parede.camadas[alvo.indice], itemCode: item.code, descricao: item.description };
        return atual;
      });
    }
    setAlvo(null);
  };

  return (
    <div className="space-y-4" data-testid="tarefa-acabamentos">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-[6px] border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-700">
        <span className="inline-flex items-center gap-1">
          <Layers className="h-3.5 w-3.5 text-slate-500" /> Piso, forro e paredes em <strong>{nomeDoPavimento}</strong>
        </span>
        <button type="button" disabled={semDeclaracao.length === 0} onClick={sugerirParaTodos} data-testid="sugerir-acabamentos" className="ml-auto inline-flex h-7 items-center gap-1 rounded-[6px] bg-blue-600 px-2 text-xs font-medium text-white hover:bg-blue-700 disabled:bg-slate-300" title="Preenche os ambientes sem declaração com o preset do tipo de ambiente (banheiro azulejado sem rodapé, cozinha cerâmica + PVC, sala porcelanato + gesso). Material fica por escolher.">
          <Wand2 className="h-3.5 w-3.5" /> Sugerir pelo tipo ({semDeclaracao.length})
        </button>
      </div>

      <div className="text-xs text-slate-700" data-testid="resumo-dos-acabamentos">
        <strong>{resumo.declarados} de {resumo.ambientes} ambiente(s)</strong> com acabamentos declarados · {resumo.semPiso} sem piso · {resumo.semForro} sem forro
        {resumo.semMaterial > 0 && <span className="text-amber-800"> · {resumo.semMaterial} camada(s)/rodapé(s) sem material de catálogo</span>}
        <p className="mt-1 text-[11px] text-slate-500">
          A área do piso e do forro é a área de piso líquida do ambiente (recuada, sem pilares); o comprimento do rodapé é o perímetro menos os vãos que chegam ao piso. Rodapé sem declaração vale a altura da política ({cm(alturaRodapePoliticaMm)} cm) e entra pelo de-para; o declarado sai por material. Camadas do piso de baixo para cima; do forro, de cima para baixo.
        </p>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-xs" data-testid="tabela-de-acabamentos">
          <thead>
            <tr className="text-left text-slate-500">
              <th className="py-1 pr-2 font-medium">Ambiente</th>
              <th className="py-1 pr-2 font-medium">Piso</th>
              <th className="py-1 pr-2 font-medium">Forro</th>
              <th className="py-1 pr-2 font-medium">Rodapé</th>
              <th className="py-1 pr-2 font-medium">Paredes</th>
              <th className="py-1 pr-2 text-right font-medium">Piso (m²)</th>
              <th className="py-1 pr-2 text-right font-medium">Rodapé (m)</th>
              <th className="py-1 pr-2 text-right font-medium">Pé-direito útil</th>
              <th className="py-1 font-medium" />
            </tr>
          </thead>
          <tbody>
            {ambientes.map((a) => {
              const ac = a.acabamentos;
              const topo = ac?.piso?.[ac.piso.length - 1];
              const face = ac?.forro?.camadas[0];
              const faltam = semMaterial(ac);
              return (
                <React.Fragment key={a.spaceId}>
                  <tr className={`border-t border-slate-100 ${aberto === a.spaceId ? 'bg-blue-50/40' : ''}`} aria-label={`Ambiente ${a.rotulo}`}>
                    <td className="py-1.5 pr-2">
                      <button type="button" onClick={() => onSelecionar?.(a.spaceId)} className="font-medium text-slate-800 hover:underline">{a.rotulo}</button>
                      {a.tipoDeAmbiente && <span className="ml-1 text-[10px] text-slate-400">{ROTULO_TIPO[a.tipoDeAmbiente]}</span>}
                    </td>
                    <td className="py-1.5 pr-2 text-slate-700">{topo ? `${topo.descricao || topo.funcao.toLowerCase()} · ${ac!.piso!.reduce((s, x) => s + x.espessuraMm, 0)} mm` : <span className="text-slate-400">—</span>}</td>
                    <td className="py-1.5 pr-2 text-slate-700">{face ? `${face.descricao || face.funcao.toLowerCase()}${ac!.forro!.rebaixoMm ? ` · rebaixo ${cm(ac!.forro!.rebaixoMm)} cm` : ' · colado'}` : <span className="text-slate-400">—</span>}</td>
                    <td className="py-1.5 pr-2 text-slate-700">{ac?.rodape === null ? 'sem' : ac?.rodape ? `${ac.rodape.descricao || 'declarado'} ${cm(ac.rodape.alturaMm)} cm` : <span className="text-slate-400">política {cm(alturaRodapePoliticaMm)} cm</span>}</td>
                    <td className="py-1.5 pr-2 text-slate-700">
                      {ac?.parede ? `${ac.parede.modelo || ac.parede.camadas[ac.parede.camadas.length - 1]?.descricao || 'declarado'} · ${faixa(ac.parede)}${a.trechosDeRevestimento ? ` · ${a.trechosDeRevestimento} trecho(s)` : ''}` : <span className="text-slate-400">—</span>}
                    </td>
                    <td className="py-1.5 pr-2 text-right tabular-nums">{fmt(a.areaPisoM2)}</td>
                    <td className="py-1.5 pr-2 text-right tabular-nums">{ac?.rodape === null ? '0,00' : fmt(a.comprimentoRodapeM)}</td>
                    <td className="py-1.5 pr-2 text-right tabular-nums">{fmt(peDireitoUtilMm(a.peDireitoMm, ac) / 1000)} m</td>
                    <td className="py-1.5 text-right">
                      {faltam > 0 && <span className="mr-2 text-[10px] text-amber-800" title="Camadas ou rodapé sem material de catálogo">{faltam} sem material</span>}
                      <button type="button" onClick={() => setAberto(aberto === a.spaceId ? null : a.spaceId)} aria-label={`Editar acabamentos de ${a.rotulo}`} className="rounded border border-slate-300 bg-white px-2 py-0.5 text-[11px] text-slate-700 hover:bg-slate-50">
                        {aberto === a.spaceId ? 'Fechar' : 'Editar'}
                      </button>
                    </td>
                  </tr>
                  {aberto === a.spaceId && (
                    <tr className="border-t border-slate-100 bg-slate-50/60">
                      <td colSpan={9} className="px-2 py-3">
                        <EditorDoAmbiente
                          ambiente={a}
                          alturaRodapePoliticaMm={alturaRodapePoliticaMm}
                          iguais={ambientes.filter((x) => x.spaceId !== a.spaceId && x.tipoDeAmbiente != null && x.tipoDeAmbiente === a.tipoDeAmbiente).map((x) => x.spaceId)}
                          selecionados={ambientes.filter((x) => x.spaceId !== a.spaceId && selecionados.includes(x.spaceId)).map((x) => x.spaceId)}
                          onGerarTrechos={onGerarTrechos ? () => onGerarTrechos(a.spaceId) : undefined}
                          onMudar={(f) => mudar(a, f)}
                          onLimpar={() => onAplicar(a.spaceId, null)}
                          onAplicarEmVarios={(ids) => a.acabamentos && onAplicarEmVarios(ids, a.acabamentos)}
                          onEscolherMaterial={(escopo, indice) => setAlvo({ spaceId: a.spaceId, escopo, indice })}
                          materiais={materiais}
                        />
                      </td>
                    </tr>
                  )}
                </React.Fragment>
              );
            })}
          </tbody>
        </table>
        {ambientes.length === 0 && <p className="py-2 text-xs text-slate-500">Nenhum ambiente fechado neste pavimento.</p>}
      </div>

      {porAcabamento.length > 0 && (
        <div>
          <h4 className="mb-1 text-xs font-semibold text-slate-700">Materiais de acabamento (desenho inteiro)</h4>
          <table className="w-full text-xs" data-testid="materiais-de-acabamento">
            <thead>
              <tr className="text-left text-slate-500">
                <th className="py-1 pr-2 font-medium">Escopo</th>
                <th className="py-1 pr-2 font-medium">Material</th>
                <th className="py-1 pr-2 font-medium">Função</th>
                <th className="py-1 pr-2 text-right font-medium">m²</th>
                <th className="py-1 pr-2 text-right font-medium">m³</th>
                <th className="py-1 pr-2 text-right font-medium">m</th>
                <th className="py-1 text-right font-medium">Ambientes</th>
              </tr>
            </thead>
            <tbody>
              {porAcabamento.map((m) => (
                <tr key={`${m.escopo}:${m.itemCode}:${m.funcao ?? ''}`} className="border-t border-slate-100">
                  <td className="py-1 pr-2">{ROTULO_DO_ESCOPO[m.escopo]}</td>
                  <td className="py-1 pr-2">{m.descricao || <span className="text-slate-400">sem descrição</span>}{m.itemCode ? <span className="ml-1 text-[10px] text-slate-400">{m.itemCode}</span> : <span className="ml-1 text-[10px] text-amber-800">sem código</span>}</td>
                  <td className="py-1 pr-2 text-slate-600">{m.funcao ? ROTULO_FUNCAO[m.funcao] : '—'}</td>
                  <td className="py-1 pr-2 text-right tabular-nums">{fmt(m.areaM2)}</td>
                  <td className="py-1 pr-2 text-right tabular-nums">{m.escopo === 'RODAPE' ? '—' : fmt(m.volumeM3)}</td>
                  <td className="py-1 pr-2 text-right tabular-nums">{m.escopo === 'RODAPE' ? fmt(m.comprimentoM) : '—'}</td>
                  <td className="py-1 text-right tabular-nums">{m.ambientes}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <DatabasePickerModal
        isOpen={alvo !== null}
        onClose={() => setAlvo(null)}
        title={alvo?.escopo === 'RODAPE' ? 'Material do rodapé' : alvo?.escopo === 'FORRO' ? 'Material da camada do forro' : alvo?.escopo === 'REVESTIMENTO' ? 'Material da camada do revestimento' : 'Material da camada do piso'}
        subtitle={alvo?.escopo === 'RODAPE' ? 'SINAPI ou base própria. Item em m leva o comprimento; em m² leva comprimento × altura.' : 'SINAPI ou base própria. Item em m³ leva o volume (área × espessura); em m² leva a área de piso.'}
        onSelect={(item) => escolherMaterial({ code: item.code, description: item.description })}
      />
    </div>
  );
}

function EditorDoAmbiente({ ambiente: a, alturaRodapePoliticaMm, iguais, selecionados, onMudar, onLimpar, onAplicarEmVarios, onEscolherMaterial, onGerarTrechos, materiais }: {
  ambiente: AmbienteComAcabamento;
  alturaRodapePoliticaMm: number;
  iguais: ObjectId[];
  selecionados: ObjectId[];
  onMudar: (f: (atual: AcabamentosDoAmbiente) => AcabamentosDoAmbiente) => void;
  onLimpar: () => void;
  onAplicarEmVarios: (ids: ObjectId[]) => void;
  onEscolherMaterial: (escopo: EscopoDoMaterial, indice: number) => void;
  onGerarTrechos?: () => void;
  materiais: readonly Material[];
}) {
  const ac = a.acabamentos;
  const porCodigo = new Map(materiais.map((m) => [m.codigo, m]));
  // Desempenho térmico do piso/forro (P2): Rsi/Rse de superfície horizontal (fluxo descendente 0,17 / 0,04).
  const termico = (camadas: { espessuraMm: number; itemCode: string; descricao: string; funcao: FuncaoCamada }[] | undefined) => (camadas && materiais.length ? desempenhoTermico(camadas, porCodigo, 0.17, 0.04) : null);
  const termicoPiso = termico(ac?.piso);
  const termicoForro = termico(ac?.forro?.camadas);
  const chave = `${a.spaceId}:${JSON.stringify(ac ?? null)}`;
  const modoRodape: 'POLITICA' | 'DECLARADO' | 'SEM' = ac?.rodape === null ? 'SEM' : ac?.rodape ? 'DECLARADO' : 'POLITICA';
  return (
    <div className="space-y-3 text-xs" data-testid="editor-de-acabamentos">
      <p className="text-slate-600">
        <strong>{a.rotulo}</strong> · {resumirAcabamentos(ac, alturaRodapePoliticaMm)}
      </p>

      {a.semPiso && (
        <p data-testid="acabamento-vazio" className="rounded-[6px] border border-slate-200 bg-white p-2 text-slate-700">
          Ambiente vazio (buraco): sem piso, forro nem rodapé. Para declarar, tire a marca de vazio na tela Ambientes.
        </p>
      )}
      {/* ── PISO ─────────────────────────────────────────────────────────── */}
      {!a.semPiso && (<>
      <section className="rounded-[6px] border border-slate-200 bg-white p-2">
        <div className="flex flex-wrap items-center gap-2">
          <h5 className="font-semibold text-slate-700">Piso</h5>
          <select defaultValue="" key={`${chave}-pp`} onChange={(e) => { const p = presetDeAcabamento(e.target.value); if (p) onMudar((atual) => aplicarPreset(atual, p)); }} aria-label={`Preset de piso para ${a.rotulo}`} className={campo}>
            <option value="">Preset…</option>
            {PRESETS_DE_ACABAMENTO.filter((p) => p.escopo === 'PISO').map((p) => <option key={p.id} value={p.id}>{p.rotulo}</option>)}
          </select>
          <button type="button" onClick={() => onMudar((atual) => ({ ...atual, piso: [...(atual.piso ?? []), { espessuraMm: 10, itemCode: '', descricao: '', funcao: 'ACABAMENTO' }] }))} className="inline-flex items-center gap-1 rounded border border-slate-300 px-1.5 py-0.5 text-[11px] text-slate-700 hover:bg-slate-50" aria-label={`Adicionar camada de piso em ${a.rotulo}`}>
            <Plus className="h-3 w-3" /> camada
          </button>
          {materiais.length > 0 && (
            <SeletorDeMaterial materiais={materiais} atual="" onEscolher={(m) => onMudar((atual) => ({ ...atual, piso: [...(atual.piso ?? []), camadaDoMaterial(m)] }))} ariaLabel={`Adicionar camada de piso da biblioteca em ${a.rotulo}`} />
          )}
          {ac?.piso && (
            <button type="button" onClick={() => onMudar((atual) => { const { piso: _p, ...resto } = atual; return resto; })} className="text-[11px] text-slate-500 underline-offset-2 hover:underline">
              remover piso
            </button>
          )}
          {termicoPiso && ac?.piso && (
            <span className="text-[11px] text-slate-500" data-testid="termico-do-piso">
              R {termicoPiso.resistenciaM2KW.toFixed(2).replace('.', ',')} m²·K/W{termicoPiso.transmitanciaWm2K != null ? ` · U ${termicoPiso.transmitanciaWm2K.toFixed(2).replace('.', ',')} W/m²·K` : ` · sem λ: ${termicoPiso.camadasSemLambda.join(', ')}`}
            </span>
          )}
        </div>
        <EditorDeCamadas chave={`${chave}-piso`} camadas={ac?.piso ?? []} rotuloDaOrdem="de baixo para cima" onMudar={(camadas) => onMudar((atual) => (camadas.length ? { ...atual, piso: camadas } : (({ piso: _p, ...resto }) => resto)(atual)))} onEscolherMaterial={(i) => onEscolherMaterial('PISO', i)} materiais={materiais} />
        <div className="mt-2">
          <SeletorDeTipo
            familia="PISO"
            nomeDoItem="modelo"
            atual={propriedadesDoPiso(ac)}
            modeloDaPeca={ac?.modeloDoPiso}
            onAplicar={(p, nome) => onMudar((atual) => aplicarTipoDePiso(atual, p as PropriedadesDePiso, nome))}
          />
        </div>
      </section>

      {/* ── FORRO ────────────────────────────────────────────────────────── */}
      <section className="rounded-[6px] border border-slate-200 bg-white p-2">
        <div className="flex flex-wrap items-center gap-2">
          <h5 className="font-semibold text-slate-700">Forro</h5>
          <select defaultValue="" key={`${chave}-pf`} onChange={(e) => { const p = presetDeAcabamento(e.target.value); if (p) onMudar((atual) => aplicarPreset(atual, p)); }} aria-label={`Preset de forro para ${a.rotulo}`} className={campo}>
            <option value="">Preset…</option>
            {PRESETS_DE_ACABAMENTO.filter((p) => p.escopo === 'FORRO').map((p) => <option key={p.id} value={p.id}>{p.rotulo}</option>)}
          </select>
          <label className="inline-flex items-center gap-1 text-slate-600">
            Rebaixo (cm)
            <input type="number" key={`${chave}-rb`} min={0} max={MAX_REBAIXO_DE_FORRO_MM / 10} step={1} defaultValue={ac?.forro ? ac.forro.rebaixoMm / 10 : 0} disabled={!ac?.forro} aria-label={`Rebaixo do forro de ${a.rotulo} (cm)`} onBlur={(e) => { const mm = Math.round(Number(e.target.value) * 10); if (Number.isFinite(mm) && mm >= 0 && mm <= MAX_REBAIXO_DE_FORRO_MM) onMudar((atual) => (atual.forro ? { ...atual, forro: { ...atual.forro, rebaixoMm: mm } } : atual)); }} onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()} className={`${campo} w-16 text-right disabled:bg-gray-50`} />
          </label>
          <button type="button" onClick={() => onMudar((atual) => ({ ...atual, forro: { camadas: [...(atual.forro?.camadas ?? []), { espessuraMm: 13, itemCode: '', descricao: '', funcao: 'ACABAMENTO' }], rebaixoMm: atual.forro?.rebaixoMm ?? 0 } }))} className="inline-flex items-center gap-1 rounded border border-slate-300 px-1.5 py-0.5 text-[11px] text-slate-700 hover:bg-slate-50" aria-label={`Adicionar camada de forro em ${a.rotulo}`}>
            <Plus className="h-3 w-3" /> camada
          </button>
          {materiais.length > 0 && (
            <SeletorDeMaterial materiais={materiais} atual="" onEscolher={(m) => onMudar((atual) => ({ ...atual, forro: { camadas: [...(atual.forro?.camadas ?? []), camadaDoMaterial(m)], rebaixoMm: atual.forro?.rebaixoMm ?? 0 } }))} ariaLabel={`Adicionar camada de forro da biblioteca em ${a.rotulo}`} />
          )}
          {ac?.forro && (
            <button type="button" onClick={() => onMudar((atual) => { const { forro: _f, ...resto } = atual; return resto; })} className="text-[11px] text-slate-500 underline-offset-2 hover:underline">
              remover forro
            </button>
          )}
          {termicoForro && ac?.forro && (
            <span className="text-[11px] text-slate-500" data-testid="termico-do-forro">
              R {termicoForro.resistenciaM2KW.toFixed(2).replace('.', ',')} m²·K/W{termicoForro.transmitanciaWm2K != null ? ` · U ${termicoForro.transmitanciaWm2K.toFixed(2).replace('.', ',')} W/m²·K` : ` · sem λ: ${termicoForro.camadasSemLambda.join(', ')}`}
            </span>
          )}
        </div>
        <EditorDeCamadas chave={`${chave}-forro`} camadas={ac?.forro?.camadas ?? []} rotuloDaOrdem="de cima para baixo" onMudar={(camadas) => onMudar((atual) => (camadas.length ? { ...atual, forro: { camadas, rebaixoMm: atual.forro?.rebaixoMm ?? 0 } } : (({ forro: _f, ...resto }) => resto)(atual)))} onEscolherMaterial={(i) => onEscolherMaterial('FORRO', i)} materiais={materiais} />
        <div className="mt-2">
          <SeletorDeTipo
            familia="FORRO"
            nomeDoItem="modelo"
            atual={propriedadesDoForro(ac)}
            modeloDaPeca={ac?.modeloDoForro}
            onAplicar={(p, nome) => onMudar((atual) => aplicarTipoDeForro(atual, p as PropriedadesDeForro, nome))}
          />
        </div>
      </section>

      </>)}
      {/* ── PAREDES (revestimento, 13/12/2026) ───────────────────────────── */}
      <section className="rounded-[6px] border border-slate-200 bg-white p-2" data-testid="revestimento-do-ambiente">
        <div className="flex flex-wrap items-center gap-2">
          <h5 className="font-semibold text-slate-700">Paredes</h5>
          {ac?.parede ? (
            <>
              <label className="inline-flex items-center gap-1 text-slate-600">
                Base (cm)
                <input type="number" key={`${chave}-rvb`} min={0} step={1} defaultValue={ac.parede.baseMm / 10} aria-label={`Base do revestimento de ${a.rotulo} (cm)`} onBlur={(e) => { const mm = Math.round(Number(e.target.value) * 10); if (Number.isFinite(mm) && mm >= 0) onMudar((atual) => (atual.parede && (atual.parede.topoMm === null || mm < atual.parede.topoMm) ? { ...atual, parede: { ...atual.parede, baseMm: mm } } : atual)); }} onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()} className={`${campo} w-16 text-right`} />
              </label>
              <label className="inline-flex items-center gap-1 text-slate-600">
                <input type="checkbox" checked={ac.parede.topoMm === null} onChange={(e) => onMudar((atual) => (atual.parede ? { ...atual, parede: { ...atual.parede, topoMm: e.target.checked ? null : Math.max(atual.parede.baseMm + 100, 1500) } } : atual))} aria-label={`Revestimento de ${a.rotulo} até o teto`} />
                até o teto
              </label>
              {ac.parede.topoMm !== null && (
                <label className="inline-flex items-center gap-1 text-slate-600">
                  Topo (cm)
                  <input type="number" key={`${chave}-rvt`} min={1} step={1} defaultValue={ac.parede.topoMm / 10} aria-label={`Topo do revestimento de ${a.rotulo} (cm)`} onBlur={(e) => { const mm = Math.round(Number(e.target.value) * 10); if (Number.isFinite(mm)) onMudar((atual) => (atual.parede && mm > atual.parede.baseMm ? { ...atual, parede: { ...atual.parede, topoMm: mm } } : atual)); }} onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()} className={`${campo} w-16 text-right`} />
                </label>
              )}
              <button type="button" onClick={() => onMudar((atual) => { const { parede: _r, ...resto } = atual; return resto; })} className="text-[11px] text-slate-500 underline-offset-2 hover:underline">
                remover revestimento
              </button>
            </>
          ) : (
            <span className="text-slate-500">Sem revestimento declarado — escolha um modelo abaixo.</span>
          )}
          {onGerarTrechos && (
            <button
              type="button"
              onClick={onGerarTrechos}
              disabled={!ac?.parede || !!a.trechosDeRevestimento}
              title={
                !ac?.parede
                  ? 'Declare o revestimento do ambiente (um modelo abaixo) antes de gerar os trechos'
                  : a.trechosDeRevestimento
                    ? `O ambiente já tem ${a.trechosDeRevestimento} trechos no desenho — edite ou exclua trecho a trecho`
                    : 'Um trecho por parede do ambiente, editável no desenho (ex.: azulejo só na parede da pia). Os trechos valem no lugar da declaração.'
              }
              className="ml-auto inline-flex h-7 items-center gap-1 rounded-[6px] border border-blue-300 bg-blue-50 px-2 text-xs font-medium text-blue-800 hover:bg-blue-100 disabled:opacity-50"
            >
              Gerar trechos
            </button>
          )}
        </div>
        {ac?.parede && (
          <EditorDeCamadas chave={`${chave}-parede`} camadas={ac.parede.camadas} rotuloDaOrdem="da parede para fora" onMudar={(camadas) => onMudar((atual) => (camadas.length && atual.parede ? { ...atual, parede: { ...atual.parede, camadas } } : (({ parede: _r, ...resto }) => resto)(atual)))} onEscolherMaterial={(i) => onEscolherMaterial('REVESTIMENTO', i)} materiais={materiais} />
        )}
        <div className="mt-2">
          <SeletorDeTipo
            familia="REVESTIMENTO"
            nomeDoItem="modelo"
            atual={propriedadesDoRevestimento(ac)}
            modeloDaPeca={ac?.parede?.modelo}
            onAplicar={(p, nome) => onMudar((atual) => aplicarTipoDeRevestimento(atual, p as PropriedadesDeRevestimento, nome))}
          />
        </div>
      </section>

      {/* ── RODAPÉ ───────────────────────────────────────────────────────── */}
      {!a.semPiso && (
      <section className="rounded-[6px] border border-slate-200 bg-white p-2">
        <div className="flex flex-wrap items-center gap-2">
          <h5 className="font-semibold text-slate-700">Rodapé</h5>
          <select value={modoRodape} onChange={(e) => { const v = e.target.value as typeof modoRodape; onMudar((atual) => { if (v === 'POLITICA') { const { rodape: _r, ...resto } = atual; return resto; } if (v === 'SEM') return { ...atual, rodape: null }; return { ...atual, rodape: atual.rodape ?? { alturaMm: alturaRodapePoliticaMm, itemCode: '', descricao: '' } }; }); }} aria-label={`Rodapé de ${a.rotulo}`} className={campo}>
            <option value="POLITICA">Pela política ({cm(alturaRodapePoliticaMm)} cm, entra pelo de-para)</option>
            <option value="DECLARADO">Declarado (altura + material)</option>
            <option value="SEM">Sem rodapé</option>
          </select>
          {ac?.rodape && (
            <>
              <label className="inline-flex items-center gap-1 text-slate-600">
                Altura (cm)
                <input type="number" key={`${chave}-ra`} min={1} max={MAX_ALTURA_DE_RODAPE_MM / 10} step={0.5} defaultValue={ac.rodape.alturaMm / 10} aria-label={`Altura do rodapé de ${a.rotulo} (cm)`} onBlur={(e) => { const mm = Math.round(Number(e.target.value) * 10); if (mm > 0 && mm <= MAX_ALTURA_DE_RODAPE_MM) onMudar((atual) => (atual.rodape ? { ...atual, rodape: { ...atual.rodape, alturaMm: mm } } : atual)); }} onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()} className={`${campo} w-16 text-right`} />
              </label>
              <input type="text" key={`${chave}-rd`} defaultValue={ac.rodape.descricao} placeholder="Descrição" aria-label={`Descrição do rodapé de ${a.rotulo}`} onBlur={(e) => onMudar((atual) => (atual.rodape ? { ...atual, rodape: { ...atual.rodape, descricao: e.target.value } } : atual))} onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()} className={`${campo} w-40`} />
              {materiais.length > 0 ? (
                <SeletorDeMaterial materiais={materiais} atual={ac.rodape.itemCode} unidades={['m', 'm²']} onEscolher={(m) => onMudar((atual) => (atual.rodape ? { ...atual, rodape: { ...atual.rodape, itemCode: m.codigo, descricao: m.nome } } : atual))} onCatalogo={() => onEscolherMaterial('RODAPE', 0)} onLimpar={() => onMudar((atual) => (atual.rodape ? { ...atual, rodape: { ...atual.rodape, itemCode: '' } } : atual))} ariaLabel={`Material do rodapé de ${a.rotulo}`} />
              ) : (
                <button type="button" onClick={() => onEscolherMaterial('RODAPE', 0)} className={`rounded border px-1.5 py-0.5 text-[11px] ${ac.rodape.itemCode ? 'border-slate-300 text-slate-700' : 'border-amber-300 bg-amber-50 text-amber-900'}`} aria-label={`Material do rodapé de ${a.rotulo}`}>
                  {ac.rodape.itemCode ? `Item ${ac.rodape.itemCode}` : 'Escolher material'}
                </button>
              )}
              <span className="text-slate-500">{fmt(a.comprimentoRodapeM)} m · {fmt((a.comprimentoRodapeM * ac.rodape.alturaMm) / 1000)} m²</span>
            </>
          )}
        </div>
      </section>
      )}

      {/* O vazio não copia: levaria o "sem rodapé" dele aos outros. */}
      {!a.semPiso && (
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" disabled={!ac || iguais.length === 0} onClick={() => onAplicarEmVarios(iguais)} data-testid="aplicar-aos-iguais" className="inline-flex h-7 items-center gap-1 rounded-[6px] border border-blue-300 bg-blue-50 px-2 text-xs font-medium text-blue-800 hover:bg-blue-100 disabled:opacity-50" title="Copia piso, forro, rodapé e paredes deste ambiente para os outros do mesmo tipo de ambiente (NBR 5410) neste pavimento">
          Aplicar aos {iguais.length} do mesmo tipo{a.tipoDeAmbiente ? ` (${ROTULO_TIPO[a.tipoDeAmbiente]})` : ''}
        </button>
        <button
          type="button"
          disabled={!ac || selecionados.length === 0}
          onClick={() => onAplicarEmVarios(selecionados)}
          data-testid="aplicar-aos-selecionados"
          className="inline-flex h-7 items-center gap-1 rounded-[6px] border border-blue-300 bg-blue-50 px-2 text-xs font-medium text-blue-800 hover:bg-blue-100 disabled:opacity-50"
          title={!ac ? 'Declare algo neste ambiente antes de copiar' : selecionados.length === 0 ? 'Selecione outros ambientes no desenho (Ctrl+clique) para copiar para eles' : 'Copia piso, forro, rodapé e paredes deste ambiente para os ambientes selecionados no desenho'}
        >
          Aplicar aos {selecionados.length} selecionados
        </button>
        <button type="button" disabled={!ac} onClick={onLimpar} className="inline-flex h-7 items-center gap-1 rounded-[6px] border border-slate-300 px-2 text-xs text-slate-600 hover:bg-red-50 hover:text-red-700 disabled:opacity-50" aria-label={`Limpar acabamentos de ${a.rotulo}`}>
          <Trash2 className="h-3 w-3" /> Limpar
        </button>
      </div>
      )}
    </div>
  );
}


/**
 * TELA de Unidades (18/09/2026, E2.2): a unidade autônoma como objeto.
 *
 * Duas tabelas em fluxo (molde `TelaQuantitativos`): **Unidades** — número,
 * tipologia e PCD editáveis na linha, ambientes que a compõem, área privativa
 * NBR 12721, fração (a do Quadro IV-B quando calculável; senão a estimada) e com quem divide parede — e **Por pavimento** —
 * construída, privativa e comum. A COMPOSIÇÃO (que ambiente é de qual
 * unidade) se faz no cartão do ambiente, no Navegador: é lá que o ambiente
 * está; a tela só diz o que falta compor.
 *
 * (A ponte "Importar do Planta AI" saiu com o Planta AI v1 em 19/10/2026 —
 * docs/planos/2026-10-19-remover-planta-ai.md.)
 */
import React, { useMemo, useState } from 'react';
import { FileImage, Plus } from 'lucide-react';
import type { BlueprintModel, Command } from '../../utils/blueprintKernel';
import {
  formatarFracao,
  mm2ParaM2,
  type MedidaDaUnidade,
  type QuadroDeUnidades,
} from '../../utils/blueprintUnidades';
import { numeroSugerido, planoDeRepeticaoDaUnidade, ROTULO_DO_MODO, type ModoDeRepeticao } from '../../utils/blueprintGrupos';
import ActionIconButton from '../ui/ActionIconButton';
import EnviarCorteDaUnidade from './EnviarCorteDaUnidade';
import EnviarPlantaDaUnidade from './EnviarPlantaDaUnidade';
import { assinaturaDoDecorado, situacaoDoCorte, textoDaSituacao, type CorteGravado, type SituacaoDoCorte } from '../../utils/espelhoDecoradoDaPlanta';
import { assinaturaDaPlanta } from '../../utils/espelhoPlantaDaPlanta';
import { chaveDaTipologia, textoDaTipologiaParecida, tipologiaParecida, type AreaDaTipologia, type PlantaDaTipologia } from '../../utils/espelhoPlantaDaTipologia';
import type { RotuloDoUsoNoDesenho } from '../../utils/blueprintUsosDaOrganizacao';
import type { ImagemDoDecorado } from '../../utils/espelhoDecoradoDaTipologia';
import { StandardTable, type StandardTableColumn } from '../ui/StandardTable';
import { TabsBar } from '../ui/TabsBar';

interface Props {
  model: BlueprintModel;
  quadro: QuadroDeUnidades;
  onRun: (c: Command) => void;
  onRunBatch: (cs: Command[]) => void;
  /** A última recusa do kernel (`editor.lastError`) — a faixa do editor fica escondida enquanto a tela está aberta. */
  erro: string | null;
  /**
   * A fração do Quadro IV-B (Áreas NBR 12721): com `porNumero`, é ela que a coluna mostra; sem
   * (`motivo` preenchido), a coluna cai na ESTIMADA — privativa ÷ Σ privativas, sem coeficiente
   * — e diz por quê. `null`/ausente = não calculada (mesma queda, sem motivo).
   */
  fracoesNbr12721?: { porNumero: Map<string, { decimal: number; milesimos: number }> | null; motivo: string | null } | null;
  /**
   * O CORTE 3D NO ESPELHO DE VENDAS (F9, 10/11/2026): presente, a tabela ganha a coluna com a situação do corte de
   * cada unidade nos portais e o botão de enviar. `empreendimento: null` = o estudo não está ligado a um
   * Empreendimento — a coluna e o botão dizem isso. Ausente = sem coluna (uso fora do editor).
   */
  espelho?: EspelhoNaTelaUnidades;
}

export interface EspelhoNaTelaUnidades {
  empreendimento: { id: string; nome: string; organizationId: string } | null;
  /** As chaves das tipologias do cadastro do Empreendimento; `null` = ainda carregando (não recusa por tipologia). */
  tipologiasDoEmpreendimento: ReadonlySet<string> | null;
  /** A área privativa de cada tipologia no cadastro: o desenho que bate muito melhor com OUTRA tipologia ganha um aviso. */
  areasDasTipologias?: readonly AreaDaTipologia[] | null;
  /** O corte gravado por chave de tipologia (com a origem e a assinatura da Planta). */
  cortes: ReadonlyMap<string, ImagemDoDecorado & CorteGravado>;
  /**
   * A planta gravada por chave de tipologia (P1 de docs/planos/2026-12-11-planta-inteligente-no-espelho.md): com ela,
   * a coluna "Planta no Espelho" e o botão de enviar a planta gerada daqui. Ausente = sem coluna.
   */
  plantas?: ReadonlyMap<string, PlantaDaTipologia>;
  /** Os nomes dos usos da organização: o cômodo sem nome sai na planta com o nome do uso. */
  rotuloDoUso?: RotuloDoUsoNoDesenho;
  estudoId: string | null;
  /** Depois de enviar: relê os cortes e as plantas do banco ("enviado" é o que ficou gravado). */
  onRecarregar: () => void;
}

type Linha = QuadroDeUnidades['unidades'][number];

const COLUNAS: StandardTableColumn[] = [
  { key: 'numero', label: 'Unidade', width: 110 },
  { key: 'tipologia', label: 'Tipologia', width: 150 },
  { key: 'pcd', label: 'PCD', width: 70, align: 'center' },
  { key: 'pavimentos', label: 'Pavimento', width: 130 },
  { key: 'ambientes', label: 'Ambientes', width: 300, sortable: false },
  { key: 'areaPrivativaM2', label: 'Privativa (m²)', width: 130, align: 'right' },
  { key: 'fracaoIdeal', label: 'Fração ideal', width: 150, align: 'right' },
  { key: 'geminadaCom', label: 'Geminada com', width: 150, sortable: false },
];
const COLUNA_DO_ESPELHO: StandardTableColumn = { key: 'espelho', label: 'Corte no Espelho 3D', width: 240, sortable: false };
const COLUNA_DA_PLANTA: StandardTableColumn = { key: 'plantaNoEspelho', label: 'Planta no Espelho', width: 240, sortable: false };

/** A planta gravada como a situação precisa dela (a mesma conta do corte: origem, assinatura, data). */
const plantaGravada = (p: PlantaDaTipologia | undefined): CorteGravado | null =>
  p ? { origem: p.origem === 'PLANTA' ? 'PLANTA' : 'ENVIADA', planta_assinatura: p.planta_assinatura ?? null, updated_at: p.updated_at ?? null } : null;

const COLUNAS_PAVIMENTO: StandardTableColumn[] = [
  { key: 'nome', label: 'Pavimento', width: 160 },
  { key: 'unidades', label: 'Unidades', width: 100, align: 'right' },
  { key: 'areaConstruidaM2', label: 'Construída (m²)', width: 140, align: 'right' },
  { key: 'areaPrivativaM2', label: 'Privativa (m²)', width: 140, align: 'right' },
  { key: 'areaComumM2', label: 'Comum (m²)', width: 130, align: 'right' },
];

const fmt = (m2: number) => m2.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export default function TelaUnidades({ model, quadro, onRun, onRunBatch, erro, fracoesNbr12721, espelho }: Props) {
  const fracaoNbr = fracoesNbr12721?.porNumero ?? null;
  // O rótulo diz QUAL fração: a do Quadro IV-B (com coeficiente) ou a estimada — nunca "Fração ideal" sem qualificação.
  const colunas = useMemo(
    () => [
      ...COLUNAS.map((c) => (c.key === 'fracaoIdeal' ? { ...c, label: fracaoNbr ? 'Fração ideal (NBR 12721)' : 'Fração estimada (sem coeficiente)', width: 190 } : c)),
      ...(espelho ? [COLUNA_DO_ESPELHO] : []),
      ...(espelho?.plantas ? [COLUNA_DA_PLANTA] : []),
    ],
    [fracaoNbr, espelho],
  );
  /** F9: a situação do corte de cada unidade nos portais — e o que impede de enviar. */
  const doEspelho = useMemo(() => {
    const out = new Map<string, { situacao: SituacaoDoCorte; motivo: string | null; planta: { situacao: SituacaoDoCorte; motivo: string | null; aviso: string | null } | null }>();
    if (!espelho) return out;
    const numeroPorUid = new Map((model.unidades ?? []).map((u) => [u.uid, u.numero]));
    for (const u of quadro.unidades) {
      const assinatura = assinaturaDoDecorado(model, u.id);
      const chave = chaveDaTipologia(u.tipologia);
      const situacao = situacaoDoCorte({
        temEmpreendimento: !!espelho.empreendimento,
        tipologia: u.tipologia,
        tipologiaNoEmpreendimento: !chave || !espelho.tipologiasDoEmpreendimento || espelho.tipologiasDoEmpreendimento.has(chave),
        assinaturaAtual: assinatura,
        gravado: (chave && espelho.cortes.get(chave)) || null,
        numeroPorUid,
      });
      const motivo =
        situacao.tipo === 'SEM_EMPREENDIMENTO' || situacao.tipo === 'TIPOLOGIA_FORA'
          ? textoDaSituacao(situacao)
          : !u.tipologia
            ? 'Preencha a tipologia: o corte vai para o decorado da tipologia.'
            : !assinatura
              ? 'Componha a unidade (ambientes num pavimento só, com paredes em volta) para gerar o corte.'
              : null;
      // P1: a planta da tipologia — a mesma conta, com a assinatura da planta (que também leva os nomes dos cômodos).
      let planta: { situacao: SituacaoDoCorte; motivo: string | null; aviso: string | null } | null = null;
      if (espelho.plantas) {
        const assinaturaP = assinaturaDaPlanta(model, u.id, espelho.rotuloDoUso);
        const situacaoP = situacaoDoCorte({
          temEmpreendimento: !!espelho.empreendimento,
          tipologia: u.tipologia,
          tipologiaNoEmpreendimento: !chave || !espelho.tipologiasDoEmpreendimento || espelho.tipologiasDoEmpreendimento.has(chave),
          assinaturaAtual: assinaturaP,
          gravado: plantaGravada(chave ? espelho.plantas.get(chave) : undefined),
          numeroPorUid,
        });
        // O desenho parece OUTRA tipologia do cadastro (caso Garden 305/306, 12/12/2026): avisa, não impede o envio.
        const areaDoDesenho = mm2ParaM2(u.areaPrivativaMm2);
        const propria = chave ? espelho.areasDasTipologias?.find((t) => t.chave === chave) : undefined;
        const parecida = propria && espelho.areasDasTipologias ? tipologiaParecida(areaDoDesenho, chave, espelho.areasDasTipologias) : null;
        planta = {
          aviso: propria && parecida ? textoDaTipologiaParecida(areaDoDesenho, propria, parecida) : null,
          situacao: situacaoP,
          motivo:
            situacaoP.tipo === 'SEM_EMPREENDIMENTO' || situacaoP.tipo === 'TIPOLOGIA_FORA'
              ? textoDaSituacao(situacaoP)
              : !u.tipologia
                ? 'Preencha a tipologia: a planta vai para a tipologia no Empreendimento.'
                : !assinaturaP
                  ? 'Componha a unidade (ambientes num pavimento só, com paredes em volta) para gerar a planta.'
                  : null,
        };
      }
      out.set(u.id, { situacao, motivo, planta });
    }
    return out;
  }, [espelho, model, quadro.unidades]);
  // Duas tabelas em abas, não empilhadas (12/12/2026): com muitas unidades, a de pavimentos ia parar longe, no fim da página.
  const [aba, setAba] = useState<'unidades' | 'pavimentos'>('unidades');
  const [enviandoCorte, setEnviandoCorte] = useState<string | null>(null);
  const [enviandoPlanta, setEnviandoPlanta] = useState<string | null>(null);
  const [novoNumero, setNovoNumero] = useState('');
  const [aviso, setAviso] = useState<string | null>(null);
  /** REPETIR UNIDADE (E2.3): a linha escolhida, o lado e o número da cópia. */
  const [repetindo, setRepetindo] = useState<string | null>(null);
  const [modo, setModo] = useState<ModoDeRepeticao>('ESPELHO_DIREITA');
  const [numeroDaCopia, setNumeroDaCopia] = useState('');
  const [dx, setDx] = useState('0');
  const [dy, setDy] = useState('0');
  const [avisoDaRepeticao, setAvisoDaRepeticao] = useState<string | null>(null);

  const nomeDoNivel = (id: string) => model.levels.find((l) => l.id === id)?.name ?? '?';
  const numeroDe = (id: string) => quadro.unidades.find((u) => u.id === id)?.numero ?? '?';
  const semAmbiente = quadro.unidades.filter((u) => u.ambientes.length === 0).length;
  const semUnidade = model.spaces.filter((s) => !s.labelUid || !quadro.unidades.some((u) => u.ambientes.some((a) => a.id === s.id))).length;

  const tentar = (c: Command) => onRun(c);

  const abrirRepeticao = (u: Linha) => {
    setRepetindo(u.id);
    setNumeroDaCopia(numeroSugerido(model, u.numero));
    setAvisoDaRepeticao(null);
  };
  const repetir = () => {
    if (!repetindo) return;
    const r = planoDeRepeticaoDaUnidade(model, repetindo, modo, { numero: numeroDaCopia, deslocamento: { x: Math.round(Number(dx) || 0), y: Math.round(Number(dy) || 0) } });
    if (!r.ok) {
      setAvisoDaRepeticao(r.aviso);
      return;
    }
    onRun(r.comando);
    setRepetindo(null);
    // O aviso do plano (parede da divisa fora, paredes que extrapolam) fica no rodapé da tabela: o painel fechou.
    setAviso(r.aviso ? `Unidade ${numeroDaCopia} criada como cópia viva. ${r.aviso}` : `Unidade ${numeroDaCopia} criada como cópia viva — editar a original propaga.`);
  };

  const criar = () => {
    const numero = novoNumero.trim();
    if (!numero) return;
    tentar({ type: 'AddUnidade', numero });
    setNovoNumero('');
  };

  const celula = (key: string, u: Linha): React.ReactNode => {
    switch (key) {
      case 'numero':
        return (
          <input
            defaultValue={u.numero}
            key={`${u.id}-${u.numero}`}
            aria-label={`Número da unidade ${u.numero}`}
            onBlur={(e) => e.target.value.trim() !== u.numero && tentar({ type: 'SetUnidadeProps', unidadeId: u.id, numero: e.target.value })}
            onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
            className="w-full rounded-[6px] border border-transparent bg-transparent px-1.5 py-0.5 text-sm font-semibold text-gray-900 hover:border-slate-200 focus:border-blue-400 focus:bg-white"
          />
        );
      case 'tipologia':
        return (
          <input
            defaultValue={u.tipologia ?? ''}
            key={`${u.id}-${u.tipologia ?? ''}`}
            placeholder="ex.: 2 dorm."
            aria-label={`Tipologia da unidade ${u.numero}`}
            onBlur={(e) => (e.target.value.trim() || null) !== (u.tipologia ?? null) && tentar({ type: 'SetUnidadeProps', unidadeId: u.id, tipologia: e.target.value })}
            onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
            className="w-full rounded-[6px] border border-transparent bg-transparent px-1.5 py-0.5 text-sm text-gray-700 hover:border-slate-200 focus:border-blue-400 focus:bg-white"
          />
        );
      case 'pcd':
        return (
          <input
            type="checkbox"
            checked={u.pcd}
            aria-label={`Unidade ${u.numero} adaptada (PCD)`}
            onChange={(e) => tentar({ type: 'SetUnidadeProps', unidadeId: u.id, pcd: e.target.checked })}
            className="h-4 w-4 rounded border-slate-300"
          />
        );
      case 'pavimentos':
        return <span className="text-sm text-gray-600">{u.levelIds.length ? u.levelIds.map(nomeDoNivel).join(' + ') : '—'}</span>;
      case 'ambientes':
        return u.ambientes.length ? (
          <span className="text-sm text-gray-700">{u.ambientes.map((s) => s.name ?? 'Ambiente').join(', ')}</span>
        ) : (
          <span className="text-xs text-amber-700">sem ambientes — escolha esta unidade no cartão do ambiente (Navegador › Ambientes)</span>
        );
      case 'areaPrivativaM2':
        return (
          <span className="block text-right text-sm font-semibold tabular-nums text-gray-900" title={`eixo ${fmt(mm2ParaM2(u.areaDeEixoMm2))} + metade de fora da fachada e do corredor ${fmt(mm2ParaM2(u.areaDasParedesExternasMm2))}`}>
            {u.ambientes.length ? fmt(mm2ParaM2(u.areaPrivativaMm2)) : '—'}
          </span>
        );
      case 'fracaoIdeal': {
        if (fracaoNbr) {
          const n = fracaoNbr.get(u.numero);
          return (
            <span className="block text-right text-sm tabular-nums text-gray-700" title={n ? `${n.decimal.toFixed(10)} — Quadro IV-B` : 'Fora do Quadro IV-B'}>
              {n ? `${n.milesimos.toLocaleString('pt-BR', { minimumFractionDigits: 4, maximumFractionDigits: 4 })} ‰` : '—'}
            </span>
          );
        }
        const f = formatarFracao(u.fracaoIdeal);
        return (
          <span className="block text-right text-sm tabular-nums text-gray-500" title={`${f.decimal} — estimada: privativa ÷ Σ privativas, sem coeficiente de equivalência`}>
            {u.ambientes.length ? f.milesimos : '—'}
          </span>
        );
      }
      case 'geminadaCom':
        return <span className="text-sm text-gray-600">{u.geminadaCom.length ? u.geminadaCom.map(numeroDe).join(', ') : '—'}</span>;
      case 'espelho': {
        const e = doEspelho.get(u.id);
        if (!e) return null;
        const atencao = e.situacao.tipo === 'DESATUALIZADO' || e.situacao.tipo === 'TIPOLOGIA_FORA';
        return (
          <span className={`text-xs ${atencao ? 'text-amber-700' : e.situacao.tipo === 'EM_DIA' ? 'text-emerald-700' : 'text-gray-600'}`} data-testid={`corte-situacao-${u.numero}`}>
            {textoDaSituacao(e.situacao)}
          </span>
        );
      }
      case 'plantaNoEspelho': {
        const p = doEspelho.get(u.id)?.planta;
        if (!p) return null;
        const atencao = p.situacao.tipo === 'DESATUALIZADO' || p.situacao.tipo === 'TIPOLOGIA_FORA';
        return (
          <span className={`text-xs ${atencao ? 'text-amber-700' : p.situacao.tipo === 'EM_DIA' ? 'text-emerald-700' : 'text-gray-600'}`} data-testid={`planta-situacao-${u.numero}`}>
            {textoDaSituacao(p.situacao)}
            {p.aviso && (
              <span className="mt-1 block text-amber-700" data-testid={`planta-aviso-${u.numero}`}>
                {p.aviso}
              </span>
            )}
          </span>
        );
      }
      default:
        return null;
    }
  };

  return (
    <div className="space-y-4" data-testid="tela-unidades">
      {/* Resumo: o que existe e o que falta compor. */}
      <div className="rounded-[6px] border border-gray-200 bg-white px-5 py-3 text-sm text-gray-700">
        <strong className="text-gray-900">{quadro.unidades.length}</strong> unidade(s) ·{' '}
        <strong className="text-gray-900">{fmt(mm2ParaM2(quadro.totalPrivativaMm2))} m²</strong> privativos
        {semAmbiente > 0 && <span className="text-amber-700"> · {semAmbiente} sem ambientes</span>}
        {semUnidade > 0 && <span className="text-slate-500"> · {semUnidade} ambiente(s) fora de unidade (áreas comuns ou por compor)</span>}
        <p className="mt-1 text-xs text-slate-500">
          Área privativa: pelo eixo só a parede dividida com outra unidade; a da fachada e a do corredor/hall (área comum) entram inteiras, pela face
          externa. Área comum do pavimento = construída − privativas.{' '}
          {fracaoNbr
            ? 'Fração ideal = a do Quadro IV-B da NBR 12721 (Analisar › Áreas NBR 12721), com os coeficientes de equivalência e o rateio das áreas comuns.'
            : 'Fração estimada = privativa ÷ Σ privativas, sem coeficiente de equivalência — a fração ideal da incorporação sai em Analisar › Áreas NBR 12721.'}
        </p>
        {fracoesNbr12721?.motivo && <p className="mt-1 text-xs text-amber-700">{fracoesNbr12721.motivo}</p>}
      </div>

      <TabsBar<'unidades' | 'pavimentos'>
        tabs={[
          { id: 'unidades', label: 'Unidades', badge: quadro.unidades.length, badgeTitulo: 'Unidades do estudo' },
          { id: 'pavimentos', label: 'Pavimentos', badge: quadro.pavimentos.length, badgeTitulo: 'Pavimentos do estudo' },
        ]}
        value={aba}
        onChange={setAba}
        rotulo="Tabelas da tela Unidades"
      />

      {aba === 'unidades' && repetindo && (
        <div className="rounded-[6px] border border-blue-200 bg-blue-50 px-5 py-3 text-sm text-slate-700" data-testid="repetir-unidade">
          <p className="font-semibold text-gray-900">
            Repetir a unidade {quadro.unidades.find((u) => u.id === repetindo)?.numero}
          </p>
          <p className="mt-0.5 text-xs text-slate-600">
            Cria um <strong>grupo</strong> com as paredes, a estrutura e as etiquetas da unidade e uma <strong>instância</strong> espelhada encostada no lado escolhido (ou deslocada), já
            como a unidade nova. Editar a original propaga para a cópia; a parede da divisa vira geminada. Um Ctrl+Z desfaz.
          </p>
          <div className="mt-2 flex flex-wrap items-end gap-2">
            {(Object.keys(ROTULO_DO_MODO) as ModoDeRepeticao[]).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => setModo(m)}
                aria-pressed={modo === m}
                className={`h-8 rounded-[6px] border px-2.5 text-xs font-medium ${modo === m ? 'border-blue-600 bg-blue-600 text-white' : 'border-slate-300 bg-white text-slate-700'}`}
              >
                {ROTULO_DO_MODO[m]}
              </button>
            ))}
            {modo === 'DESLOCADA' && (
              <>
                <label className="flex flex-col text-[11px] text-slate-600">
                  ΔX (mm)
                  <input type="number" step={50} value={dx} onChange={(e) => setDx(e.target.value)} aria-label="Deslocamento X da cópia (mm)" className="h-8 w-24 rounded-[6px] border border-gray-300 px-2 text-xs bg-white enabled:hover:border-gray-400" />
                </label>
                <label className="flex flex-col text-[11px] text-slate-600">
                  ΔY (mm)
                  <input type="number" step={50} value={dy} onChange={(e) => setDy(e.target.value)} aria-label="Deslocamento Y da cópia (mm)" className="h-8 w-24 rounded-[6px] border border-gray-300 px-2 text-xs bg-white enabled:hover:border-gray-400" />
                </label>
              </>
            )}
            <label className="flex flex-col text-[11px] text-slate-600">
              Número da cópia
              <input value={numeroDaCopia} onChange={(e) => setNumeroDaCopia(e.target.value)} aria-label="Número da unidade copiada" className="h-8 w-28 rounded-[6px] border border-gray-300 px-2 text-xs bg-white enabled:hover:border-gray-400" />
            </label>
            <button type="button" onClick={repetir} className="h-8 rounded-[6px] bg-blue-600 px-3 text-xs font-semibold text-white">
              Repetir
            </button>
            <button type="button" onClick={() => setRepetindo(null)} className="h-8 px-2 text-xs text-slate-600">
              Cancelar
            </button>
          </div>
          {avisoDaRepeticao && (
            <p role="status" className="mt-2 text-xs text-amber-700">
              {avisoDaRepeticao}
            </p>
          )}
        </div>
      )}

      {aba === 'unidades' && (
        <StandardTable<Linha>
          columns={colunas}
          storageKey="blueprint:unidades"
          rows={quadro.unidades}
          rowKey={(u) => u.id}
          renderCell={celula}
          sortValue={(key, u) => {
            if (key === 'areaPrivativaM2') return u.areaPrivativaMm2;
            if (key === 'fracaoIdeal') return fracaoNbr ? (fracaoNbr.get(u.numero)?.decimal ?? -1) : u.fracaoIdeal;
            if (key === 'pavimentos') return u.levelIds.map(nomeDoNivel).join(' + ');
            return (u as unknown as Record<string, string | number | boolean | null>)[key];
          }}
          searchText={(u) => `${u.numero} ${u.tipologia ?? ''} ${u.ambientes.map((s) => s.name ?? '').join(' ')}`}
          searchPlaceholder="Buscar unidade ou ambiente…"
          actions={{
            width: espelho?.plantas ? 168 : espelho ? 132 : 96,
            render: (u) => (
              <div className="flex items-center gap-1">
                {espelho && (
                  // Botão desligado esconde o title (pointer-events-none): o motivo vai no span.
                  <span title={doEspelho.get(u.id)?.motivo ?? undefined}>
                    <ActionIconButton
                      kind="share"
                      title={`Enviar o corte 3D da unidade ${u.numero} ao Espelho de Vendas`}
                      aria-label={`Enviar o corte 3D da unidade ${u.numero} ao Espelho de Vendas`}
                      disabled={!!doEspelho.get(u.id)?.motivo}
                      onClick={() => setEnviandoCorte(u.id)}
                    />
                  </span>
                )}
                {espelho?.plantas && (
                  <span title={doEspelho.get(u.id)?.planta?.motivo ?? undefined}>
                    <ActionIconButton
                      kind="share"
                      icon={<FileImage className="w-4 h-4" />}
                      title={`Enviar a planta da unidade ${u.numero} ao Espelho de Vendas`}
                      aria-label={`Enviar a planta da unidade ${u.numero} ao Espelho de Vendas`}
                      disabled={!!doEspelho.get(u.id)?.planta?.motivo}
                      onClick={() => setEnviandoPlanta(u.id)}
                    />
                  </span>
                )}
                <ActionIconButton kind="duplicate" title={`Repetir a unidade ${u.numero} (espelhada ou deslocada)`} aria-label={`Repetir a unidade ${u.numero}`} onClick={() => abrirRepeticao(u)} disabled={u.ambientes.length === 0} />
                <ActionIconButton kind="delete" title={`Excluir a unidade ${u.numero} (os ambientes ficam)`} onClick={() => tentar({ type: 'DeleteUnidade', unidadeId: u.id })} />
              </div>
            ),
          }}
          toolbarRight={
            <div className="flex items-center gap-2">
              <input
                value={novoNumero}
                onChange={(e) => setNovoNumero(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && criar()}
                placeholder="Número (ex.: 101)"
                aria-label="Número da nova unidade"
                className="h-9 w-40 rounded-[6px] border border-gray-300 px-2 text-sm bg-white enabled:hover:border-gray-400"
              />
              <button type="button" onClick={criar} disabled={!novoNumero.trim()} className="inline-flex h-9 items-center gap-1.5 rounded-[6px] bg-blue-600 px-3 text-sm font-medium text-white disabled:bg-slate-300">
                <Plus className="h-4 w-4" /> Nova unidade
              </button>
            </div>
          }
          empty={{ title: 'Nenhuma unidade ainda', subtitle: 'Crie pelo número; depois escolha a unidade no cartão de cada ambiente.' }}
          footer={
            erro || aviso ? (
              <div className="px-5 py-2 text-xs">
                {erro && <p className="text-red-700" role="alert">{erro}</p>}
                {aviso && <p className="text-slate-600" role="status">{aviso}</p>}
              </div>
            ) : undefined
          }
        />
      )}

      {aba === 'pavimentos' && (
        <StandardTable<QuadroDeUnidades['pavimentos'][number]>
          columns={COLUNAS_PAVIMENTO}
          storageKey="blueprint:unidadesPavimentos"
          rows={quadro.pavimentos}
          rowKey={(p) => p.levelId}
          renderCell={(key, p) => {
            switch (key) {
              case 'nome':
                return <span className="text-sm font-medium text-gray-800">{p.nome}</span>;
              case 'unidades':
                return <span className="block text-right text-sm tabular-nums text-gray-700">{p.unidades}</span>;
              case 'areaConstruidaM2':
                return <span className="block text-right text-sm tabular-nums text-gray-700">{fmt(mm2ParaM2(p.areaConstruidaMm2))}</span>;
              case 'areaPrivativaM2':
                return <span className="block text-right text-sm font-semibold tabular-nums text-gray-900">{fmt(mm2ParaM2(p.areaPrivativaMm2))}</span>;
              case 'areaComumM2':
                return <span className="block text-right text-sm tabular-nums text-gray-700">{fmt(mm2ParaM2(p.areaComumMm2))}</span>;
              default:
                return null;
            }
          }}
          sortValue={(key, p) => (key === 'nome' ? p.nome : (p as unknown as Record<string, number>)[key.replace('M2', 'Mm2')] ?? p.unidades)}
          searchText={(p) => p.nome}
          searchPlaceholder="Buscar pavimento…"
          empty={{ title: 'Sem pavimentos' }}
        />
      )}

      {espelho?.empreendimento && enviandoCorte && doEspelho.get(enviandoCorte) && (
        <EnviarCorteDaUnidade
          model={model}
          unidadeId={enviandoCorte}
          empreendimento={espelho.empreendimento}
          estudoId={espelho.estudoId}
          corteAtual={espelho.cortes.get(chaveDaTipologia(quadro.unidades.find((u) => u.id === enviandoCorte)?.tipologia)) ?? null}
          situacao={doEspelho.get(enviandoCorte)!.situacao}
          onFechar={() => setEnviandoCorte(null)}
          onEnviado={espelho.onRecarregar}
        />
      )}
      {espelho?.empreendimento && espelho.plantas && enviandoPlanta && doEspelho.get(enviandoPlanta)?.planta && (
        <EnviarPlantaDaUnidade
          model={model}
          unidadeId={enviandoPlanta}
          empreendimento={espelho.empreendimento}
          estudoId={espelho.estudoId}
          plantaAtual={espelho.plantas.get(chaveDaTipologia(quadro.unidades.find((u) => u.id === enviandoPlanta)?.tipologia)) ?? null}
          situacao={doEspelho.get(enviandoPlanta)!.planta!.situacao}
          avisoDaTipologia={doEspelho.get(enviandoPlanta)!.planta!.aviso}
          areaDoDesenhoM2={mm2ParaM2(quadro.unidades.find((u) => u.id === enviandoPlanta)?.areaPrivativaMm2 ?? 0)}
          rotuloDoUso={espelho.rotuloDoUso}
          onFechar={() => setEnviandoPlanta(null)}
          onEnviado={espelho.onRecarregar}
        />
      )}
    </div>
  );
}

export type { MedidaDaUnidade };

import React, { useMemo, useState } from 'react';
import {
  DndContext,
  KeyboardSensor,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
} from '@dnd-kit/core';
import {
  SortableContext,
  arrayMove,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { ArrowLeftRight, ChevronDown, ChevronUp, GripVertical, Layers, Pencil, Plus, Search } from 'lucide-react';
import { useAbrirModelo } from './abrirModeloContexto';
import type { CamadaParede, FuncaoCamada, HachuraDaCamada, QuantidadeCamada, Wall } from '../../utils/blueprintKernel';
import CampoDeHachura, { camadaComHachura } from './CampoDeHachura';
import { somaDasCamadas } from '../../utils/blueprintKernel';
import ActionIconButton from '../ui/ActionIconButton';
import { useConfirm } from '../ui/confirm';
import DatabasePickerModal from '../DatabasePickerModal';
import OpcoesDeModeloDeParede from './OpcoesDeModeloDeParede';
import SeletorDeMaterial from './SeletorDeMaterial';
import { desempenhoTermico, type Material } from '../../utils/blueprintMateriais';
import { CampoMedida } from './PainelParedeSelecionada';
import type { TipoDeElemento } from '../../services/blueprintElementTypeService';
import { camadasDoModelo, paredeIgualAoModelo } from '../../utils/blueprintModelosDeComposicao';
import { COR_DA_FUNCAO_DE_CAMADA } from '../../utils/blueprintAparenciaDaParte';

/**
 * Editor da COMPOSIÇÃO da parede selecionada.
 *
 * ─── POR QUE ARQUIVO PRÓPRIO ────────────────────────────────────────────────
 *
 * `PainelParedeSelecionada.tsx` já passa de 500 linhas cuidando de parede E
 * abertura. A composição é um editor inteiro — lista reordenável, catálogo,
 * quantitativo por linha —, e enfiá-la lá dentro faria o arquivo virar duas
 * telas empilhadas. `PainelEstruturaSelecionada.tsx` já estabeleceu o
 * precedente de painéis irmãos.
 *
 * ─── A ESPESSURA É DERIVADA, E O CAMPO MOSTRA ISSO ──────────────────────────
 *
 * Com composição, `thicknessMm` é a SOMA das camadas — o kernel recusa
 * `SetThickness` numa parede que as tem. Por isso o total aparece em modo
 * leitura, no rodapé: um campo editável ali prometeria uma edição que o kernel
 * não aceita, e "não faz nada ao digitar" é pior do que não existir.
 *
 * ─── UM COMANDO POR GESTO ───────────────────────────────────────────────────
 *
 * Toda ação daqui — adicionar, excluir, duplicar, reordenar, mudar espessura ou
 * material — monta a lista NOVA inteira e chama `aoMudar` uma vez. O kernel
 * recebe um `SetWallLayers`, valida o conjunto e grava um único passo de
 * desfazer. É a razão de não haver comando granular: os estados intermediários
 * de uma edição (tirar uma camada antes de engrossar outra) violam o invariante
 * da soma, e passariam pelo validador se fossem comandos separados.
 */

/** Rótulo de cada função construtiva. Ordem = a que aparece no seletor. */
const FUNCOES: { valor: FuncaoCamada; rotulo: string; ajuda: string }[] = [
  { valor: 'VEDACAO', rotulo: 'Vedação', ajuda: 'Bloco, tijolo — o corpo da parede.' },
  { valor: 'ESTRUTURAL', rotulo: 'Estrutural', ajuda: 'Concreto ou alvenaria estrutural.' },
  { valor: 'REVESTIMENTO', rotulo: 'Revestimento', ajuda: 'Chapisco, emboço, reboco, gesso.' },
  { valor: 'ACABAMENTO', rotulo: 'Acabamento', ajuda: 'Cerâmica, pintura, papel.' },
  { valor: 'ISOLAMENTO', rotulo: 'Isolamento', ajuda: 'Lã, EPS, manta acústica ou térmica.' },
  { valor: 'CAMARA_AR', rotulo: 'Câmara de ar', ajuda: 'Vazio entre folhas. Ocupa espessura, não é material.' },
];

const ROTULO_FUNCAO = new Map(FUNCOES.map((f) => [f.valor, f.rotulo]));

/** As mesmas cores do desenho — a legenda tem de bater com o que está na tela (uma tabela só, a da aparência). */
const COR_FUNCAO = COR_DA_FUNCAO_DE_CAMADA;

/** Espessura de uma camada nova, em mm. Reboco é o caso mais comum. */
const ESPESSURA_NOVA_MM = 25;

interface Props {
  parede: Wall;
  /**
   * As camadas já MEDIDAS, na ordem da composição. Vem de fora porque o cálculo
   * é do quantitativo do modelo inteiro (`computeQuantities`), que o editor já
   * roda ao vivo — refazer a conta aqui seria uma segunda fórmula de área de
   * face, e a primeira a divergir quando o desconto de vão mudar.
   */
  medidas: QuantidadeCamada[];
  /** `null` devolve a parede ao estado homogêneo, preservando a espessura. */
  aoMudar: (camadas: CamadaParede[] | null) => void;
  /** BIBLIOTECA (E7.4): materiais da organização para escolher sem abrir o catálogo. */
  materiais?: readonly Material[];
  /**
   * MODELOS DE PAREDE (13/12/2026): os modelos ativos da família PAREDE (Modelos › Paredes). Substituem o antigo
   * "tipo de parede salvo": aplicar grava camadas + nome do modelo num comando, e o editor orienta a face externa.
   */
  modelos?: readonly TipoDeElemento[];
  aoAplicarModelo?: (nome: string) => void;
  /** Inverte a ordem das camadas (a face externa troca de lado). Só com camadas. */
  aoVirarFaces?: () => void;
  /** "Aplicar a várias paredes" (18/12/2026): abre a gaveta de unidade, pavimento, torre ou projeto. */
  aoAplicarAVarias?: () => void;
  /** Abre Modelos › Paredes com um modelo novo semeado com a composição desta parede. */
  aoCriarModelo?: () => void;
}

export default function PainelCamadasParede({
  parede,
  medidas,
  aoMudar,
  materiais = [],
  modelos = [],
  aoAplicarModelo,
  aoVirarFaces,
  aoCriarModelo,
  aoAplicarAVarias,
}: Props) {
  const confirm = useConfirm();
  const [escolhendoItemDe, setEscolhendoItemDe] = useState<number | null>(null);

  const camadas = parede.camadas ?? null;
  const total = camadas ? somaDasCamadas(camadas) : parede.thicknessMm;

  // ── Modelo de parede ───────────────────────────────────────────────────────
  //
  // O catálogo vem do editor (o mesmo `tiposDoCatalogo` da tela Modelos): sem segunda leitura ao banco aqui.
  const blocoDoModelo = aoAplicarModelo ? (
    <BlocoDoModelo
      parede={parede}
      modelos={modelos}
      aoAplicar={aoAplicarModelo}
      aoVirarFaces={camadas ? aoVirarFaces : undefined}
      aoCriarModelo={camadas ? aoCriarModelo : undefined}
      aoAplicarAVarias={aoAplicarAVarias}
    />
  ) : null;

  const sensores = useSensors(
    useSensor(PointerSensor),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  /**
   * Chave estável por posição, para o dnd-kit.
   *
   * `CamadaParede` não tem id — é dado de valor dentro do payload canônico, e
   * dar um id a ela o levaria para o hash do desenho sem descrever nada dele.
   * O índice serve porque a lista é curta e a reordenação reescreve o array
   * inteiro de uma vez.
   */
  const ids = useMemo(() => (camadas ?? []).map((_, i) => `camada-${i}`), [camadas]);

  function trocar(indice: number, campos: Partial<CamadaParede>) {
    if (!camadas) return;
    aoMudar(camadas.map((c, i) => (i === indice ? { ...c, ...campos } : c)));
  }

  function adicionar() {
    const nova: CamadaParede = {
      espessuraMm: ESPESSURA_NOVA_MM,
      itemCode: '',
      descricao: '',
      funcao: 'REVESTIMENTO',
    };
    aoMudar([...(camadas ?? []), nova]);
  }

  function duplicar(indice: number) {
    if (!camadas) return;
    const copia = { ...camadas[indice] };
    aoMudar([...camadas.slice(0, indice + 1), copia, ...camadas.slice(indice + 1)]);
  }

  async function excluir(indice: number) {
    if (!camadas) return;
    const c = camadas[indice];
    const ok = await confirm({
      title: 'Excluir esta camada?',
      message:
        `A parede vai de ${total} mm para ${total - c.espessuraMm} mm, e a face traçada ` +
        `fica onde está. Dá para desfazer com Ctrl+Z.`,
      variant: 'danger',
      confirmLabel: 'Excluir',
    });
    if (!ok) return;

    const restantes = camadas.filter((_, i) => i !== indice);
    // Tirar a ÚLTIMA camada não deixa uma lista vazia — o kernel recusa isso
    // (`EMPTY_LAYERS`). O que ela significa é "esta parede voltou a ser
    // homogênea", e é isso que se manda.
    aoMudar(restantes.length === 0 ? null : restantes);
  }

  function mover(indice: number, direcao: -1 | 1) {
    if (!camadas) return;
    const destino = indice + direcao;
    if (destino < 0 || destino >= camadas.length) return;
    aoMudar(arrayMove(camadas, indice, destino));
  }

  function aoSoltar(evento: DragEndEvent) {
    if (!camadas) return;
    const { active, over } = evento;
    if (!over || active.id === over.id) return;
    const de = ids.indexOf(String(active.id));
    const para = ids.indexOf(String(over.id));
    if (de < 0 || para < 0) return;
    aoMudar(arrayMove(camadas, de, para));
  }

  async function voltarAHomogenea() {
    const ok = await confirm({
      title: 'Voltar a parede homogênea?',
      message:
        `A composição é descartada e a parede fica com os ${total} mm que tem agora. ` +
        `O quantitativo volta a medir um volume de alvenaria só, sem separar material.`,
      variant: 'warning',
      confirmLabel: 'Voltar a homogênea',
    });
    if (ok) aoMudar(null);
  }

  // ── Parede ainda homogênea ─────────────────────────────────────────────────
  if (!camadas) {
    return (
      <div className="mt-3 rounded-[10px] border border-slate-200 bg-slate-50/60 p-3">
        <div className="flex items-center gap-2">
          <Layers className="h-4 w-4 text-slate-400" />
          <p className="text-xs font-semibold text-slate-500">Composição</p>
        </div>
        {blocoDoModelo}
        <p className="mt-1.5 text-[11px] text-slate-500">
          Parede homogênea de {parede.thicknessMm} mm. Em camadas, cada material ganha área e
          volume próprios no quantitativo — e a espessura passa a ser a soma delas.
        </p>
        <button
          type="button"
          onClick={() =>
            aoMudar([
              {
                espessuraMm: parede.thicknessMm,
                itemCode: '',
                descricao: '',
                funcao: 'VEDACAO',
              },
            ])
          }
          className="mt-2.5 flex h-9 items-center gap-1.5 rounded-[6px] bg-blue-600 px-3.5 text-[13px] font-medium text-white transition-all hover:bg-blue-700 active:scale-95"
        >
          <Layers className="h-[15px] w-[15px]" />
          Dividir em camadas
        </button>
      </div>
    );
  }

  // ── Parede com composição ──────────────────────────────────────────────────
  return (
    <div className="mt-3 rounded-[10px] border border-slate-200 bg-white p-3">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Layers className="h-4 w-4 text-slate-400" />
          <p className="text-xs font-semibold text-slate-500">
            Composição · {camadas.length} {camadas.length === 1 ? 'camada' : 'camadas'}
          </p>
        </div>
        <button
          type="button"
          onClick={adicionar}
          title="Acrescenta uma camada de 25 mm no fim da composição"
          className="flex h-9 items-center gap-1.5 rounded-[6px] bg-blue-600 px-3 text-[13px] font-medium text-white transition-all hover:bg-blue-700 active:scale-95"
        >
          <Plus className="h-[15px] w-[15px]" />
          Camada
        </button>
      </div>

      <p className="mt-1.5 text-[11px] text-slate-400">
        Da face esquerda para a direita, no sentido em que a parede foi desenhada.
      </p>

      {/* MODELO — fica no topo porque aplicar um modelo substitui a lista inteira: é a decisão que vem ANTES de
          mexer camada a camada, não depois. */}
      {blocoDoModelo}

      <DndContext sensors={sensores} collisionDetection={closestCenter} onDragEnd={aoSoltar}>
        <SortableContext items={ids} strategy={verticalListSortingStrategy}>
          <ul className="mt-2 space-y-1.5">
            {camadas.map((camada, i) => (
              <LinhaDeCamada
                key={ids[i]}
                id={ids[i]}
                camada={camada}
                indice={i}
                total={camadas.length}
                medida={medidas[i] ?? null}
                onEspessura={(mm) => trocar(i, { espessuraMm: mm })}
                onFuncao={(funcao) => trocar(i, { funcao })}
                onEscolherItem={() => setEscolhendoItemDe(i)}
                onLimparItem={() => trocar(i, { itemCode: '', descricao: '' })}
                materiais={materiais}
                onMaterial={(m) => trocar(i, { itemCode: m.codigo, descricao: m.nome, ...(m.funcao ? { funcao: m.funcao } : {}) })}
                onDuplicar={() => duplicar(i)}
                onExcluir={() => excluir(i)}
                onMover={(d) => mover(i, d)}
                onHachura={(h) => camadas && aoMudar(camadas.map((c, k) => (k === i ? camadaComHachura(c, h) : c)))}
              />
            ))}
          </ul>
        </SortableContext>
      </DndContext>

      {/* O TOTAL, em leitura. Ver o cabeçalho: com composição a espessura é
          derivada, e um campo editável aqui prometeria o que o kernel recusa. */}
      <div className="mt-2.5 flex items-center justify-between border-t border-slate-100 pt-2.5">
        <span className="text-xs font-semibold text-slate-500">Espessura total</span>
        <span className="text-sm font-medium text-slate-800">
          {total} mm
          <span className="ml-1.5 text-[11px] font-normal text-slate-400">soma das camadas</span>
        </span>
      </div>
      {/* DESEMPENHO TÉRMICO (04/10/2026, E0.3 da climatização — achado 4): o U da
          parede já era calculado para piso e forro e nunca aparecia aqui, onde as
          camadas são editadas. Rsi 0,13 / Rse 0,04 (superfície vertical, NBR 15220).
          Camada sem λ no catálogo = U não calculado, dito pelo nome da camada. */}
      {camadas && materiais.length > 0 && (() => {
        const termico = desempenhoTermico(camadas, new Map(materiais.map((m) => [m.codigo, m])), 0.13, 0.04);
        return (
          <div className="mt-1.5 flex items-center justify-between text-xs" data-testid="parede-desempenho-termico">
            <span className="font-semibold text-slate-500">Desempenho térmico</span>
            {termico.transmitanciaWm2K != null ? (
              <span className="tabular-nums text-slate-700" title="U = 1/(Rsi + Σe/λ + Rse), NBR 15220, parede">
                U {termico.transmitanciaWm2K.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} W/m²·K
                <span className="ml-1.5 text-[11px] text-slate-400">R {termico.resistenciaM2KW.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} m²·K/W</span>
              </span>
            ) : (
              <span className="text-[11px] text-amber-800" title={termico.camadasSemLambda.join(', ')}>
                sem λ em {termico.camadasSemLambda.length} camada(s) — U não calculado
              </span>
            )}
          </div>
        );
      })()}

      <button
        type="button"
        onClick={voltarAHomogenea}
        className="mt-2 text-[11px] font-medium text-slate-500 underline-offset-2 transition-colors hover:text-slate-700 hover:underline"
      >
        Voltar a parede homogênea
      </button>

      <DatabasePickerModal
        isOpen={escolhendoItemDe !== null}
        onClose={() => setEscolhendoItemDe(null)}
        title="Material da camada"
        subtitle="SINAPI ou base própria. A unidade do item decide se a camada entra no orçamento por volume (m³) ou por área de face (m²)."
        onSelect={(item) => {
          if (escolhendoItemDe !== null) {
            trocar(escolhendoItemDe, { itemCode: item.code, descricao: item.description });
          }
          setEscolhendoItemDe(null);
        }}
      />
    </div>
  );
}

/**
 * MODELO DA PAREDE (13/12/2026): seletor (agrupado pelas variações), "ajustada na peça" quando as camadas
 * divergem do modelo (em qualquer orientação), voltar ao modelo, virar faces e criar um modelo a partir dela.
 */
function BlocoDoModelo({
  parede,
  modelos,
  aoAplicar,
  aoVirarFaces,
  aoCriarModelo,
  aoAplicarAVarias,
}: {
  parede: Wall;
  modelos: readonly TipoDeElemento[];
  aoAplicar: (nome: string) => void;
  aoVirarFaces?: () => void;
  aoCriarModelo?: () => void;
  aoAplicarAVarias?: () => void;
}) {
  const atual = parede.modelo ?? '';
  const doCatalogo = atual ? modelos.find((t) => t.nome === atual) ?? null : null;
  /** "Editar modelo" (14/12/2026): o modelo da parede em Gerenciar › Modelos — só o do catálogo, só dentro do editor. */
  const abrirModelo = useAbrirModelo();
  const ajustada = !!doCatalogo && !paredeIgualAoModelo(parede, camadasDoModelo(doCatalogo.propriedades));
  const vazio = modelos.length === 0;
  return (
    <div className="mt-2" data-testid="parede-modelo">
      <div className="flex items-center gap-1.5">
        <select
          value={atual}
          onChange={(e) => {
            if (e.target.value) aoAplicar(e.target.value);
          }}
          disabled={vazio && !atual}
          aria-label="Modelo de parede"
          title={
            vazio && !atual
              ? 'Nenhum modelo de parede nesta organização — crie em Gerenciar › Modelos › Paredes'
              : 'Aplica o modelo: as camadas dele, com a face externa voltada para fora do ambiente'
          }
          className="h-9 min-w-0 flex-1 rounded-[6px] border border-gray-300 bg-white px-2 text-sm font-normal text-slate-800 outline-none transition-all focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 disabled:bg-slate-50 disabled:text-slate-500 enabled:hover:border-gray-400"
        >
          <option value="">{vazio ? 'Nenhum modelo de parede' : 'Sem modelo — escolher…'}</option>
          {atual && !doCatalogo && <option value={atual}>{atual} (fora do catálogo)</option>}
          <OpcoesDeModeloDeParede modelos={modelos} />
        </select>
        {aoVirarFaces && (
          <button
            type="button"
            onClick={aoVirarFaces}
            title="A camada de fora passa para o outro lado. A espessura não muda, nada se move."
            className="flex h-9 shrink-0 items-center gap-1.5 rounded-[6px] border border-slate-200 bg-white px-2.5 text-[13px] font-medium text-slate-700 transition-all hover:border-blue-300 hover:text-blue-600 active:scale-95"
          >
            <ArrowLeftRight className="h-[15px] w-[15px]" />
            Virar faces
          </button>
        )}
        {doCatalogo && abrirModelo && (
          <button
            type="button"
            onClick={() => abrirModelo('PAREDE', doCatalogo.nome)}
            title={`Abre ${doCatalogo.nome} em Gerenciar › Modelos — editar o modelo pergunta se atualiza as paredes`}
            className="flex h-9 shrink-0 items-center gap-1.5 rounded-[6px] border border-slate-200 bg-white px-2.5 text-[13px] font-medium text-slate-700 transition-all hover:border-blue-300 hover:text-blue-600 active:scale-95"
          >
            <Pencil className="h-[15px] w-[15px]" />
            Editar modelo
          </button>
        )}
      </div>
      {ajustada && (
        <div className="mt-1.5 flex items-center justify-between gap-2 text-xs">
          <span className="text-amber-800">Ajustada na peça — as camadas diferem do modelo</span>
          <button
            type="button"
            onClick={() => aoAplicar(atual)}
            className="h-9 shrink-0 rounded-[6px] border border-slate-200 bg-white px-2.5 text-[13px] font-medium text-slate-700 transition-all hover:border-blue-300 hover:text-blue-600 active:scale-95"
          >
            Voltar ao modelo
          </button>
        </div>
      )}
      {aoAplicarAVarias && (
        <button
          type="button"
          onClick={aoAplicarAVarias}
          disabled={vazio}
          title={vazio ? 'Nenhum modelo de parede nesta organização — crie em Gerenciar › Modelos › Paredes' : 'Aplica um modelo às paredes da unidade, do pavimento, da torre ou do projeto de uma vez'}
          className="mt-1.5 flex h-9 w-full items-center justify-center gap-1.5 rounded-[6px] border border-slate-200 bg-white px-2.5 text-[13px] font-medium text-slate-700 transition-all enabled:hover:border-blue-300 enabled:hover:text-blue-600 enabled:active:scale-95 disabled:cursor-not-allowed disabled:opacity-50"
        >
          <Layers className="h-[15px] w-[15px]" />
          Aplicar a várias paredes
        </button>
      )}
      {aoCriarModelo && (
        <button
          type="button"
          onClick={aoCriarModelo}
          className="mt-1.5 text-[11px] font-medium text-blue-700 underline-offset-2 transition-colors hover:text-blue-800 hover:underline"
        >
          Criar modelo a partir desta parede
        </button>
      )}
    </div>
  );
}

function LinhaDeCamada({
  id,
  camada,
  indice,
  total,
  medida,
  onEspessura,
  onFuncao,
  onEscolherItem,
  onLimparItem,
  materiais,
  onMaterial,
  onDuplicar,
  onExcluir,
  onMover,
  onHachura,
}: {
  id: string;
  camada: CamadaParede;
  indice: number;
  total: number;
  medida: QuantidadeCamada | null;
  onEspessura: (mm: number) => void;
  onFuncao: (funcao: FuncaoCamada) => void;
  onEscolherItem: () => void;
  onLimparItem: () => void;
  materiais: readonly Material[];
  onMaterial: (m: Material) => void;
  onDuplicar: () => void;
  onExcluir: () => void;
  onMover: (direcao: -1 | 1) => void;
  /** F6: o padrão de hachura da camada; `undefined` tira. */
  onHachura: (h: HachuraDaCamada | undefined) => void;
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id });

  const estilo: React.CSSProperties = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.5 : 1,
  };

  return (
    <li
      ref={setNodeRef}
      style={estilo}
      className="rounded-[6px] border border-slate-200 bg-white p-2"
    >
      {/* TRÊS FAIXAS, e não uma linha só.
          O painel da parede tem ~270 px no app real (conferido em 01/09/2026
          com a sidebar aberta, `<main>` a 1340 px). Numa linha única, o campo de
          espessura era EMPURRADO PARA FORA da borda: sobrava um "mm" cortado, e
          a medida — que é o campo mais editado desta tela — ficava inalcançável.
          Nenhum harness pegou isso, porque harness não tem sidebar. */}

      {/* Faixa 1 — identidade e ações: alça, cor, função, mover, duplicar, excluir. */}
      <div className="flex items-center gap-1">
        {/* Alça DEDICADA, não a linha inteira: a linha tem campos que se arrasta
            para selecionar texto, e um arraste de seleção virando reordenação é
            o defeito clássico dessa combinação. Mesmo padrão de `BudgetRow`. */}
        <button
          type="button"
          {...attributes}
          {...listeners}
          title="Arrastar para reordenar"
          className="shrink-0 cursor-grab text-slate-300 transition-colors hover:text-slate-500 active:cursor-grabbing"
        >
          <GripVertical className="h-4 w-4" />
        </button>

        {/* Amostra da cor — a mesma do desenho, para a lista e a planta se
            lerem juntas. Quadrado com borda, não pílula (§8). */}
        <span
          aria-hidden="true"
          className="h-3.5 w-3.5 shrink-0 rounded-[3px] border border-slate-300"
          style={{ backgroundColor: COR_FUNCAO[camada.funcao] }}
        />

        <select
          value={camada.funcao}
          onChange={(e) => onFuncao(e.target.value as FuncaoCamada)}
          aria-label={`Função da camada ${indice + 1}`}
          className="h-8 min-w-0 flex-1 rounded-[6px] border border-gray-300 bg-white px-1.5 text-sm font-normal text-slate-800 outline-none transition-all focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 enabled:hover:border-gray-400"
        >
          {FUNCOES.map((f) => (
            <option key={f.valor} value={f.valor} title={f.ajuda}>
              {f.rotulo}
            </option>
          ))}
        </select>

        {/* AÇÕES — sempre visíveis (§9), nunca em hover. */}
        <div className="flex shrink-0 flex-col gap-0.5">
          <button
            type="button"
            onClick={() => onMover(-1)}
            disabled={indice === 0}
            title="Mover para fora (uma posição acima)"
            aria-label={`Mover camada ${indice + 1} para cima`}
            className="rounded-[4px] p-0.5 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700 disabled:pointer-events-none disabled:opacity-30"
          >
            <ChevronUp className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => onMover(1)}
            disabled={indice === total - 1}
            title="Mover para dentro (uma posição abaixo)"
            aria-label={`Mover camada ${indice + 1} para baixo`}
            className="rounded-[4px] p-0.5 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700 disabled:pointer-events-none disabled:opacity-30"
          >
            <ChevronDown className="h-3.5 w-3.5" />
          </button>
        </div>
        <ActionIconButton kind="duplicate" size="sm" onClick={onDuplicar} />
        <ActionIconButton kind="delete" size="sm" onClick={onExcluir} />
      </div>

      {/* Faixa 2 — a medida: espessura editável à esquerda, o que ela dá à direita. */}
      <div className="mt-1 flex items-center justify-between gap-2 pl-5 [&>label]:mt-0">
        <CampoMedida
          rotulo=""
          valor={camada.espessuraMm}
          casas={0}
          sufixo="mm"
          chave={`${id}:${camada.espessuraMm}`}
          aoAplicar={(mm) => onEspessura(Math.round(mm))}
          ariaLabel={`Espessura da camada ${indice + 1}, em milímetros`}
        />
        {/* O QUE ESTA CAMADA DÁ. Sem isto, escolher espessura é chute: o número
            que interessa (quanto de material) só apareceria na aba de
            quantitativos, longe de onde a decisão é tomada. */}
        {medida && (
          <p className="min-w-0 truncate text-right text-[11px] text-slate-500">
            {medida.volumeM3.toFixed(3).replace('.', ',')} m³
            <span className="text-slate-400"> · {medida.areaFaceM2.toFixed(2).replace('.', ',')} m²</span>
          </p>
        )}
      </div>

      {/* Faixa 2b — F6: a hachura de material, desenho e não material (não mexe no m³ acima). */}
      <div className="mt-1 pl-5">
        <CampoDeHachura hachura={camada.hachura} onMudar={onHachura} rotulo={`da camada ${indice + 1}`} />
      </div>

      {/* Faixa 3 — o material, com a largura inteira do painel: é o campo com o
          texto mais longo (código + descrição do SINAPI), e espremê-lo ao lado
          de outra coisa devolve "Escolher ma…". */}
      {/* BIBLIOTECA (E7.4): a escolha rápida vem antes do catálogo; o botão do
          catálogo continua para o código que a biblioteca não tem. */}
      {materiais.length > 0 && (
        <div className="mt-1 pl-5">
          <SeletorDeMaterial materiais={materiais} atual={camada.itemCode} onEscolher={onMaterial} onLimpar={onLimparItem} ariaLabel={`Material da biblioteca para a camada ${indice + 1}`} />
        </div>
      )}
      <div className="mt-1 flex items-center gap-1.5 pl-5">
        <button
          type="button"
          onClick={onEscolherItem}
          title={
            camada.itemCode
              ? `Trocar o material (hoje: ${camada.itemCode} · ${camada.descricao})`
              : 'Escolher o item no catálogo SINAPI ou na base própria'
          }
          className={`flex h-8 min-w-0 flex-1 items-center gap-1.5 rounded-[6px] border px-2 text-left text-sm transition-all ${
            camada.itemCode
              ? 'border-slate-200 bg-slate-50 text-slate-800 hover:border-blue-300'
              : 'border-dashed border-slate-300 bg-white text-slate-400 hover:border-blue-300 hover:text-blue-600'
          }`}
        >
          <Search className="h-3.5 w-3.5 shrink-0" />
          {/* `block truncate` — sem o `block`, `truncate` não faz nada em
              elemento inline e o texto atravessa a borda (§6.1.2 do guia). */}
          <span className="block truncate" title={camada.descricao || undefined}>
            {camada.itemCode
              ? `${camada.itemCode} · ${camada.descricao || 'sem descrição'}`
              : 'Escolher material…'}
          </span>
        </button>
        {camada.itemCode && (
          <button
            type="button"
            onClick={onLimparItem}
            title="Desvincular o material (a camada continua no desenho)"
            className="shrink-0 px-1 text-[11px] font-medium text-slate-400 transition-colors hover:text-slate-600"
          >
            limpar
          </button>
        )}
      </div>
    </li>
  );
}

export { ROTULO_FUNCAO };

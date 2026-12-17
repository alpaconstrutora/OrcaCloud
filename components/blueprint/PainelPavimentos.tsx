/**
 * Gestão de pavimentos do editor de Planta Inteligente.
 *
 * Na PLANTA BAIXA, um radio escolhe o nível ativo — o que as ferramentas de
 * desenho editam. Nas VISTAS (elevação/3D), caixas de seleção escolhem quais
 * níveis empilhar. Ações: adicionar (`AddLevel`), editar cota/pé-direito
 * (`SetLevelProps`), duplicar (`DuplicateLevel`) e remover (`RemoveLevel`, com
 * confirmação e travado quando só há um).
 *
 * Cota e pé-direito são digitados em METROS — é como se fala de pavimento — e
 * convertidos para mm inteiro na borda.
 *
 * PLANTA DE FUNDO NOS PAVIMENTOS (12/12/2026, plano
 * `docs/planos/2026-12-12-planta-de-fundo-nos-pavimentos.md`): *"cada pavimento
 * teria sua planta de fundo, podendo ser ocultado / exbido assim como é feito
 * com a sessao camadas"*. O pavimento com prancha ganha uma seta que abre as
 * pranchas dele; cada uma tem olho e meio-tom (os mesmos de Camadas),
 * opacidade, aferir/escala, qual aparece e remover com confirmação. É o ÚNICO
 * lugar dessas operações — o ribbon Inserir › Referência só importa (§18.1).
 */

import React, { useEffect, useRef, useState } from 'react';
import { AlertTriangle, Copy, MoreVertical, Pencil, Trash2, Check, X, Layers, Link2, Unlink, ChevronRight, Contrast, Eye, EyeOff, Image as ImageIcon, Ruler, Building2 } from 'lucide-react';
import { andaresParaCopias, textoDaSituacao, torresDaSituacao, type SituacaoDoPavimento, type TorreDosVinculos } from '../../utils/blueprintAndaresNaPlanta';
import { novoUid } from '../../utils/blueprintKernel/identity';
import { useToast } from '../../hooks/useToast';
import type { BlueprintModel, Command, Level } from '../../utils/blueprintKernel';
import { useConfirm } from '../ui/confirm';
import ActionIconButton from '../ui/ActionIconButton';
import { BotaoDaLinha } from './PainelCamadas';
import { usePersistedState } from '../ui/TableUtils';
import { gruposDosPavimentos, nomeNaTorre, type GrupoDePavimentos } from '../../utils/blueprintPavimentosPorTorre';
import type { UnderlayRow } from '../../services/blueprintUnderlayService';
import { escalaVeioDoArquivo } from '../../utils/blueprintUnderlay';
import {
  agruparPranchasPorPavimento,
  alternarMeioTomDaPrancha,
  alternarOlhoDaPrancha,
  estadoDaPrancha,
  nivelDoFundo,
  pranchaTemDesenho,
  type EstadosDasPranchas,
} from '../../utils/blueprintPranchasDeFundo';

/**
 * Menu de ações de UM pavimento — Editar, Duplicar, Remover num popover só, com
 * a mesma mecânica do `MenuExibir` (mousedown fora + Esc fecham, `role="menu"`,
 * popover e não modal — `UI_PATTERNS.md`).
 *
 * Eram três ícones soltos por linha. Numa lista de pavimentos empilhados eles
 * repetem N vezes e brigam pelo espaço da linha de 307 px; agrupados, cada linha
 * volta a ter só o rádio, o nome e um gatilho.
 */
export interface AcaoNivel {
  chave: string;
  rotulo: string;
  icone: React.ComponentType<{ className?: string }>;
  onClick: () => void;
  /** Texto em rose — a ação destrutiva. */
  perigo?: boolean;
  desabilitado?: boolean;
  /** Vai para o `title` do item. */
  ajuda?: string;
}

function MenuAcoesNivel({ rotulo, acoes }: { rotulo: string; acoes: AcaoNivel[] }) {
  const [aberto, setAberto] = useState(false);
  const caixaRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!aberto) return;
    function foraDaCaixa(e: MouseEvent) {
      if (caixaRef.current && !caixaRef.current.contains(e.target as Node)) setAberto(false);
    }
    function aoTeclar(e: KeyboardEvent) {
      if (e.key === 'Escape') setAberto(false);
    }
    document.addEventListener('mousedown', foraDaCaixa);
    document.addEventListener('keydown', aoTeclar);
    return () => {
      document.removeEventListener('mousedown', foraDaCaixa);
      document.removeEventListener('keydown', aoTeclar);
    };
  }, [aberto]);

  return (
    <div className="relative shrink-0" ref={caixaRef}>
      <button
        type="button"
        onClick={() => setAberto((v) => !v)}
        aria-expanded={aberto}
        aria-haspopup="menu"
        title={rotulo}
        className={`rounded p-1 pointer-coarse:p-2 transition-colors ${
          aberto
            ? 'bg-slate-100 text-slate-600'
            : 'text-slate-400 hover:bg-slate-100 hover:text-slate-600'
        }`}
      >
        <MoreVertical className="h-3.5 w-3.5" />
      </button>

      {aberto ? (
        <div
          role="menu"
          aria-label={rotulo}
          className="absolute right-0 top-full z-30 mt-1 w-40 rounded-[10px] border border-slate-200 bg-white p-1 shadow-lg"
        >
          {acoes.map((a) => {
            const Icone = a.icone;
            return (
              <button
                key={a.chave}
                type="button"
                role="menuitem"
                disabled={a.desabilitado}
                onClick={() => {
                  setAberto(false);
                  a.onClick();
                }}
                title={a.ajuda}
                className={`flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-xs transition-colors ${
                  a.desabilitado
                    ? 'cursor-not-allowed text-slate-300'
                    : a.perigo
                      ? 'text-rose-600 hover:bg-rose-50'
                      : 'text-slate-600 hover:bg-slate-50'
                }`}
              >
                <Icone className="h-3.5 w-3.5 shrink-0" />
                <span className="truncate">{a.rotulo}</span>
              </button>
            );
          })}
        </div>
      ) : null}
    </div>
  );
}

interface Props {
  model: BlueprintModel;
  /** true = vistas (multi-seleção); false = planta baixa (nível ativo). */
  modoVista: boolean;
  nivelAtivoId: string | null;
  onEscolherAtivo: (id: string) => void;
  /** Ids dos níveis visíveis nas vistas. */
  niveisVisiveis: string[];
  onNiveisVisiveis: (ids: string[]) => void;
  run: (cmd: Command) => string[];
  /**
   * O formulário de "novo pavimento" está aberto.
   *
   * Vem de fora porque o botão que o abre mora no cabeçalho da
   * `<SecaoAccordion>` que envolve este painel — o pai precisa saber o estado
   * para trocar o rótulo do botão, e este painel precisa saber para desenhar (ou
   * não) o formulário.
   */
  adicionando: boolean;
  onAdicionando: (v: boolean) => void;
  /** As plantas de fundo do estudo, por pavimento (12/12/2026). Ausente = o painel de antes. */
  fundo?: FundoDosPavimentos;
  /** De qual torre é cada pavimento (14/12/2026). Ausente = planta sem Empreendimento: nada de torre no painel. */
  torres?: TorresDosPavimentos;
  /** Os ambientes dentro do pavimento (14/12/2026) — só na planta. Ausente = o painel não fala de ambientes. */
  ambientes?: AmbientesDosPavimentos;
}

/**
 * AMBIENTES DENTRO DO PAVIMENTO (14/12/2026, docs/planos/2026-12-14-painel-pavimentos-por-torre.md): o resumo,
 * nunca a lista. O editor deriva e mede só o pavimento ATIVO, então o bloco dele (áreas, "Abrir tela Ambientes" e os
 * avisos que impedem ambiente de fechar) vem pronto; os outros mostram a contagem e "Abrir".
 */
export interface AmbientesDosPavimentos {
  contagemDe: (levelId: string) => number;
  /** O bloco do pavimento ativo, montado pelo editor. */
  doAtivo: React.ReactNode;
  /** Quantos avisos o ativo tem — o ⚠ da linha fechada. */
  avisosDoAtivo: number;
  /** Torna o pavimento ativo e abre a tela Ambientes. */
  onAbrir: (levelId: string) => void;
}

/**
 * A torre de cada pavimento — o vínculo com os andares do Empreendimento (`utils/blueprintAndaresNaPlanta.ts`,
 * F0 do plano docs/planos/2026-12-14-levantamento-da-planta-5-niveis.md). Ligar é um Sheet do editor.
 */
export interface TorresDosPavimentos {
  /** null = ainda lendo as torres (a linha não aparece: "Sem torre" seria falso). */
  situacaoDe: (levelUid: string) => SituacaoDoPavimento | null;
  onLigar: (levelId: string) => void;
  /** Por que não dá para ligar agora (leitor, lendo as torres…); null = pode. */
  motivoSemLigar: string | null;
  /**
   * "Repetir como pavimento tipo" já liga cada cópia a um andar (16/12/2026): as torres lidas e quem grava. Ausente
   * (lendo, leitor) = as cópias nascem no topo, sem andar, como antes.
   */
  copias?: {
    vinculos: readonly TorreDosVinculos[];
    onLigar: (ligacoes: { levelUid: string; torreId: string; andar: number }[]) => Promise<void>;
  };
}

const COR_DA_SITUACAO = { TORRE: 'text-slate-600', COMPARTILHADO: 'text-violet-700', SEM_TORRE: 'text-amber-700' } as const;

/** O que o painel precisa saber e fazer com as plantas de fundo — vem de `useBlueprintUnderlay` + estado salvo. */
export interface FundoDosPavimentos {
  /** Todas as pranchas do estudo (só metadados). */
  pranchas: UnderlayRow[];
  /** A prancha que aparece no pavimento (a escolhida, ou a primeira). */
  ativaDoNivel: (nivelId: string) => string | null;
  /** A prancha que está na tela agora (a ativa do pavimento ativo), ou `null`. */
  naTelaId: string | null;
  /** Visível / meio-tom / oculta por prancha — no navegador, nunca no banco. */
  estados: EstadosDasPranchas;
  onEstados: (e: EstadosDasPranchas) => void;
  opacidadeDe: (id: string) => number;
  onOpacidade: (id: string, v: number) => void;
  onTornarAtiva: (id: string) => void;
  /** A ferramenta de aferir está armada (na prancha da tela). */
  calibrando: boolean;
  onAferir: () => void;
  /** Escala DECLARADA (1:N) da prancha da tela — só PDF. */
  onDeclararEscala: (denominador: number) => void;
  /** Milímetro por pixel da prancha da tela — só a que veio de DXF (rasterizada pelo app, escala exata). */
  onDeclararMmPorPixel: (mmPorPixel: number) => void;
  /** Já confirmado pelo painel. */
  onRemover: (id: string) => void;
  /** Leva a prancha (e as medições traçadas nela) para outro pavimento — 13/12/2026. */
  onMover: (id: string, levelId: string) => void;
  ocupado: boolean;
}

const AGUARDE = 'Aguarde: outra operação na planta de fundo está em andamento';

const TEXTO_DO_ESTADO = { VISIVEL: 'text-slate-700', ATENUADA: 'text-slate-500', OCULTA: 'text-slate-400' } as const;

/**
 * Uma prancha de fundo, como sublinha do pavimento. Olho e meio-tom são os de
 * Camadas (`BotaoDaLinha`); abaixo, o pavimento dela, opacidade, escala e
 * Aferir. `soRemover` é a prancha SEM pavimento: não aparece em lugar nenhum,
 * então só se remove — ou se leva a um pavimento.
 *
 * PAVIMENTO (13/12/2026): a prancha só ganhava pavimento ao ser importada (o
 * ativo na hora). A do Garden, importada antes do painel por pavimento, ficou
 * presa ao 1º da lista. O seletor a leva para outro, com as medições traçadas
 * nela. Sem confirmação: escolher o pavimento de antes desfaz.
 */
function LinhaDaPrancha({
  prancha: p,
  fundo,
  multiplas,
  ativa,
  grupo,
  motivoForaDaTela,
  soRemover = false,
  destinos,
  nomeDoAtual,
  onRemover,
}: {
  prancha: UnderlayRow;
  fundo: FundoDosPavimentos;
  /** O pavimento tem mais de uma: aí se escolhe qual aparece. */
  multiplas: boolean;
  ativa: boolean;
  /** `name` do grupo de rádios (um por pavimento). */
  grupo: string;
  /** Por que esta prancha não está na tela (`null` = está). */
  motivoForaDaTela: string | null;
  soRemover?: boolean;
  /** Os pavimentos para onde a prancha pode ir — de cima para baixo, sem as cópias do tipo. */
  destinos: readonly { id: string; name: string }[];
  /** Nome do pavimento atual, quando ele não está em `destinos` (cópia com prancha própria, legado). */
  nomeDoAtual: string;
  onRemover: () => void;
}) {
  const [escala, setEscala] = useState('');
  /** Rascunho do mm/px — aplicado no Enter, como a escala declarada. */
  const [mmPx, setMmPx] = useState('');
  const doDxf = escalaVeioDoArquivo(p);
  const nome = p.nome || p.nome_arquivo;
  const estado = estadoDaPrancha(fundo.estados, p.id);
  const oculta = estado === 'OCULTA';
  const semEscala = p.calib_distancia_mm === null && (p.escala_desenho ?? null) === null;
  const motivoDaEscala = fundo.ocupado ? AGUARDE : motivoForaDaTela;
  const motivoDeAferir =
    motivoDaEscala ?? (oculta ? 'Mostre a prancha (olho) para aferir: a aferição é por clique sobre ela, na tela' : null);
  const calibrandoEsta = fundo.calibrando && fundo.naTelaId === p.id;

  return (
    <li data-prancha={p.id} data-estado={estado} className="space-y-1 py-1 pl-2 pr-1">
      <div className="flex items-center gap-1">
        {multiplas && (
          <input
            type="radio"
            name={grupo}
            checked={ativa}
            onChange={() => fundo.onTornarAtiva(p.id)}
            aria-label={`Mostrar ${nome} neste pavimento`}
            title="A prancha que aparece neste pavimento. Cada uma tem a própria aferição, e mostra só as medições traçadas nela."
            className="shrink-0"
          />
        )}
        <span
          className={`min-w-0 flex-1 truncate text-sm ${TEXTO_DO_ESTADO[estado]}`}
          title={`${nome} — ${oculta ? 'oculta' : estado === 'ATENUADA' ? 'em meio-tom' : 'visível'}${soRemover ? '. Sem pavimento: não aparece em nenhum.' : ''}`}
        >
          {nome}
        </span>
        {semEscala && (
          <span className="shrink-0 text-[11px] text-amber-700" title="Escala ainda não aferida nem declarada: o que for traçado sobre ela sai fora de escala">
            sem escala
          </span>
        )}
        {!soRemover && (
          <>
            <BotaoDaLinha
              titulo={estado === 'ATENUADA' ? `Tirar ${nome} do meio-tom` : `${nome} em meio-tom (claro, por baixo do desenho)`}
              pressionado={estado === 'ATENUADA'}
              onClick={() => fundo.onEstados(alternarMeioTomDaPrancha(fundo.estados, p.id))}
            >
              <Contrast className={`h-3.5 w-3.5 ${estado === 'ATENUADA' ? 'text-blue-600' : 'text-slate-400'}`} />
            </BotaoDaLinha>
            <BotaoDaLinha
              titulo={oculta ? `Exibir ${nome}` : `Ocultar ${nome}`}
              pressionado={!oculta}
              onClick={() => fundo.onEstados(alternarOlhoDaPrancha(fundo.estados, p.id))}
            >
              {oculta ? <EyeOff className="h-3.5 w-3.5 text-slate-400" /> : <Eye className="h-3.5 w-3.5 text-blue-600" />}
            </BotaoDaLinha>
          </>
        )}
        {/* Desligado: o motivo no invólucro — o botão desligado não recebe o mouse (§9.2). */}
        <span className="inline-flex shrink-0" title={fundo.ocupado ? AGUARDE : undefined}>
          <ActionIconButton kind="delete" size="sm" title={`Remover ${nome}`} disabled={fundo.ocupado} onClick={onRemover} />
        </span>
      </div>

      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 pl-1">
        {/* Desligado: o motivo no invólucro — o desligado não recebe o mouse (§9.2). */}
        <span className="inline-flex items-center gap-1 text-[11px] text-slate-600" title={fundo.ocupado ? AGUARDE : 'O pavimento desta prancha. Trocar leva junto as medições traçadas nela.'}>
          Pavimento
          <select
            value={soRemover ? '' : (p.level_id ?? '')}
            disabled={fundo.ocupado}
            onChange={(e) => e.target.value && fundo.onMover(p.id, e.target.value)}
            aria-label={`Pavimento de ${nome}`}
            className="h-7 max-w-[9rem] rounded-[6px] border border-gray-300 bg-white px-1 text-xs text-gray-900 enabled:hover:border-gray-400 disabled:cursor-not-allowed disabled:bg-gray-50"
          >
            {soRemover && (
              <option value="" disabled>
                Sem pavimento
              </option>
            )}
            {!soRemover && p.level_id && !destinos.some((d) => d.id === p.level_id) && (
              <option value={p.level_id} disabled>
                {nomeDoAtual}
              </option>
            )}
            {destinos.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name}
              </option>
            ))}
          </select>
        </span>
        {!soRemover && (
          <>
            <label className="flex items-center gap-1 text-[11px] text-slate-600">
              Opacidade
              <input
                type="range"
                min={5}
                max={100}
                value={Math.round(fundo.opacidadeDe(p.id) * 100)}
                onChange={(e) => fundo.onOpacidade(p.id, Number(e.target.value) / 100)}
                aria-label={`Opacidade de ${nome}`}
                className="w-16"
              />
            </label>
  
            {/* ESCALA DECLARADA — a via certa para prancha de PDF: o raster foi gerado
                pelo app num dpi conhecido, então o denominador dá escala EXATA (ver
                `declararEscala`). Vem antes de Aferir, que é o caminho de exceção. */}
            {p.pdf_pagina !== null && (
              <span className="inline-flex items-center gap-1 text-[11px] text-slate-600" title={motivoDaEscala ?? 'A escala impressa na prancha. Declarada, a escala é exata — não depende de acertar o pixel. Enter aplica.'}>
                1:
                <input
                  type="number"
                  min={2}
                  max={5000}
                  placeholder={p.escala_desenho ? String(p.escala_desenho) : '100'}
                  value={escala}
                  disabled={!!motivoDaEscala}
                  onChange={(e) => setEscala(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key !== 'Enter') return;
                    const n = Number(escala);
                    if (n >= 2 && n <= 5000) {
                      fundo.onDeclararEscala(n);
                      setEscala('');
                    }
                  }}
                  aria-label={`Escala do desenho de ${nome}`}
                  title={motivoDaEscala ?? undefined}
                  className="h-7 w-16 rounded-[6px] border border-gray-300 bg-white px-1 text-xs text-gray-900 enabled:hover:border-gray-400 disabled:cursor-not-allowed disabled:bg-gray-50"
                />
                {p.escala_desenho ? <span className="text-emerald-700">exata</span> : null}
              </span>
            )}
  
            {/* MM POR PIXEL DA PRANCHA DE DXF (16/12/2026): vinha numa faixa verde de 3 linhas, fixa, sobre o
                desenho. O fundo de DXF é rasterizado do vetor — não há "1:100" a declarar; o único ajuste é quanto
                vale um pixel (arquivo em centímetro lido como milímetro, por exemplo). TEXTO, não `number`: em
                português se digita "1,8636", e `type=number` descarta a vírgula. */}
            {doDxf && (
              <span
                className="inline-flex items-center gap-1 text-[11px] text-slate-600"
                title={motivoDaEscala ?? 'Escala exata, vinda do arquivo: o desenho foi rasterizado pelo próprio app. Se a medida saiu errada (centímetro lido como milímetro), corrija quanto vale um pixel. Enter aplica.'}
              >
                mm/px
                <input
                  type="text"
                  inputMode="decimal"
                  placeholder={p.mm_por_pixel.toFixed(3).replace('.', ',')}
                  value={mmPx}
                  disabled={!!motivoDaEscala}
                  onChange={(e) => setMmPx(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key !== 'Enter') return;
                    const n = Number(mmPx.replace(',', '.'));
                    if (n > 0) {
                      fundo.onDeclararMmPorPixel(n);
                      setMmPx('');
                    }
                  }}
                  aria-label={`Milímetros por pixel de ${nome}`}
                  title={motivoDaEscala ?? undefined}
                  className="h-7 w-20 rounded-[6px] border border-gray-300 bg-white px-1 text-xs text-gray-900 enabled:hover:border-gray-400 disabled:cursor-not-allowed disabled:bg-gray-50"
                />
                <span className="text-emerald-700">exata</span>
              </span>
            )}

            <span className="inline-flex" title={motivoDeAferir ?? undefined}>
              <button
                type="button"
                onClick={fundo.onAferir}
                disabled={!!motivoDeAferir}
                aria-pressed={calibrandoEsta}
                aria-label={`Aferir a escala de ${nome}`}
                title={
                  motivoDeAferir ??
                  (calibrandoEsta
                    ? 'Clique dois pontos de distância conhecida — use a cota MAIS LONGA da planta'
                    : 'Aferir a escala: dois cliques e a distância real entre eles. Prefira a cota mais longa: sobre 65 px um pixel de erro vale 1,5%; sobre 600 px, 0,17%')
                }
                className={`inline-flex h-7 items-center gap-1 rounded-[6px] border px-1.5 text-[11px] font-medium disabled:cursor-not-allowed disabled:opacity-40 ${
                  calibrandoEsta
                    ? 'border-amber-500 bg-amber-50 text-amber-800'
                    : 'border-slate-300 bg-white text-slate-700 enabled:hover:bg-slate-50'
                }`}
              >
                <Ruler className="h-3 w-3" />
                {calibrandoEsta ? 'Clique 2 pontos…' : 'Aferir'}
              </button>
            </span>
          </>
        )}
      </div>
    </li>
  );
}

const mmParaM = (mm: number) => (mm / 1000).toFixed(2);
const mParaMm = (txt: string) => Math.round(parseFloat(txt.replace(',', '.')) * 1000);

interface Rascunho {
  name: string;
  elevacaoM: string;
  peDireitoM: string;
}

function FormNivel({
  titulo,
  inicial,
  onConfirmar,
  onCancelar,
}: {
  titulo: string;
  inicial: Rascunho;
  onConfirmar: (r: Rascunho) => void;
  onCancelar: () => void;
}) {
  const [r, setR] = useState(inicial);
  const valido =
    r.name.trim().length > 0 &&
    Number.isFinite(mParaMm(r.elevacaoM)) &&
    mParaMm(r.peDireitoM) > 0;

  return (
    <div className="rounded-md border border-blue-200 bg-blue-50/60 p-2">
      <p className="mb-1.5 text-xs font-semibold text-slate-700">{titulo}</p>
      <input
        value={r.name}
        onChange={(e) => setR({ ...r, name: e.target.value })}
        placeholder="Nome do pavimento"
        className="mb-1.5 w-full rounded border border-gray-300 px-2 py-1 text-sm bg-white enabled:hover:border-gray-400"
        aria-label="Nome do pavimento"
      />
      <div className="flex gap-1.5">
        <label className="flex-1 text-[11px] text-slate-500">
          Cota do piso (m)
          <input
            type="number"
            step="0.01"
            value={r.elevacaoM}
            onChange={(e) => setR({ ...r, elevacaoM: e.target.value })}
            className="mt-0.5 w-full rounded border border-gray-300 px-2 py-1 text-sm bg-white enabled:hover:border-gray-400"
          />
        </label>
        <label className="flex-1 text-[11px] text-slate-500">
          Pé-direito (m)
          <input
            type="number"
            step="0.01"
            min="0"
            value={r.peDireitoM}
            onChange={(e) => setR({ ...r, peDireitoM: e.target.value })}
            className="mt-0.5 w-full rounded border border-gray-300 px-2 py-1 text-sm bg-white enabled:hover:border-gray-400"
          />
        </label>
      </div>
      <div className="mt-2 flex justify-end gap-1.5">
        <button
          type="button"
          onClick={onCancelar}
          className="inline-flex items-center gap-1 rounded border border-slate-300 px-2 py-1 text-xs text-slate-600 hover:bg-slate-50"
        >
          <X className="h-3 w-3" /> Cancelar
        </button>
        <button
          type="button"
          disabled={!valido}
          onClick={() => onConfirmar(r)}
          className="inline-flex items-center gap-1 rounded bg-blue-600 px-2 py-1 text-xs font-medium text-white hover:bg-blue-700 disabled:opacity-40"
        >
          <Check className="h-3 w-3" /> Salvar
        </button>
      </div>
    </div>
  );
}

export default function PainelPavimentos({
  model,
  modoVista,
  nivelAtivoId,
  onEscolherAtivo,
  niveisVisiveis,
  onNiveisVisiveis,
  run,
  adicionando,
  onAdicionando,
  fundo,
  torres,
  ambientes,
}: Props) {
  const confirmar = useConfirm();
  const [editando, setEditando] = useState<string | null>(null);
  /**
   * Pavimentos com os detalhes abertos (a seta) — leitura da sessão. O ATIVO nasce aberto, uma vez: é nele que se
   * trabalha, e é ele que traz os ambientes e os avisos; depois, só a seta abre ou fecha.
   */
  const [abertos, setAbertos] = useState<Record<string, boolean>>({});
  const abriuOAtivo = useRef(false);
  useEffect(() => {
    if (abriuOAtivo.current || !nivelAtivoId) return;
    abriuOAtivo.current = true;
    setAbertos((a) => ({ ...a, [nivelAtivoId]: true }));
  }, [nivelAtivoId]);
  /** Grupos de torre fechados — no navegador, como as seções do painel. */
  const [gruposFechados, setGruposFechados] = usePersistedState<string[]>('blueprint:pavimentos:gruposFechados', []);

  // Do mais alto para o mais baixo — a ordem em que se pensa num prédio.
  const niveis = [...model.levels].sort((a, b) => b.elevationMm - a.elevationMm);
  const topoMm = niveis.length
    ? Math.max(...model.levels.map((l) => l.elevationMm + l.defaultHeightMm))
    : 0;
  const paredesDe = (id: string) => model.walls.filter((w) => w.levelId === id).length;
  /** PAVIMENTO TIPO (E2.1): quem é cópia de quem, e quantos copiam cada um. */
  const nomeDe = (id: string | undefined) => model.levels.find((l) => l.id === id)?.name ?? '?';
  const copiasDe = (id: string) => model.levels.filter((l) => l.tipoDeId === id).length;
  const [repetindo, setRepetindo] = useState<string | null>(null);
  const [quantasRepeticoes, setQuantasRepeticoes] = useState('3');
  /** O andar escolhido para cada cópia ("torreId:andar"; '' = sem andar), por cima da sugestão. */
  const [andarEscolhido, setAndarEscolhido] = useState<Record<number, string>>({});
  const [vinculando, setVinculando] = useState<string | null>(null);
  const { showToast } = useToast();
  const quantasCopias = Math.max(1, Math.min(60, Math.floor(Number(quantasRepeticoes)) || 1));
  const tipoRepetido = repetindo ? model.levels.find((l) => l.id === repetindo) : undefined;
  const paraCopias = tipoRepetido && torres?.copias ? andaresParaCopias(torres.copias.vinculos, tipoRepetido.uid, quantasCopias) : null;
  /** O andar de cada cópia: o escolhido, ou o sugerido. */
  const andaresDasCopias = paraCopias
    ? paraCopias.sugeridos.map((s, i) => {
        const k = andarEscolhido[i] ?? (s ? `${s.torreId}:${s.andar}` : '');
        return paraCopias.opcoes.find((o) => `${o.torreId}:${o.andar}` === k) ?? null;
      })
    : [];
  const repetido = andaresDasCopias.find((a, i) => a && andaresDasCopias.findIndex((b) => b === a) !== i);
  const motivoSemRepetir = repetido ? `Duas cópias no mesmo andar: ${repetido.rotulo}` : null;
  const abrirRepetir = (id: string) => {
    setAndarEscolhido({});
    setRepetindo(id);
  };
  /**
   * N cópias vivas com o pé-direito do tipo. A ligada a um andar nasce com o nome dele, na cota que o andar tem em
   * relação ao tipo; as sem andar, no topo, uma sobre a outra. Depois, a ligação é gravada na torre.
   */
  const repetir = (l: Level) => {
    if (motivoSemRepetir) return;
    const lote: (Command & { type: 'AddLevel' })[] = [];
    const ligacoes: { levelUid: string; torreId: string; andar: number }[] = [];
    const doTipo = paraCopias?.doTipo ?? null;
    let cotaLivre = topoMm;
    for (const a of andaresDasCopias) {
      if (!a) continue;
      const elevationMm = doTipo ? l.elevationMm + (a.andar - doTipo.andar) * l.defaultHeightMm : cotaLivre;
      const uid = novoUid();
      lote.push({ type: 'AddLevel', uid, name: a.rotulo, elevationMm, defaultHeightMm: l.defaultHeightMm, tipoDeId: l.id });
      ligacoes.push({ levelUid: uid, torreId: a.torreId, andar: a.andar });
      cotaLivre = Math.max(cotaLivre, elevationMm + l.defaultHeightMm);
    }
    let jaTem = copiasDe(l.id);
    const semAndar = paraCopias ? andaresDasCopias.filter((a) => !a).length : quantasCopias;
    for (let k = 0; k < semAndar; k++) {
      lote.push({ type: 'AddLevel', uid: novoUid(), name: `${l.name} ${++jaTem}`, elevationMm: cotaLivre, defaultHeightMm: l.defaultHeightMm, tipoDeId: l.id });
      cotaLivre += l.defaultHeightMm;
    }
    for (const c of lote) run(c);
    setRepetindo(null);
    // Onde foram parar: o grupo de cada torre ligada abre.
    const abrir = new Set(ligacoes.map((x) => `torre:${x.torreId}`));
    if (abrir.size > 0) setGruposFechados((g) => g.filter((c) => !abrir.has(c)));
    if (ligacoes.length > 0 && torres?.copias) {
      torres.copias.onLigar(ligacoes).catch((e: unknown) =>
        showToast(`As cópias foram criadas, mas não deu para ligá-las aos andares: ${e instanceof Error ? e.message : String(e)}`, 'error'),
      );
    }
  };
  const vincular = (l: Level, tipoId: string) => {
    run({ type: 'SetLevelProps', levelId: l.id, tipoDeId: tipoId });
    setVinculando(null);
  };
  const desvincular = (l: Level) => run({ type: 'SetLevelProps', levelId: l.id, tipoDeId: null });

  // ── PLANTA DE FUNDO (12/12/2026) ─────────────────────────────────────────
  // Nas VISTAS o fundo não é desenhado (só a planta o tem): nada dele aparece.
  const comFundo = fundo && !modoVista ? fundo : null;
  const grupos = comFundo ? agruparPranchasPorPavimento(comFundo.pranchas, model.levels) : null;
  const pranchasDe = (id: string | undefined) => (id && grupos?.porNivel[id]) || [];
  const tipoDoAtivo = model.levels.find((l) => l.id === nivelAtivoId)?.tipoDeId;
  /** De qual pavimento vem o fundo que está na tela: o ativo, ou o tipo da cópia viva. */
  const nivelDoFundoAtivo = comFundo ? nivelDoFundo(nivelAtivoId, tipoDoAtivo, comFundo.pranchas) : null;
  /** Para onde uma prancha pode ir: os pavimentos de cima para baixo, menos as cópias (usam a do tipo). */
  const destinos = niveis.filter((l) => !l.tipoDeId).map((l) => ({ id: l.id, name: l.name }));
  const alternar = (chave: string) => setAbertos((a) => ({ ...a, [chave]: !a[chave] }));

  /** Por que a prancha não está na tela — `null` quando está. */
  const motivoForaDaTela = (p: UnderlayRow): string | null => {
    if (!comFundo) return null;
    if (p.level_id !== nivelDoFundoAtivo) {
      return `Abra o pavimento "${nomeDe(p.level_id ?? undefined)}" para mexer na escala desta prancha: ela vale para a prancha que está na tela`;
    }
    if (p.id !== comFundo.naTelaId) {
      return 'Torne esta a prancha que aparece no pavimento para mexer na escala dela: ela vale para a prancha que está na tela';
    }
    return null;
  };

  const removerPrancha = async (p: UnderlayRow) => {
    if (!comFundo) return;
    const nome = p.nome || p.nome_arquivo;
    const ok = await confirmar({
      title: `Remover a planta de fundo "${nome}"?`,
      message: pranchaTemDesenho(p)
        ? 'A imagem e o desenho DWG/DXF guardado com ela saem junto — gerar paredes de novo a partir desta prancha deixa de ser possível. As medições traçadas nela continuam, sem o documento por baixo.'
        : 'A imagem sai do estudo. As medições traçadas nela continuam, sem o documento por baixo.',
      variant: 'danger',
      confirmLabel: 'Remover',
    });
    if (!ok) return;
    comFundo.onRemover(p.id);
  };

  /** A seta que abre os detalhes do pavimento (ou as pranchas de "Sem pavimento") — a mecânica do expansor de Camadas. */
  const seta = (chave: string, oQue: string) => {
    const aberto = !!abertos[chave];
    const acao = `${aberto ? 'Recolher' : 'Expandir'} ${oQue}`;
    return (
      <button
        type="button"
        onClick={() => alternar(chave)}
        aria-expanded={aberto}
        aria-controls={chave === 'sem-pavimento' ? 'fundo-sem-pavimento' : `detalhes-${chave}`}
        aria-label={acao}
        title={acao}
        className="shrink-0 rounded-[6px] p-0.5 pointer-coarse:p-1.5 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-600"
      >
        <ChevronRight className={`h-3.5 w-3.5 transition-transform duration-200 ${aberto ? 'rotate-90' : ''}`} />
      </button>
    );
  };

  const listaDoFundo = (chave: string, rotulo: string, pranchas: UnderlayRow[], soRemover: boolean) =>
    comFundo && abertos[chave] && pranchas.length > 0 ? (
      <ul id={`fundo-${chave}`} aria-label={`Plantas de fundo de ${rotulo}`} className="mb-1 ml-5 border-l border-slate-200">
        {pranchas.map((p) => (
          <LinhaDaPrancha
            key={p.id}
            prancha={p}
            fundo={comFundo}
            multiplas={!soRemover && pranchas.length > 1}
            ativa={!soRemover && comFundo.ativaDoNivel(chave) === p.id}
            grupo={`prancha-ativa-${chave}`}
            motivoForaDaTela={motivoForaDaTela(p)}
            soRemover={soRemover}
            destinos={destinos}
            nomeDoAtual={nomeDe(p.level_id ?? undefined)}
            onRemover={() => void removerPrancha(p)}
          />
        ))}
      </ul>
    ) : null;

  const alternarVisivel = (id: string) => {
    const tem = niveisVisiveis.includes(id);
    if (tem && niveisVisiveis.length === 1) return; // nunca esconder tudo
    onNiveisVisiveis(tem ? niveisVisiveis.filter((x) => x !== id) : [...niveisVisiveis, id]);
  };

  const adicionar = (r: Rascunho) => {
    const criados = run({
      type: 'AddLevel',
      name: r.name.trim(),
      elevationMm: mParaMm(r.elevacaoM),
      defaultHeightMm: mParaMm(r.peDireitoM),
    });
    onAdicionando(false);
    if (criados[0] && !modoVista) onEscolherAtivo(criados[0]);
    if (criados[0]) onNiveisVisiveis([...niveisVisiveis, criados[0]]);
  };

  const salvarEdicao = (l: Level, r: Rascunho) => {
    run({
      type: 'SetLevelProps',
      levelId: l.id,
      name: r.name.trim(),
      elevationMm: mParaMm(r.elevacaoM),
      defaultHeightMm: mParaMm(r.peDireitoM),
    });
    setEditando(null);
  };

  const duplicar = (l: Level) => {
    const criados = run({
      type: 'DuplicateLevel',
      levelId: l.id,
      novoNome: `${l.name} (cópia)`,
      elevationMm: topoMm,
    });
    if (criados[0]) onNiveisVisiveis([...niveisVisiveis, criados[0]]);
  };

  const remover = async (l: Level) => {
    const ok = await confirmar({
      title: `Remover "${l.name}"?`,
      message: 'Some o pavimento e tudo desenhado nele — paredes, aberturas, limites.',
      variant: 'danger',
      confirmLabel: 'Remover',
    });
    if (!ok) return;
    run({ type: 'RemoveLevel', levelId: l.id });
    onNiveisVisiveis(niveisVisiveis.filter((x) => x !== l.id));
    if (nivelAtivoId === l.id) {
      const resto = model.levels.find((x) => x.id !== l.id);
      if (resto) onEscolherAtivo(resto.id);
    }
  };

  // ── UMA LINHA POR PAVIMENTO (14/12/2026, docs/planos/2026-12-14-painel-pavimentos-por-torre.md) ─────────
  // *"Fazer tudo em uma linha apenas, se o usuário quiser mais detalhes clica e expande"*: a linha tem seta,
  // rádio, nome, cota e ⋮; a seta abre cota/pé-direito/paredes, torre, tipo, ambientes e plantas de fundo.
  const ehAtivo = (id: string) => !modoVista && nivelAtivoId === id;

  const linhaDoNivel = (l: Level, nomeExibido: string) => {
    if (editando === l.id) {
      return (
        <li key={l.id}>
          <FormNivel
            titulo="Editar pavimento"
            inicial={{
              name: l.name,
              elevacaoM: mmParaM(l.elevationMm),
              peDireitoM: mmParaM(l.defaultHeightMm),
            }}
            onConfirmar={(r) => salvarEdicao(l, r)}
            onCancelar={() => setEditando(null)}
          />
        </li>
      );
    }
    const aberto = !!abertos[l.id];
    const avisos = ambientes && ehAtivo(l.id) ? ambientes.avisosDoAtivo : 0;
    const nAmbientes = ambientes && !modoVista ? ambientes.contagemDe(l.id) : 0;
    return (
      <li key={l.id} data-pavimento={l.id} className="rounded-md border border-slate-100">
        <div className="flex items-center gap-1.5 px-1.5 py-1">
          {seta(l.id, `detalhes de ${l.name}`)}
          <input
            type={modoVista ? 'checkbox' : 'radio'}
            name="nivel-blueprint"
            checked={modoVista ? niveisVisiveis.includes(l.id) : nivelAtivoId === l.id}
            onChange={() => (modoVista ? alternarVisivel(l.id) : onEscolherAtivo(l.id))}
            className="shrink-0"
            aria-label={`${modoVista ? 'Mostrar' : 'Editar'} ${l.name}`}
          />
          {/* O ícone de fundo vai DENTRO do <p>, depois do nome: o nome segue sendo o texto do <p>. */}
          <p className="min-w-0 flex-1 truncate text-sm font-medium text-slate-800" title={l.name}>
            {nomeExibido}
            {pranchasDe(l.id).length > 0 && comFundo && (() => {
              const ids = pranchasDe(l.id).map((p) => p.id);
              const todasOcultas = ids.every((id) => estadoDaPrancha(comFundo.estados, id) === 'OCULTA');
              return (
                <span
                  data-testid={`tem-fundo-${l.id}`}
                  className={`ml-1.5 inline-flex align-[-1px] ${todasOcultas ? 'text-slate-300' : 'text-slate-400'}`}
                  title={`${ids.length} planta${ids.length === 1 ? '' : 's'} de fundo${todasOcultas ? (ids.length === 1 ? ' — oculta' : ' — todas ocultas') : ''}`}
                >
                  <ImageIcon className="h-3 w-3" aria-hidden="true" />
                </span>
              );
            })()}
            {l.tipoDeId !== undefined && (
              <span className="ml-1.5 inline-flex align-[-1px] text-blue-700" title={`Cópia viva de ${nomeDe(l.tipoDeId)}`}>
                <Link2 className="h-3 w-3" aria-hidden="true" />
              </span>
            )}
          </p>
          {avisos > 0 && (
            <span
              data-testid={`avisos-${l.id}`}
              className="inline-flex shrink-0 items-center gap-0.5 text-[11px] font-medium text-amber-700"
              title={`${avisos} aviso(s) que impedem ambiente de fechar — abra o pavimento para corrigir`}
            >
              <AlertTriangle className="h-3 w-3" aria-hidden="true" />
              {avisos}
            </span>
          )}
          <span className="shrink-0 text-[11px] tabular-nums text-slate-500" title={`Cota do piso: ${mmParaM(l.elevationMm)} m`}>
            {mmParaM(l.elevationMm)} m
          </span>
          <MenuAcoesNivel
            rotulo={`Ações de ${l.name}`}
            acoes={[
              { chave: 'editar', rotulo: 'Editar', icone: Pencil, onClick: () => setEditando(l.id) },
              { chave: 'duplicar', rotulo: 'Duplicar', icone: Copy, onClick: () => duplicar(l) },
              ...(l.tipoDeId === undefined
                ? [
                    { chave: 'repetir', rotulo: 'Repetir como pavimento tipo…', icone: Layers, onClick: () => abrirRepetir(l.id), ajuda: 'Cria N cópias vivas deste pavimento, cada uma ligada ao andar que você escolher; editar aqui propaga a todas' },
                    ...(copiasDe(l.id) === 0 && model.levels.some((t) => t.id !== l.id && t.tipoDeId === undefined)
                      ? [{ chave: 'vincular', rotulo: 'Vincular a um tipo…', icone: Link2, onClick: () => setVinculando(l.id), ajuda: 'Este pavimento passa a ser cópia viva de outro' }]
                      : []),
                  ]
                : [{ chave: 'desvincular', rotulo: 'Desvincular do tipo', icone: Unlink, onClick: () => desvincular(l), ajuda: 'As cópias ficam, agora editáveis; deixam de acompanhar o tipo' }]),
              ...(torres
                ? [
                    {
                      chave: 'ligar-andares',
                      rotulo: 'Ligar aos andares do Empreendimento…',
                      icone: Building2,
                      desabilitado: torres.motivoSemLigar != null,
                      ajuda: torres.motivoSemLigar ?? 'Diz de qual torre (e andar) é este pavimento; andares de duas torres = torres desenhadas juntas',
                      onClick: () => torres.onLigar(l.id),
                    },
                  ]
                : []),
              {
                chave: 'remover',
                rotulo: 'Remover',
                icone: Trash2,
                perigo: true,
                desabilitado: model.levels.length <= 1,
                ajuda: model.levels.length <= 1 ? 'É o único pavimento' : undefined,
                onClick: () => void remover(l),
              },
            ]}
          />
        </div>

        {/* Os formulários do ⋮ aparecem com a linha fechada também: quem pediu "Repetir" não precisa abrir. */}
        {repetindo === l.id && (
          <div className="flex items-center gap-1.5 pb-1.5 pl-[42px] pr-2">
            <input
              autoFocus
              value={quantasRepeticoes}
              onChange={(e) => setQuantasRepeticoes(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') repetir(l);
                if (e.key === 'Escape') setRepetindo(null);
              }}
              inputMode="numeric"
              aria-label={`Quantas cópias de ${l.name}`}
              className="h-7 w-14 rounded-[6px] border border-gray-300 bg-white px-2 text-xs enabled:hover:border-gray-400"
            />
            <span className="text-[11px] text-slate-500">{paraCopias ? 'cópias vivas' : 'cópias vivas acima do topo'}</span>
            <button
              type="button"
              onClick={() => repetir(l)}
              disabled={motivoSemRepetir !== null}
              title={motivoSemRepetir ?? undefined}
              className="h-7 rounded-[6px] bg-blue-600 px-2 text-[12px] font-medium text-white disabled:cursor-not-allowed disabled:opacity-50"
            >
              Repetir
            </button>
            <button type="button" onClick={() => setRepetindo(null)} className="h-7 px-1 text-[12px] text-slate-500">
              Cancelar
            </button>
          </div>
        )}
        {repetindo === l.id && paraCopias && (
          <ul className="space-y-1 pb-1.5 pl-[42px] pr-2" aria-label={`Andares das cópias de ${l.name}`}>
            {paraCopias.sugeridos.map((_, i) => {
              const valor = andaresDasCopias[i] ? `${andaresDasCopias[i]!.torreId}:${andaresDasCopias[i]!.andar}` : '';
              return (
                <li key={i} className="flex items-center gap-1.5">
                  <span className="w-14 shrink-0 text-[11px] text-slate-500">Cópia {i + 1}</span>
                  <select
                    value={valor}
                    onChange={(e) => setAndarEscolhido((s) => ({ ...s, [i]: e.target.value }))}
                    aria-label={`Andar da cópia ${i + 1}`}
                    className="h-7 min-w-0 flex-1 rounded-[6px] border border-gray-300 bg-white px-1.5 text-xs enabled:hover:border-gray-400"
                  >
                    <option value="">Sem andar (no topo)</option>
                    {paraCopias.opcoes.map((o) => {
                      const hoje = o.hoje ? model.levels.find((x) => x.uid === o.hoje)?.name ?? 'outro pavimento' : null;
                      return (
                        <option key={`${o.torreId}:${o.andar}`} value={`${o.torreId}:${o.andar}`}>
                          {hoje ? `${o.rotulo} (hoje: ${hoje})` : o.rotulo}
                        </option>
                      );
                    })}
                  </select>
                </li>
              );
            })}
          </ul>
        )}
        {vinculando === l.id && (
          <div className="flex flex-wrap items-center gap-1.5 pb-1.5 pl-[42px] pr-2">
            <select
              autoFocus
              defaultValue=""
              onChange={(e) => e.target.value && vincular(l, e.target.value)}
              aria-label={`Vincular ${l.name} a um pavimento tipo`}
              className="h-7 rounded-[6px] border border-gray-300 bg-white px-2 text-xs enabled:hover:border-gray-400"
            >
              <option value="">Vincular a…</option>
              {model.levels
                .filter((t) => t.id !== l.id && t.tipoDeId === undefined && copiasDe(l.id) === 0)
                .map((t) => {
                  // A cópia viva de um pavimento de OUTRA torre quase sempre é engano (14/12/2026).
                  const sitL = torres?.situacaoDe(l.uid);
                  const sitT = torres?.situacaoDe(t.uid);
                  const minhas = sitL ? torresDaSituacao(sitL) : [];
                  const dele = sitT ? torresDaSituacao(sitT) : [];
                  const outra = minhas.length > 0 && dele.length > 0 && !dele.some((x) => minhas.includes(x));
                  return (
                    <option key={t.id} value={t.id}>{outra ? `${t.name} (outra torre)` : t.name}</option>
                  );
                })}
            </select>
            <span className="text-[11px] text-amber-700">o que este pavimento tem de arquitetura e estrutura será substituído pela cópia</span>
            <button type="button" onClick={() => setVinculando(null)} className="h-7 px-1 text-[12px] text-slate-500">
              Cancelar
            </button>
          </div>
        )}

        {aberto && (
          <div id={`detalhes-${l.id}`} className="space-y-0.5 pb-1.5 pl-[42px] pr-2">
            <p className="text-[11px] text-slate-500">
              cota {mmParaM(l.elevationMm)} m · pé-direito {mmParaM(l.defaultHeightMm)} m ·{' '}
              {paredesDe(l.id)} parede(s)
            </p>
            {torres && (() => {
              const sit = torres.situacaoDe(l.uid);
              if (!sit) return null;
              return (
                <p className={`flex items-center gap-1 text-[11px] ${COR_DA_SITUACAO[sit.tipo]}`} data-testid={`torre-${l.id}`}>
                  <Building2 className="h-3 w-3 shrink-0" aria-hidden="true" />
                  <span className="truncate">{textoDaSituacao(sit)}</span>
                </p>
              );
            })()}
            {/* PAVIMENTO TIPO (E2.1): a cópia diz de quem é; o tipo diz quantos o copiam. */}
            {l.tipoDeId !== undefined && (
              <p className="flex items-center gap-1 text-[11px] text-blue-700" data-testid={`vinculo-${l.id}`}>
                <Link2 className="h-3 w-3" /> cópia de <strong>{nomeDe(l.tipoDeId)}</strong> — edite lá, propaga aqui
              </p>
            )}
            {/* A cópia viva sem prancha própria mostra a do tipo — sem repetir as sublinhas aqui. */}
            {comFundo && l.tipoDeId !== undefined && pranchasDe(l.id).length === 0 && pranchasDe(l.tipoDeId).length > 0 && (
              <p className="flex items-center gap-1 text-[11px] text-slate-600" data-testid={`fundo-do-tipo-${l.id}`}>
                <ImageIcon className="h-3 w-3" aria-hidden="true" /> planta de fundo do tipo <strong>{nomeDe(l.tipoDeId)}</strong>
              </p>
            )}
            {copiasDe(l.id) > 0 && (
              <p className="flex items-center gap-1 text-[11px] text-slate-600" data-testid={`tipo-${l.id}`}>
                <Layers className="h-3 w-3" /> pavimento tipo de {copiasDe(l.id)} pavimento(s)
              </p>
            )}
            {/* AMBIENTES DENTRO DO PAVIMENTO (14/12/2026): o resumo, nunca a lista ("mais de 100 ambientes em um
                painel lateral estreito… confuso", 05/12). O ativo traz o bloco do editor: áreas, a tela e os avisos. */}
            {ambientes && !modoVista &&
              (ehAtivo(l.id) ? (
                <div data-testid={`ambientes-${l.id}`} className="pt-1">{ambientes.doAtivo}</div>
              ) : (
                <p className="flex items-center gap-1.5 text-[11px] text-slate-600" data-testid={`ambientes-${l.id}`}>
                  <span>{nAmbientes} ambiente(s)</span>
                  <span className="inline-flex" title={nAmbientes === 0 ? 'Nenhum ambiente fechado neste pavimento' : undefined}>
                    <button
                      type="button"
                      disabled={nAmbientes === 0}
                      onClick={() => ambientes.onAbrir(l.id)}
                      aria-label={`Abrir tela Ambientes de ${l.name}`}
                      title={nAmbientes === 0 ? undefined : `Torna ${l.name} o pavimento ativo e abre a tela Ambientes`}
                      className="rounded-[6px] px-1 font-medium text-blue-700 enabled:hover:bg-blue-50 disabled:cursor-not-allowed disabled:text-slate-400"
                    >
                      Abrir
                    </button>
                  </span>
                </p>
              ))}
          </div>
        )}
        {listaDoFundo(l.id, l.name, pranchasDe(l.id), false)}
      </li>
    );
  };

  // ── GRUPOS POR TORRE (14/12/2026) ──────────────────────────────────────────────────────────────────────
  // A torre é a da LIGAÇÃO com os andares (nunca a do nome). Sem grupo (`null`): planta sem Empreendimento,
  // torres ainda lendo, ou nenhum pavimento ligado — a lista plana de antes.
  const gruposDeTorre = torres ? gruposDosPavimentos(niveis, torres.situacaoDe) : null;
  // O grupo do pavimento ativo abre sozinho quando o ativo muda (ou quando as torres chegam) — fechar à mão vale.
  const chaveDoGrupoDoAtivo = gruposDeTorre?.find((g) => g.niveis.some((n) => n.id === nivelAtivoId))?.chave ?? null;
  useEffect(() => {
    if (chaveDoGrupoDoAtivo) setGruposFechados((f) => (f.includes(chaveDoGrupoDoAtivo) ? f.filter((c) => c !== chaveDoGrupoDoAtivo) : f));
  }, [nivelAtivoId, chaveDoGrupoDoAtivo]); // eslint-disable-line react-hooks/exhaustive-deps
  const alternarGrupo = (chave: string) =>
    setGruposFechados((f) => (f.includes(chave) ? f.filter((c) => c !== chave) : [...f, chave]));

  const grupoDeTorre = (g: GrupoDePavimentos<Level>) => {
    const fechado = gruposFechados.includes(g.chave);
    const ids = g.niveis.map((n) => n.id);
    const todosVisiveis = ids.every((id) => niveisVisiveis.includes(id));
    const algumVisivel = ids.some((id) => niveisVisiveis.includes(id));
    // Nunca esconder tudo — a mesma régua da caixa de um pavimento.
    const motivoSemEsconder =
      todosVisiveis && niveisVisiveis.every((id) => ids.includes(id)) ? 'Pelo menos um pavimento fica à mostra nas vistas' : null;
    return (
      <li key={g.chave} data-grupo={g.chave}>
        <div className="flex items-center gap-1.5 px-1 py-1">
          <button
            type="button"
            onClick={() => alternarGrupo(g.chave)}
            aria-expanded={!fechado}
            aria-controls={`grupo-${g.chave}`}
            className="flex min-w-0 flex-1 items-center gap-1 rounded-[6px] px-0.5 text-left text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <ChevronRight className={`h-3.5 w-3.5 shrink-0 text-slate-400 transition-transform duration-200 ${fechado ? '' : 'rotate-90'}`} aria-hidden="true" />
            <Building2 className="h-3.5 w-3.5 shrink-0 text-slate-500" aria-hidden="true" />
            <span className="truncate">{g.rotulo}</span>
          </button>
          {modoVista && (
            <span className="inline-flex shrink-0" title={motivoSemEsconder ?? undefined}>
              <input
                type="checkbox"
                checked={todosVisiveis}
                ref={(el) => {
                  if (el) el.indeterminate = !todosVisiveis && algumVisivel;
                }}
                disabled={motivoSemEsconder !== null}
                onChange={() =>
                  onNiveisVisiveis(
                    todosVisiveis ? niveisVisiveis.filter((id) => !ids.includes(id)) : [...new Set([...niveisVisiveis, ...ids])],
                  )
                }
                aria-label={`Mostrar todos os pavimentos de ${g.rotulo}`}
              />
            </span>
          )}
          <span className="shrink-0 text-[11px] tabular-nums text-slate-500" title={`${g.niveis.length} pavimento(s)`}>
            {g.niveis.length}
          </span>
        </div>
        {!fechado && (
          <ul id={`grupo-${g.chave}`} aria-label={`Pavimentos de ${g.rotulo}`} className="flex flex-col gap-1 pl-3">
            {g.niveis.map((l) => linhaDoNivel(l, nomeNaTorre(l.name, g.torre)))}
          </ul>
        )}
      </li>
    );
  };

  return (
    // Sem cabeçalho próprio: o rótulo "Pavimentos" e o botão "Adicionar" são o
    // cabeçalho da `<SecaoAccordion>` que envolve este painel. Ter os dois
    // renderizaria "Pavimentos" duas vezes, uma embaixo da outra.
    <div className="bg-white px-3 pb-2">
      {adicionando && (
        <div className="mb-2">
          <FormNivel
            titulo="Novo pavimento"
            inicial={{
              name: `Pavimento ${model.levels.length}`,
              elevacaoM: mmParaM(topoMm),
              peDireitoM: mmParaM(niveis[0]?.defaultHeightMm ?? 2800),
            }}
            onConfirmar={adicionar}
            onCancelar={() => onAdicionando(false)}
          />
        </div>
      )}

      <ul className="flex flex-col gap-1">
        {gruposDeTorre ? gruposDeTorre.map(grupoDeTorre) : niveis.map((l) => linhaDoNivel(l, l.name))}
        {/* SEM PAVIMENTO: nível nulo, ou de pavimento removido. Só se remove — não aparecem em lugar nenhum. */}
        {grupos && grupos.semPavimento.length > 0 && (
          <li className="rounded-md border border-dashed border-slate-200">
            <div className="flex items-center gap-1.5 px-1.5 py-1">
              {seta('sem-pavimento', 'as plantas de fundo de Sem pavimento')}
              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium text-slate-800">Sem pavimento</p>
                <p className="text-[11px] text-slate-600">
                  {grupos.semPavimento.length} planta{grupos.semPavimento.length === 1 ? '' : 's'} de fundo que não aparece{grupos.semPavimento.length === 1 ? '' : 'm'} em nenhum pavimento
                </p>
              </div>
            </div>
            {listaDoFundo('sem-pavimento', 'Sem pavimento', grupos.semPavimento, true)}
          </li>
        )}
      </ul>
    </div>
  );
}

/**
 * EDITOR DE MODELOS DE ESQUADRIA — frente 3b (09/12/2026).
 *
 * Pedido: "um editor de componentes do mesmo jeito que o revit tem editor de … família e materiais". Como família e
 * tipos do Revit: o MODELO ("P1") agrupa VARIAÇÕES ("P1 · 70", "P1 · 80"). O comum — tipo, peitoril, folhas e
 * bandeira, item de orçamento — vale para todas (`utils/blueprintVariacoesDeEsquadria`); largura e altura são de cada
 * variação. À direita, a prévia (planta, elevação, 3D) da variação escolhida, atualizando enquanto se edita.
 *
 * O editor só monta o que gravar (`onGravar`): quem chama grava, recarrega e — decisão do usuário (caminho A) —
 * pergunta se atualiza as peças do desenho. O vidro do modelo vai junto sem edição aqui (fica para a 3a).
 */
import React, { useMemo, useState } from 'react';
import { Eye, Plus, Trash2 } from 'lucide-react';
import { Sheet, SheetDescription, SheetFooter, SheetHeader, SheetPanel, SheetTitle } from '../ui/sheet';
import { useConfirm } from '../ui/confirm';
import PainelFolhas from './PainelFolhas';
import PreviaDaEsquadria from './PreviaDaEsquadria';
import SeletorDeMaterial from './SeletorDeMaterial';
import { PARTES_DA_ESQUADRIA, nomeDoTipoDeAbertura, type ParteDaEsquadria } from '../../utils/blueprintKernel';
import { medidasDasPartes } from '../../utils/blueprintPartesDaEsquadria';
import type { Material } from '../../utils/blueprintMateriais';
import { chaveDoUsoDeEsquadria } from '../../utils/blueprintModelosSemente';
import { comumDoTipo, dadosDasVariacoes, nomeDaVariacao, validarGrupo, variacoesDoGrupo, type ComumDoGrupo, type Variacao } from '../../utils/blueprintVariacoesDeEsquadria';
import type { GravacaoDoGrupo } from '../../utils/blueprintGravarModeloDeEsquadria';
import type { TipoDeEsquadria } from '../../services/blueprintOpeningTypeService';

export type { GravacaoDoGrupo };

type Kind = TipoDeEsquadria['kind'];

interface Props {
  /** Todos os modelos de esquadria da organização (o nome é único entre todos). */
  tipos: readonly TipoDeEsquadria[];
  kinds: readonly Kind[];
  /** O modelo clicado para editar; null = novo. */
  inicial: TipoDeEsquadria | null;
  /** Aberturas do desenho aberto por `chaveDoUsoDeEsquadria(kind, nome)`. */
  usos: ReadonlyMap<string, number>;
  onGravar: (g: GravacaoDoGrupo) => Promise<void>;
  onFechar: () => void;
  /** A biblioteca de materiais da organização (frente 3a: o material de cada parte). */
  materiais?: readonly Material[];
}

/**
 * MATERIAIS POR PARTE (frente 3a, 09/12/2026): o código de cada parte vai para o orçamento como linha própria, medida
 * pela geometria das folhas. Rótulo, nome acessível e as unidades em que a parte se mede (o seletor só oferece estas).
 */
const PARTE: Record<ParteDaEsquadria, { rotulo: string; aria: string; unidades: readonly string[] }> = {
  CAIXILHO: { rotulo: 'Marco', aria: 'Material do marco', unidades: ['m', 'un'] },
  FOLHA: { rotulo: 'Folha', aria: 'Material da folha', unidades: ['m²', 'un'] },
  VIDRO: { rotulo: 'Vidro', aria: 'Material do vidro', unidades: ['m²', 'un'] },
  TRAVESSA: { rotulo: 'Travessa da bandeira', aria: 'Material da travessa da bandeira', unidades: ['m', 'un'] },
};
/** Espessura de parede só para saber QUAIS partes existem (a medida do orçamento usa a parede de verdade). */
const PAREDE_DA_PREVIA_MM = 150;

/** A linha editável: as medidas como texto (o campo aceita digitação no meio), e como o nome segue o modelo. */
interface Linha {
  id: string | null;
  nome: string;
  largura: string;
  altura: string;
  /** O nome sai do modelo e da largura ("P1 · 90") até a pessoa digitar o dela. */
  nomeAutomatico: boolean;
  /** O que vem depois de "<modelo> · " — renomear o modelo leva o prefixo junto; null = o nome não segue o modelo. */
  sufixo: string | null;
}

const sufixoDe = (nome: string, grupo: string) => {
  const g = grupo.trim();
  return g && nome.startsWith(`${g} · `) ? nome.slice(g.length + 3) : null;
};

const numero = (t: string) => (t.trim() === '' ? NaN : Number(t.replace(',', '.')));
const paraVariacao = (l: Linha): Variacao => ({ id: l.id, nome: l.nome, widthMm: Math.round(numero(l.largura)), heightMm: Math.round(numero(l.altura)) });

function estadoInicial(tipos: readonly TipoDeEsquadria[], kinds: readonly Kind[], inicial: TipoDeEsquadria | null) {
  if (!inicial) {
    const janela = kinds[0] === 'window';
    return {
      grupo: '',
      comum: { kind: kinds[0], sillMm: janela ? 1000 : 0, embutida: false, itemCode: '', descricao: '', vidro: null, configuracao: null, materiais: {} } as ComumDoGrupo,
      linhas: [{ id: null, nome: '', largura: janela ? '1200' : '800', altura: janela ? '1200' : '2100', nomeAutomatico: true, sufixo: null }] as Linha[],
      antes: [] as TipoDeEsquadria[],
    };
  }
  // Modelo sem variações: o grupo nasce com o nome dele, e ele é a 1ª variação (o nome da peça não muda).
  const antes = inicial.grupo ? variacoesDoGrupo(tipos, inicial.grupo) : [inicial];
  const grupo = inicial.grupo ?? inicial.nome;
  return {
    grupo,
    comum: comumDoTipo(inicial),
    linhas: antes.map((t): Linha => ({ id: t.id, nome: t.nome, largura: String(t.widthMm), altura: String(t.heightMm), nomeAutomatico: false, sufixo: sufixoDe(t.nome, grupo) })),
    antes,
  };
}

/** Constante: um `[]` novo a cada render refaria o índice de materiais e as peças do 3D da prévia a cada tecla. */
const SEM_MATERIAIS: readonly Material[] = [];

export default function EditorDeModeloDeEsquadria({ tipos, kinds, inicial, usos, onGravar, onFechar, materiais = SEM_MATERIAIS }: Props) {
  const confirmar = useConfirm();
  const [inicio] = useState(() => estadoInicial(tipos, kinds, inicial));
  const [grupo, setGrupo] = useState(inicio.grupo);
  const [comum, setComum] = useState<ComumDoGrupo>(inicio.comum);
  const [linhas, setLinhas] = useState<Linha[]>(inicio.linhas);
  const [excluidos, setExcluidos] = useState<string[]>([]);
  const [selecionada, setSelecionada] = useState(() => Math.max(0, inicio.linhas.findIndex((l) => l.id === inicial?.id)));
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  const variacoes = linhas.map(paraVariacao);
  const motivo = validarGrupo(grupo, comum, variacoes, tipos);
  const atual = linhas[Math.min(selecionada, linhas.length - 1)];
  const previa = useMemo(() => {
    const v = paraVariacao(atual);
    return { nome: v.nome || grupo || 'Esquadria', kind: comum.kind, widthMm: v.widthMm, heightMm: v.heightMm, sillMm: comum.sillMm, embutida: comum.embutida, vidro: comum.vidro, configuracao: comum.configuracao, materiais: comum.materiais };
  }, [atual, grupo, comum]);

  // As partes que as folhas da variação à vista produzem — e as que já têm código (para poder limpar).
  const partes = useMemo(() => {
    const ok = Number.isFinite(previa.widthMm) && Number.isFinite(previa.heightMm) && previa.widthMm > 0 && previa.heightMm > 0;
    const m = ok && previa.configuracao
      ? medidasDasPartes({ ...previa, configuracao: previa.configuracao, offsetMm: 0, hingeAtStart: true, swingReversed: false }, PAREDE_DA_PREVIA_MM)
      : null;
    return PARTES_DA_ESQUADRIA.filter((p) => (m ? m[p].unidades > 0 : false) || !!comum.materiais?.[p]);
  }, [previa, comum.materiais]);
  const mudarMaterial = (p: ParteDaEsquadria, codigo: string) => {
    const proximo = { ...(comum.materiais ?? {}) };
    if (codigo) proximo[p] = codigo;
    else delete proximo[p];
    setComum({ ...comum, materiais: proximo });
  };

  /** O nome automático acompanha o modelo e a largura; o "<modelo> · …" acompanha o modelo; o resto é da pessoa. */
  const renomear = (l: Linha, g: string): Linha => {
    if (l.nomeAutomatico && g.trim() && Number.isFinite(numero(l.largura))) return { ...l, nome: nomeDaVariacao(g, numero(l.largura)) };
    if (l.sufixo != null) return { ...l, nome: g.trim() ? `${g.trim()} · ${l.sufixo}` : l.sufixo };
    return l;
  };
  const mudarGrupo = (g: string) => {
    setGrupo(g);
    setLinhas((ls) => ls.map((l) => renomear(l, g)));
  };
  const mudarLinha = (i: number, parte: Partial<Linha>) => setLinhas((ls) => ls.map((l, j) => (j === i ? renomear({ ...l, ...parte }, grupo) : l)));

  function adicionar() {
    const larguras = variacoes.map((v) => v.widthMm).filter(Number.isFinite);
    const largura = (larguras.length ? Math.max(...larguras) : 700) + 100;
    const altura = atual?.altura ?? '2100';
    setLinhas((ls) => [...ls, renomear({ id: null, nome: '', largura: String(largura), altura, nomeAutomatico: true, sufixo: null }, grupo)]);
    setSelecionada(linhas.length);
  }

  async function remover(i: number) {
    const l = linhas[i];
    if (l.id) {
      const n = usos.get(chaveDoUsoDeEsquadria(comum.kind, l.nome)) ?? 0;
      const ok = await confirmar({
        title: `Remover a variação "${l.nome}"`,
        message: (n > 0 ? `${n} peça(s) do desenho levam este nome e CONTINUAM como estão. ` : '') + 'A variação sai do cadastro da organização ao gravar.',
        confirmLabel: 'Remover',
        variant: 'danger',
      });
      if (!ok) return;
      setExcluidos((x) => [...x, l.id!]);
    }
    setLinhas((ls) => ls.filter((_, j) => j !== i));
    setSelecionada((s) => Math.max(0, s >= i ? s - 1 : s));
  }

  async function gravar() {
    if (motivo) return;
    setOcupado(true);
    setErro(null);
    try {
      const dados = dadosDasVariacoes(grupo, comum, variacoes);
      await onGravar({
        organizationId: inicial?.organizationId ?? null,
        linhas: linhas.map((l, i) => ({ id: l.id, dados: dados[i] })),
        excluidos,
        antes: inicio.antes,
      });
    } catch (e) {
      setErro(e instanceof Error ? e.message : String(e));
    } finally {
      setOcupado(false);
    }
  }

  const campo = 'h-9 w-full rounded-[6px] border border-gray-300 bg-white px-2 text-sm text-slate-800 enabled:hover:border-gray-400';
  const campoNumero = 'h-9 w-24 rounded-[6px] border border-gray-300 bg-white px-2 text-right text-sm tabular-nums text-slate-800 enabled:hover:border-gray-400';
  const rotulo = 'mb-1 block text-sm text-slate-700';
  // As folhas e a bandeira têm de caber na variação mais baixa (o `validarGrupo` confere cada uma).
  const alturas = variacoes.map((v) => v.heightMm).filter((h) => Number.isFinite(h) && h > 0);
  const menorAltura = alturas.length > 0 ? Math.min(...alturas) : 2100;

  return (
    <Sheet open onClose={onFechar} size="4xl">
      <SheetHeader onClose={onFechar}>
        <SheetTitle>{inicial ? `Editar o modelo "${inicio.grupo}"` : 'Novo modelo de esquadria'}</SheetTitle>
        <SheetDescription>O comum vale para todas as variações; largura e altura são de cada uma. Ao gravar, se o desenho usa o modelo, você escolhe se atualiza as peças.</SheetDescription>
      </SheetHeader>
      <SheetPanel className="p-6">
        <div className="grid gap-6 md:grid-cols-[minmax(0,1fr)_320px]" data-testid="modelo-de-esquadria">
          <div className="space-y-5">
            <section className="space-y-3">
              <h3 className="text-sm font-semibold text-slate-800">Comum a todas as variações</h3>
              <label className="block">
                <span className={rotulo}>Nome do modelo</span>
                <input value={grupo} onChange={(e) => mudarGrupo(e.target.value)} aria-label="Nome do modelo" className={campo} />
              </label>
              <div className="grid grid-cols-2 gap-3">
                {kinds.length > 1 ? (
                  <label className="block">
                    <span className={rotulo}>Tipo</span>
                    <select value={comum.kind} onChange={(e) => setComum({ ...comum, kind: e.target.value as Kind })} aria-label="Tipo de esquadria" className={campo}>
                      {kinds.map((k) => (
                        <option key={k} value={k}>{nomeDoTipoDeAbertura(k)}</option>
                      ))}
                    </select>
                  </label>
                ) : (
                  <div>
                    <span className={rotulo}>Tipo</span>
                    <p className="flex h-9 items-center text-sm text-slate-800">{nomeDoTipoDeAbertura(comum.kind)}</p>
                  </div>
                )}
                <label className="block">
                  <span className={rotulo}>Peitoril (mm)</span>
                  <input
                    value={String(comum.sillMm)}
                    onChange={(e) => setComum({ ...comum, sillMm: Math.round(numero(e.target.value)) })}
                    inputMode="decimal"
                    aria-label="Peitoril (mm)"
                    className={campo}
                  />
                </label>
                <label className="block">
                  <span className={rotulo}>Item de orçamento (código)</span>
                  <input value={comum.itemCode} onChange={(e) => setComum({ ...comum, itemCode: e.target.value })} aria-label="Código do item" className={campo} />
                </label>
                <label className="block">
                  <span className={rotulo}>Descrição</span>
                  <input value={comum.descricao} onChange={(e) => setComum({ ...comum, descricao: e.target.value })} aria-label="Descrição" className={campo} />
                </label>
              </div>
              {!(comum.kind === 'sliding' && comum.embutida) && (
                <PainelFolhas abertura={{ id: 'modelo', kind: comum.kind, heightMm: menorAltura, configuracao: comum.configuracao ?? undefined }} onConfiguracao={(c) => setComum({ ...comum, configuracao: c })} />
              )}
              {(!(comum.kind === 'sliding' && comum.embutida) || partes.length > 0) && (
                <div className="mt-3 border-t border-slate-100 pt-3" data-testid="materiais-por-parte">
                  <h4 className="text-xs font-semibold text-slate-700">Materiais por parte</h4>
                  {partes.length === 0 ? (
                    <p className="mt-1 text-[11px] text-slate-500">Configure as folhas para escolher o material de cada parte.</p>
                  ) : (
                    <ul className="mt-2 flex flex-col gap-1.5">
                      {partes.map((p) => (
                        <li key={p} className="flex items-center justify-between gap-2 text-xs text-slate-600">
                          <span>{PARTE[p].rotulo}</span>
                          <SeletorDeMaterial
                            materiais={materiais}
                            atual={comum.materiais?.[p] ?? ''}
                            onEscolher={(m) => mudarMaterial(p, m.codigo)}
                            onLimpar={() => mudarMaterial(p, '')}
                            ariaLabel={PARTE[p].aria}
                            unidades={PARTE[p].unidades}
                          />
                        </li>
                      ))}
                    </ul>
                  )}
                  <p className="mt-1.5 text-[11px] text-slate-500">Cada parte com material entra no orçamento como linha própria, além do item do modelo.</p>
                </div>
              )}
            </section>

            <section className="space-y-2">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold text-slate-800">Variações</h3>
                <button type="button" onClick={adicionar} className="inline-flex h-8 items-center gap-1 rounded-[6px] border border-gray-300 bg-white px-2.5 text-[13px] font-medium text-slate-700 hover:bg-slate-50">
                  <Plus className="h-3.5 w-3.5" /> Adicionar variação
                </button>
              </div>
              <div className="divide-y divide-slate-100 rounded-[6px] border border-gray-200">
                <div className="grid grid-cols-[minmax(0,1fr)_96px_96px_64px_72px] gap-2 bg-slate-50 px-2 py-1.5 text-[11px] font-medium text-slate-500">
                  <span>Nome</span>
                  <span className="text-right">Largura (mm)</span>
                  <span className="text-right">Altura (mm)</span>
                  <span className="text-right">No desenho</span>
                  <span />
                </div>
                {linhas.map((l, i) => {
                  const n = l.id ? (usos.get(chaveDoUsoDeEsquadria(comum.kind, inicio.antes.find((t) => t.id === l.id)?.nome ?? l.nome)) ?? 0) : 0;
                  return (
                    <div key={l.id ?? `nova-${i}`} className={`grid grid-cols-[minmax(0,1fr)_96px_96px_64px_72px] items-center gap-2 px-2 py-1.5 ${i === selecionada ? 'bg-blue-50/60' : ''}`}>
                      <input value={l.nome} onChange={(e) => mudarLinha(i, { nome: e.target.value, nomeAutomatico: false, sufixo: sufixoDe(e.target.value, grupo) })} onFocus={() => setSelecionada(i)} aria-label={`Nome da variação ${i + 1}`} className={campo} />
                      <input value={l.largura} onChange={(e) => mudarLinha(i, { largura: e.target.value })} onFocus={() => setSelecionada(i)} inputMode="decimal" aria-label={`Largura da variação ${i + 1} (mm)`} className={campoNumero} />
                      <input value={l.altura} onChange={(e) => mudarLinha(i, { altura: e.target.value })} onFocus={() => setSelecionada(i)} inputMode="decimal" aria-label={`Altura da variação ${i + 1} (mm)`} className={campoNumero} />
                      <span className="text-right text-sm tabular-nums text-slate-800">{n > 0 ? n : '—'}</span>
                      <span className="flex items-center justify-end gap-1">
                        <button type="button" onClick={() => setSelecionada(i)} title={`Ver ${l.nome || 'a variação'} na prévia`} aria-label={`Ver ${l.nome || `variação ${i + 1}`} na prévia`} className="rounded p-1 pointer-coarse:p-2 text-slate-500 hover:bg-slate-100 hover:text-slate-800">
                          <Eye className="h-4 w-4" />
                        </button>
                        <span title={linhas.length === 1 ? 'O modelo precisa de pelo menos uma variação' : undefined}>
                          <button
                            type="button"
                            disabled={linhas.length === 1}
                            onClick={() => void remover(i)}
                            aria-label={`Remover ${l.nome || `variação ${i + 1}`}`}
                            title={linhas.length === 1 ? undefined : `Remover ${l.nome || 'a variação'}`}
                            className="rounded p-1 pointer-coarse:p-2 text-slate-500 hover:bg-red-50 hover:text-red-700 disabled:cursor-not-allowed disabled:opacity-40"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </span>
                      </span>
                    </div>
                  );
                })}
              </div>
            </section>
            {erro && <p className="rounded-[6px] border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800">{erro}</p>}
          </div>

          <aside className="space-y-2">
            <h3 className="text-sm font-semibold text-slate-800">Prévia · {previa.nome}</h3>
            <PreviaDaEsquadria esquadria={previa} materiais={materiais} />
          </aside>
        </div>
      </SheetPanel>
      <SheetFooter>
        <button type="button" onClick={onFechar} className="h-9 rounded-[6px] border border-slate-300 bg-white px-3 text-sm text-slate-700 hover:bg-slate-50">Cancelar</button>
        <span title={motivo ?? undefined}>
          <button type="button" disabled={ocupado || motivo != null} onClick={() => void gravar()} className="h-9 rounded-[6px] bg-blue-600 px-3 text-sm font-medium text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50" data-testid="gravar-modelo-de-esquadria">
            Gravar
          </button>
        </span>
      </SheetFooter>
    </Sheet>
  );
}

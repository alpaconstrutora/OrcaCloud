/**
 * CATÁLOGO DE TIPOS (20/09/2026, backlog P2 — P2.3): a tela in-flow onde a
 * organização vê todos os seus tipos de elemento (estrutura, ponto, escada,
 * telhado, componente, piso, forro), renomeia, desativa/reativa, exclui, vê
 * quantas peças do desenho aberto têm cada assinatura, semeia os padrões e
 * copia o catálogo para outra organização.
 *
 * O tipo é MOLDE (E1.1): a peça carrega o valor copiado. Excluir ou desativar
 * um tipo não mexe em planta nenhuma — a tela diz isso antes.
 */
import React, { useMemo, useState } from 'react';
import { BookMarked, Copy, Pencil, Plus, Power, SlidersHorizontal, Sprout } from 'lucide-react';
import { Sheet, SheetDescription, SheetFooter, SheetHeader, SheetPanel, SheetTitle } from '../ui/sheet';
import { StandardTable, type StandardTableColumn } from '../ui/StandardTable';
import ActionIconButton from '../ui/ActionIconButton';
import { useConfirm } from '../ui/confirm';
import { ROTULO_DA_FAMILIA_DE_TIPO, resumoDoTipo } from '../../utils/blueprintTipos';
import { SEMENTES_DE_TIPOS, aplicarCamposAoTipo, camposEditaveisDoTipo, faltamSementes, usosDoTipo, validarNomeDeTipo, type SementeDeTipo, type TipoDoCatalogo } from '../../utils/blueprintCatalogoDeTipos';
import type { FamiliaDeTipo, PropriedadesDoTipo } from '../../utils/blueprintTipos';

interface Props {
  tipos: TipoDoCatalogo[];
  /**
   * Modelos de componentes (09/12/2026): só estas famílias — a lista, a semente e o "Novo". Ausente = todas. Cada aba
   * da tela Modelos de componentes é esta tela filtrada; a tela Tipos fica com as famílias que não são modelo.
   */
  familias?: readonly FamiliaDeTipo[];
  /** Como a tela chama o item: "tipo" (padrão) ou "modelo". */
  nomeDoItem?: 'tipo' | 'modelo';
  /** Cria um modelo novo a partir de um padrão ou de um existente (o drawer "Novo"). Ausente = sem o botão. */
  onCriar?: (nome: string, propriedades: PropriedadesDoTipo) => Promise<void>;
  carregando: boolean;
  indisponivel: string | null;
  /** Usos por assinatura no desenho aberto (`usosPorAssinatura`). */
  usos: ReadonlyMap<string, number>;
  /** Nome da organização por id — a coluna aparece quando o topo está em "Todas". */
  nomeDaOrg: (id: string) => string;
  mostrarOrg: boolean;
  onRenomear: (id: string, nome: string) => Promise<void>;
  /** F15 (10/10/2026): grava as propriedades numéricas editadas (capacidade, potência, medidas…). */
  onEditarPropriedades?: (id: string, propriedades: PropriedadesDoTipo) => Promise<void>;
  onAtivar: (id: string, active: boolean) => Promise<void>;
  onExcluir: (id: string) => Promise<void>;
  /** Grava as sementes que faltam (a organização de destino é resolvida por quem chama — REGRA #5). */
  onSemear: (lista: SementeDeTipo[]) => Promise<void>;
  /** Copia os tipos ativos para outra organização (quem chama abre o modal de organização). */
  onCopiar: (lista: SementeDeTipo[]) => Promise<void>;
  /**
   * Guarda-corpo por peças (10/12/2026): uma seção a mais no drawer de propriedades, abaixo dos campos numéricos — o que
   * ela muda (`mudar`) vai junto ao gravar. Recebe as propriedades com os números já digitados. Ausente = sem seção.
   */
  secaoExtra?: (propriedades: PropriedadesDoTipo, mudar: (p: PropriedadesDoTipo) => void) => React.ReactNode;
  /**
   * Frente 3c: o editor com variações da família (móvel/louça, escada). Presente, "Editar" e "Novo modelo" o abrem — null
   * = novo — no lugar do drawer de propriedades e do "Novo" por padrão.
   */
  onAbrirEditor?: (t: TipoDoCatalogo | null) => void;
  /** Frente 3c: as peças que usam o modelo (pelo nome gravado na peça) — substitui a contagem por assinatura. */
  usoDoTipo?: (t: TipoDoCatalogo) => number;
}

const COLUNAS: StandardTableColumn[] = [
  { key: 'familia', label: 'Família', width: 170 },
  { key: 'nome', label: 'Nome', width: 240 },
  { key: 'resumo', label: 'Propriedades', width: 320 },
  { key: 'usos', label: 'No desenho', width: 100, align: 'right' },
  { key: 'org', label: 'Organização', width: 180 },
  { key: 'status', label: 'Status', width: 90 },
];

export default function TelaCatalogoDeTipos({ tipos: todos, familias, nomeDoItem = 'tipo', onCriar, carregando, indisponivel, usos, nomeDaOrg, mostrarOrg, onRenomear, onEditarPropriedades, onAtivar, onExcluir, onSemear, onCopiar, secaoExtra, onAbrirEditor, usoDoTipo }: Props) {
  const usosDe = (t: TipoDoCatalogo) => (usoDoTipo ? usoDoTipo(t) : usosDoTipo(t, usos));
  const confirmar = useConfirm();
  const [editando, setEditando] = useState<{ id: string; nome: string } | null>(null);
  /** F15: o tipo cujas propriedades estão abertas no painel, com os valores digitados. */
  const [propriedades, setPropriedades] = useState<{ tipo: TipoDoCatalogo; valores: Record<string, string>; erro: string | null; base: PropriedadesDoTipo } | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const tipos = useMemo(() => (familias ? todos.filter((t) => familias.includes(t.familia)) : todos), [todos, familias]);
  const daFamilia = (f: FamiliaDeTipo) => !familias || familias.includes(f);
  const colunas = COLUNAS.filter((c) => (c.key !== 'org' || mostrarOrg) && (c.key !== 'familia' || !familias || familias.length > 1));
  const sementes = useMemo(() => faltamSementes(tipos).filter((s) => daFamilia(s.propriedades.familia)), [tipos, familias]); // eslint-disable-line react-hooks/exhaustive-deps
  /** "Novo": de onde parte (padrão ou existente), o nome e as medidas digitadas. */
  const [novo, setNovo] = useState<{ origem: string; nome: string; valores: Record<string, string>; erro: string | null } | null>(null);
  const origens = useMemo(
    () => [
      ...SEMENTES_DE_TIPOS.filter((s) => daFamilia(s.propriedades.familia)).map((s) => ({ chave: `semente:${s.nome}`, rotulo: s.nome, grupo: 'Padrões', propriedades: s.propriedades })),
      ...tipos.map((t) => ({ chave: `tipo:${t.id}`, rotulo: t.nome, grupo: 'Da organização', propriedades: t.propriedades })),
    ],
    [tipos, familias], // eslint-disable-line react-hooks/exhaustive-deps
  );
  const origemDoNovo = novo ? origens.find((o) => o.chave === novo.origem) ?? null : null;
  const ativos = tipos.filter((t) => t.active);

  async function rodar(acao: () => Promise<void>, sucesso?: string) {
    setOcupado(true);
    setErro(null);
    try {
      await acao();
      if (sucesso) setAviso(sucesso);
    } catch (e) {
      setErro(e instanceof Error ? e.message : String(e));
    } finally {
      setOcupado(false);
    }
  }

  async function salvarNome(t: TipoDoCatalogo) {
    if (!editando) return;
    const invalido = validarNomeDeTipo(editando.nome, tipos, t.familia, t.id);
    if (invalido) {
      setErro(invalido);
      return;
    }
    await rodar(async () => {
      await onRenomear(t.id, editando.nome.trim());
      setEditando(null);
    });
  }

  function abrirPropriedades(t: TipoDoCatalogo) {
    setPropriedades({ tipo: t, valores: Object.fromEntries(camposEditaveisDoTipo(t.propriedades).map((c) => [c.chave, String(c.valor)])), erro: null, base: t.propriedades });
  }

  async function salvarPropriedades() {
    if (!propriedades || !onEditarPropriedades) return;
    // `base`: as propriedades com o que a seção extra mudou (as peças do guarda-corpo); os números vêm dos campos.
    const r = aplicarCamposAoTipo(propriedades.base, propriedades.valores);
    if ('erro' in r) {
      setPropriedades({ ...propriedades, erro: r.erro });
      return;
    }
    const t = propriedades.tipo;
    await rodar(async () => {
      await onEditarPropriedades(t.id, r.propriedades);
      setPropriedades(null);
    }, `Propriedades do tipo "${t.nome}" gravadas.`);
  }

  function escolherOrigem(chave: string) {
    const o = origens.find((x) => x.chave === chave);
    setNovo((n) => ({ origem: chave, nome: n?.nome ?? '', valores: o ? Object.fromEntries(camposEditaveisDoTipo(o.propriedades).map((c) => [c.chave, String(c.valor)])) : {}, erro: null }));
  }

  async function gravarNovo() {
    if (!novo || !origemDoNovo || !onCriar) return;
    const invalido = validarNomeDeTipo(novo.nome, todos, origemDoNovo.propriedades.familia, null);
    if (invalido) {
      setNovo({ ...novo, erro: invalido.replace('um tipo', `um ${nomeDoItem}`) });
      return;
    }
    const r = aplicarCamposAoTipo(origemDoNovo.propriedades, novo.valores);
    if ('erro' in r) {
      setNovo({ ...novo, erro: r.erro });
      return;
    }
    const nome = novo.nome.trim();
    await rodar(async () => {
      await onCriar(nome, r.propriedades);
      setNovo(null);
    }, `${nomeDoItem === 'modelo' ? 'Modelo' : 'Tipo'} "${nome}" criado.`);
  }

  const motivoSemGravarNovo = !origemDoNovo ? 'Escolha de qual padrão ou modelo partir' : novo && novo.nome.trim().length === 0 ? `Dê um nome ao ${nomeDoItem}` : null;

  async function excluir(t: TipoDoCatalogo) {
    const n = usosDe(t);
    const ok = await confirmar({
      title: `Excluir o ${nomeDoItem} "${t.nome}"`,
      // Pequenos adiados da 3c (11/12/2026): nas abas que contam pelo NOME do modelo, "assinatura" não é o que se contou.
      message:
        (n > 0
          ? usoDoTipo
            ? `${n} peça(s) do desenho levam este modelo e CONTINUAM como estão — a peça carrega o valor copiado. `
            : `${n} peça(s) do desenho têm esta assinatura e CONTINUAM como estão — o ${nomeDoItem} é molde, a peça carrega o valor. `
          : '') + `O ${nomeDoItem} some do seletor "aplicar ${nomeDoItem}…" de toda a organização.`,
      confirmLabel: 'Excluir',
      variant: 'danger',
    });
    if (!ok) return;
    await rodar(() => onExcluir(t.id), `Tipo "${t.nome}" excluído.`);
  }

  return (
    <div className="space-y-4" data-testid="tela-catalogo-de-tipos">
      <div className="rounded-[10px] border border-slate-200 bg-white p-4 text-sm text-slate-700" data-testid="como-funciona-o-catalogo">
        <p className="font-semibold text-slate-800">Como funciona</p>
        <p className="mt-1">
          O {nomeDoItem} é <strong>molde</strong>: "aplicar {nomeDoItem}…" no painel da peça copia as propriedades para ela, e "salvar {nomeDoItem}" cria um {nomeDoItem} a partir da peça. A peça não aponta para o {nomeDoItem} — <strong>"no desenho"</strong> conta {usoDoTipo ? 'as peças que levam o nome do modelo' : 'as peças com exatamente as mesmas propriedades'}. {onAbrirEditor ? 'Editar o modelo, inclusive renomear, pergunta se atualiza essas peças; desativar ou excluir não muda peça nenhuma.' : `Renomear, desativar ou excluir um ${nomeDoItem} não muda peça nenhuma.`} Desativado some do seletor e fica aqui para reativar.
        </p>
      </div>

      {indisponivel && <p className="rounded-[6px] border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">Catálogo indisponível: {indisponivel}</p>}
      {erro && <p className="rounded-[6px] border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800" data-testid="erro-do-catalogo">{erro}</p>}
      {aviso && <p className="rounded-[6px] border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-900" data-testid="aviso-do-catalogo">{aviso}</p>}

      <StandardTable<TipoDoCatalogo>
        columns={colunas}
        storageKey="blueprint:catalogo-de-tipos"
        rows={tipos}
        rowKey={(t) => t.id}
        loading={carregando}
        empty={{ title: `Nenhum ${nomeDoItem} ainda`, subtitle: onCriar ? `Crie um ${nomeDoItem} novo ou semeie os padrões.` : 'Salve um tipo pelo painel de uma peça ("salvar tipo") ou semeie os padrões.' }}
        toolbarRight={
          <div className="flex items-center gap-2">
            {(onCriar || onAbrirEditor) && (
              <button type="button" disabled={ocupado} onClick={() => (onAbrirEditor ? onAbrirEditor(null) : setNovo({ origem: '', nome: '', valores: {}, erro: null }))} className="inline-flex h-9 items-center gap-1 rounded-[6px] bg-blue-600 px-3 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50" title={`Cria um ${nomeDoItem} a partir de um padrão ou de um existente`}>
                <Plus className="h-4 w-4" /> Novo {nomeDoItem}
              </button>
            )}
            <button type="button" disabled={ocupado || sementes.length === 0} onClick={() => void rodar(() => onSemear([...sementes]), `${sementes.length} tipo(s) padrão criados.`)} className="inline-flex h-9 items-center gap-1 rounded-[6px] border border-slate-300 bg-white px-3 text-sm text-slate-700 hover:bg-slate-50 disabled:opacity-50" data-testid="semear-tipos" title={sementes.length === 0 ? `Todos os ${nomeDoItem}s padrão já existem` : `Cria ${sementes.length} ${nomeDoItem}(s) padrão que ainda não existem: ${sementes.slice(0, 6).map((x) => x.nome).join(', ')}${sementes.length > 6 ? '…' : ''}`}>
              <Sprout className="h-4 w-4" /> Semear padrões{sementes.length > 0 ? ` (${sementes.length})` : ''}
            </button>
            <button type="button" disabled={ocupado || ativos.length === 0} onClick={() => void rodar(() => onCopiar(ativos.map((t) => ({ nome: t.nome, propriedades: t.propriedades }))))} className="inline-flex h-9 items-center gap-1 rounded-[6px] border border-slate-300 bg-white px-3 text-sm text-slate-700 hover:bg-slate-50 disabled:opacity-50" data-testid="copiar-tipos" title="Leva os tipos ativos para outra organização (mesmo nome sobrescreve)">
              <Copy className="h-4 w-4" /> Copiar para organização…
            </button>
          </div>
        }
        actions={{
          label: 'Ações',
          width: 150,
          render: (t) => (
            <span className="flex items-center gap-1">
              {/* Frente 3c: com o editor, renomear mora nele (atualiza as peças) — uma operação, um lugar. */}
              {!onAbrirEditor && <ActionIconButton kind="edit" icon={<Pencil className="h-4 w-4" />} title={`Renomear ${t.nome}`} onClick={() => { setEditando({ id: t.id, nome: t.nome }); setErro(null); }} />}
              {/* Frente 3c: o editor com variações da família. */}
              {onAbrirEditor && <ActionIconButton kind="edit" icon={<SlidersHorizontal className="h-4 w-4" />} title={`Editar ${t.nome}`} onClick={() => onAbrirEditor(t)} />}
              {/* Sem propriedade numérica (escada, telhado…) não há o que editar aqui — o botão nem aparece. */}
              {!onAbrirEditor && onEditarPropriedades && camposEditaveisDoTipo(t.propriedades).length > 0 && (
                <ActionIconButton kind="edit" icon={<SlidersHorizontal className="h-4 w-4" />} title={`Editar propriedades de ${t.nome}`} onClick={() => abrirPropriedades(t)} />
              )}
              <ActionIconButton kind="edit" icon={<Power className="h-4 w-4" />} title={t.active ? `Desativar ${t.nome} (some do seletor)` : `Reativar ${t.nome}`} onClick={() => void rodar(() => onAtivar(t.id, !t.active))} />
              <ActionIconButton kind="delete" title={`Excluir ${t.nome}`} onClick={() => void excluir(t)} />
            </span>
          ),
        }}
        renderCell={(key, t) => {
          switch (key) {
            case 'familia':
              return <span className="flex items-center gap-1.5 text-xs text-gray-600"><BookMarked className="h-3.5 w-3.5 text-slate-400" />{ROTULO_DA_FAMILIA_DE_TIPO[t.familia]}</span>;
            case 'nome':
              return editando?.id === t.id ? (
                <span className="flex items-center gap-1">
                  <input value={editando.nome} onChange={(e) => setEditando({ id: t.id, nome: e.target.value })} onKeyDown={(e) => { if (e.key === 'Enter') void salvarNome(t); if (e.key === 'Escape') setEditando(null); }} aria-label="Novo nome do tipo" className="h-8 w-48 rounded-[6px] border border-gray-300 bg-white px-2 text-sm text-slate-800 enabled:hover:border-gray-400" autoFocus />
                  <button type="button" onClick={() => void salvarNome(t)} className="h-8 rounded-[6px] bg-blue-600 px-2 text-xs font-medium text-white hover:bg-blue-700" data-testid="salvar-nome-do-tipo">Salvar</button>
                  <button type="button" onClick={() => setEditando(null)} className="h-8 rounded-[6px] px-2 text-xs text-slate-600 hover:bg-slate-50">Cancelar</button>
                </span>
              ) : (
                <span className={`text-sm font-medium ${t.active ? 'text-gray-800' : 'text-gray-400 line-through'}`}>{t.nome}</span>
              );
            case 'resumo':
              return <span className="text-xs text-gray-600">{resumoDoTipo(t.propriedades)}</span>;
            case 'usos': {
              const n = usosDe(t);
              return <span className={`text-sm ${n > 0 ? 'text-gray-800' : 'text-gray-400'}`} data-testid={`usos-${t.id}`}>{n > 0 ? n : '—'}</span>;
            }
            case 'org':
              return <span className="text-xs text-gray-600">{nomeDaOrg(t.organizationId)}</span>;
            case 'status':
              return <span className={`rounded px-1.5 py-0.5 text-[11px] font-medium ${t.active ? 'bg-emerald-50 text-emerald-800' : 'bg-slate-100 text-slate-600'}`}>{t.active ? 'ativo' : 'inativo'}</span>;
            default:
              return null;
          }
        }}
      />

      {/* Modelos de componentes (09/12/2026): o "Novo" — montado só aberto, como o das propriedades. */}
      {novo && (
        <Sheet open onClose={() => setNovo(null)} size="md">
          <SheetHeader onClose={() => setNovo(null)}>
            <SheetTitle>Novo {nomeDoItem}</SheetTitle>
            <SheetDescription>Parte de um padrão ou de um {nomeDoItem} da organização: dê o nome e acerte as medidas.</SheetDescription>
          </SheetHeader>
          <SheetPanel className="p-6">
            <div className="space-y-3" data-testid="novo-modelo">
              <label className="block text-sm text-slate-700">
                <span className="mb-1 block">A partir de</span>
                <select value={novo.origem} onChange={(e) => escolherOrigem(e.target.value)} aria-label="A partir de" className="h-9 w-full rounded-[6px] border border-gray-300 bg-white px-2 text-sm text-slate-800 enabled:hover:border-gray-400">
                  <option value="" disabled>Escolha…</option>
                  {['Padrões', 'Da organização'].map((g) => {
                    const doGrupo = origens.filter((o) => o.grupo === g);
                    return doGrupo.length === 0 ? null : (
                      <optgroup key={g} label={g}>
                        {doGrupo.map((o) => (
                          <option key={o.chave} value={o.chave}>{o.rotulo}</option>
                        ))}
                      </optgroup>
                    );
                  })}
                </select>
              </label>
              {origemDoNovo && <p className="text-xs text-gray-600">{resumoDoTipo(origemDoNovo.propriedades)}</p>}
              <label className="block text-sm text-slate-700">
                <span className="mb-1 block">Nome do {nomeDoItem}</span>
                <input value={novo.nome} onChange={(e) => setNovo({ ...novo, nome: e.target.value, erro: null })} aria-label={`Nome do ${nomeDoItem}`} className="h-9 w-full rounded-[6px] border border-gray-300 bg-white px-2 text-sm text-slate-800 enabled:hover:border-gray-400" />
              </label>
              {origemDoNovo &&
                camposEditaveisDoTipo(origemDoNovo.propriedades).map((c) => (
                  <label key={c.chave} className="flex items-center justify-between gap-3 text-sm text-slate-700">
                    <span>{c.rotulo}</span>
                    <input
                      value={novo.valores[c.chave] ?? ''}
                      onChange={(e) => setNovo({ ...novo, valores: { ...novo.valores, [c.chave]: e.target.value }, erro: null })}
                      inputMode="decimal"
                      aria-label={c.rotulo}
                      className="h-9 w-36 rounded-[6px] border border-gray-300 bg-white px-2 text-right text-sm tabular-nums text-slate-800 enabled:hover:border-gray-400"
                    />
                  </label>
                ))}
              {novo.erro && <p className="rounded-[6px] border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800">{novo.erro}</p>}
            </div>
          </SheetPanel>
          <SheetFooter>
            <button type="button" onClick={() => setNovo(null)} className="h-9 rounded-[6px] border border-slate-300 bg-white px-3 text-sm text-slate-700 hover:bg-slate-50">Cancelar</button>
            <span title={motivoSemGravarNovo ?? undefined}>
              <button type="button" disabled={ocupado || motivoSemGravarNovo != null} onClick={() => void gravarNovo()} className="h-9 rounded-[6px] bg-blue-600 px-3 text-sm font-medium text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50" data-testid="gravar-novo-modelo">Gravar</button>
            </span>
          </SheetFooter>
        </Sheet>
      )}

      {/* F15: o painel lateral das propriedades — montado só aberto (o Sheet fechado manteria os filhos no DOM). */}
      {propriedades && (
        <Sheet open onClose={() => setPropriedades(null)} size="md">
          <SheetHeader onClose={() => setPropriedades(null)}>
            <SheetTitle>Propriedades de "{propriedades.tipo.nome}"</SheetTitle>
            <SheetDescription>O tipo é molde: gravar muda o que "aplicar tipo…" copia daqui em diante — as peças já desenhadas ficam como estão.</SheetDescription>
          </SheetHeader>
          <SheetPanel className="p-6">
            <div className="space-y-3" data-testid="propriedades-do-tipo">
            {/* O erro vai NO TOPO: a seção extra (peças do guarda-corpo) é uma tabela, e nada fica abaixo de tabela. */}
            {propriedades.erro && <p className="rounded-[6px] border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800" data-testid="erro-das-propriedades">{propriedades.erro}</p>}
            {camposEditaveisDoTipo(propriedades.tipo.propriedades).map((c) => (
              <label key={c.chave} className="flex items-center justify-between gap-3 text-sm text-slate-700">
                <span>{c.rotulo}</span>
                <input
                  value={propriedades.valores[c.chave] ?? ''}
                  onChange={(e) => setPropriedades({ ...propriedades, valores: { ...propriedades.valores, [c.chave]: e.target.value }, erro: null })}
                  inputMode="decimal"
                  aria-label={c.rotulo}
                  className="h-9 w-36 rounded-[6px] border border-gray-300 bg-white px-2 text-right text-sm tabular-nums text-slate-800 enabled:hover:border-gray-400"
                />
              </label>
            ))}
            {secaoExtra?.(
              (() => {
                const r = aplicarCamposAoTipo(propriedades.base, propriedades.valores);
                return 'erro' in r ? propriedades.base : r.propriedades;
              })(),
              (p) => setPropriedades({ ...propriedades, base: p, erro: null }),
            )}
            </div>
          </SheetPanel>
          <SheetFooter>
            <button type="button" onClick={() => setPropriedades(null)} className="h-9 rounded-[6px] border border-slate-300 bg-white px-3 text-sm text-slate-700 hover:bg-slate-50">Cancelar</button>
            <button type="button" disabled={ocupado} onClick={() => void salvarPropriedades()} className="h-9 rounded-[6px] bg-blue-600 px-3 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50" data-testid="salvar-propriedades-do-tipo">Gravar</button>
          </SheetFooter>
        </Sheet>
      )}
    </div>
  );
}

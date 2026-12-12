/**
 * A CASCA COMUM DO EDITOR DE MODELOS — frente 3c (11/12/2026), extraída do editor da esquadria (3b).
 *
 * Pedido: "um editor de componentes do mesmo jeito que o revit tem editor de … família e materiais". Um editor só para
 * todas as famílias (decisão do usuário, abordagem 1): o MODELO agrupa VARIAÇÕES; em cima, o nome do modelo e o
 * formulário COMUM da família (`comum`); embaixo, a tabela das variações com as colunas que a família mede; à direita,
 * a prévia da variação escolhida. Quem monta a casca (esquadria, móvel/louça, escada) guarda o estado e diz o motivo do
 * Gravar desligado; a casca só desenha, confirma a remoção de variação gravada e mostra o erro de gravar.
 */
import React, { useState, type ReactNode } from 'react';
import { Eye, Plus, Trash2 } from 'lucide-react';
import { Sheet, SheetDescription, SheetFooter, SheetHeader, SheetPanel, SheetTitle } from '../ui/sheet';
import { useConfirm } from '../ui/confirm';

export interface ColunaDaVariacao {
  chave: string;
  rotulo: string;
  /** Vai no cabeçalho e no nome acessível: "Largura (mm)", "Largura da variação 1 (mm)". */
  unidade?: string;
}

export interface LinhaDaVariacao {
  /** null = variação nova (ainda não gravada): sai sem perguntar. */
  id: string | null;
  nome: string;
  valores: Record<string, string>;
  /** Peças do desenho aberto que levam o nome desta variação. */
  usos: number;
}

interface Props {
  titulo: string;
  descricao: string;
  /** Sufixo dos `data-testid`: "de-esquadria" → `modelo-de-esquadria`, `gravar-modelo-de-esquadria`. */
  chave: string;
  nomeDoGrupo: string;
  onNomeDoGrupo: (v: string) => void;
  /** O formulário comum da família (tipo, item de orçamento, ponto…). */
  comum: ReactNode;
  colunas: readonly ColunaDaVariacao[];
  linhas: readonly LinhaDaVariacao[];
  /** `chave` 'nome' = o nome da variação; as outras, as das colunas. */
  onMudarLinha: (i: number, chave: string, valor: string) => void;
  onNovaVariacao: () => void;
  /** Já confirmado (a variação gravada pergunta antes). */
  onExcluirVariacao: (i: number) => void;
  selecionada: number;
  onSelecionar: (i: number) => void;
  nomeDaPrevia: string;
  previa: ReactNode;
  /** O primeiro motivo para não gravar; null = pode gravar. */
  motivo: string | null;
  onGravar: () => Promise<void>;
  onFechar: () => void;
}

const campo = 'h-9 w-full rounded-[6px] border border-gray-300 bg-white px-2 text-sm text-slate-800 enabled:hover:border-gray-400';
const campoNumero = 'h-9 w-[72px] rounded-[6px] border border-gray-300 bg-white px-2 text-right text-sm tabular-nums text-slate-800 enabled:hover:border-gray-400';
const rotulo = 'mb-1 block text-sm text-slate-700';

export default function EditorDeModeloComVariacoes(p: Props) {
  const confirmar = useConfirm();
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  // Nome + uma coluna por medida + "No desenho" + ações. As medidas (até 5 dígitos, 72 px) e as ações ficam estreitas
  // para sobrar largura ao NOME: o sufixo ("· 110", "· 370 × 500") é o que diferencia as variações (12/12/2026).
  const grade = { gridTemplateColumns: `minmax(0,1fr) ${p.colunas.map(() => '72px').join(' ')} 64px 56px` };
  const comUnidade = (c: ColunaDaVariacao) => (c.unidade ? `${c.rotulo} (${c.unidade})` : c.rotulo);

  async function remover(i: number) {
    const l = p.linhas[i];
    if (l.id) {
      const ok = await confirmar({
        title: `Remover a variação "${l.nome}"`,
        message: (l.usos > 0 ? `${l.usos} peça(s) do desenho levam este nome e CONTINUAM como estão. ` : '') + 'A variação sai do cadastro da organização ao gravar.',
        confirmLabel: 'Remover',
        variant: 'danger',
      });
      if (!ok) return;
    }
    p.onExcluirVariacao(i);
  }

  async function gravar() {
    if (p.motivo) return;
    setOcupado(true);
    setErro(null);
    try {
      await p.onGravar();
    } catch (e) {
      setErro(e instanceof Error ? e.message : String(e));
    } finally {
      setOcupado(false);
    }
  }

  return (
    <Sheet open onClose={p.onFechar} size="4xl">
      <SheetHeader onClose={p.onFechar}>
        <SheetTitle>{p.titulo}</SheetTitle>
        <SheetDescription>{p.descricao}</SheetDescription>
      </SheetHeader>
      <SheetPanel className="p-6">
        <div className="grid gap-6 md:grid-cols-[minmax(0,1fr)_280px]" data-testid={`modelo-${p.chave}`}>
          <div className="space-y-5">
            <section className="space-y-3">
              <h3 className="text-sm font-semibold text-slate-800">Comum a todas as variações</h3>
              <label className="block">
                <span className={rotulo}>Nome do modelo</span>
                <input value={p.nomeDoGrupo} onChange={(e) => p.onNomeDoGrupo(e.target.value)} aria-label="Nome do modelo" className={campo} />
              </label>
              {p.comum}
            </section>

            <section className="space-y-2">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold text-slate-800">Variações</h3>
                <button type="button" onClick={p.onNovaVariacao} className="inline-flex h-8 items-center gap-1 rounded-[6px] border border-gray-300 bg-white px-2.5 text-[13px] font-medium text-slate-700 hover:bg-slate-50">
                  <Plus className="h-3.5 w-3.5" /> Adicionar variação
                </button>
              </div>
              <div className="divide-y divide-slate-100 rounded-[6px] border border-gray-200">
                <div className="grid gap-1.5 bg-slate-50 px-2 py-1.5 text-[11px] font-medium text-slate-500" style={grade}>
                  <span>Nome</span>
                  {p.colunas.map((c) => (
                    <span key={c.chave} className="text-right">{comUnidade(c)}</span>
                  ))}
                  <span className="text-right">No desenho</span>
                  <span />
                </div>
                {p.linhas.map((l, i) => (
                  <div key={l.id ?? `nova-${i}`} className={`grid items-center gap-1.5 px-2 py-1.5 ${i === p.selecionada ? 'bg-blue-50/60' : ''}`} style={grade}>
                    <input value={l.nome} onChange={(e) => p.onMudarLinha(i, 'nome', e.target.value)} onFocus={() => p.onSelecionar(i)} aria-label={`Nome da variação ${i + 1}`} title={l.nome || undefined} className={campo} />
                    {p.colunas.map((c) => (
                      <input
                        key={c.chave}
                        value={l.valores[c.chave] ?? ''}
                        onChange={(e) => p.onMudarLinha(i, c.chave, e.target.value)}
                        onFocus={() => p.onSelecionar(i)}
                        inputMode="decimal"
                        aria-label={`${c.rotulo} da variação ${i + 1}${c.unidade ? ` (${c.unidade})` : ''}`}
                        className={campoNumero}
                      />
                    ))}
                    <span className="text-right text-sm tabular-nums text-slate-800">{l.usos > 0 ? l.usos : '—'}</span>
                    <span className="flex items-center justify-end gap-1">
                      <button type="button" onClick={() => p.onSelecionar(i)} title={`Ver ${l.nome || 'a variação'} na prévia`} aria-label={`Ver ${l.nome || `variação ${i + 1}`} na prévia`} className="rounded p-1 pointer-coarse:p-2 text-slate-500 hover:bg-slate-100 hover:text-slate-800">
                        <Eye className="h-4 w-4" />
                      </button>
                      <span title={p.linhas.length === 1 ? 'O modelo precisa de pelo menos uma variação' : undefined}>
                        <button
                          type="button"
                          disabled={p.linhas.length === 1}
                          onClick={() => void remover(i)}
                          aria-label={`Remover ${l.nome || `variação ${i + 1}`}`}
                          title={p.linhas.length === 1 ? undefined : `Remover ${l.nome || 'a variação'}`}
                          className="rounded p-1 pointer-coarse:p-2 text-slate-500 hover:bg-red-50 hover:text-red-700 disabled:cursor-not-allowed disabled:opacity-40"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </span>
                    </span>
                  </div>
                ))}
              </div>
            </section>
            {erro && <p className="rounded-[6px] border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800">{erro}</p>}
          </div>

          <aside className="space-y-2">
            <h3 className="text-sm font-semibold text-slate-800">Prévia · {p.nomeDaPrevia}</h3>
            {p.previa}
          </aside>
        </div>
      </SheetPanel>
      <SheetFooter>
        {p.motivo && <p className="mr-auto text-xs text-slate-600">{p.motivo}</p>}
        <button type="button" onClick={p.onFechar} className="h-9 rounded-[6px] border border-slate-300 bg-white px-3 text-sm text-slate-700 hover:bg-slate-50">Cancelar</button>
        <span title={p.motivo ?? undefined}>
          <button type="button" disabled={ocupado || p.motivo != null} onClick={() => void gravar()} className="h-9 rounded-[6px] bg-blue-600 px-3 text-sm font-medium text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50" data-testid={`gravar-modelo-${p.chave}`}>
            Gravar
          </button>
        </span>
      </SheetFooter>
    </Sheet>
  );
}

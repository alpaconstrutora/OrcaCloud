/**
 * MODELOS DE COMPONENTES (09/12/2026) — abas Portas e Janelas da tela Modelos de componentes.
 *
 * O cadastro de esquadria (`blueprint_opening_types`) só nascia do "salvar como tipo" no painel da peça; não havia onde
 * editar, renomear ou desativar. Aqui: a lista dos modelos da aba (porta e porta de correr, ou janela), "no desenho"
 * (quantas aberturas levam o nome do modelo — a peça copia `esquadria.nome`), o drawer de criar e editar, desativar,
 * excluir confirmando e semear os padrões. O modelo é molde: mudar aqui não reescreve desenho nenhum.
 */
import React, { useMemo, useState } from 'react';
import { Pencil, Plus, Power, Sprout } from 'lucide-react';
import { Sheet, SheetDescription, SheetFooter, SheetHeader, SheetPanel, SheetTitle } from '../ui/sheet';
import { StandardTable, type StandardTableColumn } from '../ui/StandardTable';
import ActionIconButton from '../ui/ActionIconButton';
import { useConfirm } from '../ui/confirm';
import { nomeDoTipoDeAbertura } from '../../utils/blueprintKernel';
import { chaveDoUsoDeEsquadria, faltamSementesDeEsquadria } from '../../utils/blueprintModelosSemente';
import type { DadosDoTipoDeEsquadria, TipoDeEsquadria } from '../../services/blueprintOpeningTypeService';

type Kind = TipoDeEsquadria['kind'];

interface Props {
  /** Todos os modelos de esquadria da organização (a aba filtra pelos `kinds`; o nome é único entre todos). */
  tipos: TipoDeEsquadria[];
  kinds: readonly Kind[];
  /** Aberturas do desenho aberto por `chaveDoUsoDeEsquadria(kind, nome)`. */
  usos: ReadonlyMap<string, number>;
  carregando: boolean;
  indisponivel?: string | null;
  /** `id` nulo = criar. */
  onSalvar: (id: string | null, dados: DadosDoTipoDeEsquadria) => Promise<void>;
  onAtivar: (id: string, active: boolean) => Promise<void>;
  onExcluir: (id: string) => Promise<void>;
  onSemear: (lista: DadosDoTipoDeEsquadria[]) => Promise<void>;
}

const COLUNAS: StandardTableColumn[] = [
  { key: 'nome', label: 'Nome', width: 220 },
  { key: 'tipo', label: 'Tipo', width: 160 },
  { key: 'medidas', label: 'Medidas', width: 200 },
  { key: 'item', label: 'Item de orçamento', width: 200 },
  { key: 'usos', label: 'No desenho', width: 100, align: 'right' },
  { key: 'status', label: 'Status', width: 90 },
];

const cm = (mm: number) => (mm / 10).toLocaleString('pt-BR', { maximumFractionDigits: 1 });

/** "80 × 210 cm" — e o peitoril quando a janela tem. */
export function medidasDaEsquadria(t: Pick<TipoDeEsquadria, 'widthMm' | 'heightMm' | 'sillMm'>): string {
  return `${cm(t.widthMm)} × ${cm(t.heightMm)} cm${t.sillMm > 0 ? ` · peitoril ${cm(t.sillMm)} cm` : ''}`;
}

interface Formulario {
  id: string | null;
  nome: string;
  kind: Kind;
  largura: string;
  altura: string;
  peitoril: string;
  itemCode: string;
  descricao: string;
  /** O que o formulário não edita (vidro, folhas, embutida) vem do modelo e volta igual. */
  base: Pick<DadosDoTipoDeEsquadria, 'embutida' | 'vidro' | 'configuracao'>;
  erro: string | null;
}

export default function TabelaDeModelosDeEsquadria({ tipos, kinds, usos, carregando, indisponivel = null, onSalvar, onAtivar, onExcluir, onSemear }: Props) {
  const confirmar = useConfirm();
  const [form, setForm] = useState<Formulario | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const daAba = useMemo(() => tipos.filter((t) => kinds.includes(t.kind)), [tipos, kinds]);
  const sementes = useMemo(() => faltamSementesDeEsquadria(tipos).filter((s) => kinds.includes(s.kind)), [tipos, kinds]);
  const usosDe = (t: TipoDeEsquadria) => usos.get(chaveDoUsoDeEsquadria(t.kind, t.nome)) ?? 0;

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

  function abrir(t: TipoDeEsquadria | null) {
    setForm(
      t
        ? { id: t.id, nome: t.nome, kind: t.kind, largura: String(t.widthMm), altura: String(t.heightMm), peitoril: String(t.sillMm), itemCode: t.itemCode, descricao: t.descricao, base: { embutida: t.embutida, vidro: t.vidro, configuracao: t.configuracao }, erro: null }
        : { id: null, nome: '', kind: kinds[0], largura: kinds[0] === 'window' ? '1200' : '800', altura: kinds[0] === 'window' ? '1200' : '2100', peitoril: kinds[0] === 'window' ? '1000' : '0', itemCode: '', descricao: '', base: { embutida: false, vidro: null, configuracao: null }, erro: null },
    );
  }

  async function gravar() {
    if (!form) return;
    const nome = form.nome.trim();
    if (tipos.some((t) => t.id !== form.id && t.nome.trim().toLowerCase() === nome.toLowerCase())) {
      setForm({ ...form, erro: 'Já existe um modelo de esquadria com este nome.' });
      return;
    }
    const numero = (texto: string, rotulo: string, minimo: number): number | string => {
      const v = Number(texto.replace(',', '.'));
      if (texto.trim() === '' || !Number.isFinite(v)) return `${rotulo}: informe um número.`;
      if (v < minimo) return `${rotulo}: ${minimo === 0 ? 'não pode ser negativo' : 'tem de ser maior que zero'}.`;
      return Math.round(v);
    };
    const largura = numero(form.largura, 'Largura', 1);
    const altura = numero(form.altura, 'Altura', 1);
    const peitoril = numero(form.peitoril, 'Peitoril', 0);
    const invalido = [largura, altura, peitoril].find((x) => typeof x === 'string');
    if (typeof invalido === 'string') {
      setForm({ ...form, erro: invalido });
      return;
    }
    const dados: DadosDoTipoDeEsquadria = {
      nome,
      kind: form.kind,
      widthMm: largura as number,
      heightMm: altura as number,
      sillMm: peitoril as number,
      itemCode: form.itemCode.trim(),
      descricao: form.descricao.trim(),
      ...form.base,
    };
    const id = form.id;
    await rodar(async () => {
      await onSalvar(id, dados);
      setForm(null);
    }, `Modelo "${nome}" gravado.`);
  }

  async function excluir(t: TipoDeEsquadria) {
    const n = usosDe(t);
    const ok = await confirmar({
      title: `Excluir o modelo "${t.nome}"`,
      message: (n > 0 ? `${n} peça(s) do desenho levam este nome e CONTINUAM como estão — o modelo é molde. ` : '') + 'O modelo some do cadastro de toda a organização.',
      confirmLabel: 'Excluir',
      variant: 'danger',
    });
    if (!ok) return;
    await rodar(() => onExcluir(t.id), `Modelo "${t.nome}" excluído.`);
  }

  const motivoSemGravar = form && form.nome.trim().length === 0 ? 'Dê um nome ao modelo' : null;
  const campo = 'h-9 w-full rounded-[6px] border border-gray-300 bg-white px-2 text-sm text-slate-800 enabled:hover:border-gray-400';

  return (
    <div className="space-y-4">
      {indisponivel && <p className="rounded-[6px] border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">Cadastro indisponível: {indisponivel}</p>}
      {erro && <p className="rounded-[6px] border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800">{erro}</p>}
      {aviso && <p className="rounded-[6px] border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-900">{aviso}</p>}

      <StandardTable<TipoDeEsquadria>
        columns={COLUNAS}
        storageKey={`blueprint:modelos-de-esquadria:${kinds.join('-')}`}
        rows={daAba}
        rowKey={(t) => t.id}
        loading={carregando}
        empty={{ title: 'Nenhum modelo ainda', subtitle: 'Crie um modelo novo, salve pelo painel de uma peça ou semeie os padrões.' }}
        toolbarRight={
          <div className="flex items-center gap-2">
            <button type="button" disabled={ocupado} onClick={() => abrir(null)} className="inline-flex h-9 items-center gap-1 rounded-[6px] bg-blue-600 px-3 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50" title="Cria um modelo de esquadria">
              <Plus className="h-4 w-4" /> Novo modelo
            </button>
            <button
              type="button"
              disabled={ocupado || sementes.length === 0}
              onClick={() => void rodar(() => onSemear(sementes), `${sementes.length} modelo(s) padrão criados.`)}
              className="inline-flex h-9 items-center gap-1 rounded-[6px] border border-slate-300 bg-white px-3 text-sm text-slate-700 hover:bg-slate-50 disabled:opacity-50"
              data-testid="semear-esquadrias"
              title={sementes.length === 0 ? 'Todos os modelos padrão já existem' : `Cria ${sementes.length} modelo(s) padrão que ainda não existem: ${sementes.map((s) => s.nome).join(', ')}`}
            >
              <Sprout className="h-4 w-4" /> Semear padrões{sementes.length > 0 ? ` (${sementes.length})` : ''}
            </button>
          </div>
        }
        actions={{
          label: 'Ações',
          width: 130,
          render: (t) => (
            <span className="flex items-center gap-1">
              <ActionIconButton kind="edit" icon={<Pencil className="h-4 w-4" />} title={`Editar ${t.nome}`} onClick={() => abrir(t)} />
              <ActionIconButton kind="edit" icon={<Power className="h-4 w-4" />} title={t.active ? `Desativar ${t.nome} (some do seletor)` : `Reativar ${t.nome}`} onClick={() => void rodar(() => onAtivar(t.id, !t.active))} />
              <ActionIconButton kind="delete" title={`Excluir ${t.nome}`} onClick={() => void excluir(t)} />
            </span>
          ),
        }}
        renderCell={(key, t) => {
          switch (key) {
            case 'nome':
              return <span className={`text-sm font-medium ${t.active ? 'text-gray-800' : 'text-gray-500 line-through'}`}>{t.nome}</span>;
            case 'tipo':
              return <span className="text-sm text-gray-800">{nomeDoTipoDeAbertura(t.kind)}</span>;
            case 'medidas':
              return <span className="text-sm text-gray-800">{medidasDaEsquadria(t)}</span>;
            case 'item':
              return <span className="text-sm text-gray-800">{[t.itemCode, t.descricao].filter(Boolean).join(' · ') || '—'}</span>;
            case 'usos': {
              const n = usosDe(t);
              return <span className="text-sm text-gray-800" data-testid={`usos-esquadria-${t.id}`}>{n > 0 ? n : '—'}</span>;
            }
            case 'status':
              return <span className={`rounded px-1.5 py-0.5 text-[11px] font-medium ${t.active ? 'bg-emerald-50 text-emerald-800' : 'bg-slate-100 text-slate-600'}`}>{t.active ? 'ativo' : 'inativo'}</span>;
            default:
              return null;
          }
        }}
      />

      {form && (
        <Sheet open onClose={() => setForm(null)} size="md">
          <SheetHeader onClose={() => setForm(null)}>
            <SheetTitle>{form.id ? `Editar "${tipos.find((t) => t.id === form.id)?.nome ?? form.nome}"` : 'Novo modelo de esquadria'}</SheetTitle>
            <SheetDescription>O modelo é molde: gravar muda o que se aplica daqui em diante — as peças já desenhadas ficam como estão.</SheetDescription>
          </SheetHeader>
          <SheetPanel className="p-6">
            <div className="space-y-3" data-testid="modelo-de-esquadria">
              <label className="block text-sm text-slate-700">
                <span className="mb-1 block">Nome</span>
                <input value={form.nome} onChange={(e) => setForm({ ...form, nome: e.target.value, erro: null })} aria-label="Nome do modelo" className={campo} />
              </label>
              {kinds.length > 1 && (
                <label className="block text-sm text-slate-700">
                  <span className="mb-1 block">Tipo</span>
                  <select value={form.kind} onChange={(e) => setForm({ ...form, kind: e.target.value as Kind, erro: null })} aria-label="Tipo de esquadria" className={campo}>
                    {kinds.map((k) => (
                      <option key={k} value={k}>{nomeDoTipoDeAbertura(k)}</option>
                    ))}
                  </select>
                </label>
              )}
              {(
                [
                  ['largura', 'Largura (mm)'],
                  ['altura', 'Altura (mm)'],
                  ['peitoril', 'Peitoril (mm)'],
                ] as const
              ).map(([chave, rotulo]) => (
                <label key={chave} className="flex items-center justify-between gap-3 text-sm text-slate-700">
                  <span>{rotulo}</span>
                  <input value={form[chave]} onChange={(e) => setForm({ ...form, [chave]: e.target.value, erro: null })} inputMode="decimal" aria-label={rotulo} className="h-9 w-36 rounded-[6px] border border-gray-300 bg-white px-2 text-right text-sm tabular-nums text-slate-800 enabled:hover:border-gray-400" />
                </label>
              ))}
              <label className="block text-sm text-slate-700">
                <span className="mb-1 block">Item de orçamento (código)</span>
                <input value={form.itemCode} onChange={(e) => setForm({ ...form, itemCode: e.target.value, erro: null })} aria-label="Código do item" className={campo} />
              </label>
              <label className="block text-sm text-slate-700">
                <span className="mb-1 block">Descrição</span>
                <input value={form.descricao} onChange={(e) => setForm({ ...form, descricao: e.target.value, erro: null })} aria-label="Descrição" className={campo} />
              </label>
              {form.erro && <p className="rounded-[6px] border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800">{form.erro}</p>}
            </div>
          </SheetPanel>
          <SheetFooter>
            <button type="button" onClick={() => setForm(null)} className="h-9 rounded-[6px] border border-slate-300 bg-white px-3 text-sm text-slate-700 hover:bg-slate-50">Cancelar</button>
            <span title={motivoSemGravar ?? undefined}>
              <button type="button" disabled={ocupado || motivoSemGravar != null} onClick={() => void gravar()} className="h-9 rounded-[6px] bg-blue-600 px-3 text-sm font-medium text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50" data-testid="gravar-modelo-de-esquadria">Gravar</button>
            </span>
          </SheetFooter>
        </Sheet>
      )}
    </div>
  );
}

/**
 * MODELOS DE COMPONENTES (09/12/2026) — abas Portas e Janelas da tela Modelos de componentes.
 *
 * O cadastro de esquadria (`blueprint_opening_types`) só nascia do "salvar como tipo" no painel da peça; não havia onde
 * editar, renomear ou desativar. Aqui: a lista dos modelos da aba (porta e porta de correr, ou janela), "no desenho"
 * (quantas aberturas levam o nome do modelo — a peça copia `esquadria.nome`), criar e editar, desativar, excluir
 * confirmando e semear os padrões.
 *
 * 3b (09/12/2026): criar e editar abrem o EDITOR DE MODELO (`EditorDeModeloDeEsquadria`, família e tipos do Revit):
 * cada linha é uma variação, e a tabela abre agrupada pelo modelo (`grupo`; o modelo sem variações é o próprio grupo).
 * Quem chama grava e decide se atualiza as peças do desenho.
 */
import React, { useEffect, useMemo, useState } from 'react';
import { Pencil, Plus, Power, Sprout } from 'lucide-react';
import { StandardTable, type StandardTableColumn } from '../ui/StandardTable';
import ActionIconButton from '../ui/ActionIconButton';
import { useConfirm } from '../ui/confirm';
import { useMotivoSemEditarCatalogo } from '../../hooks/useCatalogoDaFerramenta';
import EditorDeModeloDeEsquadria, { type GravacaoDoGrupo } from './EditorDeModeloDeEsquadria';
import { nomeDoTipoDeAbertura } from '../../utils/blueprintKernel';
import { chaveDoUsoDeEsquadria, faltamSementesDeEsquadria } from '../../utils/blueprintModelosSemente';
import type { DadosDoTipoDeEsquadria, TipoDeEsquadria } from '../../services/blueprintOpeningTypeService';
import type { Material } from '../../utils/blueprintMateriais';

type Kind = TipoDeEsquadria['kind'];

interface Props {
  /** Todos os modelos de esquadria (a aba filtra pelos `kinds`; o nome é único entre todos). */
  tipos: TipoDeEsquadria[];
  kinds: readonly Kind[];
  /** Aberturas do desenho aberto por `chaveDoUsoDeEsquadria(kind, nome)`. */
  usos: ReadonlyMap<string, number>;
  carregando: boolean;
  indisponivel?: string | null;
  /** Grava o modelo inteiro (as variações) que o editor montou; erro sobe para o editor mostrar. */
  onGravar: (g: GravacaoDoGrupo) => Promise<void>;
  onAtivar: (id: string, active: boolean) => Promise<void>;
  onExcluir: (id: string) => Promise<void>;
  onSemear: (lista: DadosDoTipoDeEsquadria[]) => Promise<void>;
  /** A biblioteca de materiais da organização — o editor escolhe dela o material de cada parte (frente 3a). */
  materiais?: readonly Material[];
  /** "Editar modelo" (14/12/2026): o modelo a abrir no editor assim que a tabela monta; `onAbriuNoEditor` avisa que abriu. */
  abrirNoEditor?: TipoDeEsquadria | null;
  onAbriuNoEditor?: () => void;
}

const COLUNAS: StandardTableColumn[] = [
  { key: 'nome', label: 'Nome', width: 220 },
  { key: 'modelo', label: 'Modelo', width: 140 },
  { key: 'tipo', label: 'Tipo', width: 160 },
  { key: 'medidas', label: 'Medidas', width: 200 },
  { key: 'item', label: 'Item de orçamento', width: 200 },
  { key: 'usos', label: 'No desenho', width: 100, align: 'right' },
  { key: 'status', label: 'Status', width: 90 },
];

const cm = (mm: number) => (mm / 10).toLocaleString('pt-BR', { maximumFractionDigits: 1 });

/** O modelo da linha: o `grupo`, ou o próprio nome quando o modelo ainda não tem variações. */
const modeloDe = (t: TipoDeEsquadria) => t.grupo ?? t.nome;

/** "80 × 210 cm" — e o peitoril quando a janela tem. */
export function medidasDaEsquadria(t: Pick<TipoDeEsquadria, 'widthMm' | 'heightMm' | 'sillMm'>): string {
  return `${cm(t.widthMm)} × ${cm(t.heightMm)} cm${t.sillMm > 0 ? ` · peitoril ${cm(t.sillMm)} cm` : ''}`;
}

export default function TabelaDeModelosDeEsquadria({ tipos, kinds, usos, carregando, indisponivel = null, onGravar, onAtivar, onExcluir, onSemear, materiais = [], abrirNoEditor = null, onAbriuNoEditor }: Props) {
  const confirmar = useConfirm();
  const semEditar = useMotivoSemEditarCatalogo();
  /** A ação do botão da linha e, sem permissão, o motivo. */
  const dica = (acao: string) => (semEditar ? `${acao}. ${semEditar}` : acao);
  /** O editor aberto: `inicial` null = modelo novo. */
  const [editor, setEditor] = useState<{ inicial: TipoDeEsquadria | null } | null>(null);
  useEffect(() => {
    if (!abrirNoEditor) return;
    setEditor({ inicial: abrirNoEditor });
    onAbriuNoEditor?.();
  }, [abrirNoEditor, onAbriuNoEditor]);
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

  async function gravar(g: GravacaoDoGrupo) {
    await onGravar(g);
    setEditor(null);
    setErro(null);
    setAviso(`Modelo "${g.linhas[0]?.dados.grupo ?? g.linhas[0]?.dados.nome ?? ''}" gravado.`);
  }

  async function excluir(t: TipoDeEsquadria) {
    const n = usosDe(t);
    const ok = await confirmar({
      title: `Excluir o modelo "${t.nome}"`,
      message: (n > 0 ? `${n} peça(s) do desenho levam este nome e CONTINUAM como estão — o modelo é molde. ` : '') + 'O modelo some do cadastro de todas as organizações.',
      confirmLabel: 'Excluir',
      variant: 'danger',
    });
    if (!ok) return;
    await rodar(() => onExcluir(t.id), `Modelo "${t.nome}" excluído.`);
  }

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
            <button type="button" disabled={ocupado || !!semEditar} onClick={() => setEditor({ inicial: null })} className="inline-flex h-9 items-center gap-1 rounded-[6px] bg-blue-600 px-3 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50" title={semEditar ?? 'Cria um modelo de esquadria'}>
              <Plus className="h-4 w-4" /> Novo modelo
            </button>
            <button
              type="button"
              disabled={ocupado || !!semEditar || sementes.length === 0}
              onClick={() => void rodar(() => onSemear(sementes), `${sementes.length} modelo(s) padrão criados.`)}
              className="inline-flex h-9 items-center gap-1 rounded-[6px] border border-slate-300 bg-white px-3 text-sm text-slate-700 hover:bg-slate-50 disabled:opacity-50"
              data-testid="semear-esquadrias"
              title={semEditar ?? (sementes.length === 0 ? 'Todos os modelos padrão já existem' : `Cria ${sementes.length} modelo(s) padrão que ainda não existem: ${sementes.map((s) => s.nome).join(', ')}`)}
            >
              <Sprout className="h-4 w-4" /> Semear padrões{sementes.length > 0 ? ` (${sementes.length})` : ''}
            </button>
          </div>
        }
        agrupamento={{
          opcoes: [
            { value: 'modelo', label: 'Modelo' },
            { value: 'tipo', label: 'Tipo' },
            { value: 'status', label: 'Status' },
          ],
          chave: (campo, t) => {
            const texto = campo === 'modelo' ? modeloDe(t) : campo === 'tipo' ? nomeDoTipoDeAbertura(t.kind) : t.active ? 'ativo' : 'inativo';
            return { key: texto, label: texto };
          },
          semRotulo: () => 'Sem modelo',
          padrao: 'modelo',
          title: 'Agrupar os modelos',
          rotuloDaContagem: (n) => (n === 1 ? '1 variação' : `${n} variações`),
        }}
        actions={{
          label: 'Ações',
          width: 130,
          render: (t) => (
            <span className="flex items-center gap-1">
              <ActionIconButton kind="edit" icon={<Pencil className="h-4 w-4" />} disabled={!!semEditar} title={dica(`Editar ${t.nome}`)} onClick={() => setEditor({ inicial: t })} />
              <ActionIconButton kind="edit" icon={<Power className="h-4 w-4" />} disabled={!!semEditar} title={dica(t.active ? `Desativar ${t.nome} (some do seletor)` : `Reativar ${t.nome}`)} onClick={() => void rodar(() => onAtivar(t.id, !t.active))} />
              <ActionIconButton kind="delete" disabled={!!semEditar} title={dica(`Excluir ${t.nome}`)} onClick={() => void excluir(t)} />
            </span>
          ),
        }}
        renderCell={(key, t) => {
          switch (key) {
            case 'nome':
              return <span className={`text-sm font-medium ${t.active ? 'text-gray-800' : 'text-gray-500 line-through'}`}>{t.nome}</span>;
            case 'modelo':
              return <span className="text-sm text-gray-800">{modeloDe(t)}</span>;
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

      {editor && (
        <EditorDeModeloDeEsquadria tipos={tipos} kinds={kinds} inicial={editor.inicial} usos={usos} materiais={materiais} onGravar={gravar} onFechar={() => setEditor(null)} />
      )}
    </div>
  );
}

/**
 * MATERIAIS DA PLANTA (19/09/2026, E7.4; só leitura desde a C5 de materiais-em-composicoes, 16/12/2026).
 *
 * O material é o INSUMO de Engenharia › Composições (base própria): criar, editar preço e dar aparência (cor, hachura,
 * λ, densidade) é lá — uma operação, um lugar. Aqui a `StandardTable` mostra os insumos que a organização vê, com o uso
 * no desenho aberto (m², m³, m, massa e custo estimado), o atalho para Composições, "Recarregar" (para trazer o que
 * mudou lá) e "Criar padrões", que cria na base própria os insumos padrão que faltam.
 */
import React, { useMemo, useState } from 'react';
import { BookOpen, ExternalLink, RefreshCw, Sprout } from 'lucide-react';
import { StandardTable, type StandardTableColumn } from '../ui/StandardTable';
import type { NovoMaterial } from '../../services/blueprintMaterialService';
import { ROTULO_DA_FUNCAO as ROTULO_FUNCAO } from './CamposDeDesenhoDoMaterial';
import { MATERIAIS_SEMENTE, resumirUso, type Material, type UsoDeMaterial } from '../../utils/blueprintMateriais';
import { viewUrl } from '../../lib/tabRouter';

interface Props {
  materiais: Material[];
  carregando: boolean;
  indisponivel: string | null;
  /** Uso de cada código no desenho aberto (paredes, pisos, forros, rodapés, guarda-corpos). */
  usosPorCodigo: Map<string, UsoDeMaterial[]>;
  onRecarregar: () => void;
  /** Cria na base própria os insumos padrão que faltam (por código). */
  onCriarPadroes: (lista: NovoMaterial[]) => Promise<void>;
}

const COLUNAS: StandardTableColumn[] = [
  { key: 'codigo', label: 'Código', width: 150 },
  { key: 'nome', label: 'Insumo', width: 260 },
  { key: 'unidade', label: 'Un.', width: 70 },
  { key: 'custo', label: 'Preço (R$)', width: 110, align: 'right' },
  { key: 'fabricante', label: 'Fabricante', width: 150 },
  { key: 'densidadeKgM3', label: 'ρ (kg/m³)', width: 100, align: 'right' },
  { key: 'condutividadeWmK', label: 'λ (W/m·K)', width: 100, align: 'right' },
  { key: 'funcao', label: 'Função', width: 120 },
  { key: 'espessuraPadraoMm', label: 'e (mm)', width: 80, align: 'right' },
  { key: 'uso', label: 'Uso no desenho', width: 260, sortable: false },
];
const fmt = (n: number, casas = 2) => n.toLocaleString('pt-BR', { minimumFractionDigits: casas, maximumFractionDigits: casas });
const botao = 'inline-flex h-9 items-center gap-1 rounded-[6px] border border-slate-300 bg-white px-3 text-sm text-slate-700 hover:bg-slate-50 disabled:opacity-50';

export default function TelaMateriais({ materiais, carregando, indisponivel, usosPorCodigo, onRecarregar, onCriarPadroes }: Props) {
  const [criando, setCriando] = useState(false);
  const [aviso, setAviso] = useState<{ ok: boolean; texto: string } | null>(null);
  const porCodigo = useMemo(() => new Map(materiais.map((m) => [m.codigo, m])), [materiais]);
  const faltamPadroes = MATERIAIS_SEMENTE.filter((s) => !porCodigo.has(s.codigo));

  const usados = [...usosPorCodigo.keys()].filter((c) => c);
  const foraDoCatalogo = usados.filter((c) => !porCodigo.has(c));

  async function criarPadroes() {
    setCriando(true);
    setAviso(null);
    try {
      await onCriarPadroes([...faltamPadroes]);
      setAviso({ ok: true, texto: `${faltamPadroes.length} insumo(s) padrão criado(s) na base própria.` });
    } catch (e) {
      setAviso({ ok: false, texto: e instanceof Error ? e.message : String(e) });
    } finally {
      setCriando(false);
    }
  }

  return (
    <div className="space-y-4" data-testid="tela-materiais">
      {indisponivel && (
        <p className="rounded-[6px] border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900" data-testid="materiais-indisponivel">
          Catálogo indisponível: {indisponivel}
        </p>
      )}
      <div className="rounded-[10px] border border-slate-200 bg-white p-4 text-sm text-slate-700" data-testid="resumo-dos-materiais">
        <strong>{materiais.length} insumo(s)</strong> no catálogo · {usados.length} código(s) em uso no desenho
        {foraDoCatalogo.length > 0 && (
          <span className="text-amber-800"> · {foraDoCatalogo.length} código(s) do desenho fora do catálogo: {foraDoCatalogo.slice(0, 6).join(', ')}{foraDoCatalogo.length > 6 ? '…' : ''}</span>
        )}
        {aviso && <p className={`mt-1 text-xs ${aviso.ok ? 'text-emerald-700' : 'text-red-700'}`} data-testid="aviso-dos-materiais">{aviso.texto}</p>}
      </div>

      <StandardTable<Material>
        columns={COLUNAS}
        storageKey="blueprint:materiais"
        rows={materiais}
        rowKey={(m) => m.id}
        loading={carregando}
        toolbarRight={
          <div className="flex items-center gap-2">
            <a href={viewUrl('explorer')} target="_blank" rel="noopener noreferrer" className={botao} data-testid="abrir-composicoes" title="Criar e editar insumos (preço, cor, hachura, densidade, λ) em Engenharia › Composições, numa aba nova">
              <ExternalLink className="h-4 w-4" /> Abrir Composições
            </a>
            <button type="button" onClick={onRecarregar} disabled={carregando} className={botao} data-testid="recarregar-materiais" title={carregando ? 'Carregando o catálogo…' : 'Traz o que mudou em Composições'}>
              <RefreshCw className="h-4 w-4" /> Recarregar
            </button>
            <button
              type="button"
              disabled={faltamPadroes.length === 0 || criando}
              onClick={criarPadroes}
              className={botao}
              data-testid="semear-materiais"
              title={
                faltamPadroes.length === 0
                  ? `Os ${MATERIAIS_SEMENTE.length} insumos padrão já estão no catálogo`
                  : criando
                    ? 'Criando…'
                    : `Cria na base própria os ${faltamPadroes.length} insumos padrão que faltam (bloco, argamassas, concreto, placas, isolantes, telhas…), sem preço`
              }
            >
              <Sprout className="h-4 w-4" /> Criar padrões ({faltamPadroes.length})
            </button>
          </div>
        }
        renderCell={(key, m) => {
          switch (key) {
            case 'codigo':
              return <span className="font-mono text-xs text-slate-700">{m.codigo}</span>;
            case 'nome':
              return (
                <span className="flex items-center gap-2 text-sm font-medium text-gray-800">
                  {m.cor && <span className="inline-block h-3 w-3 rounded-sm border border-slate-300" style={{ backgroundColor: m.cor }} />}
                  {m.nome}
                </span>
              );
            case 'unidade':
              return <span className="text-sm text-gray-700">{m.unidade}</span>;
            case 'custo':
              return <span className="block text-right text-sm tabular-nums text-gray-900">{m.custo ? fmt(m.custo) : <span className="text-amber-700">sem preço</span>}</span>;
            case 'fabricante':
              return <span className="text-sm text-gray-600">{m.fabricante ?? '—'}</span>;
            case 'densidadeKgM3':
              return <span className="block text-right text-sm tabular-nums text-gray-700">{m.densidadeKgM3 != null ? fmt(m.densidadeKgM3, 0) : '—'}</span>;
            case 'condutividadeWmK':
              return <span className="block text-right text-sm tabular-nums text-gray-700">{m.condutividadeWmK != null ? fmt(m.condutividadeWmK, 3) : '—'}</span>;
            case 'funcao':
              return <span className="text-xs text-gray-600">{m.funcao ? ROTULO_FUNCAO[m.funcao] : '—'}</span>;
            case 'espessuraPadraoMm':
              return <span className="block text-right text-sm tabular-nums text-gray-700">{m.espessuraPadraoMm ?? '—'}</span>;
            case 'uso': {
              const usos = usosPorCodigo.get(m.codigo) ?? [];
              if (usos.length === 0) return <span className="text-xs text-gray-300">—</span>;
              const r = resumirUso(usos, m);
              const partes: string[] = [];
              if (r.areaM2 > 0) partes.push(`${fmt(r.areaM2)} m²`);
              if (r.volumeM3 > 0) partes.push(`${fmt(r.volumeM3, 3)} m³`);
              if (r.comprimentoM > 0) partes.push(`${fmt(r.comprimentoM)} m`);
              if (r.massaKg != null) partes.push(`≈ ${fmt(r.massaKg, 0)} kg`);
              if (r.custo != null && r.custo > 0) partes.push(`R$ ${fmt(r.custo)}`);
              return <span className="text-xs text-gray-700" title={[...new Set(usos.map((u) => u.origem))].join(', ')}>{partes.join(' · ')}</span>;
            }
            default:
              return null;
          }
        }}
        sortValue={(key, m) => (key === 'uso' ? null : (m as unknown as Record<string, string | number | boolean | null>)[key])}
        searchText={(m) => `${m.codigo} ${m.nome} ${m.fabricante ?? ''} ${m.funcao ?? ''}`}
        searchPlaceholder="Buscar insumo..."
        empty={{ icon: <BookOpen className="h-8 w-8 text-slate-300" />, title: 'Nenhum insumo no catálogo', subtitle: 'Crie os padrões ou cadastre insumos em Engenharia › Composições.' }}
      />
    </div>
  );
}

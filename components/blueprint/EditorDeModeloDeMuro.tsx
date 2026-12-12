/**
 * EDITOR DE MODELOS DE MURO (12/12/2026, `docs/planos/2026-12-12-guarda-corpo-muro-vaga-no-editor-comum.md`).
 *
 * A casca comum (`EditorDeModeloComVariacoes`, frente 3c) com o formulário do muro: o TIPO (alvenaria, grade, mureta com
 * grade) e, só na mureta com grade, a ALTURA DA MURETA — comuns a todas as variações; cada variação tem altura e
 * espessura. A mureta tem de ficar abaixo da altura de TODA variação (o kernel recusa o contrário; o Gravar diz qual).
 * Os portões são da peça desenhada, não do modelo.
 */
import React from 'react';
import EditorDeModeloComVariacoes from './EditorDeModeloComVariacoes';
import PreviaDoMuro from './PreviaDoMuro';
import { numero, useVariacoesDoCatalogo } from './useVariacoesDoCatalogo';
import { ALTURA_PADRAO_DA_MURETA_MM, ALTURA_PADRAO_DO_MURO_MM, ESPESSURA_PADRAO_DO_MURO_MM, ROTULO_DO_TIPO_DE_MURO, TIPOS_DE_MURO, type TipoDeMuro } from '../../utils/blueprintKernel';
import type { TipoDoCatalogo } from '../../utils/blueprintCatalogoDeTipos';
import type { PropriedadesDeMuro } from '../../utils/blueprintTipos';
import type { GravacaoDoCatalogo } from '../../utils/blueprintGravarModeloDoCatalogo';
import type { ComumDoMuro } from '../../utils/blueprintVariacoesDoCatalogo';

interface Props {
  tipos: readonly TipoDoCatalogo[];
  inicial: TipoDoCatalogo | null;
  usos: (nome: string) => number;
  onGravar: (g: GravacaoDoCatalogo) => Promise<void>;
  onFechar: () => void;
}

function comumDe(t: TipoDoCatalogo | null): ComumDoMuro {
  if (!t || t.propriedades.familia !== 'MURO') return { tipo: 'ALVENARIA' };
  const p = t.propriedades;
  return { tipo: p.tipo, ...(p.alturaDaMuretaMm !== undefined ? { alturaDaMuretaMm: p.alturaDaMuretaMm } : {}) };
}
function valoresDe(t: TipoDoCatalogo): Record<string, string> {
  const p = t.propriedades as PropriedadesDeMuro;
  return { altura: String(p.alturaMm), espessura: String(p.espessuraMm) };
}

const COLUNAS = [
  { chave: 'altura', rotulo: 'Altura', unidade: 'mm' },
  { chave: 'espessura', rotulo: 'Espessura', unidade: 'mm' },
];

const campo = 'h-9 w-full rounded-[6px] border border-gray-300 bg-white px-2 text-sm text-slate-800 enabled:hover:border-gray-400';
const rotulo = 'mb-1 block text-sm text-slate-700';

export default function EditorDeModeloDeMuro({ tipos, inicial, usos, onGravar, onFechar }: Props) {
  const v = useVariacoesDoCatalogo<ComumDoMuro>({
    familia: 'MURO',
    tipos,
    inicial,
    comumDe,
    valoresDe,
    valoresNovos: { altura: String(ALTURA_PADRAO_DO_MURO_MM), espessura: String(ESPESSURA_PADRAO_DO_MURO_MM) },
    passoMm: 100,
  });
  const { comum, setComum } = v;
  const editando = inicial != null;

  function mudarTipo(tipo: TipoDeMuro) {
    // A mureta digitada fica guardada ao sair do misto (voltar a traz de volta); só não é gravada nos outros tipos.
    setComum({ ...comum, tipo, ...(tipo === 'MURETA_COM_GRADE' && comum.alturaDaMuretaMm === undefined ? { alturaDaMuretaMm: ALTURA_PADRAO_DA_MURETA_MM } : {}) });
  }

  const atual = v.variacoes[Math.min(v.selecionada, v.variacoes.length - 1)];
  const nomeDaPrevia = atual?.nome.trim() || v.grupo.trim() || ROTULO_DO_TIPO_DE_MURO[comum.tipo];
  const previa = React.useMemo(
    () => ({ nome: nomeDaPrevia, tipo: comum.tipo, alturaMm: atual?.alturaMm ?? NaN, espessuraMm: atual?.espessuraMm ?? NaN, alturaDaMuretaMm: comum.alturaDaMuretaMm }),
    [nomeDaPrevia, comum.tipo, comum.alturaDaMuretaMm, atual?.alturaMm, atual?.espessuraMm],
  );

  const formulario = (
    <div className="grid grid-cols-2 gap-3">
      <label className="block">
        <span className={rotulo}>Tipo</span>
        <select value={comum.tipo} onChange={(e) => mudarTipo(e.target.value as TipoDeMuro)} aria-label="Tipo de muro" className={campo}>
          {TIPOS_DE_MURO.map((t) => (
            <option key={t} value={t}>{ROTULO_DO_TIPO_DE_MURO[t]}</option>
          ))}
        </select>
      </label>
      {comum.tipo === 'MURETA_COM_GRADE' ? (
        <label className="block">
          <span className={rotulo}>Altura da mureta (mm)</span>
          <input
            value={comum.alturaDaMuretaMm !== undefined && Number.isFinite(comum.alturaDaMuretaMm) ? String(comum.alturaDaMuretaMm) : ''}
            onChange={(e) => setComum({ ...comum, alturaDaMuretaMm: Math.round(numero(e.target.value)) })}
            inputMode="decimal"
            aria-label="Altura da mureta (mm)"
            className={campo}
          />
        </label>
      ) : (
        <div />
      )}
      <p className="col-span-2 text-[11px] text-slate-600">Os portões não fazem parte do modelo: são lançados no muro desenhado.</p>
    </div>
  );

  return (
    <EditorDeModeloComVariacoes
      titulo={editando ? `Editar o modelo "${v.inicio.grupo}"` : 'Novo modelo de muro'}
      descricao="O tipo e a mureta valem para todas as variações; altura e espessura são de cada uma. Ao gravar, se o desenho usa o modelo, você escolhe se atualiza os muros."
      chave="de-muro"
      nomeDoGrupo={v.grupo}
      onNomeDoGrupo={v.mudarGrupo}
      comum={formulario}
      colunas={COLUNAS}
      linhas={v.linhas.map((l) => ({ id: l.id, nome: l.nome, valores: l.valores, usos: l.id ? usos(v.nomeGravado(l)) : 0 }))}
      onMudarLinha={v.mudarLinha}
      onNovaVariacao={v.adicionar}
      onExcluirVariacao={v.remover}
      selecionada={v.selecionada}
      onSelecionar={v.setSelecionada}
      nomeDaPrevia={nomeDaPrevia}
      previa={<PreviaDoMuro muro={previa} />}
      motivo={v.motivo}
      onGravar={() => onGravar(v.gravacao())}
      onFechar={onFechar}
    />
  );
}

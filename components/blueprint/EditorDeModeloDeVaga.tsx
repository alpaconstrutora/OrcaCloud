/**
 * EDITOR DE MODELOS DE VAGA (12/12/2026, `docs/planos/2026-12-12-guarda-corpo-muro-vaga-no-editor-comum.md`).
 *
 * A casca comum (`EditorDeModeloComVariacoes`, frente 3c) com o formulário da vaga: o TIPO (comum, PCD, idoso, moto) é
 * comum a todas as variações; cada uma tem largura e comprimento ("PCD · 370 × 500"). Num modelo NOVO, escolher o tipo
 * traz as medidas de referência dele (`DIMENSAO_DA_VAGA`); num modelo que já existe, trocar o tipo não mexe nas medidas
 * gravadas. O número da vaga é da peça desenhada, não do modelo.
 */
import React from 'react';
import EditorDeModeloComVariacoes from './EditorDeModeloComVariacoes';
import PreviaDaVaga from './PreviaDaVaga';
import { useVariacoesDoCatalogo } from './useVariacoesDoCatalogo';
import { DIMENSAO_DA_VAGA, ROTULO_DO_TIPO_DE_VAGA, TIPOS_DE_VAGA, type TipoDeVaga } from '../../utils/blueprintKernel';
import type { TipoDoCatalogo } from '../../utils/blueprintCatalogoDeTipos';
import type { PropriedadesDeVaga } from '../../utils/blueprintTipos';
import type { GravacaoDoCatalogo } from '../../utils/blueprintGravarModeloDoCatalogo';
import type { ComumDaVaga } from '../../utils/blueprintVariacoesDoCatalogo';

interface Props {
  tipos: readonly TipoDoCatalogo[];
  inicial: TipoDoCatalogo | null;
  usos: (nome: string) => number;
  onGravar: (g: GravacaoDoCatalogo) => Promise<void>;
  onFechar: () => void;
}

const comumDe = (t: TipoDoCatalogo | null): ComumDaVaga => (t && t.propriedades.familia === 'VAGA' ? { tipo: t.propriedades.tipo } : { tipo: 'COMUM' });
function valoresDe(t: TipoDoCatalogo): Record<string, string> {
  const p = t.propriedades as PropriedadesDeVaga;
  return { largura: String(p.larguraMm), comprimento: String(p.comprimentoMm) };
}
const medidasDoTipo = (tipo: TipoDeVaga) => ({ largura: String(DIMENSAO_DA_VAGA[tipo].larguraMm), comprimento: String(DIMENSAO_DA_VAGA[tipo].comprimentoMm) });

const COLUNAS = [
  { chave: 'largura', rotulo: 'Largura', unidade: 'mm' },
  { chave: 'comprimento', rotulo: 'Comprimento', unidade: 'mm' },
];

const campo = 'h-9 w-full rounded-[6px] border border-gray-300 bg-white px-2 text-sm text-slate-800 enabled:hover:border-gray-400';
const rotulo = 'mb-1 block text-sm text-slate-700';

export default function EditorDeModeloDeVaga({ tipos, inicial, usos, onGravar, onFechar }: Props) {
  const v = useVariacoesDoCatalogo<ComumDaVaga>({ familia: 'VAGA', tipos, inicial, comumDe, valoresDe, valoresNovos: medidasDoTipo('COMUM'), passoMm: 100 });
  const { comum, setComum } = v;
  const editando = inicial != null;

  function mudarTipo(tipo: TipoDeVaga) {
    setComum({ ...comum, tipo });
    if (!editando) v.medidasEmTodas(medidasDoTipo(tipo));
  }

  const atual = v.variacoes[Math.min(v.selecionada, v.variacoes.length - 1)];
  const nomeDaPrevia = atual?.nome.trim() || v.grupo.trim() || `Vaga ${ROTULO_DO_TIPO_DE_VAGA[comum.tipo].toLowerCase()}`;
  const previa = React.useMemo(
    () => ({ nome: nomeDaPrevia, tipo: comum.tipo, larguraMm: atual?.larguraMm ?? NaN, comprimentoMm: atual?.comprimentoMm ?? NaN }),
    [nomeDaPrevia, comum.tipo, atual?.larguraMm, atual?.comprimentoMm],
  );

  const formulario = (
    <div className="grid grid-cols-2 gap-3">
      <label className="block">
        <span className={rotulo}>Tipo</span>
        <select value={comum.tipo} onChange={(e) => mudarTipo(e.target.value as TipoDeVaga)} aria-label="Tipo de vaga" className={campo}>
          {TIPOS_DE_VAGA.map((t) => (
            <option key={t} value={t}>{ROTULO_DO_TIPO_DE_VAGA[t]}</option>
          ))}
        </select>
      </label>
      <p className="self-end pb-2 text-[11px] text-slate-600">{editando ? 'Trocar o tipo não muda as medidas das variações.' : 'O tipo traz as medidas de referência dele; ajuste em cada variação.'}</p>
    </div>
  );

  return (
    <EditorDeModeloComVariacoes
      titulo={editando ? `Editar o modelo "${v.inicio.grupo}"` : 'Novo modelo de vaga'}
      descricao="O tipo vale para todas as variações; largura e comprimento são de cada uma. Ao gravar, se o desenho usa o modelo, você escolhe se atualiza as vagas."
      chave="de-vaga"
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
      previa={<PreviaDaVaga vaga={previa} />}
      motivo={v.motivo}
      onGravar={() => onGravar(v.gravacao())}
      onFechar={onFechar}
    />
  );
}

/**
 * EDITOR DE MODELOS DE ESCADA — frente 3c (11/12/2026, `docs/planos/2026-12-11-componentes-com-modelo.md`).
 *
 * A casca comum (`EditorDeModeloComVariacoes`) com o formulário da escada: o TIPO (escada ou rampa) — travado ao editar,
 * como o tipo de base do componente, porque o seletor da peça só oferece modelos do mesmo tipo — e o espelho alvo
 * (15–20 cm; a rampa não tem degrau e não o pede). Cada variação tem a sua largura. A prévia é um lance reto com os
 * degraus que o espelho dá.
 */
import React from 'react';
import EditorDeModeloComVariacoes from './EditorDeModeloComVariacoes';
import PreviaDaEscada from './PreviaDaEscada';
import MateriaisDasPartes from './MateriaisDasPartes';
import { numero, useVariacoesDoCatalogo } from './useVariacoesDoCatalogo';
import { PARTES_DA_ESCADA, type TipoCirculacao } from '../../utils/blueprintKernel';
import type { TipoDoCatalogo } from '../../utils/blueprintCatalogoDeTipos';
import type { PropriedadesDeEscada } from '../../utils/blueprintTipos';
import type { GravacaoDoCatalogo } from '../../utils/blueprintGravarModeloDoCatalogo';
import type { ComumDaEscada } from '../../utils/blueprintVariacoesDoCatalogo';
import type { Material } from '../../utils/blueprintMateriais';
import { rotuloDaParteDaEscada } from '../../utils/blueprintPartesDoComponente';
import { indicePorCodigo } from '../../utils/blueprintMateriais';

interface Props {
  tipos: readonly TipoDoCatalogo[];
  inicial: TipoDoCatalogo | null;
  usos: (nome: string) => number;
  onGravar: (g: GravacaoDoCatalogo) => Promise<void>;
  onFechar: () => void;
  /** Entrega 2: a biblioteca de materiais da organização (degrau e espelho). */
  materiais?: readonly Material[];
}

const SEM_MATERIAIS: readonly Material[] = [];

const ROTULO_DO_TIPO: Record<TipoCirculacao, string> = { ESCADA: 'Escada', RAMPA: 'Rampa' };
const MOTIVO_DO_TIPO_TRAVADO = 'O tipo não muda: as escadas do desenho já são deste tipo. Para o outro, crie outro modelo.';

function comumDe(t: TipoDoCatalogo | null): ComumDaEscada {
  if (!t || t.propriedades.familia !== 'ESCADA') return { tipo: 'ESCADA', alvoEspelhoMm: 175, materiais: {} };
  return { tipo: t.propriedades.tipo, alvoEspelhoMm: t.propriedades.alvoEspelhoMm, materiais: { ...(t.propriedades.materiais ?? {}) } };
}
const valoresDe = (t: TipoDoCatalogo) => ({ largura: String((t.propriedades as PropriedadesDeEscada).larguraMm) });
const COLUNAS = [{ chave: 'largura', rotulo: 'Largura', unidade: 'mm' }];

const campo = 'h-9 w-full rounded-[6px] border border-gray-300 bg-white px-2 text-sm text-slate-800 enabled:hover:border-gray-400 disabled:cursor-not-allowed disabled:bg-slate-50';
const rotulo = 'mb-1 block text-sm text-slate-700';

export default function EditorDeModeloDeEscada({ tipos, inicial, usos, onGravar, onFechar, materiais = SEM_MATERIAIS }: Props) {
  const v = useVariacoesDoCatalogo<ComumDaEscada>({ familia: 'ESCADA', tipos, inicial, comumDe, valoresDe, valoresNovos: { largura: '1200' }, passoMm: 100 });
  const { comum, setComum } = v;
  const editando = inicial != null;

  const atual = v.variacoes[Math.min(v.selecionada, v.variacoes.length - 1)];
  const nomeDaPrevia = atual?.nome.trim() || v.grupo.trim() || ROTULO_DO_TIPO[comum.tipo];
  const previa = React.useMemo(
    () => ({ nome: nomeDaPrevia, tipo: comum.tipo, larguraMm: atual?.larguraMm ?? NaN, alvoEspelhoMm: comum.alvoEspelhoMm, materiais: comum.materiais }),
    [nomeDaPrevia, comum.tipo, comum.alvoEspelhoMm, atual?.larguraMm, comum.materiais],
  );
  const porCodigo = React.useMemo(() => indicePorCodigo(materiais), [materiais]);

  const formulario = (
    <div className="grid grid-cols-2 gap-3">
      <div>
        <label className="block">
          <span className={rotulo}>Tipo</span>
          <span title={editando ? MOTIVO_DO_TIPO_TRAVADO : undefined} className="block">
            <select value={comum.tipo} disabled={editando} onChange={(e) => setComum({ ...comum, tipo: e.target.value as TipoCirculacao })} aria-label="Tipo de escada" className={campo}>
              {(['ESCADA', 'RAMPA'] as const).map((t) => (
                <option key={t} value={t}>{ROTULO_DO_TIPO[t]}</option>
              ))}
            </select>
          </span>
        </label>
        {editando && <p className="mt-1 text-[11px] text-slate-600">{MOTIVO_DO_TIPO_TRAVADO}</p>}
      </div>
      {comum.tipo === 'ESCADA' && (
        <label className="block">
          <span className={rotulo}>Espelho alvo (mm)</span>
          <input
            value={Number.isFinite(comum.alvoEspelhoMm) ? String(comum.alvoEspelhoMm) : ''}
            onChange={(e) => setComum({ ...comum, alvoEspelhoMm: Math.round(numero(e.target.value)) })}
            inputMode="decimal"
            aria-label="Espelho alvo (mm)"
            className={campo}
          />
        </label>
      )}
      <MateriaisDasPartes
        // A rampa não tem espelho: o seletor some, mas o código guardado fica (voltar para escada o traz de volta).
        partes={PARTES_DA_ESCADA.filter((p) => comum.tipo === 'ESCADA' || p !== 'ESPELHO').map((p) => ({ parte: p, rotulo: rotuloDaParteDaEscada(comum.tipo, p) }))}
        atuais={comum.materiais}
        materiais={materiais}
        onMudar={(m) => setComum({ ...comum, materiais: m })}
        nota="Cada parte com material entra no orçamento como linha própria, além das medidas da escada."
      />
    </div>
  );

  return (
    <EditorDeModeloComVariacoes
      titulo={editando ? `Editar o modelo "${v.inicio.grupo}"` : 'Novo modelo de escada'}
      descricao="O tipo e o espelho valem para todas as variações; a largura é de cada uma. Ao gravar, se o desenho usa o modelo, você escolhe se atualiza as escadas."
      chave="de-escada"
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
      previa={<PreviaDaEscada escada={previa} porCodigo={porCodigo} />}
      motivo={v.motivo}
      onGravar={() => onGravar(v.gravacao())}
      onFechar={onFechar}
    />
  );
}

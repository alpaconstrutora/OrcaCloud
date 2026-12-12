/**
 * EDITOR DE MODELOS DE MÓVEL E LOUÇA — frente 3c (11/12/2026, `docs/planos/2026-12-11-componentes-com-modelo.md`).
 *
 * A casca comum (`EditorDeModeloComVariacoes`) com o formulário do componente: o TIPO DE BASE (o símbolo, o ponto que
 * pede, a família do catálogo do kernel) só se escolhe ao CRIAR — ao editar fica travado, porque as peças do desenho já
 * são daquele tipo e o seletor da peça só oferece modelos do mesmo tipo (decisão de 11/12/2026); o grupo do componente,
 * a altura do piso, o item de orçamento e, no Outro (genérico), o ponto hidráulico e o elétrico que a peça pede. Cada
 * variação tem largura, profundidade e altura. O editor só monta a gravação; quem chama grava e pergunta pelas peças.
 */
import React from 'react';
import EditorDeModeloComVariacoes from './EditorDeModeloComVariacoes';
import PreviaDoComponente from './PreviaDoComponente';
import MateriaisDasPartes from './MateriaisDasPartes';
import { numero, useVariacoesDoCatalogo } from './useVariacoesDoCatalogo';
import {
  CATALOGO_DE_COMPONENTES,
  FAMILIAS_DE_COMPONENTE,
  PARTES_DO_COMPONENTE,
  ROTULO_DA_FAMILIA_DE_COMPONENTE,
  TIPOS_DE_COMPONENTE,
  TIPOS_DE_PONTO_ELETRICO,
  TIPOS_DE_PONTO_HIDRAULICO,
  ehConjunto,
  temEscolhaDeAguaQuente,
  type FamiliaDeComponente,
  type TipoDeComponente,
  type TipoDePontoEletrico,
  type TipoDePontoHidraulico,
} from '../../utils/blueprintKernel';
import { ROTULO_DO_PONTO_HIDRAULICO } from '../../utils/blueprintHidraulica';
import { ROTULO_DO_PONTO_ELETRICO } from '../../utils/blueprintRede';
import type { TipoDoCatalogo } from '../../utils/blueprintCatalogoDeTipos';
import type { PropriedadesDeComponente } from '../../utils/blueprintTipos';
import type { GravacaoDoCatalogo } from '../../utils/blueprintGravarModeloDoCatalogo';
import type { ComumDoComponente } from '../../utils/blueprintVariacoesDoCatalogo';
import type { Material } from '../../utils/blueprintMateriais';
import { materiaisDasPartes, rotuloDaParte } from '../../utils/blueprintPartesDoComponente';
import { indicePorCodigo } from '../../utils/blueprintMateriais';

interface Props {
  /** Todos os modelos da organização (o nome é único dentro da família). */
  tipos: readonly TipoDoCatalogo[];
  /** O modelo clicado para editar; null = novo. */
  inicial: TipoDoCatalogo | null;
  /** Peças do desenho aberto que levam este nome de modelo. */
  usos: (nome: string) => number;
  onGravar: (g: GravacaoDoCatalogo) => Promise<void>;
  onFechar: () => void;
  /** Entrega 2: a biblioteca de materiais da organização (o material de cada parte). */
  materiais?: readonly Material[];
}

/** Constante: um `[]` novo a cada render refaria a prévia a cada tecla (como `SEM_MATERIAIS` da esquadria). */
const SEM_MATERIAIS: readonly Material[] = [];

/** Os tipos de base que um modelo pode ter: o catálogo menos os conjuntos (o conjunto é feito de peças). */
const TIPOS_DE_BASE = TIPOS_DE_COMPONENTE.filter((t) => !ehConjunto(t));
const TIPOS_POR_FAMILIA = FAMILIAS_DE_COMPONENTE.map((f) => ({ familia: f, tipos: TIPOS_DE_BASE.filter((t) => CATALOGO_DE_COMPONENTES[t].familia === f) })).filter((g) => g.tipos.length > 0);
const MOTIVO_DO_TIPO_TRAVADO = 'O tipo de base não muda: as peças do desenho já são deste tipo. Para outro tipo, crie outro modelo.';

const medidasDoCatalogo = (t: TipoDeComponente) => {
  const f = CATALOGO_DE_COMPONENTES[t];
  return { largura: String(f.larguraMm), profundidade: String(f.profundidadeMm), altura: String(f.alturaMm) };
};

function comumDe(t: TipoDoCatalogo | null): ComumDoComponente {
  if (!t || t.propriedades.familia !== 'COMPONENTE') {
    const tipoId = TIPOS_DE_BASE[0];
    const f = CATALOGO_DE_COMPONENTES[tipoId];
    return { tipoId, familiaDoComponente: f.familia, itemCode: '', descricao: '', cotaMm: f.cotaMm ?? 0, materiais: {} };
  }
  const p = t.propriedades;
  return {
    tipoId: p.tipoId,
    familiaDoComponente: p.familiaDoComponente,
    itemCode: p.itemCode ?? '',
    descricao: p.descricao ?? '',
    cotaMm: p.cotaMm ?? 0,
    ...(p.ligaAoPonto ? { ligaAoPonto: p.ligaAoPonto } : {}),
    ...(p.ligaAoPontoEletrico ? { ligaAoPontoEletrico: p.ligaAoPontoEletrico } : {}),
    ...(typeof p.aguaQuente === 'boolean' ? { aguaQuente: p.aguaQuente } : {}),
    materiais: { ...(p.materiais ?? {}) },
  };
}

function valoresDe(t: TipoDoCatalogo): Record<string, string> {
  const p = t.propriedades as PropriedadesDeComponente;
  return { largura: String(p.larguraMm), profundidade: String(p.profundidadeMm), altura: String(p.alturaMm) };
}

const COLUNAS = [
  { chave: 'largura', rotulo: 'Largura', unidade: 'mm' },
  { chave: 'profundidade', rotulo: 'Profundidade', unidade: 'mm' },
  { chave: 'altura', rotulo: 'Altura', unidade: 'mm' },
];

const campo = 'h-9 w-full rounded-[6px] border border-gray-300 bg-white px-2 text-sm text-slate-800 enabled:hover:border-gray-400 disabled:cursor-not-allowed disabled:bg-slate-50';
const rotulo = 'mb-1 block text-sm text-slate-700';

export default function EditorDeModeloDeComponente({ tipos, inicial, usos, onGravar, onFechar, materiais = SEM_MATERIAIS }: Props) {
  const v = useVariacoesDoCatalogo<ComumDoComponente>({
    familia: 'COMPONENTE',
    tipos,
    inicial,
    comumDe,
    valoresDe,
    valoresNovos: medidasDoCatalogo(TIPOS_DE_BASE[0]),
    passoMm: 50,
  });
  const { comum, setComum } = v;
  const editando = inicial != null;

  function mudarTipo(tipoId: TipoDeComponente) {
    const f = CATALOGO_DE_COMPONENTES[tipoId];
    // A escolha da água quente é da banheira/bidê daquele modelo: trocar o tipo a tira (volta ao padrão).
    const { ligaAoPonto: _h, ligaAoPontoEletrico: _e, aguaQuente: _q, ...resto } = comum;
    // A parte que o tipo novo não tem sai (o vaso tem assento, o lavatório não).
    const materiaisDoTipo = materiaisDasPartes(comum.materiais, PARTES_DO_COMPONENTE[tipoId]) ?? {};
    setComum({ ...resto, tipoId, familiaDoComponente: f.familia, cotaMm: f.cotaMm ?? 0, materiais: materiaisDoTipo });
    v.medidasEmTodas(medidasDoCatalogo(tipoId));
  }

  const atual = v.variacoes[Math.min(v.selecionada, v.variacoes.length - 1)];
  const nomeDaPrevia = atual?.nome.trim() || v.grupo.trim() || CATALOGO_DE_COMPONENTES[comum.tipoId].rotulo;
  const previa = React.useMemo(
    () => ({ nome: nomeDaPrevia, tipoId: comum.tipoId, larguraMm: atual?.larguraMm ?? NaN, profundidadeMm: atual?.profundidadeMm ?? NaN, alturaMm: atual?.alturaMm ?? NaN, cotaMm: comum.cotaMm, materiais: comum.materiais }),
    [nomeDaPrevia, comum.tipoId, comum.cotaMm, atual?.larguraMm, atual?.profundidadeMm, atual?.alturaMm, comum.materiais],
  );
  const porCodigo = React.useMemo(() => indicePorCodigo(materiais), [materiais]);

  const formulario = (
    <div className="grid grid-cols-2 gap-3">
      <div>
        <label className="block">
          <span className={rotulo}>Tipo de base</span>
          <span title={editando ? MOTIVO_DO_TIPO_TRAVADO : undefined} className="block">
            <select value={comum.tipoId} disabled={editando} onChange={(e) => mudarTipo(e.target.value as TipoDeComponente)} aria-label="Tipo de base" className={campo}>
              {TIPOS_POR_FAMILIA.map((g) => (
                <optgroup key={g.familia} label={ROTULO_DA_FAMILIA_DE_COMPONENTE[g.familia]}>
                  {g.tipos.map((t) => (
                    <option key={t} value={t}>{CATALOGO_DE_COMPONENTES[t].rotulo}</option>
                  ))}
                </optgroup>
              ))}
            </select>
          </span>
        </label>
        {editando && <p className="mt-1 text-[11px] text-slate-600">{MOTIVO_DO_TIPO_TRAVADO}</p>}
      </div>
      <label className="block">
        <span className={rotulo}>Grupo do componente</span>
        <select value={comum.familiaDoComponente} onChange={(e) => setComum({ ...comum, familiaDoComponente: e.target.value as FamiliaDeComponente })} aria-label="Grupo do componente" className={campo}>
          {FAMILIAS_DE_COMPONENTE.map((f) => (
            <option key={f} value={f}>{ROTULO_DA_FAMILIA_DE_COMPONENTE[f]}</option>
          ))}
        </select>
      </label>
      <label className="block">
        <span className={rotulo}>Altura do piso (mm)</span>
        <input
          value={comum.cotaMm ? String(comum.cotaMm) : ''}
          onChange={(e) => {
            const n = numero(e.target.value);
            setComum({ ...comum, cotaMm: Number.isFinite(n) ? Math.round(n) : 0 });
          }}
          inputMode="decimal"
          placeholder="No piso"
          aria-label="Altura do piso (mm)"
          className={campo}
        />
      </label>
      <div />
      <label className="block">
        <span className={rotulo}>Item de orçamento (código)</span>
        <input value={comum.itemCode ?? ''} onChange={(e) => setComum({ ...comum, itemCode: e.target.value })} aria-label="Código do item" className={campo} />
      </label>
      <label className="block">
        <span className={rotulo}>Descrição</span>
        <input value={comum.descricao ?? ''} onChange={(e) => setComum({ ...comum, descricao: e.target.value })} aria-label="Descrição" className={campo} />
      </label>
      {temEscolhaDeAguaQuente(comum.tipoId) && (
        <>
          <label className="block">
            <span className={rotulo}>Pede água quente</span>
            <select
              value={comum.aguaQuente === false ? 'NAO' : 'SIM'}
              onChange={(e) => setComum({ ...comum, aguaQuente: e.target.value === 'SIM' })}
              aria-label="Pede água quente"
              className={campo}
            >
              <option value="SIM">Sim</option>
              <option value="NAO">Não</option>
            </select>
          </label>
          <p className="self-end pb-2 text-[11px] text-slate-600">A peça com este modelo pede (ou não) o ponto de água quente, além da fria e do esgoto.</p>
        </>
      )}
      {comum.tipoId === 'OUTRO' && (
        <>
          <label className="block">
            <span className={rotulo}>Ponto hidráulico</span>
            <select
              value={comum.ligaAoPonto ?? ''}
              onChange={(e) => setComum({ ...comum, ligaAoPonto: (e.target.value || undefined) as TipoDePontoHidraulico | undefined })}
              aria-label="Ponto hidráulico"
              className={campo}
            >
              <option value="">Nenhum</option>
              {TIPOS_DE_PONTO_HIDRAULICO.map((t) => (
                <option key={t} value={t}>{ROTULO_DO_PONTO_HIDRAULICO[t]}</option>
              ))}
            </select>
          </label>
          <label className="block">
            <span className={rotulo}>Ponto elétrico</span>
            <select
              value={comum.ligaAoPontoEletrico ?? ''}
              onChange={(e) => setComum({ ...comum, ligaAoPontoEletrico: (e.target.value || undefined) as TipoDePontoEletrico | undefined })}
              aria-label="Ponto elétrico"
              className={campo}
            >
              <option value="">Nenhum</option>
              {TIPOS_DE_PONTO_ELETRICO.map((t) => (
                <option key={t} value={t}>{ROTULO_DO_PONTO_ELETRICO[t]}</option>
              ))}
            </select>
          </label>
          <p className="col-span-2 text-[11px] text-slate-500">Ao aplicar o modelo, a peça passa a pedir este ponto; lance-o pelo "Lançar ponto" do painel da peça, como na louça do catálogo.</p>
        </>
      )}
      <MateriaisDasPartes
        partes={PARTES_DO_COMPONENTE[comum.tipoId].map((p) => ({ parte: p, rotulo: rotuloDaParte(comum.tipoId, p) }))}
        atuais={comum.materiais}
        materiais={materiais}
        onMudar={(m) => setComum({ ...comum, materiais: m })}
        nota="A cor e a hachura do material pintam a peça na planta e no 3D."
      />
    </div>
  );

  return (
    <EditorDeModeloComVariacoes
      titulo={editando ? `Editar o modelo "${v.inicio.grupo}"` : 'Novo modelo de móvel ou louça'}
      descricao="O comum vale para todas as variações; as medidas são de cada uma. Ao gravar, se o desenho usa o modelo, você escolhe se atualiza as peças."
      chave="de-componente"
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
      previa={<PreviaDoComponente componente={previa} porCodigo={porCodigo} />}
      motivo={v.motivo}
      onGravar={() => onGravar(v.gravacao())}
      onFechar={onFechar}
    />
  );
}

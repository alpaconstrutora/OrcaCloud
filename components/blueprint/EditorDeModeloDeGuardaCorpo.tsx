/**
 * EDITOR DE MODELOS DE GUARDA-CORPO (12/12/2026, `docs/planos/2026-12-12-guarda-corpo-muro-vaga-no-editor-comum.md`).
 *
 * A casca comum (`EditorDeModeloComVariacoes`, frente 3c) com o formulário do guarda-corpo. O COMUM: o tipo
 * (guarda-corpo ou corrimão), a vedação, o item de orçamento e a lista de PEÇAS com o material de cada uma (10/12/2026,
 * `PecasDoGuardaCorpo` — a mesma seção do painel da peça). Cada variação tem altura e espessura. As peças são uma lista
 * só para todas as variações: a de altura pelo topo acompanha cada uma; a que não cabe numa variação não desenha nela
 * (a prévia avisa). Antes desta frente o modelo se editava no drawer de propriedades do catálogo, sem variações nem
 * prévia; aquele caminho saiu (uma operação, um lugar).
 */
import React from 'react';
import { ListTree } from 'lucide-react';
import EditorDeModeloComVariacoes from './EditorDeModeloComVariacoes';
import PecasDoGuardaCorpo from './PecasDoGuardaCorpo';
import PreviaDoGuardaCorpo from './PreviaDoGuardaCorpo';
import { SecaoRecolhivel } from '../reconciliation/SecaoRecolhivel';
import { useVariacoesDoCatalogo } from './useVariacoesDoCatalogo';
import {
  ESPESSURA_NOMINAL_DO_GUARDA_CORPO_MM,
  MATERIAIS_DE_GUARDA_CORPO,
  ROTULO_DO_MATERIAL_DE_GUARDA_CORPO,
  ROTULO_DO_TIPO_DE_GUARDA_CORPO,
  TIPOS_DE_GUARDA_CORPO,
  ALTURA_PADRAO_DO_GUARDA_CORPO_MM,
  type MaterialDeGuardaCorpo,
  type TipoDeGuardaCorpo,
} from '../../utils/blueprintKernel';
import type { TipoDoCatalogo } from '../../utils/blueprintCatalogoDeTipos';
import type { PropriedadesDeGuardaCorpo } from '../../utils/blueprintTipos';
import type { GravacaoDoCatalogo } from '../../utils/blueprintGravarModeloDoCatalogo';
import type { ComumDoGuardaCorpo } from '../../utils/blueprintVariacoesDoCatalogo';
import { indicePorCodigo, type Material } from '../../utils/blueprintMateriais';

interface Props {
  /** Todos os modelos da organização (o nome é único dentro da família). */
  tipos: readonly TipoDoCatalogo[];
  /** O modelo clicado para editar; null = novo. */
  inicial: TipoDoCatalogo | null;
  /** Peças do desenho aberto que levam este nome de modelo. */
  usos: (nome: string) => number;
  onGravar: (g: GravacaoDoCatalogo) => Promise<void>;
  onFechar: () => void;
  /** A biblioteca de materiais da organização (o material de cada peça). */
  materiais?: readonly Material[];
}

const SEM_MATERIAIS: readonly Material[] = [];

function comumDe(t: TipoDoCatalogo | null): ComumDoGuardaCorpo {
  if (!t || t.propriedades.familia !== 'GUARDA_CORPO') return { tipo: 'GUARDA_CORPO', material: 'METALICO', itemCode: '', descricao: '' };
  const p = t.propriedades;
  return { tipo: p.tipo, material: p.material, itemCode: p.itemCode ?? '', descricao: p.descricao ?? '', ...(p.pecas?.length ? { pecas: p.pecas } : {}) };
}
function valoresDe(t: TipoDoCatalogo): Record<string, string> {
  const p = t.propriedades as PropriedadesDeGuardaCorpo;
  return { altura: String(p.alturaMm), espessura: String(p.espessuraMm ?? ESPESSURA_NOMINAL_DO_GUARDA_CORPO_MM) };
}

const COLUNAS = [
  { chave: 'altura', rotulo: 'Altura', unidade: 'mm' },
  { chave: 'espessura', rotulo: 'Espessura', unidade: 'mm' },
];

const campo = 'h-9 w-full rounded-[6px] border border-gray-300 bg-white px-2 text-sm text-slate-800 enabled:hover:border-gray-400';
const rotulo = 'mb-1 block text-sm text-slate-700';

export default function EditorDeModeloDeGuardaCorpo({ tipos, inicial, usos, onGravar, onFechar, materiais = SEM_MATERIAIS }: Props) {
  const v = useVariacoesDoCatalogo<ComumDoGuardaCorpo>({
    familia: 'GUARDA_CORPO',
    tipos,
    inicial,
    comumDe,
    valoresDe,
    valoresNovos: { altura: String(ALTURA_PADRAO_DO_GUARDA_CORPO_MM.GUARDA_CORPO), espessura: String(ESPESSURA_NOMINAL_DO_GUARDA_CORPO_MM) },
    passoMm: 100,
  });
  const { comum, setComum } = v;
  const editando = inicial != null;

  const atual = v.variacoes[Math.min(v.selecionada, v.variacoes.length - 1)];
  const alturaDaVariacao = atual?.alturaMm ?? NaN;
  const espessuraDaVariacao = atual?.espessuraMm ?? NaN;
  const nomeDaPrevia = atual?.nome.trim() || v.grupo.trim() || ROTULO_DO_TIPO_DE_GUARDA_CORPO[comum.tipo];
  const previa = React.useMemo(
    () => ({ nome: nomeDaPrevia, tipo: comum.tipo, material: comum.material, alturaMm: alturaDaVariacao, espessuraMm: espessuraDaVariacao, pecas: comum.pecas }),
    [nomeDaPrevia, comum.tipo, comum.material, alturaDaVariacao, espessuraDaVariacao, comum.pecas],
  );
  const porCodigo = React.useMemo(() => indicePorCodigo(materiais), [materiais]);
  const quantas = comum.pecas?.length ?? 0;

  const formulario = (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-3">
        <label className="block">
          <span className={rotulo}>Tipo</span>
          <select value={comum.tipo} onChange={(e) => setComum({ ...comum, tipo: e.target.value as TipoDeGuardaCorpo })} aria-label="Tipo de guarda-corpo" className={campo}>
            {TIPOS_DE_GUARDA_CORPO.map((t) => (
              <option key={t} value={t}>{ROTULO_DO_TIPO_DE_GUARDA_CORPO[t]}</option>
            ))}
          </select>
        </label>
        <label className="block">
          <span className={rotulo}>Vedação</span>
          <select value={comum.material} onChange={(e) => setComum({ ...comum, material: e.target.value as MaterialDeGuardaCorpo })} aria-label="Vedação" className={campo}>
            {MATERIAIS_DE_GUARDA_CORPO.map((m) => (
              <option key={m} value={m}>{ROTULO_DO_MATERIAL_DE_GUARDA_CORPO[m]}</option>
            ))}
          </select>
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
      {/* Peças (até 12): recolhível ACIMA da tabela de variações (guia §6.14). A altura de referência é a da variação escolhida. */}
      <SecaoRecolhivel
        chave="modelo-guarda-corpo-pecas"
        icone={<ListTree className="h-4 w-4 text-slate-500" />}
        titulo="Peças do guarda-corpo"
        resumo={quantas > 0 ? `${quantas} ${quantas === 1 ? 'peça' : 'peças'}` : 'sem peças (a placa simples)'}
      >
        <div className="p-3">
          <PecasDoGuardaCorpo
            pecas={comum.pecas}
            tipo={comum.tipo}
            vedacao={comum.material}
            alturaMm={Number.isFinite(alturaDaVariacao) ? alturaDaVariacao : ALTURA_PADRAO_DO_GUARDA_CORPO_MM[comum.tipo]}
            espessuraMm={Number.isFinite(espessuraDaVariacao) ? espessuraDaVariacao : undefined}
            materiais={materiais}
            onMudar={(pecas) => {
              const { pecas: _antes, ...resto } = comum;
              setComum(pecas?.length ? { ...resto, pecas } : resto);
            }}
          />
        </div>
      </SecaoRecolhivel>
    </div>
  );

  return (
    <EditorDeModeloComVariacoes
      titulo={editando ? `Editar o modelo "${v.inicio.grupo}"` : 'Novo modelo de guarda-corpo'}
      descricao="Tipo, vedação, item de orçamento e peças valem para todas as variações; altura e espessura são de cada uma. Ao gravar, se o desenho usa o modelo, você escolhe se atualiza os guarda-corpos."
      chave="de-guarda-corpo"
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
      previa={<PreviaDoGuardaCorpo guardaCorpo={previa} porCodigo={porCodigo} />}
      motivo={v.motivo}
      onGravar={() => onGravar(v.gravacao())}
      onFechar={onFechar}
    />
  );
}

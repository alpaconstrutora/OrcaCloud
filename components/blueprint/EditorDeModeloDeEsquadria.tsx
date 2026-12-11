/**
 * EDITOR DE MODELOS DE ESQUADRIA — frente 3b (09/12/2026).
 *
 * Pedido: "um editor de componentes do mesmo jeito que o revit tem editor de … família e materiais". Como família e
 * tipos do Revit: o MODELO ("P1") agrupa VARIAÇÕES ("P1 · 70", "P1 · 80"). O comum — tipo, peitoril, folhas e
 * bandeira, item de orçamento — vale para todas (`utils/blueprintVariacoesDeEsquadria`); largura e altura são de cada
 * variação. À direita, a prévia (planta, elevação, 3D) da variação escolhida, atualizando enquanto se edita.
 *
 * O editor só monta o que gravar (`onGravar`): quem chama grava, recarrega e — decisão do usuário (caminho A) —
 * pergunta se atualiza as peças do desenho. O vidro do modelo vai junto sem edição aqui (fica para a 3a).
 */
import React, { useMemo, useState } from 'react';
import EditorDeModeloComVariacoes from './EditorDeModeloComVariacoes';
import PainelFolhas from './PainelFolhas';
import PreviaDaEsquadria from './PreviaDaEsquadria';
import SeletorDeMaterial from './SeletorDeMaterial';
import { PARTES_DA_ESQUADRIA, nomeDoTipoDeAbertura, type ParteDaEsquadria } from '../../utils/blueprintKernel';
import { medidasDasPartes } from '../../utils/blueprintPartesDaEsquadria';
import type { Material } from '../../utils/blueprintMateriais';
import { chaveDoUsoDeEsquadria } from '../../utils/blueprintModelosSemente';
import { comumDoTipo, dadosDasVariacoes, nomeDaVariacao, validarGrupo, variacoesDoGrupo, type ComumDoGrupo, type Variacao } from '../../utils/blueprintVariacoesDeEsquadria';
import type { GravacaoDoGrupo } from '../../utils/blueprintGravarModeloDeEsquadria';
import type { TipoDeEsquadria } from '../../services/blueprintOpeningTypeService';

export type { GravacaoDoGrupo };

type Kind = TipoDeEsquadria['kind'];

interface Props {
  /** Todos os modelos de esquadria da organização (o nome é único entre todos). */
  tipos: readonly TipoDeEsquadria[];
  kinds: readonly Kind[];
  /** O modelo clicado para editar; null = novo. */
  inicial: TipoDeEsquadria | null;
  /** Aberturas do desenho aberto por `chaveDoUsoDeEsquadria(kind, nome)`. */
  usos: ReadonlyMap<string, number>;
  onGravar: (g: GravacaoDoGrupo) => Promise<void>;
  onFechar: () => void;
  /** A biblioteca de materiais da organização (frente 3a: o material de cada parte). */
  materiais?: readonly Material[];
}

/**
 * MATERIAIS POR PARTE (frente 3a, 09/12/2026): o código de cada parte vai para o orçamento como linha própria, medida
 * pela geometria das folhas. Rótulo, nome acessível e as unidades em que a parte se mede (o seletor só oferece estas).
 */
const PARTE: Record<ParteDaEsquadria, { rotulo: string; aria: string; unidades: readonly string[] }> = {
  CAIXILHO: { rotulo: 'Marco', aria: 'Material do marco', unidades: ['m', 'un'] },
  FOLHA: { rotulo: 'Folha', aria: 'Material da folha', unidades: ['m²', 'un'] },
  VIDRO: { rotulo: 'Vidro', aria: 'Material do vidro', unidades: ['m²', 'un'] },
  TRAVESSA: { rotulo: 'Travessa da bandeira', aria: 'Material da travessa da bandeira', unidades: ['m', 'un'] },
};
/** Espessura de parede só para saber QUAIS partes existem (a medida do orçamento usa a parede de verdade). */
const PAREDE_DA_PREVIA_MM = 150;

/** A linha editável: as medidas como texto (o campo aceita digitação no meio), e como o nome segue o modelo. */
interface Linha {
  id: string | null;
  nome: string;
  largura: string;
  altura: string;
  /** O nome sai do modelo e da largura ("P1 · 90") até a pessoa digitar o dela. */
  nomeAutomatico: boolean;
  /** O que vem depois de "<modelo> · " — renomear o modelo leva o prefixo junto; null = o nome não segue o modelo. */
  sufixo: string | null;
}

const sufixoDe = (nome: string, grupo: string) => {
  const g = grupo.trim();
  return g && nome.startsWith(`${g} · `) ? nome.slice(g.length + 3) : null;
};

const numero = (t: string) => (t.trim() === '' ? NaN : Number(t.replace(',', '.')));
const paraVariacao = (l: Linha): Variacao => ({ id: l.id, nome: l.nome, widthMm: Math.round(numero(l.largura)), heightMm: Math.round(numero(l.altura)) });

function estadoInicial(tipos: readonly TipoDeEsquadria[], kinds: readonly Kind[], inicial: TipoDeEsquadria | null) {
  if (!inicial) {
    const janela = kinds[0] === 'window';
    return {
      grupo: '',
      comum: { kind: kinds[0], sillMm: janela ? 1000 : 0, embutida: false, itemCode: '', descricao: '', vidro: null, configuracao: null, materiais: {} } as ComumDoGrupo,
      linhas: [{ id: null, nome: '', largura: janela ? '1200' : '800', altura: janela ? '1200' : '2100', nomeAutomatico: true, sufixo: null }] as Linha[],
      antes: [] as TipoDeEsquadria[],
    };
  }
  // Modelo sem variações: o grupo nasce com o nome dele, e ele é a 1ª variação (o nome da peça não muda).
  const antes = inicial.grupo ? variacoesDoGrupo(tipos, inicial.grupo) : [inicial];
  const grupo = inicial.grupo ?? inicial.nome;
  return {
    grupo,
    comum: comumDoTipo(inicial),
    linhas: antes.map((t): Linha => ({ id: t.id, nome: t.nome, largura: String(t.widthMm), altura: String(t.heightMm), nomeAutomatico: false, sufixo: sufixoDe(t.nome, grupo) })),
    antes,
  };
}

/** Constante: um `[]` novo a cada render refaria o índice de materiais e as peças do 3D da prévia a cada tecla. */
const SEM_MATERIAIS: readonly Material[] = [];

export default function EditorDeModeloDeEsquadria({ tipos, kinds, inicial, usos, onGravar, onFechar, materiais = SEM_MATERIAIS }: Props) {
  const [inicio] = useState(() => estadoInicial(tipos, kinds, inicial));
  const [grupo, setGrupo] = useState(inicio.grupo);
  const [comum, setComum] = useState<ComumDoGrupo>(inicio.comum);
  const [linhas, setLinhas] = useState<Linha[]>(inicio.linhas);
  const [excluidos, setExcluidos] = useState<string[]>([]);
  const [selecionada, setSelecionada] = useState(() => Math.max(0, inicio.linhas.findIndex((l) => l.id === inicial?.id)));

  const variacoes = linhas.map(paraVariacao);
  const motivo = validarGrupo(grupo, comum, variacoes, tipos);
  const atual = linhas[Math.min(selecionada, linhas.length - 1)];
  const previa = useMemo(() => {
    const v = paraVariacao(atual);
    return { nome: v.nome || grupo || 'Esquadria', kind: comum.kind, widthMm: v.widthMm, heightMm: v.heightMm, sillMm: comum.sillMm, embutida: comum.embutida, vidro: comum.vidro, configuracao: comum.configuracao, materiais: comum.materiais };
  }, [atual, grupo, comum]);

  // As partes que as folhas da variação à vista produzem — e as que já têm código (para poder limpar).
  const partes = useMemo(() => {
    const ok = Number.isFinite(previa.widthMm) && Number.isFinite(previa.heightMm) && previa.widthMm > 0 && previa.heightMm > 0;
    const m = ok && previa.configuracao
      ? medidasDasPartes({ ...previa, configuracao: previa.configuracao, offsetMm: 0, hingeAtStart: true, swingReversed: false }, PAREDE_DA_PREVIA_MM)
      : null;
    return PARTES_DA_ESQUADRIA.filter((p) => (m ? m[p].unidades > 0 : false) || !!comum.materiais?.[p]);
  }, [previa, comum.materiais]);
  const mudarMaterial = (p: ParteDaEsquadria, codigo: string) => {
    const proximo = { ...(comum.materiais ?? {}) };
    if (codigo) proximo[p] = codigo;
    else delete proximo[p];
    setComum({ ...comum, materiais: proximo });
  };

  /** O nome automático acompanha o modelo e a largura; o "<modelo> · …" acompanha o modelo; o resto é da pessoa. */
  const renomear = (l: Linha, g: string): Linha => {
    if (l.nomeAutomatico && g.trim() && Number.isFinite(numero(l.largura))) return { ...l, nome: nomeDaVariacao(g, numero(l.largura)) };
    if (l.sufixo != null) return { ...l, nome: g.trim() ? `${g.trim()} · ${l.sufixo}` : l.sufixo };
    return l;
  };
  const mudarGrupo = (g: string) => {
    setGrupo(g);
    setLinhas((ls) => ls.map((l) => renomear(l, g)));
  };
  const mudarLinha = (i: number, chave: string, valor: string) => {
    const parte: Partial<Linha> = chave === 'nome' ? { nome: valor, nomeAutomatico: false, sufixo: sufixoDe(valor, grupo) } : { [chave]: valor };
    setLinhas((ls) => ls.map((l, j) => (j === i ? renomear({ ...l, ...parte }, grupo) : l)));
  };

  function adicionar() {
    const larguras = variacoes.map((v) => v.widthMm).filter(Number.isFinite);
    const largura = (larguras.length ? Math.max(...larguras) : 700) + 100;
    const altura = atual?.altura ?? '2100';
    setLinhas((ls) => [...ls, renomear({ id: null, nome: '', largura: String(largura), altura, nomeAutomatico: true, sufixo: null }, grupo)]);
    setSelecionada(linhas.length);
  }

  function remover(i: number) {
    const l = linhas[i];
    if (l.id) setExcluidos((x) => [...x, l.id!]);
    setLinhas((ls) => ls.filter((_, j) => j !== i));
    setSelecionada((s) => Math.max(0, s >= i ? s - 1 : s));
  }

  async function gravar() {
    const dados = dadosDasVariacoes(grupo, comum, variacoes);
    await onGravar({
      organizationId: inicial?.organizationId ?? null,
      linhas: linhas.map((l, i) => ({ id: l.id, dados: dados[i] })),
      excluidos,
      antes: inicio.antes,
    });
  }

  const campo = 'h-9 w-full rounded-[6px] border border-gray-300 bg-white px-2 text-sm text-slate-800 enabled:hover:border-gray-400';
  const rotulo = 'mb-1 block text-sm text-slate-700';
  // As folhas e a bandeira têm de caber na variação mais baixa (o `validarGrupo` confere cada uma).
  const alturas = variacoes.map((v) => v.heightMm).filter((h) => Number.isFinite(h) && h > 0);
  const menorAltura = alturas.length > 0 ? Math.min(...alturas) : 2100;

  const formulario = (
    <>
      <div className="grid grid-cols-2 gap-3">
        {kinds.length > 1 ? (
          <label className="block">
            <span className={rotulo}>Tipo</span>
            <select value={comum.kind} onChange={(e) => setComum({ ...comum, kind: e.target.value as Kind })} aria-label="Tipo de esquadria" className={campo}>
              {kinds.map((k) => (
                <option key={k} value={k}>{nomeDoTipoDeAbertura(k)}</option>
              ))}
            </select>
          </label>
        ) : (
          <div>
            <span className={rotulo}>Tipo</span>
            <p className="flex h-9 items-center text-sm text-slate-800">{nomeDoTipoDeAbertura(comum.kind)}</p>
          </div>
        )}
        <label className="block">
          <span className={rotulo}>Peitoril (mm)</span>
          <input
            value={String(comum.sillMm)}
            onChange={(e) => setComum({ ...comum, sillMm: Math.round(numero(e.target.value)) })}
            inputMode="decimal"
            aria-label="Peitoril (mm)"
            className={campo}
          />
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
      {!(comum.kind === 'sliding' && comum.embutida) && (
        <PainelFolhas abertura={{ id: 'modelo', kind: comum.kind, heightMm: menorAltura, configuracao: comum.configuracao ?? undefined }} onConfiguracao={(c) => setComum({ ...comum, configuracao: c })} />
      )}
      {(!(comum.kind === 'sliding' && comum.embutida) || partes.length > 0) && (
        <div className="mt-3 border-t border-slate-100 pt-3" data-testid="materiais-por-parte">
          <h4 className="text-xs font-semibold text-slate-700">Materiais por parte</h4>
          {partes.length === 0 ? (
            <p className="mt-1 text-[11px] text-slate-500">Configure as folhas para escolher o material de cada parte.</p>
          ) : (
            <ul className="mt-2 flex flex-col gap-1.5">
              {partes.map((p) => (
                <li key={p} className="flex items-center justify-between gap-2 text-xs text-slate-600">
                  <span>{PARTE[p].rotulo}</span>
                  <SeletorDeMaterial
                    materiais={materiais}
                    atual={comum.materiais?.[p] ?? ''}
                    onEscolher={(m) => mudarMaterial(p, m.codigo)}
                    onLimpar={() => mudarMaterial(p, '')}
                    ariaLabel={PARTE[p].aria}
                    unidades={PARTE[p].unidades}
                  />
                </li>
              ))}
            </ul>
          )}
          <p className="mt-1.5 text-[11px] text-slate-500">Cada parte com material entra no orçamento como linha própria, além do item do modelo.</p>
        </div>
      )}
    </>
  );

  return (
    <EditorDeModeloComVariacoes
      titulo={inicial ? `Editar o modelo "${inicio.grupo}"` : 'Novo modelo de esquadria'}
      descricao="O comum vale para todas as variações; largura e altura são de cada uma. Ao gravar, se o desenho usa o modelo, você escolhe se atualiza as peças."
      chave="de-esquadria"
      nomeDoGrupo={grupo}
      onNomeDoGrupo={mudarGrupo}
      comum={formulario}
      colunas={COLUNAS}
      linhas={linhas.map((l) => ({
        id: l.id,
        nome: l.nome,
        valores: { largura: l.largura, altura: l.altura },
        usos: l.id ? (usos.get(chaveDoUsoDeEsquadria(comum.kind, inicio.antes.find((t) => t.id === l.id)?.nome ?? l.nome)) ?? 0) : 0,
      }))}
      onMudarLinha={mudarLinha}
      onNovaVariacao={adicionar}
      onExcluirVariacao={remover}
      selecionada={selecionada}
      onSelecionar={setSelecionada}
      nomeDaPrevia={previa.nome}
      previa={<PreviaDaEsquadria esquadria={previa} materiais={materiais} />}
      motivo={motivo}
      onGravar={gravar}
      onFechar={onFechar}
    />
  );
}

const COLUNAS = [
  { chave: 'largura', rotulo: 'Largura', unidade: 'mm' },
  { chave: 'altura', rotulo: 'Altura', unidade: 'mm' },
] as const;

/**
 * O ESTADO DAS VARIAÇÕES DE UM MODELO DO CATÁLOGO (móvel/louça e escada) — frente 3c (11/12/2026).
 *
 * O que os dois editores (`EditorDeModeloDeComponente`, `EditorDeModeloDeEscada`) têm igual: o nome do modelo (o
 * grupo), as linhas com as medidas como texto (o campo aceita digitação no meio), o nome automático que segue o modelo
 * e a largura ("Vaso R · 45"), e a gravação (criar / atualizar com o antes / excluir). A regra dos nomes é a da
 * esquadria (3b). Modelo antigo sem `grupo`: o grupo nasce com o nome dele e ele é a 1ª variação.
 *
 * Guarda-corpo, muro e vaga (12/12/2026): o mesmo hook. O nome automático e o "Adicionar variação" seguem a medida
 * PRINCIPAL da família (`medidaPrincipal`: altura no guarda-corpo e no muro; largura nos outros).
 */
import { useState } from 'react';
import type { TipoDoCatalogo } from '../../utils/blueprintCatalogoDeTipos';
import type { PropriedadesDoTipo } from '../../utils/blueprintTipos';
import type { GravacaoDoCatalogo } from '../../utils/blueprintGravarModeloDoCatalogo';
import {
  medidaPrincipal,
  nomeAutomaticoDaVariacao,
  propriedadesDasVariacoes,
  validarGrupoDoCatalogo,
  variacoesDoGrupoDoCatalogo,
  type ComumDoCatalogo,
  type FamiliaComVariacoes,
  type VariacaoDoCatalogo,
} from '../../utils/blueprintVariacoesDoCatalogo';

export interface LinhaEditavel {
  id: string | null;
  nome: string;
  /** As medidas da família (largura, profundidade, altura, espessura, comprimento) — como texto. */
  valores: Record<string, string>;
  /** O nome sai do modelo e da medida principal até a pessoa digitar o dela. */
  nomeAutomatico: boolean;
  /** O que vem depois de "<modelo> · "; null = o nome não segue o modelo. */
  sufixo: string | null;
}

const sufixoDe = (nome: string, grupo: string) => {
  const g = grupo.trim();
  return g && nome.startsWith(`${g} · `) ? nome.slice(g.length + 3) : null;
};
export const numero = (t: string | undefined) => (t == null || t.trim() === '' ? NaN : Number(t.replace(',', '.')));

/** Cada medida da linha vira o campo em mm; só as que a família mede (as chaves presentes em `valores`). */
const MEDIDAS = { largura: 'larguraMm', profundidade: 'profundidadeMm', altura: 'alturaMm', espessura: 'espessuraMm', comprimento: 'comprimentoMm' } as const;
const paraVariacao = (l: LinhaEditavel): VariacaoDoCatalogo => {
  const v: VariacaoDoCatalogo = { id: l.id, nome: l.nome };
  for (const [chave, campo] of Object.entries(MEDIDAS) as [keyof typeof MEDIDAS, (typeof MEDIDAS)[keyof typeof MEDIDAS]][]) {
    if (chave in l.valores) v[campo] = Math.round(numero(l.valores[chave]));
  }
  return v;
};

interface Opcoes<C extends ComumDoCatalogo> {
  familia: FamiliaComVariacoes;
  tipos: readonly TipoDoCatalogo[];
  inicial: TipoDoCatalogo | null;
  comumDe: (t: TipoDoCatalogo | null) => C;
  /** As medidas da linha de um modelo gravado. */
  valoresDe: (t: TipoDoCatalogo) => Record<string, string>;
  /** As medidas da 1ª linha de um modelo novo. */
  valoresNovos: Record<string, string>;
  /** Quanto a variação nova cresce na medida principal sobre a maior (mm). */
  passoMm: number;
}

export function useVariacoesDoCatalogo<C extends ComumDoCatalogo>(o: Opcoes<C>) {
  const principal = medidaPrincipal(o.familia);
  // Topo em "Todas" (pequenos adiados da 3c): o grupo e a unicidade do nome são da organização do modelo que se edita.
  // Modelo novo ainda não tem organização (ela é escolhida ao gravar): confere em todas — o lado seguro.
  const orgDoModelo = o.inicial?.organizationId ?? null;
  const tipos = orgDoModelo ? o.tipos.filter((t) => t.organizationId === orgDoModelo) : o.tipos;
  const [inicio] = useState(() => {
    if (!o.inicial) {
      return { grupo: '', antes: [] as TipoDoCatalogo[], linhas: [{ id: null, nome: '', valores: o.valoresNovos, nomeAutomatico: true, sufixo: null }] as LinhaEditavel[] };
    }
    const grupoGravado = (o.inicial.propriedades as { grupo?: string }).grupo;
    const antes = grupoGravado ? variacoesDoGrupoDoCatalogo(tipos, o.familia, grupoGravado) : [o.inicial];
    const grupo = grupoGravado ?? o.inicial.nome;
    return {
      grupo,
      antes,
      linhas: antes.map((t): LinhaEditavel => ({ id: t.id, nome: t.nome, valores: o.valoresDe(t), nomeAutomatico: false, sufixo: sufixoDe(t.nome, grupo) })),
    };
  });
  const [grupo, setGrupo] = useState(inicio.grupo);
  const [comum, setComum] = useState<C>(() => o.comumDe(o.inicial));
  const [linhas, setLinhas] = useState<LinhaEditavel[]>(inicio.linhas);
  const [excluidos, setExcluidos] = useState<string[]>([]);
  const [selecionada, setSelecionada] = useState(() => Math.max(0, inicio.linhas.findIndex((l) => l.id === o.inicial?.id)));

  const variacoes = linhas.map(paraVariacao);
  const motivo = validarGrupoDoCatalogo(o.familia, grupo, comum, variacoes, tipos, excluidos);
  const atual = linhas[Math.min(selecionada, linhas.length - 1)];

  const renomear = (l: LinhaEditavel, g: string): LinhaEditavel => {
    const automatico = l.nomeAutomatico ? nomeAutomaticoDaVariacao(o.familia, g, l.valores) : null;
    if (automatico) return { ...l, nome: automatico };
    if (l.sufixo != null) return { ...l, nome: g.trim() ? `${g.trim()} · ${l.sufixo}` : l.sufixo };
    return l;
  };
  const mudarGrupo = (g: string) => {
    setGrupo(g);
    setLinhas((ls) => ls.map((l) => renomear(l, g)));
  };
  const mudarLinha = (i: number, chave: string, valor: string) =>
    setLinhas((ls) =>
      ls.map((l, j) => {
        if (j !== i) return l;
        const nova = chave === 'nome' ? { ...l, nome: valor, nomeAutomatico: false, sufixo: sufixoDe(valor, grupo) } : { ...l, valores: { ...l.valores, [chave]: valor } };
        return renomear(nova, grupo);
      }),
    );
  /** Troca as medidas de todas as linhas (o tipo de base escolhido ao criar traz as do catálogo). */
  const medidasEmTodas = (valores: Record<string, string>) => setLinhas((ls) => ls.map((l) => renomear({ ...l, valores: { ...valores } }, grupo)));

  function adicionar() {
    const medidas = variacoes.map((v) => (principal === 'altura' ? v.alturaMm : v.larguraMm)).filter((mm): mm is number => mm !== undefined && Number.isFinite(mm));
    const nova = (medidas.length ? Math.max(...medidas) : 0) + o.passoMm;
    setLinhas((ls) => [...ls, renomear({ id: null, nome: '', valores: { ...(atual?.valores ?? o.valoresNovos), [principal]: String(nova) }, nomeAutomatico: true, sufixo: null }, grupo)]);
    setSelecionada(linhas.length);
  }
  function remover(i: number) {
    const l = linhas[i];
    if (l.id) setExcluidos((x) => [...x, l.id!]);
    setLinhas((ls) => ls.filter((_, j) => j !== i));
    setSelecionada((s) => Math.max(0, s >= i ? s - 1 : s));
  }

  /** O nome gravado de uma linha (o de antes, para contar as peças que o levam). */
  const nomeGravado = (l: LinhaEditavel) => (l.id ? (inicio.antes.find((t) => t.id === l.id)?.nome ?? l.nome) : l.nome);

  function gravacao(): GravacaoDoCatalogo {
    const linhasGravadas = propriedadesDasVariacoes(o.familia, grupo, comum, variacoes);
    const criar: GravacaoDoCatalogo['criar'] = [];
    const atualizar: GravacaoDoCatalogo['atualizar'] = [];
    for (const l of linhasGravadas) {
      const antes = l.id ? inicio.antes.find((t) => t.id === l.id) : undefined;
      if (l.id && antes) atualizar.push({ id: l.id, nome: l.nome, propriedades: l.propriedades, antes: { nome: antes.nome, propriedades: antes.propriedades as PropriedadesDoTipo } });
      else criar.push({ nome: l.nome, propriedades: l.propriedades });
    }
    return { familia: o.familia, organizationId: o.inicial?.organizationId ?? null, criar, atualizar, excluir: excluidos };
  }

  return { inicio, grupo, mudarGrupo, comum, setComum, linhas, mudarLinha, medidasEmTodas, adicionar, remover, selecionada, setSelecionada, variacoes, atual, motivo, nomeGravado, gravacao };
}

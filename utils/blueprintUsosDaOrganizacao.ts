/**
 * USOS DE AMBIENTE (06/12/2026): *"posso usar outro nome entao preciso editar o existente e posso ter outros
 * uso como por exemplo, escritório ou home office, então preciso criar novo. Enfim o padrão, criar, editar,
 * excluir"*. Decisões do usuário: tabela `blueprint_usos_de_ambiente`, um
 * cadastro só para todas as organizações (18/12/2026, REGRA #5); excluir devolve os
 * ambientes a "a classificar"; os 13 do kernel se renomeiam, mudam de cor ou se escondem, não se excluem.
 *
 * O kernel continua com os 13 usos (`USOS_DO_AMBIENTE`) — tomadas, água, climatização e móveis leem DELES. Um uso
 * criado é rótulo e cor por cima de um deles (a BASE, "se comporta como"); a etiqueta guarda a base em `uso` e o
 * id do criado em `usoDoCatalogo`. Este módulo junta as linhas do cadastro ao vocabulário do kernel: a lista
 * das opções (para botões, seletor, filtro e cores) e a leitura da etiqueta.
 */
import { USOS_DO_AMBIENTE, type UsoDoAmbiente } from './blueprintKernel';
import { FICHA_DO_USO } from './blueprintPrograma';
import { COR_DO_USO } from './blueprintAmbientesEmLote';

/** Uma linha de `blueprint_usos_de_ambiente`. */
export interface UsoDaOrganizacao {
  id: string;
  base: UsoDoAmbiente;
  rotulo: string;
  cor: string;
  /** true = sobrescreve o uso padrão `base`; false = criado. */
  padrao: boolean;
  oculto: boolean;
  ordem: number;
  /** Ids que viraram este (a cópia de outra organização, 18/12/2026): a etiqueta antiga os guarda e segue valendo. */
  idsUnidos?: readonly string[];
}

/** Uma opção de uso na tela: o que gravar (`uso` + `usoDoCatalogo`) e como mostrar. */
export interface OpcaoDeUso {
  /** Única entre as opções: o uso do kernel (padrão) ou o id da linha (criado). */
  chave: string;
  uso: UsoDoAmbiente;
  usoDoCatalogo: string | null;
  rotulo: string;
  cor: string;
  oculto: boolean;
  criado: boolean;
  /** A linha do cadastro por trás (sobrescrita ou criado); `null` = padrão do app, sem linha. */
  linhaId: string | null;
  /** Os ids antigos que apontam para ela (`UsoDaOrganizacao.idsUnidos`). */
  idsUnidos?: readonly string[];
}

export interface CatalogoDeUsos {
  /** Os 13 (com as sobrescritas), depois os criados. */
  opcoes: OpcaoDeUso[];
  /** As que aparecem nos botões e no seletor (sem as escondidas). */
  visiveis: OpcaoDeUso[];
  /**
   * O uso de uma etiqueta. `excluido` = a etiqueta aponta para um uso criado que foi apagado (noutro
   * estudo): conta como a classificar e o seletor pede para escolher de novo.
   */
  resolver(uso: UsoDoAmbiente | null, usoDoCatalogo: string | null): { opcao: OpcaoDeUso | null; excluido: boolean };
}

const COMPARAR = new Intl.Collator('pt-BR', { numeric: true, sensitivity: 'base' });

/** Cores claras para um uso criado — o formulário sugere a primeira ainda não usada. */
export const PALETA_DE_USOS = ['#fde68a', '#fbcfe8', '#c7d2fe', '#bae6fd', '#a7f3d0', '#fecaca', '#f5d0fe', '#d9f99d', '#fed7aa', '#e9d5ff'] as const;

/**
 * `completo: false` = as linhas do cadastro ainda não chegaram (carregando) ou não puderam ser lidas: um id de uso
 * criado que não está aqui pode existir, então a etiqueta segue o uso de BASE em vez de virar "uso excluído" — senão
 * a tela acusaria todos os usos criados de apagados a cada carregamento (revisão de 06/12/2026).
 */
export function catalogoDeUsos(linhas: readonly UsoDaOrganizacao[], { completo = true }: { completo?: boolean } = {}): CatalogoDeUsos {
  const sobrescrita = new Map(linhas.filter((l) => l.padrao).map((l) => [l.base, l]));
  const padroes: OpcaoDeUso[] = USOS_DO_AMBIENTE.map((u) => {
    const s = sobrescrita.get(u);
    return {
      chave: u,
      uso: u,
      usoDoCatalogo: null,
      rotulo: s?.rotulo ?? FICHA_DO_USO[u].rotulo,
      cor: s?.cor ?? COR_DO_USO[u],
      oculto: s?.oculto ?? false,
      criado: false,
      linhaId: s?.id ?? null,
    };
  });
  const criados: OpcaoDeUso[] = linhas
    .filter((l) => !l.padrao)
    .sort((a, b) => a.ordem - b.ordem || COMPARAR.compare(a.rotulo, b.rotulo))
    .map((l) => ({ chave: l.id, uso: l.base, usoDoCatalogo: l.id, rotulo: l.rotulo, cor: l.cor, oculto: l.oculto, criado: true, linhaId: l.id, idsUnidos: l.idsUnidos ?? [] }));
  const opcoes = [...padroes, ...criados];
  const porChave = new Map(opcoes.flatMap((o) => [o.chave, ...(o.idsUnidos ?? [])].map((id) => [id, o] as const)));
  return {
    opcoes,
    visiveis: opcoes.filter((o) => !o.oculto),
    resolver(uso, usoDoCatalogo) {
      if (!uso) return { opcao: null, excluido: false };
      if (usoDoCatalogo) {
        const o = porChave.get(usoDoCatalogo);
        if (o) return { opcao: o, excluido: false };
        return completo ? { opcao: null, excluido: true } : { opcao: porChave.get(uso) ?? null, excluido: false };
      }
      return { opcao: porChave.get(uso) ?? null, excluido: false };
    },
  };
}

/** O catálogo só com os usos do app — enquanto carrega ou se a leitura falhar. */
export const CATALOGO_PADRAO: CatalogoDeUsos = catalogoDeUsos([]);

/**
 * O USO QUE UM PAINEL MOSTRA para um ambiente (07/12/2026): `uso` é o que vale para a disciplina — da etiqueta, ou do
 * nome quando a etiqueta não diz. O id do catálogo da etiqueta só conta quando o uso é o DELA; se o uso criado foi
 * excluído, mostra a base (é a base que tomadas, água e clima seguem).
 */
export function opcaoDoUsoDoAmbiente(
  catalogo: CatalogoDeUsos,
  uso: UsoDoAmbiente | null | undefined,
  etiqueta?: { uso?: UsoDoAmbiente | null; usoDoCatalogo?: string | null } | null,
): OpcaoDeUso | null {
  if (!uso) return null;
  const doCatalogo = etiqueta?.uso === uso ? (etiqueta.usoDoCatalogo ?? null) : null;
  return catalogo.resolver(uso, doCatalogo).opcao ?? catalogo.resolver(uso, null).opcao;
}

/** O rótulo do uso de um ambiente num painel — o editor dá o do catálogo; sem editor, o do app. */
export type RotuloDoUsoNoDesenho = (spaceId: string, uso: UsoDoAmbiente) => string;
export const ROTULO_DO_USO_DO_APP: RotuloDoUsoNoDesenho = (_spaceId, uso) => FICHA_DO_USO[uso].rotulo;

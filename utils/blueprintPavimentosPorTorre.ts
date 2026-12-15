/**
 * Painel Pavimentos agrupado por torre (14/12/2026) — docs/planos/2026-12-14-painel-pavimentos-por-torre.md.
 *
 * A torre de um pavimento é a da LIGAÇÃO com os andares do Empreendimento (`situacaoDoPavimento`, F0 de
 * docs/planos/2026-12-14-levantamento-da-planta-5-niveis.md) — nunca a do nome: o nome seria uma segunda fonte,
 * e as duas discordariam no primeiro pavimento renomeado.
 */
import type { SituacaoDoPavimento } from './blueprintAndaresNaPlanta';

export interface GrupoDePavimentos<N> {
  /** `torre:<id>`, `compartilhados` ou `sem-torre` — estável, para guardar aberto/fechado. */
  chave: string;
  rotulo: string;
  /** O nome da torre (grupo de uma torre só); `null` nos outros. */
  torre: string | null;
  niveis: N[];
}

const comparar = new Intl.Collator('pt-BR', { numeric: true, sensitivity: 'base' }).compare;

/**
 * Os grupos, na ordem do painel: cada torre (por nome, ordem natural), "Compartilhados" (2+ torres) e
 * "Não ligados aos andares". Dentro de cada grupo, a ordem recebida (o painel já manda de cima para baixo).
 *
 * `null` = lista plana, sem cabeçalho: torre ainda sendo lida (algum `null` — "não ligado" seria falso), nenhum
 * pavimento ligado (um grupo único "Não ligados" só ocuparia uma linha), ou lista vazia.
 */
export function gruposDosPavimentos<N extends { uid: string }>(
  niveis: readonly N[],
  situacaoDe: (uid: string) => SituacaoDoPavimento | null,
): GrupoDePavimentos<N>[] | null {
  if (niveis.length === 0) return null;
  const situacoes = niveis.map((n) => situacaoDe(n.uid));
  if (situacoes.some((s) => s === null)) return null;
  if (situacoes.every((s) => s!.tipo === 'SEM_TORRE')) return null;

  const porTorre = new Map<string, GrupoDePavimentos<N>>();
  const compartilhados: N[] = [];
  const semTorre: N[] = [];
  niveis.forEach((n, i) => {
    const s = situacoes[i]!;
    if (s.tipo === 'TORRE') {
      const chave = `torre:${s.torreId}`;
      const g = porTorre.get(chave) ?? { chave, rotulo: s.torre, torre: s.torre, niveis: [] };
      g.niveis.push(n);
      porTorre.set(chave, g);
    } else if (s.tipo === 'COMPARTILHADO') compartilhados.push(n);
    else semTorre.push(n);
  });

  const grupos = [...porTorre.values()].sort((a, b) => comparar(a.rotulo, b.rotulo));
  if (compartilhados.length > 0) grupos.push({ chave: 'compartilhados', rotulo: 'Compartilhados', torre: null, niveis: compartilhados });
  if (semTorre.length > 0) grupos.push({ chave: 'sem-torre', rotulo: 'Não ligados aos andares', torre: null, niveis: semTorre });
  return grupos;
}

/**
 * O nome do pavimento dentro do grupo da torre: sem o prefixo "Torre A · " (ou " - ", " – "), que o cabeçalho do
 * grupo já diz. Só na tela — o nome guardado não muda. Sem o prefixo, ou sem nada depois dele, o nome inteiro.
 */
export function nomeNaTorre(nome: string, torre: string | null): string {
  if (!torre) return nome;
  const m = nome.match(/^(.*?)\s*[·\-–]\s*(.+)$/);
  if (!m || m[2].trim() === '') return nome;
  return m[1].trim().localeCompare(torre.trim(), 'pt-BR', { sensitivity: 'base' }) === 0 ? m[2].trim() : nome;
}

/**
 * MODELOS DE COMPONENTES (09/12/2026) — a semente de PORTAS e JANELAS. Pedido: "Criar Modelos de componentes … termos
 * cadastrados os modelos de todos os componentes". Guarda-corpo, muro, vaga, móveis e escadas semeiam pelo catálogo de
 * tipos (`SEMENTES_DE_TIPOS`); a esquadria tem cadastro próprio (`blueprint_opening_types`), e a semente dela mora aqui.
 *
 * Medidas usuais de projeto residencial, não norma: portas internas de 60 a 90 × 210, a de correr de duas folhas, janelas
 * com peitoril de 1,00 m e o basculante de banheiro a 1,50 m. Quem tem outro padrão cria o seu na tela.
 */
import type { ConfiguracaoDaEsquadria } from './blueprintKernel';
import type { DadosDoTipoDeEsquadria } from '../services/blueprintOpeningTypeService';

const DUAS_DE_CORRER: ConfiguracaoDaEsquadria = { folhas: [{ mecanismo: 'CORRER', larguraPct: 50 }, { mecanismo: 'CORRER', larguraPct: 50 }] };
const BASCULANTE: ConfiguracaoDaEsquadria = { folhas: [{ mecanismo: 'BASCULANTE', larguraPct: 100 }] };

const modelo = (nome: string, kind: DadosDoTipoDeEsquadria['kind'], widthMm: number, heightMm: number, sillMm: number, configuracao: ConfiguracaoDaEsquadria | null = null): DadosDoTipoDeEsquadria => ({
  nome, kind, widthMm, heightMm, sillMm, embutida: false, itemCode: '', descricao: '', vidro: null, configuracao,
});

export const SEMENTES_DE_ESQUADRIA: readonly DadosDoTipoDeEsquadria[] = [
  ...[60, 70, 80, 90].map((l) => modelo(`Porta ${l} × 210`, 'door', l * 10, 2100, 0)),
  modelo('Porta de correr 2 folhas 200 × 210', 'sliding', 2000, 2100, 0, DUAS_DE_CORRER),
  ...[100, 120, 150, 200].map((l) => modelo(`Janela ${l} × 120`, 'window', l * 10, 1200, 1000)),
  modelo('Basculante 60 × 60', 'window', 600, 600, 1500, BASCULANTE),
];

/** As sementes que a organização ainda não tem (pelo nome, sem distinguir maiúsculas — o UNIQUE é (org, nome)). */
export function faltamSementesDeEsquadria(tipos: readonly { nome: string }[]): DadosDoTipoDeEsquadria[] {
  const existentes = new Set(tipos.map((t) => t.nome.trim().toLowerCase()));
  return SEMENTES_DE_ESQUADRIA.filter((s) => !existentes.has(s.nome.toLowerCase()));
}

/** A chave do "no desenho": a peça copia o NOME do modelo (`esquadria.nome`); o kind separa P1-porta de P1-janela. */
export const chaveDoUsoDeEsquadria = (kind: string, nome: string) => `${kind}:${nome.trim()}`;

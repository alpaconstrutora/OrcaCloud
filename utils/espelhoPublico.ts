// utils/espelhoPublico.ts
//
// ESPELHO PÚBLICO DO COMPRADOR (E2 de docs/planos/2026-12-02-espelho-publico-do-comprador.md): do que a RPC
// `fn_espelho_publico_get` devolve para a cena do `<Espelho3D>`. É o MESMO montador do 3D do corretor
// (`montarEspelhoDoEstoque`) — a mesma torre, a mesma cor —, sem negócios: a situação já chega pronta do servidor, em
// três valores (Disponível, Reservada, Vendida) e o resto neutro. Puro.

import type { CondicaoDeTabela } from './condicaoDeTabela';
import { contagemPorStatus, type CenaDoEspelho } from './espelhoDeVendas3d';
import { montarEspelhoDoEstoque, type EspelhoDoEstoque, type ImovelDoEstoque, type TorreDaEstrutura } from './espelhoDoEstoque';
import type { PlantaDaTipologia } from './espelhoPlantaDaTipologia';
import type { ImagemDoDecorado } from './espelhoDecoradoDaTipologia';

export function montarEspelhoPublico(entrada: {
  imoveis: readonly ImovelDoEstoque[];
  torres: readonly TorreDaEstrutura[];
  plantas: readonly PlantaDaTipologia[];
  decorado: readonly ImagemDoDecorado[];
  condicao: CondicaoDeTabela | null;
}): EspelhoDoEstoque {
  const espelho = montarEspelhoDoEstoque({
    imoveis: entrada.imoveis,
    negocios: [],
    estrutura: entrada.torres,
    plantas: entrada.plantas,
    decorado: entrada.decorado,
  });
  // A condição é do prédio inteiro (Plano de vendas); a ficha calcula os R$ pelo preço de cada unidade.
  if (entrada.condicao) for (const d of espelho.dados.values()) d.condicao = entrada.condicao;
  return espelho;
}

/** "37,5% vendido · 19 livres" — a linha de cima do espelho do comprador. */
export function resumoDoComprador(cena: CenaDoEspelho): string {
  const n = contagemPorStatus(cena.prismas.filter((p) => p.unitId));
  const total = n.available + n.reserved + n.sold + n.exchanged + n.other;
  if (total === 0) return 'Nenhuma unidade para mostrar.';
  const vendido = ((n.sold + n.exchanged) / total) * 100;
  const pct = `${vendido.toLocaleString('pt-BR', { maximumFractionDigits: 1 })}% vendido`;
  const livres = n.available === 0 ? 'nenhuma livre' : `${n.available} ${n.available === 1 ? 'livre' : 'livres'}`;
  return `${pct} · ${livres}`;
}

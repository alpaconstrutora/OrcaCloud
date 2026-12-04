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

// ── "Chamar corretor" (E3) ──────────────────────────────────────────────────────────────────────────────────────────
// As mesmas regras do SQL (`fn_espelho_publico_contato`), para a tela avisar antes de enviar; quem trava é o banco.

/** Só os dígitos do celular, sem o 55 do país. */
export function digitosDoCelular(texto: string): string {
  const d = texto.replace(/\D/g, '');
  return /^55\d{11}$/.test(d) ? d.slice(2) : d;
}

/** Celular brasileiro: DDD + 9 + 8 dígitos. */
export const celularValido = (texto: string) => /^[1-9][1-9]9\d{8}$/.test(digitosDoCelular(texto));

/** "(11) 98765-4321" enquanto digita. */
export function mascaraDoCelular(texto: string): string {
  const d = digitosDoCelular(texto).slice(0, 11);
  if (d.length <= 2) return d.length ? `(${d}` : '';
  if (d.length <= 7) return `(${d.slice(0, 2)}) ${d.slice(2)}`;
  return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`;
}

/** O texto que o comprador aceita — vai gravado junto do pedido, como prova do consentimento. */
export function textoDoConsentimento(corretor: string | null, empreendimento: string): string {
  return `Autorizo ${corretor ? `o corretor ${corretor}` : 'o corretor deste link'} a me contatar por WhatsApp e telefone sobre o ${empreendimento}, usando o celular que informei só para este atendimento.`;
}

/** A primeira mensagem, já escrita no WhatsApp do comprador. */
export function mensagemParaOCorretor(empreendimento: string, unidade: string | null): string {
  return `Olá! Vi ${unidade ? `a unidade ${unidade} do` : 'o'} ${empreendimento} no espelho 3D e quero saber mais.`;
}

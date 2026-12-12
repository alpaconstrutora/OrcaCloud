import type { ResultadoImportacaoMercado } from '../services/opuraMarketService';
import { MAX_RODADAS_SEGUIDAS } from '../supabase/functions/opura-market-import/logica';

/** Textos do resultado de "Importar agora" (aba Fontes do ÒPURA Market). */

/**
 * Mensagem do fim de "Importar agora". Site lido pelo mapa (Arbo, Sul Minas) repete
 * sozinho até o fim: a 1ª frase diz se ACABOU ou, se sobrou, por quê e o que fazer —
 * o usuário nunca precisa adivinhar quantas vezes clicar (12/12/2026).
 */
export function fimDaImportacao(tipo: string, rotulo: string, rodadas: number, novos: number, r: ResultadoImportacaoMercado): string {
  if (!['site_arbo', 'site_sulminas'].includes(tipo)) return `${rotulo}: ${descreverResultado(r)}`;
  const faltam = r.detalhes?.adiados ?? 0;
  const resumo = `${rodadas} ${rodadas === 1 ? 'rodada' : 'rodadas'}, ${novos} anúncios novos no total. Última rodada — ${descreverResultado(r)}`;
  if (!faltam) return `${rotulo}: importação concluída, todos os anúncios do site foram lidos (${resumo})`;
  const porque = rodadas >= MAX_RODADAS_SEGUIDAS
    ? `a importação passou de ${MAX_RODADAS_SEGUIDAS} rodadas seguidas e parou por segurança`
    : 'a leitura parou de avançar (o site não entregou essas páginas) e repetir agora não adiantaria';
  return `${rotulo}: faltam ${faltam} anúncios — ${porque}. Clique em "Importar agora" de novo mais tarde para continuar de onde parou (${resumo})`;
}

export const descreverResultado = (r: ResultadoImportacaoMercado): string => {
  const partes = [`Anúncios novos: ${r.novos}`];
  if (r.atualizados) partes.push(`já importados, com preço atualizado: ${r.atualizados}`);
  if (r.reativados) partes.push(`voltaram à fonte: ${r.reativados}`);
  if (r.mantidos) partes.push(`continuam no site, sem mudança: ${r.mantidos}`);
  if (r.saidas) partes.push(`saíram da fonte (vendidos ou retirados): ${r.saidas}`);
  if (r.saidasIgnoradas) partes.push(`saídas não registradas: ${r.saidasIgnoradas}`);
  if (r.detalhes) {
    partes.push(`anúncios lidos no site: ${r.detalhes.buscados}`);
    if (r.detalhes.adiados) partes.push(`ficaram para a próxima rodada: ${r.detalhes.adiados} (limite de ${r.detalhes.limite} por rodada)`);
    if (r.detalhes.semDetalhe) partes.push(`anúncio indisponível no site: ${r.detalhes.semDetalhe}`);
  }
  if (r.duplicados) partes.push(`repetidos de anúncios que já existiam: ${r.duplicados}`);
  if (r.semLocalizacao) partes.push(`endereço não encontrado: ${r.semLocalizacao}`);
  if (r.pendentes) partes.push(`ainda sem localização por limite de tempo: ${r.pendentes} (use "Localizar anúncios sem coordenada")`);
  const ignorados = Object.entries(r.ignorados ?? {}).map(([motivo, n]) => `${n} ${motivo}`);
  if (ignorados.length) partes.push(`ignorados: ${ignorados.join(', ')}`);
  return partes.join(' · ');
};

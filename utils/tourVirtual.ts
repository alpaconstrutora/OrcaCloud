/**
 * TOUR VIRTUAL DA TIPOLOGIA (T4 de docs/planos/2026-11-28-tour-virtual.md): a situação do pedido e por que o botão
 * "Gerar tour virtual" está desligado. Puro.
 *
 * O pedido vai para a fila `tour_virtual_pedidos`; um trabalhador no PC com GPU gera o tour a partir do DESENHO SALVO
 * do estudo (paredes, aberturas, ambientes e os móveis gravados) e devolve fotos, maquetes e o passeio para o "Ver
 * decorado" da tipologia (origem TOUR).
 */
export type StatusDoPedidoDoTour = 'NA_FILA' | 'GERANDO' | 'PRONTO' | 'ERRO';

export interface PedidoDoTour {
  id: string;
  status: StatusDoPedidoDoTour;
  mensagem: string | null;
  unidade_numero: string;
  planta_assinatura: string | null;
  created_at: string;
  iniciado_em: string | null;
  concluido_em: string | null;
}

/** O tempo que um tour levou no teste do Garden (8 cômodos + passeio: 662 s). Só para avisar quem espera. */
export const MINUTOS_PARA_GERAR = 11;

const hora = (iso: string) => new Date(iso).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });

/** O texto da situação e a cor do texto (texto colorido, sem pílula — guia §8). */
export function situacaoDoTour(pedido: PedidoDoTour | null, assinaturaAtual: string | null): { texto: string; cor: string; emAndamento: boolean } {
  if (!pedido) return { texto: 'Esta tipologia ainda não tem tour virtual.', cor: 'text-gray-600', emAndamento: false };
  switch (pedido.status) {
    case 'NA_FILA':
      return { texto: `Na fila desde ${hora(pedido.created_at)} (unidade ${pedido.unidade_numero}). O PC do tour começa assim que estiver ligado; leva cerca de ${MINUTOS_PARA_GERAR} min.`, cor: 'text-blue-700', emAndamento: true };
    case 'GERANDO':
      return { texto: `Gerando desde ${hora(pedido.iniciado_em ?? pedido.created_at)} (unidade ${pedido.unidade_numero}); leva cerca de ${MINUTOS_PARA_GERAR} min.`, cor: 'text-blue-700', emAndamento: true };
    case 'ERRO':
      return { texto: `Não foi gerado: ${pedido.mensagem ?? 'erro sem mensagem'}`, cor: 'text-red-600', emAndamento: false };
    case 'PRONTO': {
      const mudou = !!assinaturaAtual && !!pedido.planta_assinatura && assinaturaAtual !== pedido.planta_assinatura;
      return {
        // T7: o tour chega OCULTO — quem põe no ar é o decorado do Empreendimento, não a Planta.
        texto: `Tour pronto em ${hora(pedido.concluido_em ?? pedido.created_at)} (unidade ${pedido.unidade_numero}). Para ir aos portais, publique no Empreendimento › Torres & Unidades › Tipologias › Decorado por tipologia.`
          + (mudou ? ' O desenho mudou desde então — gere de novo para atualizar.' : ''),
        cor: mudou ? 'text-amber-800' : 'text-green-800',
        emAndamento: false,
      };
    }
    default:
      return { texto: 'Situação desconhecida do tour.', cor: 'text-gray-600', emAndamento: false };
  }
}

/** Por que não dá para pedir agora; null = pode. Botão desligado sempre diz o motivo. */
export function motivoParaNaoPedirOTour(entrada: {
  motivoDoCorte: string | null;
  estudoId: string | null;
  moveisDoEstudo: number;
  pedido: PedidoDoTour | null;
}): string | null {
  if (entrada.motivoDoCorte) return entrada.motivoDoCorte;
  if (!entrada.estudoId) return 'Salve o estudo antes: o tour é gerado do desenho salvo.';
  // O trabalhador lê o desenho SALVO: o kit sugerido que só aparece na imagem do corte não chega até ele.
  if (entrada.moveisDoEstudo === 0) return 'Nenhum móvel gravado no estudo: o tour usa os móveis do desenho salvo. Aplique o kit de móveis no estudo e salve.';
  if (entrada.pedido && (entrada.pedido.status === 'NA_FILA' || entrada.pedido.status === 'GERANDO')) return 'Já há um tour desta tipologia na fila ou sendo gerado.';
  return null;
}

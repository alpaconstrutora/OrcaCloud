import { supabase } from '../lib/supabase';
import { chaveDaTipologia } from '../utils/espelhoPlantaDaTipologia';
import type { PedidoDoTour } from '../utils/tourVirtual';

/**
 * TOUR VIRTUAL DA TIPOLOGIA (T4 de docs/planos/2026-11-28-tour-virtual.md): a fila `tour_virtual_pedidos`.
 * A organização do pedido é a do empreendimento — o banco a escreve por gatilho (o valor daqui não vale); o status
 * só muda pelas RPCs do trabalhador. Membro da organização pede, vê e cancela.
 */
const COLS = 'id, status, mensagem, unidade_numero, planta_assinatura, created_at, iniciado_em, concluido_em';

/** A tabela ainda não existe (migration aplicar_20271128970000 não aplicada): o diálogo segue sem a seção do tour. */
export const filaDoTourAusente = (e: { code?: string; message?: string } | null | undefined) =>
  !!e && (e.code === '42P01' || e.code === 'PGRST205' || /tour_virtual_pedidos/.test(e.message ?? ''));

export const tourVirtualService = {
  /** O pedido mais recente da tipologia (de qualquer unidade), ou null. `undefined` = a fila não existe no banco. */
  async ultimoPedido(empreendimentoId: string, tipologia: string): Promise<PedidoDoTour | null | undefined> {
    const { data, error } = await supabase
      .from('tour_virtual_pedidos')
      .select(COLS)
      .eq('empreendimento_id', empreendimentoId)
      .eq('tipologia_chave', chaveDaTipologia(tipologia))
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle();
    if (error) {
      if (filaDoTourAusente(error)) return undefined;
      throw new Error(`Não foi possível ler o tour virtual: ${error.message}`);
    }
    return (data as PedidoDoTour | null) ?? null;
  },

  async pedir(entrada: {
    organizationId: string;
    empreendimentoId: string;
    tipologia: string;
    estudoId: string;
    unidadeNumero: string;
    assinatura: string | null;
  }): Promise<PedidoDoTour> {
    const { data, error } = await supabase
      .from('tour_virtual_pedidos')
      .insert({
        organization_id: entrada.organizationId,
        empreendimento_id: entrada.empreendimentoId,
        tipologia: entrada.tipologia.trim(),
        tipologia_chave: chaveDaTipologia(entrada.tipologia),
        estudo_id: entrada.estudoId,
        unidade_numero: entrada.unidadeNumero,
        planta_assinatura: entrada.assinatura,
      })
      .select(COLS)
      .single();
    if (error) {
      if (error.code === '23505') throw new Error('Já há um tour desta tipologia na fila ou sendo gerado.');
      if (error.code === '42501') throw new Error('Você não tem permissão para pedir o tour deste empreendimento.');
      throw new Error(`Não foi possível pedir o tour virtual: ${error.message}`);
    }
    return data as PedidoDoTour;
  },
};

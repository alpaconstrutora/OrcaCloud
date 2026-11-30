/**
 * Harness: DealModal DE PRODUÇÃO na aba Financeiro, como no print de 30/11/2026
 * (docs/planos/2026-11-30-negociacao-financeiro-subabas.md): locação de um salão,
 * mensal R$ 4.556,00, plano com a série antiga de 30 × R$ 4.560,00, locador pessoa
 * física. Rede stubada pelo roteiro Playwright (leitura → dados fixos; escrita abortada).
 *
 * `?tipo=SALE` abre uma venda com uma unidade e plano sinal + 24 mensais.
 */
import React from 'react';
import { createRoot } from 'react-dom/client';
import '../../../index.css';
import DealModal from '../../../components/DealModal';
import { ConfirmProvider } from '../../../components/ui/confirm';
import { montarPlanoNoNegocio } from '../../../utils/jurosParcelamento';

const tipo = (new URLSearchParams(location.search).get('tipo') || 'RENTAL') as 'SALE' | 'RENTAL';
const ORG = '00000000-0000-0000-0000-000000000000';

const locacao = () => ({
  type: 'RENTAL',
  units: [{ property_id: 'prop-0000-0000-0000-000000000001', value: 4556, is_primary: true }],
  property_id: 'prop-0000-0000-0000-000000000001',
  value: 4556,
  date: '2016-09-23',
  payment_method: 'INSTALLMENTS',
  locador_client_id: 'cli-0000-0000-0000-00000000000a',
  tributos_retidos: ['irrf'],
  // Série montada quando o mensal era 4.560 — o total gravado é 4.556 × 30.
  ...montarPlanoNoNegocio(
    { type: 'RENTAL', value: 4560, date: '2016-09-23' } as never,
    { entrada: 0, parcelas: 30, tipo: 'MENSAL', intervaloMeses: 1, primeiroVencimento: '2016-11-10', taxaMensal: 0, sistema: 'PRICE' },
    'h',
  ),
  contract_total_value: 136680,
});

const venda = () => ({
  type: 'SALE',
  units: [{ property_id: 'prop-0000-0000-0000-000000000001', value: 350000, is_primary: true }],
  property_id: 'prop-0000-0000-0000-000000000001',
  value: 350000,
  contract_total_value: 350000,
  date: '2026-11-30',
  payment_method: 'INSTALLMENTS',
  ...montarPlanoNoNegocio(
    { type: 'SALE', value: 350000, date: '2026-11-30', contract_total_value: 350000 } as never,
    { entrada: 50000, parcelas: 24, tipo: 'MENSAL', intervaloMeses: 1, primeiroVencimento: '2026-12-30', taxaMensal: 0, sistema: 'PRICE' },
    'v',
  ),
});

function Harness() {
  return (
    <div style={{ height: '100vh', position: 'relative' }}>
      <DealModal
        isOpen
        onClose={() => {}}
        defaultType={tipo}
        organizationId={ORG}
        initialTab="pagamento"
        initialData={{
          id: 'deal-0000-0000-0000-000000000001',
          organization_id: ORG,
          status: 'PROPOSTA',
          ...(tipo === 'RENTAL' ? locacao() : venda()),
        } as never}
      />
    </div>
  );
}

createRoot(document.getElementById('raiz')!).render(<ConfirmProvider><Harness /></ConfirmProvider>);

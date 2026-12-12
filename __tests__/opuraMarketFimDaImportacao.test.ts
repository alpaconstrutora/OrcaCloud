import { describe, it, expect } from 'vitest';
import { fimDaImportacao } from '../utils/opuraMarketImportacao';
import { MAX_RODADAS_SEGUIDAS } from '../supabase/functions/opura-market-import/logica';

/**
 * Fim de "Importar agora" (12/12/2026): a 1ª frase diz se acabou ou, se sobrou,
 * por quê e o que fazer — o usuário não adivinha quantas vezes clicar.
 */
const r = (adiados: number) => ({ novos: 3, detalhes: { buscados: 20, semDetalhe: 0, adiados, limite: 60 } }) as never;

describe('mensagem do fim de "Importar agora"', () => {
  it('fila zerada: importação concluída', () => {
    expect(fimDaImportacao('site_sulminas', 'Sul Minas', 14, 5, r(0)))
      .toMatch(/^Sul Minas: importação concluída, todos os anúncios do site foram lidos \(14 rodadas, 5 anúncios novos/);
  });

  it('sobrou porque a fila parou de andar: diz quantos, por quê e o que fazer', () => {
    const m = fimDaImportacao('site_sulminas', 'Sul Minas', 6, 0, r(6));
    expect(m.startsWith('Sul Minas: faltam 6 anúncios — a leitura parou de avançar (o site não entregou essas páginas)')).toBe(true);
    expect(m).toContain('Clique em "Importar agora" de novo mais tarde para continuar de onde parou');
  });

  it('sobrou porque bateu no teto de segurança', () => {
    expect(fimDaImportacao('site_arbo', 'Arbo', MAX_RODADAS_SEGUIDAS, 0, r(30)))
      .toContain(`passou de ${MAX_RODADAS_SEGUIDAS} rodadas seguidas e parou por segurança`);
  });

  it('Conexão 381 (uma rodada por clique) fica como era', () => {
    expect(fimDaImportacao('api_conexao381', 'Conexão 381', 1, 3, r(40))).toMatch(/^Conexão 381: Anúncios novos: 3/);
  });
});

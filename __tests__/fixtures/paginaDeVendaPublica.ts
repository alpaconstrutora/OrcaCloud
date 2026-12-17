/** A chave `pagina_de_venda` como os links públicos recebem (fn_pagina_de_venda_resposta, F2): dado fictício. */
export function paginaDeVendaPublicaBruta(over: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    formato: 'FACHADA_QUE_ACENDE', versao: 1, publicada: true, titulo: null,
    imagens: {
      noite: { url: 'https://x/noite.webp', url_celular: 'https://x/noite-m.webp' },
      acesa: { url: 'https://x/acesa.webp', url_celular: null },
      dia: null,
    },
    largura: 3840, altura: 2160,
    fachadas: [{ id: 'f1', tower_id: 't1', cantos: [{ x: 0.2, y: 0.2 }, { x: 0.8, y: 0.2 }, { x: 0.8, y: 0.8 }, { x: 0.2, y: 0.8 }], andar_de: 1, andar_ate: 1, colunas: 2, celulas: [['u101', 'u102']] }],
    paradas: ['u101'],
    unidades: [
      { id: 'u101', nome: '101', tipologia: 'Tipo 3', area_privativa: 98.5, andar: 1, quartos: 3, suites: 1, vagas: 2, situacao: 'disponivel', preco: 900000 },
      { id: 'u102', nome: '102', tipologia: 'Tipo 4', area_privativa: 120, andar: 1, quartos: 3, suites: 3, vagas: 2, situacao: 'vendida', preco: 1 },
    ],
    plantas: [{ tipologia_chave: 'tipo 3', imagem_url: 'https://x/tipo3.webp' }],
    ...over,
  };
}

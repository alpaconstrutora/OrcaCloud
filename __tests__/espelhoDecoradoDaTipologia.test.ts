/**
 * "VER DECORADO" POR TIPOLOGIA (Espelho de Vendas 3D, F8 — 10/11/2026): qual decorado a ficha da unidade mostra, em
 * que ordem, e o que falta para gravar um ambiente. Plano: docs/planos/2026-11-09-espelho-de-vendas-3d.md.
 */
import { describe, expect, it } from 'vitest';
import {
  MAXIMO_DE_AMBIENTES,
  decoradoDaUnidade,
  decoradoDoCadastro,
  decoradoParaAFicha,
  decoradosPorChave,
  problemaDoAmbiente,
  rotuloDoSelo,
  tourDoCadastro,
  type ImagemDoDecorado,
} from '../utils/espelhoDecoradoDaTipologia';

const img = (over: Partial<ImagemDoDecorado>): ImagemDoDecorado => ({
  empreendimento_id: 'E1',
  tipologia: 'Tipo 1',
  tipologia_chave: 'tipo 1',
  papel: 'AMBIENTE',
  legenda: 'Sala',
  ordem: 0,
  imagem_url: `https://x/${over.legenda ?? over.papel ?? 'img'}.jpg`,
  origem: 'ENVIADA',
  ...over,
});

describe('decoradoDaUnidade', () => {
  it('o corte vem primeiro, depois os ambientes na ordem cadastrada', () => {
    const porChave = decoradosPorChave([
      img({ legenda: 'Suíte', ordem: 1 }),
      img({ legenda: 'Sala', ordem: 0 }),
      img({ papel: 'CORTE', legenda: null, ordem: 0 }),
    ]);
    expect(decoradoDaUnidade(porChave, 'Tipo 1')!.imagens.map((i) => i.titulo)).toEqual(['Corte 3D mobiliado', 'Sala', 'Suíte']);
  });

  it('casa a tipologia sem acento, caixa nem espaço sobrando (a chave da F5)', () => {
    const porChave = decoradosPorChave([img({ tipologia: 'Cobertura Dúplex', tipologia_chave: 'cobertura duplex' })]);
    expect(decoradoDaUnidade(porChave, '  COBERTURA   duplex ')).not.toBeNull();
  });

  it('só ambientes, sem corte: a ficha mostra os ambientes', () => {
    const porChave = decoradosPorChave([img({ legenda: 'Varanda' })]);
    expect(decoradoDaUnidade(porChave, 'Tipo 1')!.imagens).toEqual([{ url: 'https://x/Varanda.jpg', titulo: 'Varanda', origem: 'ENVIADA', tipo: 'IMAGEM' }]);
  });

  it('só o corte, gerado pela Planta: o título padrão e a origem PLANTA', () => {
    const porChave = decoradosPorChave([img({ papel: 'CORTE', legenda: null, origem: 'PLANTA' })]);
    expect(decoradoDaUnidade(porChave, 'Tipo 1')!.imagens).toEqual([{ url: 'https://x/CORTE.jpg', titulo: 'Corte 3D mobiliado', origem: 'PLANTA', tipo: 'IMAGEM' }]);
  });

  it('tipologia sem decorado, ou unidade sem tipologia = null', () => {
    const porChave = decoradosPorChave([img({})]);
    expect(decoradoDaUnidade(porChave, 'Tipo 2')).toBeNull();
    expect(decoradoDaUnidade(porChave, null)).toBeNull();
    expect(decoradoDaUnidade(porChave, '')).toBeNull();
  });

  it('dois empreendimentos no mesmo prédio com a mesma tipologia: vale o primeiro, sem misturar os decorados', () => {
    const porChave = decoradosPorChave([img({ legenda: 'Sala A', empreendimento_id: 'E1' }), img({ legenda: 'Sala B', empreendimento_id: 'E2' })]);
    expect(decoradoDaUnidade(porChave, 'Tipo 1')!.imagens.map((i) => i.titulo)).toEqual(['Sala A']);
  });
});

describe('decoradoParaAFicha', () => {
  it('prédio sem decorado nenhum: a chave nem aparece (a ficha não fala em decorado)', () => {
    expect(decoradoParaAFicha(decoradosPorChave([]), 'Tipo 1')).toEqual({});
    expect('decorado' in decoradoParaAFicha(decoradosPorChave(null), 'Tipo 1')).toBe(false);
  });

  it('prédio com decorado, mas não desta tipologia: null (botão desligado com o motivo)', () => {
    expect(decoradoParaAFicha(decoradosPorChave([img({})]), 'Tipo 9')).toEqual({ decorado: null });
  });
});

describe('rotuloDoSelo', () => {
  it('imagem enviada é "Imagem ilustrativa"; o corte da Planta diz que o mobiliário é ilustrativo', () => {
    expect(rotuloDoSelo('ENVIADA')).toBe('Imagem ilustrativa');
    expect(rotuloDoSelo('PLANTA')).toBe('Gerado do projeto · mobiliário ilustrativo');
  });
});

describe('problemaDoAmbiente', () => {
  it('diz o que falta, na ordem em que se preenche', () => {
    expect(problemaDoAmbiente({ temArquivo: false, nome: '', ambientesJaGravados: 0 })).toBe('Escolha a imagem do ambiente.');
    expect(problemaDoAmbiente({ temArquivo: true, nome: '   ', ambientesJaGravados: 0 })).toBe('Dê o nome do ambiente (ex: Sala, Suíte).');
    expect(problemaDoAmbiente({ temArquivo: true, nome: 'x'.repeat(61), ambientesJaGravados: 0 })).toMatch(/passa de 60/);
    expect(problemaDoAmbiente({ temArquivo: true, nome: 'Suíte', ambientesJaGravados: 0 })).toBeNull();
  });

  it('com o máximo de ambientes, recusa antes de pedir a imagem', () => {
    expect(problemaDoAmbiente({ temArquivo: false, nome: '', ambientesJaGravados: MAXIMO_DE_AMBIENTES })).toMatch(/já tem 12 ambientes/);
  });
});

describe('decoradoDoCadastro', () => {
  it('separa o corte dos ambientes da tipologia escolhida, e ignora as outras', () => {
    const lista = [img({ papel: 'CORTE', legenda: null }), img({ legenda: 'Suíte', ordem: 1 }), img({ legenda: 'Sala', ordem: 0 }), img({ tipologia_chave: 'tipo 2', legenda: 'Outra' })];
    const d = decoradoDoCadastro(lista, 'tipo 1');
    expect(d.corte?.papel).toBe('CORTE');
    expect(d.ambientes.map((a) => a.legenda)).toEqual(['Sala', 'Suíte']);
    expect(decoradoDoCadastro(lista, 'tipo 3')).toEqual({ corte: null, ambientes: [] });
  });
});

describe('decorado do tour virtual (docs/planos/2026-11-28-tour-virtual.md)', () => {
  // O que o trabalhador gravou no Garden em 28/11/2026: por cômodo um AMBIENTE (acabado) e uma MAQUETE (cinza) de mesma
  // legenda, mais um PASSEIO (MP4). A ficha mostrava as 17 linhas como imagens — maquetes soltas e o vídeo quebrado.
  const COMODOS = ['Banheiro social', 'Sala de estar/jantar', 'Dormitório 2', 'Área de serviço', 'Circulação', 'Varanda', 'Cozinha', 'Dormitório 1'];
  const tour: ImagemDoDecorado[] = [
    ...COMODOS.flatMap((legenda, i) => [
      img({ papel: 'AMBIENTE', legenda, ordem: i + 1, origem: 'TOUR', imagem_url: `https://x/${i}_final.jpg` }),
      img({ papel: 'MAQUETE', legenda, ordem: i + 1, origem: 'TOUR', imagem_url: `https://x/${i}_cinza.jpg` }),
    ]),
    img({ papel: 'PASSEIO', legenda: 'Passeio · Sala de estar/jantar', ordem: 0, origem: 'TOUR', imagem_url: 'https://x/passeio.mp4' }),
  ];

  it('17 linhas viram 9 itens: o passeio primeiro (vídeo) e os 8 ambientes, cada um com a sua maquete', () => {
    const d = decoradoDaUnidade(decoradosPorChave(tour), 'Tipo 1')!;
    expect(d.imagens).toHaveLength(9);
    expect(d.imagens[0]).toMatchObject({ tipo: 'VIDEO', url: 'https://x/passeio.mp4', titulo: 'Passeio · Sala de estar/jantar' });
    expect(d.imagens.slice(1).every((i) => i.tipo === 'IMAGEM' && i.maqueteUrl?.endsWith('_cinza.jpg'))).toBe(true);
    expect(d.imagens.slice(1).map((i) => i.titulo)).toEqual(COMODOS);
    // nenhuma maquete solta e nenhum MP4 como imagem
    expect(d.imagens.some((i) => i.url.endsWith('_cinza.jpg'))).toBe(false);
    expect(d.imagens.filter((i) => i.url.endsWith('.mp4')).every((i) => i.tipo === 'VIDEO')).toBe(true);
  });

  it('cada maquete vai para o ambiente de MESMA legenda (não pela posição)', () => {
    const d = decoradoDaUnidade(decoradosPorChave(tour), 'Tipo 1')!;
    const cozinha = d.imagens.find((i) => i.titulo === 'Cozinha')!;
    expect(cozinha.url).toBe('https://x/6_final.jpg');
    expect(cozinha.maqueteUrl).toBe('https://x/6_cinza.jpg');
  });

  it('o tour tem o selo de gerado do projeto; ambiente enviado não ganha maquete de mesmo nome do tour', () => {
    expect(rotuloDoSelo('TOUR')).toBe('Gerado do projeto · mobiliário ilustrativo');
    const misto = [...tour, img({ papel: 'AMBIENTE', legenda: 'Cozinha', origem: 'ENVIADA', ordem: 20, imagem_url: 'https://x/render.jpg' })];
    const enviada = decoradoDaUnidade(decoradosPorChave(misto), 'Tipo 1')!.imagens.find((i) => i.url === 'https://x/render.jpg')!;
    expect(enviada.origem).toBe('ENVIADA');
    expect(enviada.maqueteUrl).toBeUndefined();
  });

  it('papel desconhecido (banco mais novo que o código) não vira imagem', () => {
    const estranho = img({ papel: 'OUTRO' as unknown as ImagemDoDecorado['papel'], legenda: 'X', imagem_url: 'https://x/x.bin' });
    expect(decoradoDaUnidade(decoradosPorChave([estranho]), 'Tipo 1')).toBeNull();
  });

  it('o cadastro não lista o tour (quem gera é a Planta) e o tour não ocupa vaga de ambiente enviado', () => {
    const lista = [...tour, img({ legenda: 'Sala', origem: 'ENVIADA' })];
    const d = decoradoDoCadastro(lista, 'tipo 1');
    expect(d.ambientes.map((a) => a.origem)).toEqual(['ENVIADA']);
  });
});

describe('aprovação do tour antes de publicar (T7, 28/11/2026)', () => {
  // Duas gerações do tour da Tipo 1: P1 aprovada (no ar, a Cozinha foi ocultada) e P2 recém-entregue (toda oculta).
  const geracao = (pedido: string, publicado: (legenda: string) => boolean, criado: string) => [
    ...['Sala', 'Cozinha'].flatMap((legenda, i) => [
      img({ id: `${pedido}-a-${legenda}`, papel: 'AMBIENTE', legenda, ordem: i + 1, origem: 'TOUR', tour_pedido_id: pedido, publicado: publicado(legenda), created_at: criado, imagem_url: `https://x/${pedido}_${legenda}.jpg` }),
      img({ id: `${pedido}-m-${legenda}`, papel: 'MAQUETE', legenda, ordem: i + 1, origem: 'TOUR', tour_pedido_id: pedido, publicado: publicado(legenda), created_at: criado, imagem_url: `https://x/${pedido}_${legenda}_cinza.jpg` }),
    ]),
    img({ id: `${pedido}-p`, papel: 'PASSEIO', legenda: 'Passeio', ordem: 0, origem: 'TOUR', tour_pedido_id: pedido, publicado: publicado('Passeio'), created_at: criado, imagem_url: `https://x/${pedido}.mp4` }),
  ];
  const P1 = geracao('P1', (l) => l !== 'Cozinha', '2026-11-28T10:00:00Z');
  const P2 = geracao('P2', () => false, '2026-11-28T18:00:00Z');

  it('a ficha só mostra o que está no ar: a geração aprovada, sem o item ocultado, e nada da geração nova', () => {
    const d = decoradoDaUnidade(decoradosPorChave([...P1, ...P2]), 'Tipo 1')!;
    expect(d.imagens.map((i) => i.url)).toEqual(['https://x/P1.mp4', 'https://x/P1_Sala.jpg']);
    expect(d.imagens[1].maqueteUrl).toBe('https://x/P1_Sala_cinza.jpg');
  });

  it('só a geração nova (nada aprovado ainda) = a ficha não tem decorado', () => {
    expect(decoradoDaUnidade(decoradosPorChave(P2), 'Tipo 1')).toBeNull();
  });

  it('linha sem o campo publicado (RPC dos portais, que já filtra no banco) continua aparecendo', () => {
    const daRpc = P1.map(({ publicado: _p, ...resto }) => resto);
    expect(decoradoDaUnidade(decoradosPorChave(daRpc), 'Tipo 1')!.imagens).toHaveLength(3);
  });

  it('com vídeo próprio, a ficha mostra o próprio e não o passeio gerado', () => {
    const proprio = img({ id: 'V', papel: 'PASSEIO', legenda: 'Passeio', origem: 'ENVIADA', imagem_url: 'https://x/proprio.mp4' });
    const d = decoradoDaUnidade(decoradosPorChave([...P1, proprio]), 'Tipo 1')!;
    expect(d.imagens.filter((i) => i.tipo === 'VIDEO').map((i) => i.url)).toEqual(['https://x/proprio.mp4']);
  });

  it('o cadastro vê as gerações (a mais nova primeiro), cada ambiente com a sua maquete, e o vídeo próprio', () => {
    const proprio = img({ id: 'V', papel: 'PASSEIO', legenda: 'Passeio', origem: 'ENVIADA', imagem_url: 'https://x/proprio.mp4' });
    const t = tourDoCadastro([...P1, ...P2, proprio, img({ legenda: 'Sala', origem: 'ENVIADA' })], 'tipo 1');
    expect(t.geracoes.map((g) => [g.pedidoId, g.noAr])).toEqual([['P2', false], ['P1', true]]);
    expect(t.geracoes[1].passeio?.id).toBe('P1-p');
    expect(t.geracoes[1].ambientes.map((a) => [a.ambiente.id, a.maquete?.id])).toEqual([['P1-a-Sala', 'P1-m-Sala'], ['P1-a-Cozinha', 'P1-m-Cozinha']]);
    expect(t.videoProprio?.id).toBe('V');
    expect(tourDoCadastro(P1, 'tipo 2')).toEqual({ geracoes: [], videoProprio: null });
  });
});

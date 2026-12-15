/**
 * Serviço da página de venda (docs/planos/2026-12-15-pagina-de-venda.md, F1): o caminho no bucket começa pela org
 * (exigência das policies), o envio que falha no meio não deixa arquivo órfão e a gravação sem linha devolvida (RLS)
 * vira erro em vez de "salvo".
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';

const st = vi.hoisted(() => ({
  upsertFile: vi.fn(async () => undefined),
  remove: vi.fn(async () => undefined),
  getPublicUrl: vi.fn((_b: string, p: string) => `https://publico/${p}`),
}));
const db = vi.hoisted(() => ({ resposta: { data: [] as unknown[], error: null as unknown } }));

vi.mock('../services/storageService', () => ({ storageService: st }));
vi.mock('../lib/supabase', () => {
  const cadeia: Record<string, unknown> = {};
  for (const m of ['from', 'update', 'eq', 'select']) cadeia[m] = vi.fn(() => cadeia);
  cadeia.then = (ok: (v: unknown) => unknown) => Promise.resolve(db.resposta).then(ok);
  return { supabase: cadeia };
});
vi.mock('../utils/imagemParaWebp', async (orig) => ({
  ...(await orig<typeof import('../utils/imagemParaWebp')>()),
  reduzirImagem: vi.fn(async (_f: unknown, max: number) => ({ blob: new Blob(['x']), extensao: 'webp', largura: Math.min(3840, max), altura: Math.min(2160, max * 9 / 16) })),
}));

import { caminhosDaPagina, paginaDeVendaService } from '../services/paginaDeVendaService';
import { paginaVazia } from '../utils/paginaDeVenda/fachadaQueAcende';

const PNG = new File(['x'], 'fachada.png', { type: 'image/png' });

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubGlobal('createImageBitmap', vi.fn(async () => ({ width: 3840, height: 2160, close: vi.fn() })));
});

describe('enviarImagem', () => {
  it('sobe as duas versões sob a org do empreendimento e devolve o tamanho da grande', async () => {
    const r = await paginaDeVendaService.enviarImagem('org1', 'emp1', PNG);
    const caminhos = st.upsertFile.mock.calls.map(c => c[1] as string);
    expect(caminhos).toHaveLength(2);
    expect(caminhos[0]).toMatch(/^org1\/emp1\/pagina-de-venda\/[0-9a-f-]+\.webp$/);
    expect(caminhos[1]).toBe(caminhos[0].replace('.webp', '-m.webp'));
    expect(r).toMatchObject({ largura: 3840, altura: 2160, imagem: { path: caminhos[0], path_celular: caminhos[1] } });
  });

  it('a versão do celular falhou: apaga a grande que já subiu', async () => {
    st.upsertFile.mockResolvedValueOnce(undefined).mockRejectedValueOnce(new Error('rede'));
    await expect(paginaDeVendaService.enviarImagem('org1', 'emp1', PNG)).rejects.toThrow('rede');
    expect(st.remove).toHaveBeenCalledWith('empreendimento-midia', [st.upsertFile.mock.calls[0][1]]);
  });

  it('recusa arquivo que não é imagem antes de subir', async () => {
    await expect(paginaDeVendaService.enviarImagem('org1', 'emp1', new File(['x'], 'a.pdf', { type: 'application/pdf' }))).rejects.toThrow(/JPG, PNG ou WEBP/);
    expect(st.upsertFile).not.toHaveBeenCalled();
  });
});

describe('gravar', () => {
  it('sem linha devolvida (RLS) é erro, não "salvo"', async () => {
    db.resposta = { data: [], error: null };
    await expect(paginaDeVendaService.gravar('emp1', paginaVazia())).rejects.toThrow(/não está ao seu alcance/);
  });

  it('devolve o que ficou no banco, lido com tolerância', async () => {
    db.resposta = { data: [{ pagina_de_venda: null }], error: null };
    await expect(paginaDeVendaService.gravar('emp1', null)).resolves.toBeNull();
  });
});

describe('caminhosDaPagina', () => {
  it('lista os caminhos das imagens gravadas (grande e celular)', () => {
    const p = paginaVazia();
    p.imagens.noite = { url: 'u', path: 'a.webp', url_celular: 'um', path_celular: 'a-m.webp' };
    expect(caminhosDaPagina(p)).toEqual(['a.webp', 'a-m.webp']);
    expect(caminhosDaPagina(null)).toEqual([]);
  });
});

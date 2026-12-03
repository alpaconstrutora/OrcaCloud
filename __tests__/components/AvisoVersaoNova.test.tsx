// @vitest-environment jsdom
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { AvisoVersaoNova } from '../../components/AvisoVersaoNova';
import { bundleCarregado, bundleDoHtml, bundleNovoNoAr } from '../../lib/versaoNoAr';

/**
 * "Nova versão no ar — recarregar" (01/12/2026).
 *
 * Nasceu de um caso real: duas correções da Planta Inteligente no ar e o
 * usuário, DEPOIS de recarregar, importou com o código antigo — a recarga
 * automática só existe quando o service worker troca. Aqui a aba pergunta ao
 * servidor qual bundle está no ar e compara com o que carregou.
 */
const html = (bundle: string) =>
  `<!doctype html><html><head><script type="module" crossorigin src="${bundle}"></script></head></html>`;

const carregarBundle = (src: string) => {
  const s = document.createElement('script');
  s.src = src;
  document.head.appendChild(s);
};

const servidorResponde = (corpo: string, ok = true) =>
  vi.spyOn(globalThis, 'fetch').mockResolvedValue({ ok, text: async () => corpo } as Response);

beforeEach(() => {
  document.head.innerHTML = '';
  sessionStorage.clear();
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe('versaoNoAr', () => {
  it('lê o bundle de entrada do HTML e o desta aba', () => {
    expect(bundleDoHtml(html('/assets/index-DCbc5ML2.js'))).toBe('/assets/index-DCbc5ML2.js');
    expect(bundleDoHtml('<html>erro</html>')).toBeNull();
    carregarBundle('https://orcacloud.vercel.app/assets/index-Ab_1-x.js');
    expect(bundleCarregado()).toBe('/assets/index-Ab_1-x.js');
  });

  it('avisa só quando o bundle do ar é OUTRO', async () => {
    servidorResponde(html('/assets/index-NOVO.js'));
    expect(await bundleNovoNoAr('/assets/index-VELHO.js')).toBe('/assets/index-NOVO.js');
    servidorResponde(html('/assets/index-VELHO.js'));
    expect(await bundleNovoNoAr('/assets/index-VELHO.js')).toBeNull();
  });

  it('na dúvida não avisa: dev (sem bundle), sem rede, resposta de erro', async () => {
    const f = servidorResponde(html('/assets/index-NOVO.js'));
    expect(await bundleNovoNoAr(null)).toBeNull();
    expect(f).not.toHaveBeenCalled();
    servidorResponde('', false);
    expect(await bundleNovoNoAr('/assets/index-VELHO.js')).toBeNull();
    vi.spyOn(globalThis, 'fetch').mockRejectedValue(new TypeError('offline'));
    expect(await bundleNovoNoAr('/assets/index-VELHO.js')).toBeNull();
  });

  it('⚠️ pergunta ao servidor SEM cache do navegador', async () => {
    const f = servidorResponde(html('/assets/index-NOVO.js'));
    await bundleNovoNoAr('/assets/index-VELHO.js');
    expect(f.mock.calls[0][1]).toMatchObject({ cache: 'no-store' });
  });
});

describe('AvisoVersaoNova', () => {
  const montarComVersaoNova = async () => {
    vi.useFakeTimers();
    carregarBundle('/assets/index-VELHO.js');
    servidorResponde(html('/assets/index-NOVO.js'));
    render(<AvisoVersaoNova />);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(15_000);
    });
  };

  it('aparece com "Recarregar" quando há versão nova', async () => {
    await montarComVersaoNova();
    expect(screen.getByTestId('aviso-versao-nova')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Recarregar' })).toBeTruthy();
  });

  it('"Depois" some com o aviso e não volta para a MESMA versão', async () => {
    await montarComVersaoNova();
    fireEvent.click(screen.getByRole('button', { name: 'Depois' }));
    expect(screen.queryByTestId('aviso-versao-nova')).toBeNull();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(10 * 60 * 1000);
    });
    expect(screen.queryByTestId('aviso-versao-nova')).toBeNull();
  });

  it('voltar para a aba logo depois de perguntar NÃO pergunta de novo (cota de requisições, 03/12)', async () => {
    vi.useFakeTimers();
    carregarBundle('/assets/index-IGUAL.js');
    const f = servidorResponde(html('/assets/index-IGUAL.js'));
    render(<AvisoVersaoNova />);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(15_000);
    });
    expect(f).toHaveBeenCalledTimes(1);
    await act(async () => {
      document.dispatchEvent(new Event('visibilitychange'));
      await vi.advanceTimersByTimeAsync(60_000);
      document.dispatchEvent(new Event('visibilitychange'));
    });
    expect(f).toHaveBeenCalledTimes(1);
  });

  it('não aparece quando a aba já está na versão do ar', async () => {
    vi.useFakeTimers();
    carregarBundle('/assets/index-IGUAL.js');
    servidorResponde(html('/assets/index-IGUAL.js'));
    render(<AvisoVersaoNova />);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(15_000);
    });
    expect(screen.queryByTestId('aviso-versao-nova')).toBeNull();
  });
});

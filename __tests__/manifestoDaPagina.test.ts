// @vitest-environment jsdom
import { describe, it, expect, beforeEach } from 'vitest';
import { trocarManifesto } from '../lib/manifestoDaPagina';
import { ehAparelhoApple } from '../lib/instalarPortal';

const href = () => document.querySelector('link[rel="manifest"]')?.getAttribute('href') ?? null;

beforeEach(() => {
    document.head.innerHTML = '<link rel="manifest" href="/manifest.webmanifest">';
});

describe('trocarManifesto', () => {
    it('troca o manifest do build e volta a ele', () => {
        const volta = trocarManifesto('/portal-cliente.webmanifest');
        expect(href()).toBe('/portal-cliente.webmanifest');
        volta();
        expect(href()).toBe('/manifest.webmanifest');
    });

    it('null tira o manifest (iPhone guarda o endereço da página) e a volta o recoloca', () => {
        const volta = trocarManifesto(null);
        expect(href()).toBeNull();
        volta();
        expect(href()).toBe('/manifest.webmanifest');
    });

    it('sem manifest na página, cria; a volta tira de novo', () => {
        document.head.innerHTML = '';
        const volta = trocarManifesto('/pro.webmanifest');
        expect(href()).toBe('/pro.webmanifest');
        volta();
        expect(href()).toBeNull();
    });
});

describe('ehAparelhoApple', () => {
    it('iPhone e iPad (inclusive o que se apresenta como Mac); Android não', () => {
        expect(ehAparelhoApple({ userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)', platform: 'iPhone', maxTouchPoints: 5 })).toBe(true);
        expect(ehAparelhoApple({ userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', platform: 'MacIntel', maxTouchPoints: 5 })).toBe(true);
        expect(ehAparelhoApple({ userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', platform: 'MacIntel', maxTouchPoints: 0 })).toBe(false);
        expect(ehAparelhoApple({ userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 8)', platform: 'Linux armv8l', maxTouchPoints: 5 })).toBe(false);
    });
});

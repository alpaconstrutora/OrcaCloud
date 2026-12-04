import { describe, expect, it } from 'vitest';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';

/**
 * Catraca: ação que só aparece ao passar o mouse precisa de `sem-mouse:` (04/12/2026).
 *
 * No Tailwind v4, `group-hover:` só existe sob `@media (hover: hover)`. No tablet e no celular, a
 * ação escrita como `opacity-0 group-hover:opacity-100` nunca aparecia — e seguia recebendo o toque,
 * invisível: no Diário de Reformas, tocar a foto a apagava. A medição de Minhas tarefas achou 17
 * dessas por tela. Ação assim leva `sem-mouse:opacity-100` (variante em index.css; guia §15.1).
 *
 * DECORATIVO é a lista fechada do que pode continuar só no mouse: camada escura sobre foto/vídeo,
 * ícone de "ampliar", dica flutuante. Cada entrada diz por quê. Número maior que o achado = baixe.
 * Plano: docs/planos/2026-12-04-tablet-responsivo.md (item 7).
 */
const DECORATIVO: Record<string, { qtd: number; porque: string }> = {
    'components/LoginGateway.tsx': { qtd: 1, porque: 'seta "Entrar" que desliza no card — o card inteiro é o botão' },
    'components/investor/ApresentacaoDaOportunidade.tsx': { qtd: 1, porque: 'ícone de ampliar sobre a foto; a foto é o botão (e tem group-focus-visible)' },
    'components/investor/PhotoGallery.tsx': { qtd: 1, porque: 'ícone de lupa sobre a foto; a foto é o botão' },
    'components/ClientArea.tsx': { qtd: 1, porque: 'camada escura com ícone de câmera sobre a foto do diário' },
    'components/ContractDetailView.tsx': { qtd: 1, porque: 'camada escura com ícone de vídeo sobre a miniatura' },
    'components/ProjectGallery.tsx': { qtd: 1, porque: 'degradê sob os controles (os controles têm sem-mouse)' },
    'components/SupplyChainOrderDetails.tsx': { qtd: 1, porque: '"Ver em tamanho real" sobre a foto; o link é a foto inteira' },
    'components/schedule/ScheduleGantt.tsx': { qtd: 2, porque: 'dicas flutuantes (pointer-events-none) das barras do Gantt' },
    'components/LaborBIAnalytics.tsx': { qtd: 1, porque: 'dica flutuante do gráfico' },
};

const SO_NO_HOVER = /opacity-0[^"'`]*group-hover(?:\/[\w-]+)?:opacity-100|hidden group-hover(?:\/[\w-]+)?:flex/;

function tsx(dir: string): string[] {
    return readdirSync(dir).flatMap((nome) => {
        const p = path.join(dir, nome);
        if (statSync(p).isDirectory()) return tsx(p);
        return p.endsWith('.tsx') ? [p] : [];
    });
}

function achados(): Record<string, string[]> {
    const raiz = path.resolve(__dirname, '..');
    const r: Record<string, string[]> = {};
    for (const p of tsx(path.join(raiz, 'components'))) {
        const rel = path.relative(raiz, p).split(path.sep).join('/');
        readFileSync(p, 'utf8').split(/\r?\n/).forEach((linha, i) => {
            if (SO_NO_HOVER.test(linha) && !linha.includes('sem-mouse:')) (r[rel] ??= []).push(`${rel}:${i + 1}`);
        });
    }
    return r;
}

describe('ação só no hover (toque)', () => {
    const r = achados();

    it('nenhuma ação nova que só aparece com o mouse', () => {
        const novos = Object.entries(r)
            .filter(([arq, linhas]) => linhas.length > (DECORATIVO[arq]?.qtd ?? 0))
            .flatMap(([, linhas]) => linhas);
        expect(novos, 'Ação com opacity-0 + group-hover sem `sem-mouse:opacity-100` (ver index.css). Se for só enfeite, justifique em DECORATIVO.').toEqual([]);
    });

    it('a lista DECORATIVO não sobra (baixe o número quando um enfeite sair)', () => {
        const sobrando = Object.entries(DECORATIVO)
            .filter(([arq, { qtd }]) => (r[arq]?.length ?? 0) < qtd)
            .map(([arq, { qtd }]) => `${arq}: lista ${qtd}, achado ${r[arq]?.length ?? 0}`);
        expect(sobrando).toEqual([]);
    });

    it('a variante sem-mouse existe no CSS global', () => {
        const css = readFileSync(path.resolve(__dirname, '..', 'index.css'), 'utf8');
        expect(css).toMatch(/@custom-variant sem-mouse \(@media \(hover: none\)\);/);
    });
});

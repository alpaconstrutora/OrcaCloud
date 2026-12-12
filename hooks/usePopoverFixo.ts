import { useLayoutEffect, useState } from 'react';

/**
 * Menu que abre ABAIXO do seu botão, posicionado pela TELA (`position: fixed`), e não pelo pai.
 *
 * ─── POR QUE (11/12/2026, Planta no tablet) ────────────────────────────────
 *
 * No dedo, as linhas do ribbon da Planta viram UMA linha que rola de lado (no tablet elas
 * empilhavam 6–7 linhas e o desenho ficava com 10 % da tela). Só que um pai com
 * `overflow-x: auto` também recorta no eixo Y — o CSS não deixa um eixo rolar e o outro
 * vazar — e o menu `absolute top-full` abria CORTADO dentro da faixa. Posicionado pela tela,
 * ele não pertence ao recorte de ninguém.
 *
 * O menu nasce invisível na 1ª pintura: a largura dele só existe depois de montado, e é ela que
 * diz se cabe começando na borda do botão ou se precisa recuar para não sair da janela.
 * Acompanha a rolagem (de qualquer pai, por isso a captura) e o redimensionar.
 */
export function usePopoverFixo(
    aberto: boolean,
    ancora: React.RefObject<HTMLElement | null>,
    popover: React.RefObject<HTMLElement | null>,
): React.CSSProperties | undefined {
    const [pos, setPos] = useState<{ left: number; top: number; maxHeight: number } | null>(null);
    useLayoutEffect(() => {
        if (!aberto) {
            setPos(null);
            return;
        }
        const calcular = () => {
            const a = ancora.current?.getBoundingClientRect();
            if (!a) return;
            const largura = popover.current?.offsetWidth ?? 0;
            const top = a.bottom + 4;
            // Não passa do pé da janela: o que sobrar rola por dentro (nenhum destes menus tem submenu).
            setPos({ left: Math.max(8, Math.min(a.left, window.innerWidth - largura - 8)), top, maxHeight: Math.max(160, window.innerHeight - top - 8) });
        };
        calcular();
        window.addEventListener('resize', calcular);
        window.addEventListener('scroll', calcular, true);
        return () => {
            window.removeEventListener('resize', calcular);
            window.removeEventListener('scroll', calcular, true);
        };
    }, [aberto, ancora, popover]);
    if (!aberto) return undefined;
    return { position: 'fixed', left: pos?.left ?? 0, top: pos?.top ?? 0, maxHeight: pos?.maxHeight, overflowY: 'auto', visibility: pos ? undefined : 'hidden' };
}

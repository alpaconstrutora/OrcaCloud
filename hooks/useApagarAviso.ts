import React from 'react';

/**
 * Apaga o aviso da tela depois de `ms` — com o temporizador preso à tela.
 *
 *   const [notification, setNotification] = useState<…>(null);
 *   const apagarAvisoEm = useApagarAviso(setNotification);
 *   …
 *   setNotification({ message, type });
 *   apagarAvisoEm(4500);
 *
 * Por que existe (08/12/2026): 58 telas faziam `setTimeout(() => setNotification(null), 4500)`
 * solto. Quando a tela fechava antes do prazo, o temporizador disparava um setState sem tela —
 * na suíte, depois do teste terminar, o que derrubou a CI do `main` (Assembleia, #993; Usuários da
 * organização, #1000) com "window is not defined" — sem nenhum teste falhar. Aqui:
 *   - fechar a tela cancela o temporizador;
 *   - um aviso novo cancela o temporizador do anterior (antes, o prazo do aviso velho apagava o
 *     novo antes da hora).
 * A trava `__tests__/avisoTemporizadorGuard.test.ts` impede o padrão solto de voltar.
 */
export function useApagarAviso<T>(
    setAviso: React.Dispatch<React.SetStateAction<T | null>>,
): (ms: number) => void {
    const timer = React.useRef<ReturnType<typeof setTimeout> | null>(null);
    React.useEffect(() => () => {
        if (timer.current) clearTimeout(timer.current);
    }, []);
    return React.useCallback((ms: number) => {
        if (timer.current) clearTimeout(timer.current);
        timer.current = setTimeout(() => {
            timer.current = null;
            setAviso(null);
        }, ms);
    }, [setAviso]);
}

# Sub-abas (TabsBar nível 2) numa faixa cinza — app inteiro

## Pedido original (30/11/2026)

> aplique uma cor (cinza)  na barra de subabas para melhorar o ux.
> abra um localhost para verificacao antes de publicar

Ajustes conferidos pelo usuário no localhost (http://127.0.0.1:3120, mesma sessão):

> veja print a cor cinza ficou longe dos cantos. talvez seguir o espaçamento da barra de avas

> cantos arrendondados embaixo também para ficar padroanizado com a barra de abas logo acima?

> aprovado ! publique o cinza para todas as telas com sub-abas

## O que muda

- `components/ui/TabsBar.tsx`, `nivel={2}`: faixa `bg-gray-100 px-4 rounded-[10px]`, sem a linha de base
  (`border-b`); o traço da aba ativa passa a `after:bottom-0` (dentro da faixa). Vale para as 16 telas com sub-abas.
- `components/empreendimento/TowerEditor.tsx`: a faixa a 8 px das bordas do card (`-mx-2 mt-1`), como o trilho de cima.
- Guia §19.1.1: linha "Navegação nível 2" descreve a faixa.

*Pronto quando:* Vitest `TowerEditorSubAbas` e `AreasComunsSecao` passam; tsc limpo; `check-ui-standard.sh` limpo;
usuário aprovou no localhost. ✅

## Estado
- [x] Código, verificação automática e conferência do usuário no localhost (Torres & Unidades)
- [ ] Publicação
- ⏳ Recuo de 8 px só em Torres & Unidades; nas outras 15 telas a faixa segue o respiro do card de cada uma (não
  conferidas uma a uma).

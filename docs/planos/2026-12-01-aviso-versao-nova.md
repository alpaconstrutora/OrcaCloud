# Aviso "nova versão no ar — recarregar" (01/12/2026)

## Pedido original

Oferta feita ao usuário depois de a importação de DXF das 23:34 sair com o código antigo, mesmo
após recarregar: "Posso fazer o app mostrar um aviso "nova versão disponível — recarregar" quando
detectar a atualização. Não recarregaria sozinho, para não perder uma planta em edição. Quer que
eu faça?"

Resposta do usuário: "sim"

## Causa medida

- Correções da Planta Inteligente no ar às 21:43 (#899) e 22:22 (#903) UTC; o domínio servia
  bc6edee (contém as duas). Às 23:31 e às 23:34 o usuário importou e as plantas saíram do código
  antigo — a parede que o #899 move estava na posição antiga (150 mm em y=31890) no banco.
- A recarga automática de `index.tsx` só dispara no `controllerchange` (SW novo). Se o SW não
  troca, ou a página vem do cache de navegação (NetworkFirst, 4 s), a aba fica no código velho.

## Decisão

- `lib/versaoNoAr.ts`: `fetch('/', no-store)` e compara o `index-*.js` do ar com o desta aba.
  Na dúvida (dev, sem rede, erro) não avisa.
- `components/AvisoVersaoNova.tsx`, montado no `App.tsx` ao lado do `PWAInstallPrompt`: checa 15 s
  após abrir, a cada 10 min e ao voltar para a aba. Não recarrega sozinho. "Recarregar" apaga o
  cache de navegação antes; "Depois" vale só para aquela versão.

## Pronto quando

- [x] Testes (`__tests__/components/AvisoVersaoNova.test.tsx`).
- [ ] Conferido no ar: aba aberta antes de um deploy mostra o aviso e recarrega na versão nova.

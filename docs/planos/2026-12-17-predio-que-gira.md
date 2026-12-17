# Página de venda — 2º formato "Prédio que gira" (3 variantes)

## Pedido (literal)

17/12/2026, com um reel do Instagram (perfil wearebrand.w, "Websites in 2027"): *"Assista esse vídeo para nossa segunda
opção para o usuário escolher."*

Ao perguntar de onde vêm os ângulos do prédio (vistas fixas, vídeo de giro 360° ou prédio 3D do app), a resposta foi:
*"Fazer as 3 opções"*.

Continua o plano `docs/planos/2026-12-15-pagina-de-venda.md` (formato 1 "Fachada que acende", no ar: #1127, #1164).

## O que o reel mostra (visto quadro a quadro em 17/12)

- Tela dividida: à esquerda um painel com a lista de unidades e filtros; escolhida uma unidade, o painel vira a ficha
  (miniatura da planta/foto). À direita, o render fotográfico do prédio em tela grande.
- As unidades ficam pintadas sobre a imagem pela situação (verde = disponível). Passando o mouse numa unidade, um
  cartão com miniatura e selo da situação.
- O prédio gira: a câmera passa por várias faces e a pintura acompanha cada ângulo.

## Decisões

1. **Três formatos no catálogo, uma casca só.** `GIRO_VISTAS` ("Prédio que gira — vistas"), `GIRO_VIDEO` ("Prédio que
   gira — vídeo 360°"), `GIRO_3D` ("Prédio que gira — 3D"). O gestor escolhe um deles na lista da aba "Página de
   venda", como escolhe a "Fachada que acende". Uma página por empreendimento (a coluna de hoje).
2. **A casca comum** (o que muda entre as três é só o "palco" do giro):
   - painel com a lista de unidades e filtros (situação, tipologia, quartos; preço só quando alguma unidade mostra preço);
   - ficha da unidade (planta da tipologia, área, quartos/suítes, vagas, situação, valor pela regra D13; sem preço,
     "sob consulta");
   - lista e palco ligados nos dois sentidos: escolher na lista destaca no prédio (e gira até uma vista em que ela
     aparece); tocar no prédio abre a ficha;
   - pintura por situação, cartão ao passar o mouse (no celular, o toque abre a ficha direto);
   - no celular o painel vira gaveta embaixo; `prefers-reduced-motion` sem giro automático.
3. **Situação e preço** pela mesma regra dos links (D13 + "Exibir preço"; no link do comprador, unidade que o corretor
   não vê sai indisponível) — o miolo `fn_pagina_de_venda_resposta` ganha as chaves de cada formato, com lista
   explícita.
4. **Vistas fixas:** de 2 a 8 imagens da mesma torre; cada uma com as suas fachadas marcadas no editor de hoje
   (`MarcarFachada`, várias fachadas por imagem). Setas e arrasto trocam de vista com fusão.
5. **Vídeo 360°:** o gestor sobe um vídeo do render dando a volta no prédio; o navegador tira os quadros (a cada
   ~5°, WebP em dois tamanhos). O gestor marca as fachadas em quadros-chave; o app interpola os cantos entre eles e
   mostra a prévia quadro a quadro para conferir; corrigir um quadro o transforma em chave. Arrastar gira; sem toque,
   gira devagar até a primeira interação.
6. **3D:** o prédio do Espelho de Vendas (torres, forma das unidades da Planta quando há). O `Espelho3D` ganha seleção
   controlada de fora; a casca usa a cena dele sem a lista por andar própria. A apresentação ao investidor passa a
   receber a estrutura da torre só para este formato.

## Fases (uma por PR)

### P0 — a casca comum + o palco 3D (mostrar ao usuário antes da P1)
- [x] `utils/paginaDeVenda/predioQueGira.ts` (puro): filtros, contagens, ordem da lista, resumo. ("Unidade → vista em que
  aparece" passou para a P1, que é onde existem vistas.)
- [x] `components/paginaDeVenda/PredioQueGira.tsx`: painel + ficha + palco por props. No celular, em vez de gaveta: palco
  em cima, painel embaixo, e o toque no prédio rola até a ficha (depois do fim do toque; durante o gesto o navegador
  ignora a rolagem).
- [x] Palco 3D (`PalcoDoPredio3D.tsx`): `Espelho3DCena` ganhou `foraDoFiltro` (esmaece) e `girarSozinho` (para no 1º
  toque; desligado com movimento reduzido); sem as props novas a cena é a de antes.
- [x] Harness (`?giro3d=`) com, fora do repo, o Garden (2 torres, 64 unidades, 8 plantas); vídeos computador e celular.
  - **Pronto quando** a lista filtra, a escolha na lista destaca no 3D e o toque no 3D abre a ficha, no computador e no
    celular emulado, com 0 erro de console.

### P1 — vistas fixas
- [ ] Palco de vistas (imagem + polígonos das células por vista, fusão na troca).
- [ ] Editor na aba (imagens, `MarcarFachada` por vista, ordem das vistas), gravação no formato `GIRO_VISTAS`.
- [ ] Miolo SQL e os dois links com o formato.

### P2 — vídeo 360°
- [ ] Quadros do vídeo no navegador; quadros-chave, interpolação e prévia; gravação `GIRO_VIDEO`.
- [ ] Palco de vídeo (arrasto troca quadro, giro automático), miolo SQL e links.

### P3 — 3D nos links e no editor
- [ ] Editor (escolher torre e conferir a forma), miolo SQL com a estrutura da torre, os dois links.

### Caso real
- [ ] O usuário configura o Garden em cada variante (precisa de: 4–8 renders de ângulos diferentes; um vídeo de render
  girando 360°; o 3D já existe).

## Estado

- Plano escrito (17/12).
- P0 pronta na frente (17/12): 0 erro de console nos dois tamanhos; filtro, lista → destaque no 3D, toque no 3D →
  ficha; tsc 0; check-ui limpo; testes vizinhos 152/152. Falta o usuário ver os vídeos antes da P1.

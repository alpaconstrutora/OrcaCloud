# Página de venda configurável — formato "Fachada que acende"

## Pedido original

> implemente de forma que esse formato seja editavel para outros imoveis também, onde o usuário entra com dados de
> quantas pavimentos e quantos apartamentos, e sobe as imagens. Assim temos um produtos configurável e o usuário pode
> escolher em uma lista este e outros que iremos criar.

Sessão 96585c1d · 15/12/2026. Veio depois da prova da primeira cena: a fachada de um empreendimento real abre de dia,
a noite cai pela rolagem e os apartamentos de frente acendem um a um, cada um com o seu cartão. A prova ficou fora do
repositório (render e dados de cliente) e tinha tudo como constante: pixels das janelas, as unidades e os textos.

## Decisões tomadas com o usuário

| Data | Pergunta | Resposta |
|---|---|---|
| 15/12 | Onde a página mora e quem a recebe? | Nos dois links públicos: o do comprador (`/espelho/<token>`) e a apresentação ao investidor (`/apresentacao/<token>`). Configura uma vez, no Empreendimento. |
| 15/12 | Num prédio grande, quais apartamentos param a rolagem com cartão? | O gestor escolhe. Já vem marcado: os disponíveis, até 8. Os outros acendem juntos no fim, e qualquer um abre o cartão ao tocar. |
| 15/12 | O lado dos apartamentos na prova | Final 01 à esquerda de quem olha da rua (confirmado). Na versão configurável, o lado sai da grade que o gestor marca. |

### Decisões assumidas (corrigir se discordar)

1. **Uma página de venda por empreendimento**, com um formato escolhido de uma lista.
   - O catálogo mora no código, em `utils/paginaDeVenda/formatos.ts`. Hoje tem um item.
   - Formato novo = uma entrada no catálogo + o seu editor + a sua cena.
2. **Imagens.**
   - Noite apagada e noite acesa são obrigatórias. Dia é opcional: sem ele, a página abre já à noite.
   - As três precisam ter o mesmo tamanho (mesma câmera); o editor recusa com o motivo.
   - No navegador cada uma vira WebP em dois tamanhos: até 3840 px para o computador e 1920 px para o celular.
3. **O que acende é a célula da grade** (do forro à laje, de canto a canto). Ela é recortada do render aceso pelo
   polígono, com a borda esfumada para fora.
4. **O cartão da parada mostra:**
   - "Nº andar · tipologia" e a situação;
   - área privativa, quartos e suítes, vagas;
   - a planta humanizada da tipologia;
   - o valor: o preço pela regra D13 da landing ou, sem preço, "sob consulta".
5. **Uma regra só para os dois links:** situação e preço se resolvem num miolo SQL único. No link do comprador, a
   unidade que o corretor não enxerga sai "indisponível", sem preço.
6. **Publicar** é um interruptor.
   - Só liga com as imagens, ao menos uma fachada com os 4 cantos e uma parada.
   - Desligado, diz o motivo.
   - Despublicar tira a cena dos dois links sem apagar a configuração.
7. **Texto gerado por IA**, como o letreiro, não é consertado pelo app. O campo das imagens avisa para conferir de perto.
8. A seção "Escolha a vista" da landing (E2/E3) continua como está.

## Plano

### F0 — o motor genérico, sem banco

- [x] `utils/paginaDeVenda/formatos.ts`: o catálogo, com id, nome, descrição e o que o formato precisa.
  - **Pronto quando** o teste lista o formato `FACHADA_QUE_ACENDE`.
- [x] `utils/paginaDeVenda/fachadaQueAcende.ts` (puro). Funções:
  - `paginaDeVendaDoEmpreendimento(bruto)`: leitura tolerante;
  - `motivoDaPagina`;
  - `roteiro(nParadas)`;
  - `estadoNaRolagem(roteiro, p)`;
  - `paradasPadrao`;
  - `regiaoDaCelula`.
  - **Pronto quando** os testes cobrem: o jsonb torto; os motivos; 1, 6 e 8 paradas; a primeira e a última fração; e
    as paradas padrão com prédio de 16×4.
- [x] `components/paginaDeVenda/FachadaQueAcende.tsx`: a cena, que recebe `{pagina, unidades, plantas, titulo}` e
  não lê banco.
  - **Pronto quando** o teste de componente mostra o cartão da 1ª parada e o fecho, com e sem movimento reduzido.
- [x] Harness local `docs/spikes/pagina-de-venda/`: dados e imagens lidos de fora do repositório.
  - **Pronto quando** a rolagem gravada no computador e no celular emulado dá 0 erro de console, e o vídeo é mostrado
    ao usuário.

### F1 — gravação e editor no Empreendimento

- [x] Migration `aplicar_20271215700000_pagina_de_venda.sql`: `empreendimentos.pagina_de_venda jsonb`.
  - Ensaiada com ROLLBACK e aplicada por `db query -f`, com autorização.
  - **Pronto quando** a coluna existe no banco e o teste da migration passa.
- [x] `utils/imagemParaWebp.ts` e `services/paginaDeVendaService.ts`: enviar, gravar, reler, e apagar o arquivo que
  não ficou gravado.
  - **Pronto quando** os testes do serviço passam.
- [x] Aba "Página de venda" em `EmpreendimentoDetail`:
  - a lista de formatos;
  - o editor: imagens, a fachada por `MarcarFachada`, as paradas, a prévia e o "Publicar".
  - **Pronto quando** o teste do editor cobre os motivos do "Publicar", as imagens de tamanhos diferentes e as paradas
    padrão, e `check-ui-standard.sh` fica limpo.

### F2 — os dois links mostram a cena

- [x] Migration `aplicar_20271216700000_pagina_de_venda_nos_links.sql`:
  - `fn_pagina_de_venda_resposta`, um miolo sem EXECUTE;
  - `fn_landing_resposta` e `fn_espelho_publico_get` recriadas do `pg_get_functiondef` vivo, com a chave
    `pagina_de_venda`.
  - **Pronto quando** os testes de migration apontam para a última definição e o ensaio passa.
- [x] `LandingDaOportunidade.tsx` e `EspelhoPublico.tsx` mostram a cena quando ela está publicada.
  - **Pronto quando** os testes de componente passam e o harness dos dois links dá 0 erro.

### Caso real

- [ ] O usuário configura o primeiro empreendimento pela aba, publica e abre os dois links no celular.
  - **Pronto quando** o que ficou gravado no banco é conferido.

## Estado

- F0: 4 de 4 (15/12).
  - 23 testes passam (`paginaDeVendaFachada`, `components/FachadaQueAcende`) e o `tsc` completo também.
  - O harness rodou com o primeiro caso real, no computador e no celular emulado: 6 paradas, o fecho e o toque numa
    unidade. Deu 0 erro e 0 falha de rede, e os vídeos foram enviados ao usuário.
- F1: 3 de 3 (15/12).
  - Serviço, redução de imagem e aba escritos; 15 testes novos passam (`paginaDeVendaService`, `imagemParaWebp`,
    `components/PaginaDeVendaTab`, `paginaDeVendaMigration`) e a aba entrou em `EmpreendimentoDetailAbasObjetivo`.
  - `check-ui-standard.sh` limpo na aba, no `EmpreendimentoDetail` e na cena.
  - Migration ensaiada com ROLLBACK e aplicada com autorização do usuário (15/12): coluna jsonb e CHECK no banco,
    0 linhas preenchidas.
- F2: 2 de 2 (16/12).
  - Definições de `fn_landing_resposta` e `fn_espelho_publico_get` tiradas do banco (`pg_get_functiondef`), só com a
    chave `pagina_de_venda`. No espelho do comprador, o empreendimento do prédio precisa ser da MESMA organização dona
    do prédio (hoje os 6 ligados são).
  - Ensaio com ROLLBACK e uma página de teste: chaves só as combinadas, imagens sem o caminho do bucket, unidade fora
    do corretor sai indisponível, despublicada = null, a oportunidade publicada segue respondendo. Aplicada com
    autorização do usuário (16/12); ACL das três funções igual à de antes.
  - `tsc` limpo; testes novos em `paginaDeVendaNosLinksMigration`, `paginaDeVendaFachada` (leitor público),
    `components/LandingDaOportunidade` e `components/EspelhoPublico`.

## Verificação

- **Por fase:**
  - `tsc` completo;
  - os testes vizinhos e de guarda;
  - o CI todo verde antes do merge.
- **F2:**
  - depois de aplicar, as ACLs ficam iguais às de antes;
  - anon sem SELECT;
  - `check-rls-postura.sh` limpo.

# Tour virtual da tipologia, gerado pelo app

## Pedido original

> pergunta: todas as melhorias são exclusivas para esse ambiente ou isto esta sendo salvo no app para renderizações futuras, salvas como skill?

Resposta dada: nada estava no app nem em skill; ofereci (1) skill e (2) integração no app ("Tour da tipologia" no
Espelho de Vendas, com um trabalhador local que renderiza neste PC).

> Monte as duas

Sessão `96585c1d-10ba-4f05-beb4-7d3b5c352810` · 28/11/2026. Contexto: teste do tour do apartamento de 50 m²
(27–28/11), a partir do guia "House Tour" (@ohneis652) — maquete cinza no Blender → cômodo pronto por IA → passeio →
página. Tudo local e grátis (Blender 5.3 + ComfyUI, RTX 4060 Ti 8 GB).

### Pedido de 28/11/2026 (mesma sessão, depois do T6 no Tipo 3) — aprovação antes de publicar

> Melhoria: O tour virtual é publicado automaticamente sem checagem.
> proponho verificacao e gerenciamente quais videos serão publicados e quais nao. O que voce acha?

Com o recado de outra sessão (Portal do Investidor), colado pelo usuário: a vitrine da oportunidade lê a mesma tabela
por outro caminho e trata tudo como foto — em produção o PASSEIO (.mp4) virou a capa quebrada do Garden 01 e a galeria
mostrou 34 imagens (cada AMBIENTE junto da MAQUETE). Pedido dela: aprovar quais imagens e vídeo vão ao ar, poder enviar
um vídeo próprio no lugar do gerado, e valer para TODOS os leitores de `empreendimento_tipologia_decorado`.

### Pedido de 28/11/2026 (depois da T7 no ar) — gerenciar as imagens e vídeos do tour

> 1. ao clicar na imagem ela deveria amplicar para visuaizada. hoje eu clico e nada acontede, O mesmo acontece para os videis.
> 2. Ao abrir criar botão de baixar e também botao baixar e, nova coluna chamada açoes
> 3. Na coluna acoes citada no item 2, incluir botão excluir
> 4. avalie o que mais é necessarios para gerenciamento das imagens e videos do Tour

## Decisões tomadas com o usuário

| Data | Pergunta | Resposta |
|---|---|---|
| 28/11/2026 | Em que tela o tour aparece? | **Ficha da unidade** (Espelho de Vendas, Portais do Corretor e do Investidor), por tipologia |
| 28/11/2026 | De onde vêm os arquivos do tour? | **Renderização pelo app**: o app pede, um trabalhador neste PC gera e devolve |
| 28/11/2026 | Qual caso real valida a 1ª versão? | **Uma tipologia do Garden** |
| 28/11/2026 | (A1) Credencial do trabalhador | **Usuário próprio**, nunca a service_role ("SIM") |
| 28/11/2026 | (A2) Onde fica "Gerar tour" | **Na Planta, no diálogo da F9** ("Enviar corte da unidade"); o Empreendimento não gera nem edita o tour ("sim") |
| 28/11/2026 | A ficha mostrava as linhas do tour como imagens: apagar até a T5? | **"Apagar agora"** — 17 linhas TOUR do Garden Tipo 1 apagadas; os arquivos ficaram no bucket |
| 28/11/2026 | A vitrine com capa quebrada: apagar as 23 linhas TOUR do Tipo 3 até a aprovação? | **"Apagar agora"** — 23 apagadas, 0 TOUR restantes (arquivos no bucket) |
| 28/11/2026 | Onde fica a aprovação | **Decorado do Empreendimento** (seção "Decorado por tipologia"); a Planta só gera e mostra a situação |
| 28/11/2026 | Tour novo quando já há um aprovado | **O antigo fica no ar até aprovar o novo**; ao aprovar, o novo substitui |
| 28/11/2026 | (A3) Qual estudo/tipologia? | **"Teste 01", Tipo 1** ("Posso usar o Tipo 1") → unidade **004**, térreo da Torre A, 8 ambientes, ~78 m² |

## O que já existe (conferido em 28/11/2026)

- **Skill `tour-virtual`** (parte 1 do pedido, feita): `C:\D\blender\tour-virtual\` (`tour.py comodos | passeio |
  medir`, `projetos/<nome>/tour.json`) e `C:\D\blender\.claude\skills\tour-virtual\SKILL.md`. Provada do zero na
  planta de 50 m²: passeio em 312 s, irregularidade 0,03, nitidez 196 — igual à versão publicada.
- **"Ver decorado" (F8, `aplicar_20271110990000`)**: tabela `empreendimento_tipologia_decorado` (por tipologia:
  um `CORTE` + `AMBIENTE`s com legenda; `origem` `ENVIADA`|`PLANTA`), bucket `empreendimento-midia`, botão na
  `FichaDaUnidade` → `DecoradoDaUnidade`, nas duas funções dos portais. **0 linhas no banco** — nunca recebeu dado.
- **F9 "Enviar corte da unidade"** (`components/blueprint/EnviarCorteDaUnidade.tsx`): prévia 3D da unidade na
  Planta com "Mobiliar com o kit sugerido" e captura do corte. Não conferida num estudo real.
- **Modelo da Planta** (`blueprint_branches.draft_payload`): `walls`, `openings`, `spaces`, `componentes`
  (`familia` MOBILIARIO/LOUCA/EQUIPAMENTO, `tipoId`, medidas, `at`, `rotacaoGraus`), `unidades` (`numero`,
  `tipologia`, `etiquetas`). Garden: estudo **"Teste 01"** (16/11) com 6 unidades, 178 paredes, 208 aberturas,
  149 ambientes, 336 componentes (ex.: `CAMA_CASAL` 1400×1900).

**Encaixe:** o tour **amplia o decorado** (uma operação, um lugar) — os ambientes ganham a maquete ao lado (régua
maquete × acabado) e a tipologia ganha o passeio em vídeo. Não nasce botão novo na ficha.

**Por que a maquete sai da Planta:** a projeção só fica lisa se cada móvel existir como bloco 3D (sem ele, a IA
pinta o sofá no chão e ele escorrega quando a câmera anda). O kit da Planta já tem os blocos com medidas.

## Decisões em aberto (perguntar antes da fase que depende delas)

| # | Pergunta | Recomendação | Bloqueia |
|---|---|---|---|
| A1 | Credencial do trabalhador neste PC | Usuário próprio do app (`trabalhador-tour@…`) com permissão só de pegar/fechar pedido e gravar na pasta do tour; **nunca** a service_role | T3 |
| A2 | Onde fica "Gerar tour" | Na Planta, no diálogo da F9 (onde a unidade está desenhada e mobiliada); o Empreendimento só mostra o estado | T4 |
| A3 | Qual estudo/tipologia do Garden é o de verdade | "Teste 01" tem nome de teste — confirmar estudo e tipologia (ex.: Tipo 1) | T0 |
| A4 | Trabalhador liga sozinho com o Windows? | Tarefa agendada no login do usuário; desligado = pedido fica "na fila" com aviso | T3 |

## Plano

Ordem: T0 prova o caminho fora do app antes de qualquer migration. Cada fase é um PR; migration só com autorização
própria do usuário (cada uma).

### T0 — Spike: uma unidade do Garden vira tour, fora do app
| Arquivo | O que muda | Como sei que terminou |
|---|---|---|
| `C:\D\blender\tour-virtual\scripts\planta_para_blend.py` (novo) | Lê o `draft_payload` de UMA unidade (paredes com espessura/altura, aberturas recortadas, piso/teto, componentes como blocos nas medidas, vidro com material `Vidro_Janela`) e grava `.blend` em escala | `.blend` da unidade Tipo X do Garden: paredes/aberturas/móveis batem com a Planta (print lado a lado); `inspecionar_comodos.py` lista os ambientes |
| `C:\D\blender\tour-virtual\scripts\cameras_automaticas.py` (novo) | Por ambiente: câmera a 1,5 m no canto mais afastado da porta, olhando o centro, lente 14–16 mm, ≥ 0,5 m de parede; passeio = da porta de entrada para a sala, ≤ 1 m, ≤ 20°; gera o `tour.json` | Todos os cômodos com `perto` ≥ 0,5 m; folha de contato sem câmera colada em batente |
| (execução) | `tour.py comodos` + `tour.py passeio` na unidade | Régua: irregularidade ≤ 0,05, nitidez ≥ 150, estourado < 1%, nenhum objeto inventado no lugar de janela |

### T1 — Exportar a unidade pela Planta
| Arquivo | O que muda | Como sei que terminou |
|---|---|---|
| `utils/tourDaUnidade.ts` (novo) | Puro: da unidade escolhida no modelo, monta o pacote do tour (geometria da unidade + componentes + ambientes com nome) e a `planta_assinatura` (a mesma da F9) | Teste: pacote da unidade de prova tem N paredes/aberturas/componentes esperados; assinatura muda quando uma parede muda |

### T2 — Banco (migration — autorização própria)
| Arquivo | O que muda | Como sei que terminou |
|---|---|---|
| `supabase/migrations/aplicar_<prefixo>_tour_virtual.sql` (novo) | `tour_virtual_pedidos` (fila: empreendimento, tipologia, estudo, assinatura, pacote no bucket, status `NA_FILA`/`GERANDO`/`PRONTO`/`ERRO`, mensagem, quem pediu) com RLS pela organização; `empreendimento_tipologia_decorado`: `papel` + `PASSEIO`, `origem` + `TOUR`, coluna `maquete_url`/`maquete_path` (régua); RPCs do trabalhador (`pegar`/`concluir`) `SECURITY DEFINER` com autorização dentro e `REVOKE … FROM PUBLIC, anon`; as duas funções dos portais passam a trazer `maquete_url` e o passeio | `segurancaMigrations.test` e `migrationsPrefixo.test` verdes; verificação embutida; `check-rls-postura.sh` sem regressão; anon sem SELECT |

### T3 — Trabalhador local
| Arquivo | O que muda | Como sei que terminou |
|---|---|---|
| `C:\D\blender\tour-virtual\trabalhador.py` (novo) | A cada 30 s: `pegar` pedido → baixa o pacote → `planta_para_blend` → `cameras_automaticas` → `tour.py` → sobe fotos/maquetes/passeio → `concluir` (ou `ERRO` com a mensagem) | Pedido criado à mão vira linhas de decorado `origem=TOUR` com arquivos no bucket; erro forçado chega como `ERRO` legível |

### T4 — Pedir pelo app
| Arquivo | O que muda | Como sei que terminou |
|---|---|---|
| `components/blueprint/EnviarCorteDaUnidade.tsx` (ou ao lado, conforme A2) | Botão "Gerar tour virtual": exporta o pacote (T1), sobe e cria o pedido; mostra estado e tempo; "o desenho mudou" pela assinatura | Harness da F9 com pedido criado; `check-ui-standard.sh` nos arquivos tocados |

### T5 — Ficha da unidade
| Arquivo | O que muda | Como sei que terminou |
|---|---|---|
| `components/espelho3d/DecoradoDaUnidade.tsx`, `utils/espelhoDecoradoDaTipologia.ts` | Ambiente com `maquete_url` ganha a régua maquete × acabado; tipologia com `PASSEIO` abre com o vídeo; selo "Gerado do projeto · mobiliário ilustrativo" | `Espelho3D.test.tsx`: régua só com maquete; vídeo primeiro; selo sempre |

### T6 — Caso real
| O que | Como sei que terminou |
|---|---|
| Tipologia do Garden (A3) pedida pelo app, gerada pelo trabalhador, vista na ficha dos dois portais **em produção** pelo caminho do usuário | Conferido logado no Portal do Corretor e do Investidor; passeio toca; régua funciona; selo presente |

### T7 — Aprovação antes de publicar (pedido de 28/11/2026)

Leitores de `empreendimento_tipologia_decorado` (inventário no banco e no código, 28/11): `fn_broker_portal_get_espelho`
(ficha do Corretor), `fn_espelho_de_vendas_das_obras` (ficha do Investidor), `fn_oportunidade_na_vitrine` (vitrine —
tratava tudo como foto), `services/empreendimentoMidiaService.ts` (vitrine do gestor — idem), `utils/espelhoDecoradoDaTipologia.ts`
(itens da ficha), `services/empreendimentoTipologiaDecoradoService.ts` (cadastro). Escritor: `fn_tour_concluir_pedido`.

| Arquivo | O que muda | Como sei que terminou |
|---|---|---|
| migration nova (autorização própria) | `publicado BOOLEAN NOT NULL DEFAULT TRUE` (o que existe continua no ar) e `tour_pedido_id` no decorado; `fn_tour_concluir_pedido` grava o tour com `publicado = FALSE` e só apaga RASCUNHO de tour (o aprovado fica); `fn_tour_publicar(pedido, itens)` aprova uma geração e tira as outras gerações TOUR da tipologia; ENVIADA aceita PASSEIO (vídeo próprio); as 3 funções de leitura filtram `publicado` e a vitrine só usa CORTE/AMBIENTE como foto; conferência embutida: TODA função que cita a tabela precisa citar `publicado` | `segurancaMigrations`/`migrationsPrefixo` verdes; a conferência embutida passa no banco |
| `empreendimentoMidiaService.ts`, `espelhoDecoradoDaTipologia.ts` | só publicado; vitrine só CORTE/AMBIENTE | testes |
| teste novo de leitores | todo arquivo que cita a tabela está numa lista fechada com o motivo; arquivo novo sem estar nela = vermelho | teste verde; arquivo de prova fora da lista = vermelho |
| `DecoradoPorTipologiaSecao` (Empreendimento) | bloco "Tour virtual": a geração mais recente com Publicar/Ocultar por item (ambiente + maquete juntos; passeio), "Publicar tour", "Enviar vídeo próprio" | teste de componente; `check-ui-standard.sh` |
| caso real | regerar o Garden Tipo 3, aprovar no Empreendimento, conferir ficha E vitrine em produção | vitrine sem MP4 na capa; ficha com o passeio |

### T8 — Gerenciar as imagens e vídeos do tour (pedido de 28/11/2026, depois da T7)

| Arquivo | O que muda | Como sei que terminou |
|---|---|---|
| `components/ui/VisualizadorDeImagens.tsx` | item pode ser VÍDEO (`<video controls autoPlay>`; miniatura com play); `baixar` opcional = botão "Baixar" (URL pública + `?download=nome`, o Supabase devolve como anexo) — o Portal do Investidor não liga, continua igual | teste do visualizador |
| `TourVirtualDaTipologia.tsx` | cada geração vira `StandardTable` (Item · Tipo · Situação · Ações); clicar na linha AMPLIA (§9.1) com passeio, ambientes e maquetes; Ações = Baixar + Excluir (ambiente leva a maquete junto; confirmação diz se está no ar e que não tem volta); vídeo próprio ganha Ampliar/Baixar | teste de componente; `check-ui-standard.sh` |
| `empreendimentoTipologiaDecoradoService.ts` | `removerVarios` (linhas + arquivos; confere que todas saíram) | teste |
| item 4 | avaliação devolvida ao usuário (sem código até ele escolher) | — |

## Estado

- [ ] T8 — código pronto (falta PR/CI/merge; sem migration: a exclusão usa as policies que já existem — DELETE do
  decorado e do bucket para membro da org, conferidas em 28/11). Itens 1–3 do pedido: clicar na linha amplia
  (passeio toca como vídeo; ambiente seguido da maquete), "Baixar" no visualizador e na coluna Ações, "Excluir" na
  coluna Ações (ambiente leva a maquete; confirmação diz se está no ar e que não tem volta). Item 4: avaliação
  devolvida ao usuário, que escolheu as QUATRO (28/11): limpar arquivos órfãos, excluir a geração inteira, quem publicou
  e quando, nome e ordem dos ambientes. Migration `aplicar_20271128997000_tour_gerenciar.sql` (autorização própria;
  aplicar ANTES do merge): `publicado_alterado_por/_por_nome/_em`; `fn_tour_publicar` grava só onde a situação muda;
  `fn_tour_arquivos_orfaos` (INVOKER; fora pedido NA_FILA/GERANDO — o trabalhador sobe antes de gravar as linhas).
  A tela chama a limpeza depois de publicar e de excluir a geração; renomear/ordem/excluir usam as policies que já
  existem. No banco em 28/11: 40 órfãos (Tipo 1 · 004 e o 1º Tipo 3 · 101, apagados mais cedo); a geração nova do
  Tipo 3 (ced25d85) tem as 23 linhas. Testes: `TourVirtualDaTipologia.test.tsx` 15/15, `tourGerenciarMigration` 3/3,
  `leitoresDoDecorado` com a exceção nomeada; investidor inalterado; `tsc` exit 0.
- [x] Parte 1 — skill `tour-virtual` (fora do repositório, `C:\D\blender`) — provada em 28/11/2026
- [x] T0 — andamento (28/11): `planta_para_blend.py`, `cameras_automaticas.py`, `vista_de_cima.py` em
  `C:\D\blender\tour-virtual\scripts`; projeto `projetos/garden-tipo1` (modelo baixado só por leitura). Maquete da 004:
  11 paredes, 15 vãos, 8 ambientes, 17 móveis do kit; câmeras dos 8 cômodos com folga ≥ 0,48 m. Defeitos achados e
  corrigidos no caminho: (1) o recorte booleano copiava o material `Vidro_Janela` para a parede e o render ESCONDIA as
  paredes com porta; (2) box de banho sólido de 2 m tapava vaso e pia → vira vidro; (3) câmera mirando o centro do
  cômodo deixava armário na lente / encarava parede → mira o móvel principal, sem móvel alto na linha de visão, longe
  do alvo; cômodo estreito = câmera na ponta. ⚠️ O estudo tem UMA janela (cozinha): descrição só fala em janela onde
  a planta tem — a IA não pode vender janela que o projeto não tem.
- [x] T0 — concluída 28/11/2026. Unidade 004 (Tipo 1) virou tour **sozinha, a partir do `draft_payload`**: 8 fotos (~30 s cada) + passeio na sala (~4,5 min). Régua: irregularidade 0,02; ciclo de 3 uniforme; estourado 0,0%; detalhe mantido da foto 0,91 (critério novo `medir <mp4> <foto>` ≥ 0,6 — "nitidez ≥ 150" não serve para cômodo de paredes lisas: a sala dá 20 sem estar embaçada); câmeras com folga 0,48–1,23 m (circulação 0,48, corredor de 1 m). Mais 3 defeitos corrigidos: (4) bloco reto virava caixote → móveis = os mesmos modelos Kenney (CC0) do 3D da Planta (`utils/blueprintModelos3d.ts`); (5) a IA inventa janela em parede lisa mesmo com "no windows" e `evitar` → o `tour.py` detecta mancha clara onde a maquete é parede e preenche com a parede de volta (refazer pela IA deixava remendo); (6) caminho relativo ao Blender gravou em `C:\_conferencia` (a pasta ficou para o usuário apagar — a trava de segurança barrou a remoção). **O tour revelou o desenho, não o corrigiu**: o kit pôs o sofá de costas para o rack, a varanda não tem abertura nem guarda-corpo, a unidade tem uma única janela (cozinha) — conferir na Planta.
- [x] T2 — migration `aplicar_20271128970000_tour_virtual.sql` APLICADA em 28/11/2026 com autorização do usuário
  ("1. Autorizado."). Conferido no banco depois: RLS ligada nas duas tabelas; `tour_virtual_trabalhadores` com 0
  policies; fila com as 3 policies de membro; anon sem SELECT; authenticated sem UPDATE/TRUNCATE na fila e sem ler os
  trabalhadores; `_tour_exige_trabalhador` não executável pela API; policy de storage e gatilho criados; bucket com
  `video/mp4`. Prova do gatilho: pedido inserido com organização FALSA e status `PRONTO` saiu com a organização real do
  Garden e `NA_FILA`. Teste `__tests__/tourVirtualMigration.test.ts` (8 casos) + `segurancaMigrations` +
  `migrationsPrefixo` verdes (24/24).
- [x] T3 — `C:\D\blender\tour-virtual\trabalhador.py` (configurar · entrar · rodar · uma-vez). Conta
  `trabalhador-tour1@alpaconstrutora.com.br` (criada pelo usuário, fora de qualquer organização) cadastrada ativa em
  `tour_virtual_trabalhadores`; a 1ª conta (`trabalhador-tour@…`) recusou a senha no login e ficou DESLIGADA no cadastro
  (a conta segue no Supabase). Pedido real `636f7ff8-…` (Garden · Tipo 1 · unidade 004): pegou com a credencial
  própria → GERANDO → PRONTO em 662 s → 17 linhas TOUR no decorado (8 AMBIENTE + 8 MAQUETE + 1 PASSEIO) e 17 arquivos
  na pasta do pedido; as URLs públicas abrem SEM sessão (mp4 1,1 MB `video/mp4`, jpg 119 KB). Lição: no prompt de senha
  do Windows o Ctrl+V não cola — o `entrar` agora avisa.
- ⚠️ **Incidente 28/11 (erro meu):** na T2 afirmei que a ficha ignorava MAQUETE/PASSEIO lendo `decoradoDoCadastro`
  (linha 113 é do CADASTRO). A ficha usa `decoradoDaUnidade`, que transformava TODA linha em imagem: com o pedido real
  as 8 maquetes viraram ambientes e o MP4 virou imagem quebrada nos portais do Garden Tipo 1. Mitigação com o usuário:
  as 17 linhas TOUR apagadas na hora (0 restantes conferido). Correção = T5 abaixo.
- [ ] T5 — código pronto (falta PR/CI/merge): `utils/espelhoDecoradoDaTipologia.ts` — só CORTE/AMBIENTE/PASSEIO viram
  itens; o PASSEIO é `tipo: 'VIDEO'` e abre primeiro; a MAQUETE entra no AMBIENTE TOUR de mesma legenda
  (`maqueteUrl`); papel desconhecido não aparece; selo "Gerado do projeto · mobiliário ilustrativo" para TOUR; o
  cadastro (`decoradoDoCadastro`) não lista o tour (§18.1) e o tour não ocupa vaga de ambiente enviado.
  `components/espelho3d/DecoradoDaUnidade.tsx` — `<video>` mudo/laço/controles, miniatura com ícone de play, alternador
  "Acabado / Maquete" que volta ao acabado ao trocar de item. Testes: 5 casos novos em
  `espelhoDecoradoDaTipologia.test.ts` (as 17 linhas reais do Garden → 9 itens) e 1 em `Espelho3D.test.tsx`.
- [ ] T4 — código pronto (falta PR/CI/merge): `utils/tourVirtual.ts` (situação + motivo, puros),
  `services/tourVirtualService.ts` (último pedido; pedir — org por gatilho; 23505 = já na fila),
  seção "Tour virtual da tipologia" em `EnviarCorteDaUnidade.tsx`: situação em texto colorido (§8), relê a cada 20 s
  em andamento, "Gerar tour virtual"/"Gerar de novo" (confirmação ao substituir um pronto), desligado com motivo —
  estudo não salvo, **nenhum móvel gravado** (o PC lê o desenho SALVO; o kit que só aparece na imagem do corte não
  chega lá), já na fila. Não depende de WebGL. Testes: `__tests__/tourVirtual.test.ts`,
  `__tests__/components/EnviarCorteDaUnidadeTour.test.tsx` (7 casos).
- [x] T1 — não precisou de código: a `planta_assinatura` é a `cena.assinatura` que a F9 já calcula; o pedido a leva e o
  "PRONTO" avisa "o desenho mudou desde então" quando a assinatura atual é outra.
- Travas: `check-ui-standard.sh` nos 2 .tsx ✅; `orgContextGuard` 14/14 ✅; `check-system-projects` ✅; 9 suítes do
  tour/decorado 148/148 ✅.
- [ ] T7 — código pronto (falta aplicar a migration — autorização própria — e PR/CI/merge, NESSA ordem: o serviço
  passa a ler `publicado`). Migration `aplicar_20271128990000_tour_aprovacao.sql` gerada das definições ATUAIS do
  banco (exportadas em 28/11), trocando só o trecho do decorado; o banco tem exatamente 4 funções que citam a tabela e
  as 4 mudam; `fn_broker_portal_get_espelho` (DEFINER) repete os privilégios de hoje (anon + authenticated, conferido).
  Código: `decoradoDaUnidade` pula `publicado = false` e, com vídeo próprio, não mostra o passeio gerado;
  `tourDoCadastro` (gerações + vídeo próprio); `empreendimentoMidiaService` filtra `publicado` e só CORTE/AMBIENTE;
  serviço do cadastro ganha `publicarTour` e `salvarVideoProprio` (MP4 ≤ 5 MB, o limite do bucket);
  `TourVirtualDaTipologia.tsx` no topo de "Decorado por tipologia" (geração nova chega com tudo proposto; interruptor
  por item com anel âmbar enquanto não publicado; publicar sobre um tour no ar e ocultar tudo pedem confirmação);
  o botão da tipologia diz "tour por aprovar"; a Planta diz que o pronto ainda precisa ser publicado.
  Testes: `leitoresDoDecorado.test.ts` (lista fechada; sem a migration nova fica vermelho nas 4 funções, e com um
  arquivo de prova também), `tourAprovacaoMigration.test.ts`, `TourVirtualDaTipologia.test.tsx` (6), 5 casos novos em
  `espelhoDecoradoDaTipologia.test.ts`. `check-ui-standard.sh` nos 3 .tsx ✅; `tsc --noEmit` exit 0.
- [ ] T6 — depois do merge: regerar o Garden Tipo 1 PELO BOTÃO da Planta e conferir a ficha nos dois portais em produção.
- Fora deste plano (anotado): o cadastro do Empreendimento não mostra a situação do tour (só a Planta).


## Riscos conhecidos
- **Fantasma** onde a foto não coincide com a maquete (81% das bordas no melhor caso): aparece na borda de móveis
  quando a câmera avança. Kit da Planta em blocos pode piorar (a IA desenha sofá estofado sobre um bloco reto).
- **Câmeras automáticas** são a parte que no teste foi ajustada à mão (4 tentativas no banho).
- **Trabalhador depende deste PC** (ligado, GPU, ~5 min por passeio, disco C: com ~33 GB livres).
- Materiais variam entre cômodos mesmo com a mesma descrição.

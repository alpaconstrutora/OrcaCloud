# Aba Gerenciar e atalho "Editar modelo" na Planta Inteligente

## Pedido original

Sessão `474ee34d`, 14/12/2026, depois de eu responder que o editor de componentes fica em Arquitetura › Acabamentos ›
Modelos:

> O caminho não é o mais adequado, pois modelos de construcão dentro de arquitetura > acabamento fica confuso para o
> usuário. Avalie e retorne sua avaliaçãoi

Avaliação entregue: Acabamentos mistura tarefas do desenho (Piso/forro/paredes, Esquadrias, Guarda-corpos, Rodapés) com
bibliotecas da organização (Materiais, Modelos, Tipos, Parâmetros); Modelos cobre estrutura, coberturas, escadas e vagas,
e Tipos são pontos de elétrica/hidráulica/incêndio; o menu some em vista; falta o "Editar tipo" do Revit ao lado do
seletor de modelo. Proposta: (A) aba nova com as bibliotecas, (B) botão "Editar modelo" junto do seletor.

> qual o nome o revit usa?

Resposta: **Gerenciar** (Manage) para a aba; **Editar tipo** para o atalho — aqui "Editar modelo".

> de acordo

## O que muda

1. **Aba Gerenciar no ribbon** (`BlueprintEditor.tsx`, `ABAS_DO_RIBBON`): antes de Preferências, visível também nas
   vistas (`naVista: true`). Grupo "Bibliotecas da organização" com **Modelos · Materiais · Tipos de ponto · Parâmetros**
   (os mesmos botões, mesmas contagens e ajudas). O menu Acabamentos fica só com as tarefas do desenho.
   - Pronto quando: teste do editor afirma as abas `[… 'Vista', 'Gerenciar', 'Preferências']`, o grupo com os quatro
     botões, e que o menu Acabamentos não tem mais Modelos/Materiais/Tipos/Parâmetros; em 3D a aba continua.
2. **Cabeçalho das quatro telas** diz "Gerenciar" em vez de "Arquitetura".
   - Pronto quando: teste da tela Tipos/Parâmetros encontra a trilha "Gerenciar".
3. **Abrir um modelo existente na tela Modelos** (`TelaModelosDeComponentes.tsx`, prop `abrirModelo: { familia, nome }`):
   abre na faixa/família do modelo com o editor dele aberto (composição ou componente com variações); se o cadastro
   ainda está carregando, abre quando o modelo chega, uma vez.
   - Pronto quando: teste da tela abre "Alvenaria X" (PAREDE) no editor de composição e um MURO no editor com variações.
4. **Um abridor só** (`components/blueprint/abrirModeloContexto.ts`): contexto `(familia, nome) => void` fornecido pelo
   editor; consumido pelo `SeletorDeTipo` (piso, forro, revestimento, estrutura, cobertura, escada, guarda-corpo, muro,
   vaga, móvel) e pelo `PainelCamadasParede` — botão **Editar modelo** quando a peça tem modelo do cadastro. Sem
   contexto, nada aparece. A edição continua num lugar só (tela Modelos, §18.1); o botão é atalho.
   - Pronto quando: testes do `SeletorDeTipo` e do `PainelCamadasParede` chamam o abridor com (família, nome) e não
     mostram o botão sem modelo / sem contexto.
5. **Barra da ferramenta Parede**: botão **Editar modelo** ao lado do seletor "Modelo"; desligado sem modelo escolhido,
   com o motivo no `title`.
   - Pronto quando: teste do editor escolhe o modelo na barra, clica e a tela Modelos abre com o editor de composição.
6. **Roteiro de conferência** `c:/tmp/pwtest/conferencia-modelos-de-parede.cjs` procura Modelos na aba Gerenciar.
   - Pronto quando: roda no app local com 0 FALHA e o print mostra a aba.
7. **Publicação**: PR, CI todo verde, merge, `conferir-producao.sh`.
   - Pronto quando: o domínio serve o commit do merge.

## Andamento

- [x] 1 · [x] 2 · [x] 3 · [x] 4 · [x] 5 · [x] 6 · [x] 7
- 14/12: PR #1090, CI com os 4 jobs verdes, squash 65f5b60; `conferir-producao.sh`: o domínio serve 65f5b60.
- 14/12: testes novos vermelhos antes, verdes depois (tela Modelos 4, SeletorDeTipo 4, painel da parede 4, editor 3 +
  extensão do teste da parede). Suíte completa: 20.620 ok + 36 pendentes + 4 falhas = 20.660 — as 4 fora da frente
  (`sindicoPortalDocumentosEdital` = CRLF local conhecido; `PainelVersoes` ×2 e `TelaWebhooks` passam isolados). tsc 0.
  `check-ui-standard` limpo nos arquivos tocados.
- Conferência no app local (`conferencia-modelos-de-parede.cjs`, login do usuário): 10/10 ok, 0 erro de console.
- Revisão independente: (1) o pedido de abertura não era limpo — Gerenciar › Modelos reabria o último modelo editado →
  limpo ao sair da tela, teste que falhava antes; (2) guarda-corpo, muro e vaga não passavam `modeloDaPeca` ao seletor
  (o "Editar modelo" achava pela assinatura) → passam; (3) sem modelo nenhum, o motivo dizia "Escolha um modelo" →
  "Nenhum modelo … crie em Gerenciar › Modelos › Paredes", e as dicas antigas "crie em Modelos › Paredes" também; (5)
  comentário fora do lugar → corrigido.
- Adiado (menor): com o topo em "Todas", dois modelos de mesmo nome em organizações diferentes — o abridor abre o
  primeiro (o `SeletorDeTipo` já tinha a mesma ambiguidade). Porta e janela não têm "Editar modelo" (não usam o
  `SeletorDeTipo`; fora da lista deste plano).

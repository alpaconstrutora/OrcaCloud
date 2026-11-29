# Portal do Investidor: produto e quem constrói (item 34 do plano da captação)

## Pedido original

Sessão de 29/11/2026, à noite, continuação do plano `docs/planos/2026-11-28-portal-investidor-captacao.md`.

Na pergunta das seções novas de captação (item 27), o usuário escolheu, nesta ordem:

> "Termos da oferta, Calendário de aportes, Premissas e cronograma, Produto e quem constrói"

Depois do item 32 no ar, o usuário pediu:

> "siga em frente com o que depende so de voce."

O item 34 do plano da captação diz: "quadro de tipologias e memorial, mapa e entorno, governança e 'quem constrói'
(a incorporadora e a construtora), lidos do Empreendimento e da Organização".

## O que existe hoje (conferido em 29/11)

- **Apresentação** (`ApresentacaoDaOportunidade.tsx`) já tem: capa, aviso de risco, contato, Captação, Ficha técnica
  (seção "Produto" congelada: 8 indicadores), Imagens do empreendimento, Conveniências e distâncias
  (`distances_json` da oportunidade), Equipe de desenvolvimento e RI (`team_json`) e Obra ao vivo.
- **Tipologias:** a versão publicada (que o link recebe em `vp.study.blocks`) congela as tipologias por torre —
  Garden: Torre A com 5 linhas ("Sem tipologia" com área 0 e 3 unidades, "Tipo 1" 81 m² × 4, "Tipo 2" 81 m² × 3…),
  Torre B com 1. As plantas por tipologia (8 no Garden) já entram nas imagens.
- **Endereço:** o Empreendimento tem rua, número, bairro, cidade, UF e CEP (Garden: Praça Coronel Justiniano, Centro,
  Cambuí) e latitude/longitude do terreno (Garden: vazias). A vitrine do link só leva cidade e UF.
- **Quem constrói:** o Empreendimento tem "Construtora" e "Incorporadora" (`construtora`, `developer_name`) — no
  Garden as duas vazias. A organização do link já aparece no cabeçalho ("Alpa Construtora e Incorporadora").
- **Entorno:** `distances_json` da oportunidade (Garden: vazio) — já tem seção, só falta dado.
- **Memorial descritivo e governança:** não há campo em lugar nenhum.

## Decisões minhas (o usuário pode corrigir)

- Tipologias lidas da versão (congeladas), só as vendáveis com área privativa > 0, somando a quantidade da mesma
  tipologia nas torres; colunas Tipologia × Área privativa × Unidades. "Sem tipologia" com área 0 fica fora (no Garden
  é estacionamento/área técnica da versão — o item 1.2 do plano da captação revê as unidades).
- Endereço por extenso + "Ver no mapa" (link do Google Maps pela coordenada quando houver, senão pelo endereço). Sem
  mapa embutido (nada de chave de API nem script de terceiro no portal).
- "Quem constrói": incorporadora e construtora do Empreendimento; vazio = a linha não aparece; os dois vazios = a
  seção não aparece (item 19).
- Memorial e governança ficam fora: sem dado no app (ver "Fora do escopo").

## Itens

### 1. Quadro de tipologias — 🔧

**O que muda:** função pura `tipologiasDaVersao(blocks)` e a seção "Tipologias" na Apresentação, logo depois da
Ficha técnica, a partir de `vp.study.blocks` (o detalhe já carrega a versão).

**Como sei que terminou:** teste: Garden (blocos reais) → "Tipo 1" e "Tipo 2" com 81 m², sem "Sem tipologia"; mesma
tipologia em duas torres soma as unidades; sem blocos, a seção não aparece.

### 2. A vitrine leva endereço e quem constrói — 🔧 + migration (com autorização)

**O que muda:** `fn_oportunidade_na_vitrine` acrescenta em `local`: `endereco` (rua, número, bairro), `cep`,
`latitude`, `longitude`, `construtora`, `incorporadora`. O caminho do gestor (`comLocal`) lê o mesmo. O código não
depende da migration: sem as chaves, as partes novas não aparecem.

**Como sei que terminou:** migration aplicada com o "sim" do usuário; no banco, a vitrine do Garden com o endereço;
teste do caminho do gestor.

### 3. Endereço, mapa e quem constrói na Apresentação — 🔧

**O que muda:** seção "Localização" (endereço por extenso + "Ver no mapa") e "Quem constrói" (incorporadora e
construtora), depois de "Conveniências e distâncias".

**Como sei que terminou:** teste: com endereço → texto e link `https://www.google.com/maps/search/?api=1&query=…`; com
coordenada → link pela coordenada; sem nada → a seção some; incorporadora sem construtora → só a linha dela.

### 4. Registrar no plano da captação — 📄

**O que muda:** item 34 aponta para este plano, com o status e os dados que faltam ao usuário.

**Como sei que terminou:** registro no arquivo.

## Fora do escopo (dados ou decisões do usuário)

- Memorial descritivo e governança: não há campo; decidir onde cadastrar (Empreendimento? Data Room?) é do usuário.
- Preencher no Garden: Construtora e Incorporadora (Empreendimentos › Editar), coordenada do terreno, distâncias e
  equipe (Oportunidades › Editar).
- Mapa embutido no portal.

## Status

29/11/2026: **4 de 4 itens feitos.** A migration do item 2 foi aplicada com o "Autorizado" do usuário (vitrine do
Garden com o endereço). Depois, por decisão do usuário, distâncias e equipe saíram do app (formulário e Apresentação).
- 1: `utils/tipologiasDaVersao.ts` + `__tests__/tipologiasDaVersao.test.ts` (blocos reais do Garden: Tipo 1–4 e a
  Torre B com 26 unidades "Sem tipologia" → "Tipologia não definida"; a linha de área 0 fica fora). Cartões
  "Tipologias" depois da Ficha técnica.
- 2: `aplicar_20271129993000_portal_investidor_endereco_e_construtora.sql` escrita, **não aplicada**; o caminho do
  gestor (`comLocal`) já lê endereço, coordenada e quem constrói. Sem a migration, o link não mostra a seção nova.
- 3: "Localização e quem constrói" (`utils/localizacaoDaOportunidade.ts`,
  `__tests__/components/ApresentacaoProdutoEQuemConstroi.test.tsx`).
- 4: item 34 do plano da captação atualizado.
- **Achado de dado (item 1.2 do plano da captação):** na versão de 16/11, as 26 unidades da Torre B estão "Sem
  tipologia" (área média de 100,6 m²).

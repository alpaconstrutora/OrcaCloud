# Landing da oportunidade — desenho

Pedido do usuário (03–04/12/2026): "uma versão do Oportunidades em formato de landing page para termos um poder maior de
convencimento" — e, depois de recusar três esboços de página comum, "vamos criar uma landing moderna 3D", com três
reels do Instagram como referência. Este documento registra o que foi decidido na conversa e o que fica para quem
constrói.

## Por quê

O portal do investidor mostra a oportunidade em abas (Apresentação, Acompanhamento, Viabilidade, Documentos): é
completo, mas é consulta, não convencimento. O usuário quer uma peça de venda que se mande por link — "em vez de três
PDFs, uma página" — com a força visual das referências, para fechar captação.

### As três referências (vistas pelo agente em 04/12/2026)

1. **Cine Imobiliário** (`instagram.com/reel/DgDjJAbq-m5`) — site *cinematográfico*: imagem/vídeo realista em tela
   cheia, tipografia serifada elegante, tons escuros e dourados, palavras que surgem com a rolagem ("Idealizamos ·
   Desenvolvemos · Incorporamos · Construímos"), fecha em "Vamos conversar sobre o próximo projeto".
2. **"Aurora" em Unreal Engine 5.5** (`instagram.com/reel/DfmqZW0Ns63`) — vista aérea realista; uma unidade *acende*
   (contorno ciano) sobre a torre; barra inferior Apartamentos · Lazer · Piscina · Academia · SPA · Playground; entra no
   apartamento; cartão da unidade com planta, metragem e preço.
3. **omnyalab, "Claude + Higgsfield"** (`instagram.com/reels/Dfm-xp2RIC9`) — página única: as torres saem da neblina;
   painel de vidro "Escolha a vista" (frente, fundos, cobertura, acima das nuvens) troca entre tomadas de "drone"
   (vídeos gerados por IA a partir das imagens 3D); abre no celular sem app e se encaminha com um toque.

## Decisões do usuário

| # | Decisão | Quando |
|---|---|---|
| D1 | A landing é **versão nova**; o portal atual (abas) **continua existindo igual**. | 04/12 |
| D2 | **Só por link pessoal**, nunca página pública aberta (o marketplace público foi removido em 25/11, #726; anúncio aberto de investimento com retorno projetado pode ser oferta pública — tema do jurídico). | 03/12 |
| D3 | Dois públicos: **quem já é investidor** (pelo link do portal que já tem) **e quem ainda não é** (link só da landing, gerado pelo gestor para aquela pessoa). | 04/12 |
| D4 | Das peças tiradas da Apresentação em 29–30/11, **volta só a Localização** — e só na landing (a Apresentação do portal segue sem ela). "Quem constrói", aviso de risco e simulador **não** voltam. | 03/12 |
| D5 | Fechamento: **"Tenho interesse" registra** (valor pretendido + telefone) **e abre o WhatsApp** com mensagem pronta. | 04/12 |
| D6 | Estilo: **cinematográfico com pontos clicáveis** (abordagem A abaixo), não 3D ao vivo nem Unreal. | 04/12 |
| D7 | O Garden **já tem renders** (imagens estáticas). Movimento vem da página; vídeo é opcional por vista. | 04/12 |
| D8 | Pontos clicáveis abrem **cada unidade e cada área de lazer**. | 04/12 |
| D9 | Unidades marcadas por **grade pela fachada** (4 cantos + andares/posições, ajuste fino depois); **vista aérea: lazer marcado à mão** (contorno/ponto). | 04/12 |
| D10 | Cartão da unidade: tipologia, área, andar, status, preço de tabela — **nunca nome de comprador**, **para os dois públicos**. | 04/12 |
| D11 | Construção **dentro do app, com endereço próprio** (abordagem A de construção abaixo). | 04/12 |
| D12 | **Pode encaminhar o link.** O formulário de interesse vem com nome e telefone de quem recebeu, editáveis; cada telefone é um interesse; o painel mostra "via link de <nome>"; aberturas contam por link. | 04/12 |
| D13 | A fachada mostra a **situação de hoje** (status do Comercial, ao vivo); **vendidas destacadas como vendidas, sem preço** (prova de venda); um "situação de hoje" discreto junto da fachada. Números (VGV, TIR…) seguem da versão publicada. | 04/12 |

## Objetivos, não-objetivos, anti-objetivos

**Objetivos**
- Uma página que convence no celular (o link chega pelo WhatsApp) e no computador.
- O gestor monta a landing da oportunidade sem programador: textos, vistas (renders), fachadas, pontos de lazer.
- Saber quem abriu e se registrou interesse.

**Não-objetivos (agora)**
- Gerar vídeo por IA dentro do app (o usuário pode subir vídeos feitos fora, p.ex. Higgsfield).
- Tour interno do apartamento / linha do tempo da obra dentro da unidade (do reel 2) — fica para depois.
- Domínio próprio da landing (pendência separada do domínio do app).

**Anti-objetivos (falha mesmo que "funcione")**
- Virar vitrine pública: página sem link pessoal, indexável, listando oportunidades.
- Mostrar nome de comprador, riscos marcados "Só uso interno", ou qualquer dado de negociação.
- Página pesada que engasga no celular (3D ao vivo pesado, vídeos enormes sem fallback).
- Segunda fonte de status/preço de unidade (a fonte é o Comercial → Empreendimento; ver memória do espelho).
- Duplicar edição: vistas/fachadas/pontos se editam em **um** lugar (Editar Oportunidade), §18.1.

## Abordagens consideradas

**Estilo (D6)**
- **A — Cinematográfica com pontos clicáveis (escolhida).** Imagens/vídeos realistas em tela cheia, textos que surgem
  com a rolagem, painel "Escolha a vista", pontos clicáveis sobre a imagem. Roda liso no celular. Exige renders bons
  (o Garden tem).
- B — 3D ao vivo no navegador (prédio do Espelho 3D / prédio pelo Empreendimento). Automático, mas esquemático —
  longe do realismo das referências. Pode voltar como seção extra no futuro.
- C — Unreal com streaming. Realismo máximo, mas modelo por artista 3D e servidores com GPU por visitante. Fora do app.

**Construção (D11)**
- **A — Dentro do app, rota própria por link (escolhida).** Mesmo padrão do Espelho público (`/espelho/<token>`,
  `espelho_links_publicos`, RPCs DEFINER por token): reaproveita régua, cartão, interesse, mapa; carrega só o pedaço da
  landing; status/preço sempre vivos do Comercial.
- B — Site separado (outro projeto de publicação). Abre um pouco mais rápido e não troca a cada publicação do app,
  mas duplica componentes e padrões.
- C — Página estática gerada ao publicar. Rápida, mas status/preço congelam e não dá para saber quem abriu.

## O que se vê (ordem da página)

```
┌───────────────────────────────────────────┐
│ ABERTURA: render em tela cheia, aproxima  │  ← nome, tipo, cidade; vídeo se houver
├───────────────────────────────────────────┤
│ FRASES que surgem com a rolagem           │  ← tese do gestor
├──────────────────────────┬────────────────┤
│ VISTA escolhida          │ Escolha a vista│  ← troca com transição
│ • unidades acendem       │ ▸ Fachada A    │
│ • pontos de lazer        │ ▸ Lazer (aérea)│
│   → cartão ao tocar      │ ▸ ...          │
├──────────────────────────┴────────────────┤
│ ONDE FICA: mapa + endereço/bairro         │  ← volta só aqui (D4)
├───────────────────────────────────────────┤
│ OS NÚMEROS com a régua                    │  ← VPL/TIR × TMA, margem × 15–25%, payback "mês X de Y"
├───────────────────────────────────────────┤
│ CRONOGRAMA · RISCOS (só os não internos)  │
├───────────────────────────────────────────┤
│ [ Tenho interesse ] → registra → WhatsApp │  ← fixo no rodapé no celular (proposta)
└───────────────────────────────────────────┘
```

Tudo o que não é número/dado vem do gestor; números, cronograma e riscos vêm da **versão publicada** da oportunidade
(a mesma que o portal mostra: `fn_investor_portal_get_versao` / snapshot), nunca do estudo vivo.

## Como funciona (decidido + propostas do agente)

### Links

- **O token do portal nunca vai na URL da landing** *(decisão do agente)*: ele abre tudo do investidor (participações,
  aportes, relatórios) por 90 dias e a landing é feita para ser encaminhada (D12). Dentro do portal, "Ver
  apresentação" abre a landing ali mesmo, com o token em memória. O que se manda para fora é sempre um link da
  landing; o investidor cadastrado também pode ganhar o seu (link com `investor_id` preenchido).
- **Links da landing:** tabela nova no padrão de `espelho_links_publicos` — token aleatório de 64 hex,
  `opportunity_id`, `organization_id` (a da oportunidade), `investor_id` opcional, nome e telefone de quem recebeu, quem
  criou, ativo/revogado, validade. RLS ligada sem policies; tudo por RPC SECURITY DEFINER que valida o token; `REVOKE` de
  PUBLIC e `GRANT` só a `anon, authenticated` (regra das RPCs novas). *(proposta)*
- **Validade:** 90 dias, como o token do portal, renovável pelo gestor. *(proposta do agente)*
- **Onde o gestor gera:** na faixa do gestor do detalhe da oportunidade ("Links da landing": criar para [nome,
  telefone], copiar, mandar por WhatsApp, desligar, ver aberturas). *(proposta)*
- A página leva `noindex` e não lista outras oportunidades. *(anti-objetivo)*
- **Ciclo de vida** *(decisão do agente)*: oportunidade despublicada ou `captacao_ate` vencida → o link abre uma
  página "captação encerrada" (com o WhatsApp do contato), sem dados; troca da versão publicada → a landing mostra a
  nova; link desligado/vencido → "link indisponível".

### Interesse (D5)

- Grava em `opportunity_interests` (já aceita `investor_id` nulo e tem `valor_pretendido`), `stage='lead'`, com o
  link de origem (coluna nova). Investidor cadastrado: mesma regra de hoje (um interesse por investidor por
  oportunidade, atualiza). Sem cadastro (D12): o formulário traz nome e telefone de quem recebeu o link, editáveis;
  **um interesse por (oportunidade, telefone)**, atualiza; o painel mostra "via link de <nome do link>".
- Lead que depois vira investidor: os interesses ficam separados; o gestor liga pelo `vincularInvestorAoInteresse`
  que já existe *(decisão do agente)*.
- Piso do valor = `ticket_min` da oportunidade, como no portal.
- Depois de gravar, abre `wa.me/<contato_whatsapp da oportunidade>` com mensagem pronta (nome, oportunidade, valor).
- O gestor vê no painel de Interesses que já existe, com a origem ("link de João Silva").
- **Não** reaproveitar `submit_public_interest`: depende da coluna `no_marketplace`, removida no #726.

### Vistas, fachadas e pontos (D7–D9)

- Montadas em **Editar Oportunidade** (único lugar). Cada vista: nome ("Fachada", "Lazer"), render (imagem, bucket
  `empreendimento-midia`, até 5 MB) e vídeo opcional (até 50 MB, como a capa); ordem.
- **Fachada (D9):** em uma vista, o gestor escolhe a torre do Empreendimento, clica os 4 cantos da fachada no render e
  informa a faixa de andares e as posições visíveis; o app divide a fachada em perspectiva (homografia) e liga cada
  célula a uma unidade do Empreendimento; arrastar ajusta células fora do lugar. Uma vista pode ter mais de uma fachada.
- **Posição no andar:** `empreendimento_units` não tem coluna de posição; deriva-se da ordem das unidades no andar
  (`sort_order`, respeitando `empreendimento_towers.ordem_das_unidades_na_planta`). O ajuste manual cobre o que a
  ordem errar.
- **Lazer** *(decisão do agente, "um lugar só")*: cada ponto/contorno marcado à mão aponta para uma área comum já
  cadastrada no Empreendimento (`empreendimento_common_areas`, categoria LAZER — o Garden tem 12 áreas comuns); nome
  e descrição vêm de lá; a landing só guarda a posição no render.
- **Movimento sem vídeo:** aproximação lenta, profundidade com a rolagem e fusão entre vistas; com
  `prefers-reduced-motion`, imagem parada (como a capa já faz).
- Onde guardar (coluna jsonb na oportunidade vs. tabelas próprias): **fica para quem constrói**.

### Cartão da unidade (D10)

- Tipologia, área privativa, andar, status e preço de tabela; nunca comprador; mesmo para quem não é investidor.
- Preço só de unidade **disponível com "Exibir preço" ligado** (`show_price_to_broker`), como o Espelho público (#942)
  *(decisão do agente)*.
- Fonte: as unidades do **empreendimento da oportunidade** (não as obras ligadas ao investidor, que é o que o Espelho
  do investidor lê hoje) — RPC própria por token, resolvendo status no SQL como `fn_espelho_de_vendas_das_obras`
  (vendida/permutada/reservada/disponível; preço = `COALESCE(u.price, cp.current_price, cp.price)`).
- Situação de hoje (D13): vendida/permutada **destacada como vendida, sem preço**; reservada como reservada; o resto
  disponível. Números da página seguem da versão publicada (não recalcular VGV pelas unidades).
- **Empreendimento da oportunidade:** resolvido por `imovib_study_id` → `empreendimentos.imovib_study_id`. Conferido
  em 04/12: o Garden resolve para um só, "011 - Garden Cambuhy" (38 unidades, 12 áreas comuns).

### Localização (D4)

- Mapa Leaflet (já no app) com o ponto do terreno (`empreendimentos.terreno_latitude/longitude`), endereço e bairro
  que a vitrine já traz. Sem distâncias nem "quem constrói" (#863 os tirou a pedido).
- ⚠️ O Garden está **sem coordenada do terreno** (conferido 04/12): o usuário preenche no Empreendimento. Sem
  coordenada, a seção mostra só endereço e bairro (sem mapa vazio).

### Aberturas

- Registrar cada abertura do link (como `investor_portal_acessos`) e mostrar ao gestor "abriu N vezes, última em …".
  Até onde a pessoa rolou: **fica para quem constrói** decidir se entra na 1ª entrega.

## Restrições

- Banco: migrations novas aplicadas por `db query --linked -f`, com autorização do usuário em cada uma; nunca
  `supabase db push`.
- Portal/landing lê **sempre por RPC** (leitura direta de tabela por anon volta `[]` silencioso).
- Guia de UI do app para o lado do gestor (Editar Oportunidade, faixa do gestor); a landing em si é peça de venda,
  com linguagem visual própria inspirada nas referências, mas com a acessibilidade do guia.
- Organização da oportunidade é a dona de links e interesses (REGRA #5: nada de prop crua de organização).
- Celular primeiro.
- Repo público: renders sobem para o Storage, nunca para o repositório.
- Localhost primeiro, aprovação do usuário, depois PR/CI verde/merge/conferir produção.

## Validação no caso real

O Garden Cambuhy é o caso: renders do usuário, Torre A e B, lazer, versão publicada de 03/12 (`3579aa95…`), riscos
internos já marcados. A entrega só conta como pronta quando a landing do Garden convence o usuário no celular.

## O que fica para quem constrói

- Modelo de dados das vistas/fachadas/pontos (jsonb vs. tabelas).
- Biblioteca de animação/rolagem (o app já tem animações próprias da Apresentação; pode usar CSS/IntersectionObserver).
- Fatiar em entregas (sugestão: 1) links + landing com o que já existe (abertura com render, frases, local, números,
  cronograma, riscos, interesse+WhatsApp); 2) vistas + "Escolha a vista" + lazer; 3) fachadas + unidades; 4) aberturas
  no detalhe).
- Textos padrão quando o gestor não escreveu a tese.

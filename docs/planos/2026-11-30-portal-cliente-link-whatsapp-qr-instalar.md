# Portal do Cliente: link para o celular — WhatsApp, QR code e instalar como app

## Pedido original
> A versão mobile nao tem link para passar para o cliente?
> *(resposta: é o mesmo link; ofereci três complementos — WhatsApp, QR code, instalar na tela inicial)*
> faça o plano
>
> Sessão 708dea0d · 30/11/2026.

## Decisões tomadas com o usuário (30/11)
| Pergunta | Resposta |
|---|---|
| App instalado de quem só tem o link (sem senha) | **Lembrar o link no aparelho**: o app instalado abre direto no portal; revogar ou gerar novo link continua cortando o acesso |
| Ordem | **Três PRs: WhatsApp → QR → instalar** |

## Contexto (o que existe hoje, conferido em `origin/main` 5689c54)
- O link é um só (`/portal-cliente?token=…`, `clientPortalService.buildPortalUrl`) e já abre a versão de celular. Ele é gerado e copiado na janela **"Link de Acesso"** (`components/client/ClientPortalLinkModal.tsx`), aberta por Meus Clientes (`ClientList.tsx:1221/1341`) e pelo botão do topo do portal visto pelo gestor (`ClientArea.tsx:4499`). A janela só tem **Copiar Link**, gerar novo e revogar, mais o convite por e-mail (`ConvitePortalBloco`).
- **WhatsApp:** já existem **três cópias** da mesma função `wa.me`:
  - `services/docGen/envio.ts` (`telefoneWhatsApp`/`linkWhatsApp`);
  - `utils/contatoEPrazoDaOportunidade.ts` (`numeroDoWhatsApp`);
  - `utils/proPainelResumo.ts` (`linkWhatsApp`).

  O cliente tem `phone` (`types/users.ts`).
- **QR:** a biblioteca `qrcode` já está instalada e é usada em `components/AssetQrLabelModal.tsx:78` (`QRCode.toDataURL`).
- **Instalar (correção do que eu disse antes):** o app **já é instalável**. O `vite-plugin-pwa` (`vite.config.ts:120`) injeta o manifest **"Opura — Controle Operacional"** com `start_url: '/?utm_source=pwa'` em **todas** as rotas.
  - Pela configuração, o cliente que instalar a partir do link abre o app em `/`, que é o login interno, e perde o portal. Isso ainda **não foi testado em aparelho**.
  - Já existe um precedente de manifest próprio: `public/pro.webmanifest`, trocado em `components/pro/ProPublico.tsx:63-75`.
  - `/portal-cliente` sem token abre o `PortalLogin` (e-mail e senha), em `App.tsx:729` e seguintes.
- **Segurança, decisão anterior:** a varredura de 18/11 tirou os tokens de portal do Cache Storage porque sobreviviam ao "Sair" e eram legíveis por quem usasse o mesmo navegador (`lib/cacheDeNavegacao.ts`). Lembrar o link **contraria isso de propósito**, por decisão do usuário. Por isso o plano limita a gravação:
  - só grava quando o **cliente pede** "Instalar no celular";
  - apaga a gravação em "Esquecer este aparelho", em token inválido e no "Sair" do app;
  - nunca grava pelo gestor nem na prévia.

## Parte 1 — Enviar por WhatsApp (PR 1)
1. **Uma função só.** Criar `utils/linkWhatsApp.ts` com `numeroDoWhatsApp(telefone)` e `linkWhatsApp(telefone, texto)`, ambas puras.
   - Comportamento: só dígitos; 10 ou 11 dígitos ganham o 55; sem número sai `https://wa.me/?text=…`, e o WhatsApp pede para escolher o contato.
   - As três cópias passam a delegar a ela. Os nomes exportados continuam os mesmos, para os chamadores não mudarem.
   - Os testes atuais delas (`__tests__/docGenEnvio.test.ts`, `__tests__/proPainelResumo.test.ts`, `__tests__/components/PortalInvestidorContatoPrazoValidade.test.tsx`) seguem verdes.
2. **Janela "Link de Acesso":** com o link ativo, botão **"Enviar por WhatsApp"** ao lado de "Copiar Link". Ele abre `linkWhatsApp(client.phone, texto)` numa aba nova.
   - Texto: `Olá, {apelido ou primeiro nome}! Este é o seu acesso ao Portal do Cliente: {link}`.
   - Sem telefone no cadastro, o botão continua funcionando: o WhatsApp abre para escolher o contato. Abaixo aparece a nota "Cliente sem telefone no cadastro: escolha o contato no WhatsApp."
3. **Pronto quando:**
   - existe um teste de `utils/linkWhatsApp.ts`, com e sem DDI, vazio e com máscara;
   - um teste de componente da janela confere o `href` com e sem telefone;
   - `check-ui-standard.sh` dá 0 em `ClientPortalLinkModal.tsx`;
   - em produção, na janela de um cliente real, o `href` sai com o número e o link.

## Parte 2 — QR code (PR 2)
1. Na mesma janela, botão **"QR code"**, que mostra e esconde a imagem.
   - Desenho com `QRCode.toDataURL(link, { errorCorrectionLevel: 'M', margin: 1, width: 480 })`, mesmo padrão de `AssetQrLabelModal`.
   - Botão **"Baixar imagem"**, que salva `portal-{nome-do-cliente}.png` (nome passa por `sanitizeFileName`).
   - Uso esperado: o cliente aponta a câmera no atendimento presencial.
2. Gerar novo link troca o QR. Revogar esconde o QR.
3. **Pronto quando:**
   - um teste de componente confere que o QR aparece com o link ativo e some ao revogar;
   - num print de produção, lido com um leitor de QR, sai exatamente o link.

## Parte 3 — Instalar o portal no celular (PR 3)
**3.0 Prova em aparelho real, antes do código (o usuário segura os celulares).** Com uma página de teste no preview do PR, medir em **Android/Chrome** e **iPhone/Safari**:
- (a) qual endereço o app instalado abre: o `start_url` do manifest ou o endereço da página;
- (b) se o app instalado enxerga o `localStorage` gravado no navegador. No iPhone, a suspeita é de que o armazenamento seja separado.

O resultado decide o caminho do iPhone, que fica anotado no plano. Se o iPhone usar o endereço da página e não enxergar o armazenamento, ele instala **com o link no endereço** (sem o manifest próprio), e a lembrança vale só no Android.

1. **Manifest próprio** `public/portal-cliente.webmanifest`, irmão do `pro.webmanifest`:
   - `id`/`scope` `/portal-cliente`;
   - `start_url` `/portal-cliente?utm_source=pwa`;
   - nome "Portal do Cliente";
   - ícones atuais de `public/icons`.

   A troca do `<link rel="manifest">` sai de `ProPublico` para um helper comum, `lib/manifestoDaPagina.ts`, usado pelos dois. O portal troca o manifest só no acesso pelo link ou pelo login, nunca na prévia do gestor.
2. **Lembrança do link** em `lib/acessoLembradoPortalCliente.ts`, com `lembrar(token)`, `lido()` e `esquecer()`.
   - A chave tem o prefixo de app (`orca_…`), para o "Sair" do app também apagar. Isso vai ser conferido no código do Sair antes de escolher o nome.
   - Nada vai para log nem para o servidor.
3. **Entrada:** em `App.tsx`, o `clientPortalToken` passa a valer o `?token=` do endereço; sem ele, em `/portal-cliente`, vale o token lembrado; sem nenhum dos dois, abre o login, como hoje.
   - Um link novo aberto no aparelho substitui o lembrado, só se já houver um lembrado.
   - `ClientPortalTokenGate` com token inválido **apaga o lembrado** e mostra "Este acesso expirou. Peça um novo link à construtora."
4. **No portal, na folha "Minha conta" do celular:**
   - **"Instalar no celular"**, escondido quando já está rodando instalado (`display-mode: standalone`). Ele lembra o token e então:
     - no Android, chama o `beforeinstallprompt` guardado (reaproveitar a interface de `components/PWAInstallPrompt.tsx`);
     - no iPhone, mostra uma folha com os passos "Compartilhar › Adicionar à Tela de Início".
   - **"Esquecer este aparelho"**, que só aparece quando há link lembrado. Ele apaga e volta ao login.
5. **Pronto quando:**
   - existem testes de `acessoLembradoPortalCliente` e da precedência URL > lembrado > login;
   - um teste confere que token inválido apaga;
   - um teste confere que a prévia do gestor não troca o manifest nem grava;
   - no aparelho do usuário, Android e iPhone, o portal instalado abre direto no cliente certo;
   - depois de "Gerar novo link" no app, o instalado mostra "acesso expirou".

## Arquivos principais
- `components/client/ClientPortalLinkModal.tsx` (partes 1 e 2)
- `utils/linkWhatsApp.ts` (novo) mais as três cópias que delegam
- `public/portal-cliente.webmanifest`, `lib/manifestoDaPagina.ts`, `lib/acessoLembradoPortalCliente.ts` (novos)
- `components/pro/ProPublico.tsx`, `App.tsx` (`clientPortalToken`, `ClientPortalTokenGate`), `components/ClientArea.tsx` (folha "Minha conta")

## Publicação (cada PR, REGRA #8)
- Uma frente nova por PR (`git worktree add … origin/main` mais `npm ci`).
- O 1º commit do PR 1 copia este plano para `docs/planos/2026-11-30-portal-cliente-link-whatsapp-qr-instalar.md`.
- Para cada PR, em sequência:
  1. `npm run typecheck`;
  2. `check-ui-standard` nos `.tsx` tocados;
  3. a suíte do portal;
  4. CI com todos os jobs verdes no SHA;
  5. `gh pr ready` e merge condicional;
  6. `conferir-producao.sh` com um texto do bundle;
  7. prova em produção, anotada no plano.

## Fora de escopo
- As janelas de link dos outros portais (Corretor, Investidor, Fornecedor, Parceiro) e os links do condomínio (`OcupacoesTab`) e de Serviços (`ServicesOpportunityDetail`). Ficam podendo reusar `utils/linkWhatsApp.ts` depois.
- Envio automático pela API do WhatsApp da empresa: aqui é o `wa.me` aberto pelo gestor.
- Nome e ícone do app por organização: o manifest é um arquivo fixo, "Portal do Cliente".

## Verificação
- `npx vitest run` nos testes novos e nos três dos helpers de WhatsApp, mais `__tests__/components/ClientPortalAjuda.test.tsx` e a suíte do portal.
- Playwright, só leitura, com tokens no scratchpad:
  - a janela "Link de Acesso" logada, com o usuário digitando a senha, para conferir o `href` do WhatsApp e o QR;
  - `casca.js` continua TUDO OK nos 5 links;
  - um script novo que confere o `<link rel="manifest">` do portal e a ausência da troca na prévia.
- A parte 3 só fecha com o teste do usuário em Android e iPhone reais.

## Estado (30/11/2026)
- ✅ **Parte 1 — Enviar por WhatsApp:** no ar no **#870** (92ddd81). O domínio serve "Enviar por WhatsApp".
  - O nome do arquivo mudou para **`utils/linkWhatsApp.ts`** (já existem `whatsappOpenwa.ts` e `whatsappPedido.ts`, do envio automático). As três cópias antigas delegam a ele.
- ✅ **Parte 2 — QR code:** no ar no **#871** (d02aaad). O domínio serve "Baixar imagem".
- ✅ **Parte 3 — Instalar no celular:** no ar no **#872** (4250266), mas ⏳ **falta o teste em aparelho real** (Android e iPhone), feito pelo usuário.
  - **A prova em aparelho (3.0) não foi feita antes do código.** O desenho cobre as duas respostas possíveis:
    - Android usa o manifest próprio e o link lembrado;
    - iPhone fica **sem manifest**, e o ícone guarda o endereço com o link, sem depender do armazenamento.
  - O teste real é o que fecha a parte.
  - Defeito achado na prova do navegador: com o carregamento rodando duas vezes, a porta trocava "Este acesso expirou" por "Link inválido". Corrigido: "era lembrado?" é lido uma vez, na montagem.
  - Prova em produção, `C:/tmp/pwtest/portal-cliente-celular/instalar.js` com `BASE=https://orcacloud.vercel.app`, TUDO OK:
    - Android: o manifest é o `/portal-cliente.webmanifest` (`start_url=/portal-cliente?utm_source=pwa`) e abrir o link não grava nada;
    - iPhone: a página fica sem manifest, mostra os passos do Safari e não grava nada;
    - instalado: abre direto no portal do cliente lembrado e mostra "Esquecer este aparelho";
    - link lembrado que o banco recusa: "Este acesso expirou", apaga a lembrança e o botão leva ao login.
  - `casca.js` deu 1 falha, que aparece igual em produção sem a parte 3: o José Roberto hoje tem 5 abas no banco (saiu a Manutenção), e a lista local dizia 6. "Sem Mais" é o certo para 5 abas.
- ⏳ **Pendente com o usuário:**
  1. Instalar de verdade no Android e no iPhone: abrir pelo ícone, depois "Gerar novo link" no app e ver "Este acesso expirou".
  2. Conferir o WhatsApp e o QR na janela, logado.

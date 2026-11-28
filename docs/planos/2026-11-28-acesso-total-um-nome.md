# "Acesso total" com um nome só — a Área do Desenvolvedor deixa de dar poder

## Pedido original (28/11/2026)

> em minha organização > usuarios: Tem mensagem "Você não tem permissão para gerenciar o link desta pessoa nesta organização" Isso é resultado do seu trabalho?

> quem tem total poder no app desenvolvedor ou superadmin ou os dois?

> ficou confuso o desenvolvedor significar duas coisas

> pode corrigir

## O que se achou

- A mensagem vinha do banco (`mobile_link_status`: só owner/admin da org consulta o link de outra
  pessoa). A conta `desenvolvedor@` estava `member` na Alpa Construtora — a migration de 24/10 a
  tinha posto `owner` em todas as orgs; alguém a rebaixou depois (sem histórico em
  `organization_members`). Corrigido no banco com o ok do usuário: `owner` de novo.
- "Desenvolvedor" significava duas coisas: a conta `desenvolvedor@` (superadmin) e o grupo de login
  "Área do Desenvolvedor". A porta aceitava **qualquer membro de organização**, e ~20 travas da tela
  (`group === 'DESENVOLVEDOR' || isDevEmail`) davam a ele o poder do superadmin — que o banco não
  reconhece e recusa.

## O que muda

1. A porta "Área do Desenvolvedor" só aceita `temAcessoTotal(email)` (`services/profileService.ts`);
   os outros são recusados com "Entre pelo Portal do Colaborador".
2. Toda trava de poder da tela usa `temAcessoTotal(email)` — nunca o grupo nem `UserProfile.DEVELOPER`.
   O grupo continua escolhendo só portal/rótulo (Layout, avisos, porta, enum).
3. REGRA OBRIGATÓRIA #9 no `CLAUDE.md` + catraca em `__tests__/areaDoDesenvolvedorSoAcessoTotal.test.ts`
   (lista fechada dos arquivos que podem citar o grupo).

## Efeito para as pessoas

- altair.rosa@ e desenvolvedor@: nada muda.
- Quem entrava pela Área do Desenvolvedor sem ser superadmin: passa a entrar pelo Portal do
  Colaborador, com os botões que o banco de fato libera para o papel dele.

## Verificação

- `tsc` 0; 72 arquivos de teste afetados verdes (667 testes); contraprova da catraca com o
  `utils/gestorDoInvestidor.ts` antigo → falha apontando o arquivo.

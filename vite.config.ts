import path from 'path';
import fs from 'node:fs';
import { execSync } from 'node:child_process';
import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { VitePWA } from 'vite-plugin-pwa';
import { CACHE_NAVEGACAO, chaveDoCacheDeNavegacao, respostaSemUrl } from './lib/cacheDeNavegacao';

/**
 * Serve e emite o `.wasm` do `web-ifc` num caminho FIXO (`/wasm/web-ifc.wasm`).
 *
 * ─── NEM COMMITADO, NEM POR CDN ─────────────────────────────────────────────
 *
 * Commitar o binário pina a versão à mão, e ele envelhece calado no primeiro
 * `npm update` — passando a divergir do JS que o carrega. CDN é o erro clássico
 * de mismatch que o README do `bim-spike/` já documenta. Copiando do
 * `node_modules` no build, a versão bate SEMPRE com a instalada.
 *
 * Caminho fixo, e não `?url` com hash, porque `IfcAPI.SetWasmPath` recebe um
 * DIRETÓRIO e concatena o nome do arquivo — um nome com hash quebraria a
 * concatenação.
 */
function webIfcWasm() {
  const origem = path.resolve(process.cwd(), 'node_modules/web-ifc/web-ifc.wasm');
  return {
    name: 'opura-web-ifc-wasm',
    configureServer(server: { middlewares: { use: (rota: string, fn: (req: unknown, res: { setHeader: (k: string, v: string) => void; end: (b?: Buffer) => void }) => void) => void } }) {
      server.middlewares.use('/wasm/web-ifc.wasm', (_req, res) => {
        res.setHeader('Content-Type', 'application/wasm');
        res.end(fs.readFileSync(origem));
      });
    },
    generateBundle(this: { emitFile: (a: { type: 'asset'; fileName: string; source: Buffer }) => void }) {
      this.emitFile({ type: 'asset', fileName: 'wasm/web-ifc.wasm', source: fs.readFileSync(origem) });
    },
  };
}

/**
 * Os testes PESADOS — os que geram a casa e o prédio inteiros do zero (planta automática, marcos dos prédios de
 * referência, o editor montando o estudo). Viram o projeto `pesados` do Vitest; todo o resto é o projeto `leves`.
 *
 * ─── POR QUE EXISTE ─────────────────────────────────────────────────────────
 *
 * 20/11/2026: a CI levava 40–45 min em QUALQUER PR — até num PR só de `.md` (#598). Medido: 1.543 arquivos de teste,
 * e estes 12 somavam ~80 min dos ~91 min de CPU da suíte (só o marco dos prédios, 4 testes, 24,6 min). Um PR do Imovib
 * esperava 40 min por testes de código que ele nem importava.
 *
 * Agora (`.github/workflows/ci.yml`): `leves` roda inteiro em todo PR; `pesados` roda no PR SÓ se o PR mexe em algo que
 * eles importam (`vitest --changed`, pelo grafo de imports — sem lista de pastas a manter) e roda INTEIRO a cada push
 * em `main`. `npx vitest run` local continua rodando os dois.
 *
 * Teste novo que gera casa/prédio inteiro entra AQUI. Se não entrar, a CI avisa: `scripts/check-tempo-dos-testes.mjs`
 * reprova arquivo de `leves` que passe do teto de tempo, e diz para mover para esta lista.
 */
const TESTES_PESADOS = [
  // O marco dos prédios, um arquivo por prédio (era um só: 4 em fila, 24,6 min — ver `predioAutomaticoMarcoComum.ts`).
  '__tests__/predioAutomaticoMarcoR4.test.ts',
  '__tests__/predioAutomaticoMarcoR8.test.ts',
  '__tests__/predioAutomaticoMarcoR12.test.ts',
  '__tests__/predioAutomaticoMarcoRL.test.ts',
  // A casa e o prédio automáticos, cada um em partes (16/12/2026): inteiros, 8–16 min e 8–11 min num runner — o caminho
  // crítico de todo PR da planta. O lote/pedido comuns em `casaAutomaticaComum.ts` e `predioAutomaticoComum.ts`.
  '__tests__/blueprintCasaAutomatica.test.ts',
  '__tests__/blueprintCasaAutomaticaSobrado.test.ts',
  '__tests__/blueprintCasaAutomaticaLotes.test.ts',
  '__tests__/predioAutomatico.test.ts',
  '__tests__/predioAutomaticoInstalacoes.test.ts',
  '__tests__/components/BlueprintEditor.test.tsx',
  '__tests__/casaAutomaticaMarco.test.ts',
  '__tests__/predioDuasTorres.test.ts',
  '__tests__/predioEnvioAoEmpreendimento.test.ts',
  '__tests__/predioTerreoDeApartamentos.test.ts',
  '__tests__/predioTorreAbaixoDaRua.test.ts',
  '__tests__/predioSaidaPorAsa.test.ts',
  '__tests__/blueprintCasaLocaisDasPendencias.test.ts',
  '__tests__/blueprintCasaSaidas.test.ts',
];

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, '.', '');

  // Carimbo do commit dentro do bundle.
  //
  // Existe por um motivo específico: o Vercel COMPILA NA INFRAESTRUTURA DELE, com
  // as dependências dele. O `dist/` gerado aqui e o que o site serve têm o mesmo
  // tamanho e conteúdo equivalente, mas hashes de arquivo diferentes — logo,
  // comparar o nome do bundle local com o do site nunca prova nada. Foi assim que
  // a primeira versão de `scripts/publicar-producao.sh` acusou falha numa
  // publicação que estava correta.
  //
  // Com o commit dentro do bundle, a prova vira direta: baixa-se o que o site
  // entrega e procura-se o SHA. `BUILD_COMMIT` chega pelo `--build-env` do script;
  // no build local cai no git; sem nenhum dos dois, fica vazio e a checagem
  // simplesmente não roda (nunca dá falso positivo).
  const commit =
    process.env.BUILD_COMMIT ||
    process.env.VERCEL_GIT_COMMIT_SHA ||
    (() => {
      // `import` no topo, não `require`: este arquivo é ESM, e `require` aqui
      // lança — o catch engolia o erro e devolvia vazio, deixando o carimbo fora
      // do bundle sem ninguém perceber.
      try {
        return execSync('git rev-parse HEAD', { stdio: ['ignore', 'pipe', 'ignore'] })
          .toString()
          .trim();
      } catch {
        return '';
      }
    })();

  return {
    define: {
      __BUILD_COMMIT__: JSON.stringify(commit),
    },
    server: {
      port: 3100,
      host: '0.0.0.0',
    },
    plugins: [
      react(),
      tailwindcss(),
      webIfcWasm(),
      VitePWA({
        registerType: 'autoUpdate',
        includeAssets: ['favicon.ico', 'apple-touch-icon.png', 'icons/*.png', 'icons/*.svg'],
        manifest: {
          name: 'Opura — Controle Operacional',
          short_name: 'Opura',
          description: 'Gestão de obras e controle operacional de construção civil',
          theme_color: '#2563eb',
          background_color: '#ffffff',
          display: 'standalone',
          orientation: 'portrait-primary',
          scope: '/',
          start_url: '/?utm_source=pwa',
          lang: 'pt-BR',
          categories: ['business', 'productivity'],
          icons: [
            { src: 'icons/icon-72.png',  sizes: '72x72',   type: 'image/png' },
            { src: 'icons/icon-96.png',  sizes: '96x96',   type: 'image/png' },
            { src: 'icons/icon-128.png', sizes: '128x128', type: 'image/png' },
            { src: 'icons/icon-144.png', sizes: '144x144', type: 'image/png' },
            { src: 'icons/icon-152.png', sizes: '152x152', type: 'image/png' },
            { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
            { src: 'icons/icon-384.png', sizes: '384x384', type: 'image/png' },
            { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any maskable' },
          ],
          screenshots: [
            {
              src: 'icons/screenshot-mobile.png',
              sizes: '390x844',
              type: 'image/png',
              form_factor: 'narrow',
              label: 'Controle Operacional — Lista de OEs',
            },
          ],
          shortcuts: [
            {
              name: 'Controle Operacional',
              url: '/?view=operacional',
              icons: [{ src: 'icons/icon-96.png', sizes: '96x96' }],
            },
          ],
        },
        workbox: {
          // SW novo assume o controle imediatamente após deploy (evita tela branca
          // de stale-hash no primeiro acesso, pois o SW antigo deixa de servir HTML velho).
          skipWaiting: true,
          clientsClaim: true,
          cleanupOutdatedCaches: true,
          // Cache static assets + index.html (necessário para navigateFallback funcionar offline).
          // JS bundles excluídos do precache para evitar stale-hash white screen
          // (novo deploy muda hashes do JS; HTML precacheado é atualizado a cada build,
          // mantendo as referências aos hashes corretos).
          globPatterns: ['**/*.{css,ico,png,svg,woff2}'],
          maximumFileSizeToCacheInBytes: 8 * 1024 * 1024, // 8 MB limit
          // Skip Supabase API calls — too dynamic for precache
          navigateFallback: null,
          navigateFallbackDenylist: [/^\/api/, /^\/rest/, /^\/realtime/],
          runtimeCaching: [
            {
              // Navigation: always fetch fresh HTML from network (prevents stale JS hash mismatch after deploy)
              urlPattern: ({ request }: { request: Request }) => request.mode === 'navigate',
              handler: 'NetworkFirst',
              options: {
                // Chave SEM a query e sem UUID no caminho, resposta regravada sem
                // `url`: o cache antigo ('navigation-cache', apagado no boot em
                // index.tsx) guardava `?token=` de portal. Ver lib/cacheDeNavegacao.ts.
                cacheName: CACHE_NAVEGACAO,
                networkTimeoutSeconds: 4,
                cacheableResponse: { statuses: [0, 200] },
                plugins: [{
                  cacheKeyWillBeUsed: chaveDoCacheDeNavegacao,
                  cacheWillUpdate: respostaSemUrl,
                }],
              },
            },
            {
              // Cache Google Fonts
              urlPattern: /^https:\/\/fonts\.googleapis\.com\/.*/i,
              handler: 'CacheFirst',
              options: {
                cacheName: 'google-fonts-cache',
                expiration: { maxEntries: 10, maxAgeSeconds: 60 * 60 * 24 * 365 },
                cacheableResponse: { statuses: [0, 200] },
              },
            },
            {
              // Storage do Supabase: cacheia SÓ bucket PÚBLICO (/object/public/ e
              // /render/image/public/ — o que getPublicUrl gera). Download
              // autenticado (/object/<bucket>/..., /render/image/authenticated/) e
              // URL assinada (/object/sign/...) NÃO casam aqui e vão sempre à rede:
              // o cache é chaveado só pela URL, sobrevivia ao logout e devolvia
              // arquivo privado sem passar pela RLS do Storage. Nome novo de
              // propósito: o antigo ('supabase-storage-cache') tinha arquivo privado
              // e é apagado no boot e ao sair (lib/cacheDoStorage.ts).
              // `documents` e `organization-assets` ficam de fora: viraram privados
              // (lib/storageAssinado.ts) e a URL pública antiga deles não é arquivo
              // público — as entradas que sobraram são apagadas no boot.
              urlPattern: /^https:\/\/[^/]+\.supabase\.co\/storage\/v1\/(?:object|render\/image)\/public\/(?!documents\/|organization-assets\/)/i,
              handler: 'CacheFirst',
              options: {
                cacheName: 'supabase-storage-public-cache',
                expiration: { maxEntries: 200, maxAgeSeconds: 60 * 60 * 24 * 30 },
                cacheableResponse: { statuses: [0, 200] },
              },
            },
            {
              // REST do Supabase: SEMPRE rede, nunca cache no Service Worker.
              // Respostas são filtradas por sessão/RLS (chave só de URL cacheava
              // dado de um usuário/estado e servia para outro) e o React Query já
              // faz cache/dedup em memória com invalidação controlada. Cachear aqui
              // causava "dado some e volta só com hard refresh": em qualquer engasgo
              // de rede o NetworkFirst servia a lista antiga (ex.: organizações).
              urlPattern: /^https:\/\/.*\.supabase\.co\/rest\/.*/i,
              handler: 'NetworkOnly',
            },
          ],
        },
        devOptions: {
          enabled: false, // disable SW in dev to avoid auth/API conflicts
        },
      }),
    ],
    resolve: {
      alias: {
        '@': path.resolve(__dirname, '.'),
      }
    },
    test: {
      globals: true,
      environment: 'node',
      // Teste que precisa de DOM declara `// @vitest-environment jsdom` no
      // topo do próprio arquivo. Aqui havia um `environmentMatchGlobs` apontando
      // `__tests__/components/**` para jsdom — opção REMOVIDA no Vitest 4, que é
      // a versão em uso: ela não fazia nada e descrevia um mecanismo que não
      // existe mais. Config que mente custa mais caro que config ausente.
      setupFiles: ['__tests__/components/setup.ts'],
      // `--changed` (o filtro dos `pesados` no PR) roda TUDO quando o PR toca um destes: config e dependências (o
      // lockfile muda dependência sem mudar `package.json`), a própria CI, e as fixtures — lidas por `readFileSync`
      // (os marcos), invisíveis ao grafo de imports. Os setupFiles o Vitest acrescenta sozinho.
      // ⚠️ SEM `/**` no fim de padrão de ARQUIVO: o padrão do Vitest, `**/{vitest,vite}.config.*/**`, NÃO casa com
      // `vite.config.ts` (picomatch) — o PR #603 mudou o config e o `--changed` não rodou pesado nenhum, verde.
      forceRerunTriggers: [
        '**/package.json',
        '**/package-lock.json',
        '**/{vitest,vite}.config.*',
        '**/.github/workflows/**',
        '**/__tests__/fixtures/**',
      ],
      // `include`/`exclude` só dentro de cada projeto: com `extends: true` o Vitest CONCATENA listas, e um `include` aqui
      // em cima somaria todos os testes aos `pesados`.
      projects: [
        {
          extends: true,
          test: {
            name: 'leves',
            include: ['__tests__/**/*.test.ts', '__tests__/**/*.test.tsx'],
            exclude: ['**/node_modules/**', '**/.git/**', ...TESTES_PESADOS],
          },
        },
        { extends: true, test: { name: 'pesados', include: TESTES_PESADOS } },
      ],
    }
  };
});

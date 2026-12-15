/**
 * Harness da PÁGINA DE VENDA "Fachada que acende" (docs/planos/2026-12-15-pagina-de-venda.md, F0): a cena do app com
 * dados e imagens de FORA do repositório (render e unidades de cliente não entram aqui). A pasta de fora vira a
 * `public` do servidor, então os arquivos dela saem na mesma origem:
 *
 *   PROVA_PASTA=C:/caminho/fora/do/repositorio npx vite --config docs/spikes/pagina-de-venda/vite.prova.config.ts --port 3188 --strictPort --host 127.0.0.1
 *   http://127.0.0.1:3188/docs/spikes/pagina-de-venda/index.html?dados=/pagina.json
 *
 * O JSON: `{ nome, pagina, unidades, plantas }` — `pagina` no formato de `empreendimentos.pagina_de_venda`. Sem variáveis
 * de ambiente do app (`envDir` aponta para uma pasta que não existe).
 */
import path from 'path';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

const raiz = path.resolve(__dirname, '../../..');
if (!process.env.PROVA_PASTA) throw new Error('Diga a pasta dos dados em PROVA_PASTA (fora do repositório).');

export default defineConfig({
  root: raiz,
  publicDir: process.env.PROVA_PASTA,
  envDir: path.resolve(__dirname, 'sem-env'),
  define: { __BUILD_COMMIT__: JSON.stringify('prova-pagina-de-venda') },
  resolve: { alias: { '@': raiz } },
  plugins: [react(), tailwindcss()],
});

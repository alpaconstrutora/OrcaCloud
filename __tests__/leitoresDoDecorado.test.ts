/**
 * TODO leitor de `empreendimento_tipologia_decorado` está numa lista fechada (T7 de docs/planos/2026-11-28-tour-virtual.md).
 *
 * Por quê: o tour virtual gravou maquetes e o vídeo do passeio na tabela, e a ficha foi corrigida — mas a vitrine da
 * oportunidade lia a mesma tabela por OUTRO caminho (fn_oportunidade_na_vitrine e empreendimentoMidiaService) e, em
 * produção, o .mp4 virou a capa quebrada do Garden 01 e a galeria mostrou 34 imagens (28/11/2026). Agora o tour nasce
 * oculto (`publicado = false`) e todo leitor precisa olhar `publicado`. Leitor novo, sem estar aqui com o motivo,
 * fica vermelho: quem o escreveu tem de decidir se ele filtra.
 */
import { describe, expect, it } from 'vitest';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';

const RAIZ = process.cwd();
const TABELA = 'empreendimento_tipologia_decorado';
const FORA = new Set(['node_modules', '.git', 'dist', 'build', 'coverage', '__tests__', 'migrations', '.vercel', 'graphify-out']);

/** Arquivo de código → por que ele pode ler a tabela. */
const LEITORES_NO_CODIGO: Record<string, string> = {
  'services/empreendimentoTipologiaDecoradoService.ts': 'o CADASTRO: lê tudo, inclusive o oculto, para aprovar; o 3D do app passa por decoradoDaUnidade',
  'services/empreendimentoMidiaService.ts': 'vitrine do gestor: filtra publicado e só CORTE/AMBIENTE (igual a fn_oportunidade_na_vitrine)',
  'utils/espelhoDecoradoDaTipologia.ts': 'só no comentário — decoradoDaUnidade (a ficha) pula publicado = false',
};

/** Funções que citam a tabela SEM mostrar conteúdo a ninguém → por que não precisam olhar `publicado`. */
const FUNCOES_QUE_NAO_MOSTRAM: Record<string, string> = {
  fn_tour_arquivos_orfaos: 'só acha arquivo do bucket que NENHUMA linha usa (T8: limpeza), não decide o que vai ao ar',
};

function arquivos(dir: string, out: string[] = []): string[] {
  for (const nome of readdirSync(dir)) {
    if (FORA.has(nome)) continue;
    const p = path.join(dir, nome);
    if (statSync(p).isDirectory()) arquivos(p, out);
    else if (/\.(ts|tsx)$/.test(nome) && !/\.d\.ts$/.test(nome)) out.push(p);
  }
  return out;
}

/** Migrations em ordem de aplicação (o nome), incluindo as de subpastas. */
function migrations(): string[] {
  const dir = path.join(RAIZ, 'supabase', 'migrations');
  const out: string[] = [];
  const andar = (d: string) => {
    for (const nome of readdirSync(d)) {
      const p = path.join(d, nome);
      if (statSync(p).isDirectory()) andar(p);
      else if (nome.endsWith('.sql')) out.push(p);
    }
  };
  andar(dir);
  return out.sort((a, b) => path.basename(a).localeCompare(path.basename(b)));
}

/** Nome → corpo da ÚLTIMA definição de cada função nas migrations. */
function ultimasDefinicoes(): Map<string, { corpo: string; arquivo: string }> {
  const m = new Map<string, { corpo: string; arquivo: string }>();
  for (const arq of migrations()) {
    const sql = readFileSync(arq, 'utf8');
    const re = /CREATE\s+(?:OR\s+REPLACE\s+)?FUNCTION\s+(?:public\.)?"?(\w+)"?\s*\(/gi;
    for (let r = re.exec(sql); r; r = re.exec(sql)) {
      const tag = sql.slice(r.index).match(/\bAS\s+(\$[A-Za-z_]*\$)/);
      if (!tag) continue;
      const abre = sql.indexOf(tag[1], r.index);
      const fecha = sql.indexOf(tag[1], abre + tag[1].length);
      if (abre < 0 || fecha < 0) continue;
      m.set(r[1].toLowerCase(), { corpo: sql.slice(abre, fecha), arquivo: path.basename(arq) });
    }
  }
  return m;
}

describe('leitores do decorado (empreendimento_tipologia_decorado)', () => {
  it('todo arquivo de código que cita a tabela está na lista, com o motivo', () => {
    const citam = arquivos(RAIZ)
      .filter((p) => readFileSync(p, 'utf8').includes(TABELA))
      .map((p) => path.relative(RAIZ, p).split(path.sep).join('/'))
      .sort();
    expect(citam).toEqual(Object.keys(LEITORES_NO_CODIGO).sort());
  });

  it('o serviço da vitrine filtra o que está no ar e só usa foto', () => {
    const src = readFileSync(path.join(RAIZ, 'services/empreendimentoMidiaService.ts'), 'utf8');
    const linha = src.split('\n').find((l) => l.includes(`from('${TABELA}')`))!;
    expect(linha).toContain(".eq('publicado', true)");
    expect(linha).toContain(".in('papel', ['CORTE', 'AMBIENTE'])");
  });

  it('toda função SQL cuja última definição cita a tabela também cita publicado', () => {
    const semFiltro = [...ultimasDefinicoes().entries()]
      .filter(([nome, d]) => d.corpo.includes(TABELA) && !/\bpublicado\b/.test(d.corpo) && !(nome in FUNCOES_QUE_NAO_MOSTRAM))
      .map(([nome, d]) => `${nome} (${d.arquivo})`);
    expect(semFiltro).toEqual([]);
  });

  it('a vitrine do banco só pega foto no ar', () => {
    const vitrine = ultimasDefinicoes().get('fn_oportunidade_na_vitrine')!;
    expect(vitrine.arquivo).toBe('aplicar_20271130100000_portal_investidor_tipologias_do_empreendimento.sql');
    expect(vitrine.corpo).toMatch(/d\.publicado AND d\.papel IN \('CORTE', 'AMBIENTE'\)/);
  });
});

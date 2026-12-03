// Confere, depois do `next build`, que nenhuma rota pré-gerada recebe a CSP com
// nonce: o HTML gerado no build não tem o nonce da requisição, e a página quebraria.
// Também confere que cada prefixo de NONCE_ROUTES existe em src/app.
import { existsSync, readFileSync } from "node:fs";

const source = readFileSync("src/lib/security/csp.ts", "utf8");
const block = source.match(/NONCE_ROUTES = \[([\s\S]*?)\] as const/);
if (!block)
  throw new Error("NONCE_ROUTES não encontrado em src/lib/security/csp.ts");
const routes = [...block[1].matchAll(/"([^"]+)"/g)].map((match) => match[1]);

const manifestPath = ".next/prerender-manifest.json";
if (!existsSync(manifestPath))
  throw new Error("Rode `next build` antes de `check:csp`.");
const prerendered = Object.keys(
  JSON.parse(readFileSync(manifestPath, "utf8")).routes,
);

const failures = [];
for (const route of routes) {
  if (!existsSync(`src/app${route}`))
    failures.push(`${route}: rota inexistente em src/app`);
  for (const page of prerendered)
    if (page === route || page.startsWith(`${route}/`))
      failures.push(`${page}: pré-gerada, mas recebe CSP com nonce (${route})`);
}

if (failures.length) {
  console.error(`CSP reprovada:\n${failures.join("\n")}`);
  process.exit(1);
}
console.log(
  `CSP válida: ${routes.length} prefixos com nonce, nenhum entre ${prerendered.length} rotas pré-geradas.`,
);

# Publicação: CSP com nonce nas rotas dinâmicas

Data: 03/12/2026, manhã (horário de Fortaleza).
Origem: prioridade da análise de saúde de 02/12/2026. A CSP liberava
`'unsafe-inline'` em scripts em todas as páginas.

## O que foi publicado

- Commit `a47ca13` da `main` (PR #70). Sem migration.
- `src/proxy.ts` define a CSP de cada resposta (`src/lib/security/csp.ts`):
  - rotas dinâmicas em `NONCE_ROUTES` (`/acordos`, `/admin`, `/agenda`, `/cadastro`,
    `/entrar`, `/grupos`, `/historico`, `/mfa`, `/notificacoes`, `/painel`, `/perfil`,
    `/plantoes`, `/senha/nova`, `/suporte`): `script-src 'self' 'nonce-<por
    requisição>' 'strict-dynamic'`, sem `'unsafe-inline'`;
  - demais rotas, incluindo as pré-geradas (`/`, `/termos`, `/privacidade`,
    `/repasse-de-plantao`, `/lista-de-espera`, `/confirmar-email`, `/senha/esqueci`):
    `script-src 'self' 'unsafe-inline'`, como antes;
  - as duas políticas ganharam `object-src 'none'`.
- A CSP saiu do `next.config.ts`; os demais cabeçalhos de segurança continuam lá.
- `pnpm check:csp` (depois do build, dentro de `pnpm check`) falha se uma rota
  pré-gerada estiver em `NONCE_ROUTES`. No CI: "14 prefixos com nonce, nenhum entre 16
  rotas pré-geradas".
- `videos/` e `conteudo/` no `.gitignore` e fora da `check:secrets`.
- Vercel: o Preview `repassafe-staging-1v82pp96b` (commit `a47ca13`) foi promovido e
  gerou o deploy de produção `repassafe-staging-fs1eh1svp`
  (`dpl_71qp7W8CLaiC9NHfjitneHPNpCNN`), que serve `www.repassafe.com.br`.
  Retorno disponível: `dpl_FGoJL9E3h3YWy347HuF24XLNbXgf` (commit `b70d624`, PR #68).

## Antes

- CI do PR #70 verde: `e2e` (modo de desenvolvimento com nonce), `validate` (com
  `check:csp`) e `database`.
- `tests/csp.test.ts` (17 testes); Vitest com 371 testes; formato, tipos, lint, escopo
  e auditoria estática.
- Build de produção local (`next start`): nonce no cabeçalho e em 15 de 15 scripts de
  `/entrar`, `/cadastro` e `/senha/nova`; política estática em `/` e `/termos`;
  navegação no cliente sem violações. Em `localhost`, um cookie antigo de Supabase
  local trava a renovação de sessão; o teste foi feito por `127.0.0.1`.

## Depois (site publicado)

- Um único cabeçalho CSP por página. `/`, `/termos`, `/repasse-de-plantao` e
  `/senha/esqueci` com a política estática; `/entrar`, `/cadastro` e `/senha/nova`
  com nonce em 15 de 15 scripts. O nonce muda a cada requisição e a resposta sai com
  `Cache-Control: private, no-store`.
- No navegador, sem nenhuma mensagem de CSP ou erro no console: carga de `/entrar`;
  navegação no cliente `/entrar` → `/cadastro` → `/entrar` e `/` → `/entrar`; `/painel`
  sem sessão → `/entrar`.

## Não verificado

- A área logada com sessão real (painel, mural, acordos, agenda, administração). Os
  scripts dessas rotas recebem o nonce pelo mesmo mecanismo, mas vale abrir algumas
  telas no próximo uso e conferir o console.

## Retorno

Promover de volta `dpl_FGoJL9E3h3YWy347HuF24XLNbXgf`. Não há mudança de banco.

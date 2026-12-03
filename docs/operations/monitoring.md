# Monitoramento e alertas

## Sinais

| Sinal                     | Origem                            | Alerta inicial                       |
| ------------------------- | --------------------------------- | ------------------------------------ |
| Liveness                  | `GET /api/health`                 | 3 falhas consecutivas em 5 min       |
| Readiness                 | `GET /api/ready` com Bearer token | qualquer 503; S1 após 5 min          |
| Erros HTTP/Server Actions | logs estruturados da aplicação    | >5% em 5 min                         |
| Latência readiness        | `checks.*.durationMs`             | >2 s por 5 min                       |
| Auth/PostgREST/Storage    | Supabase Logs/Health Advisors     | erro sustentado ou indisponibilidade |
| Banco                     | Supabase Database Health          | conexões, CPU ou disco >80%          |
| Backups                   | painel/relatório operacional      | ausência de backup no RPO            |

`/api/health` prova apenas que o processo responde. `/api/ready` verifica banco e
bucket privado com timeout de três segundos e não devolve contagens, nomes ou erros
internos. `MONITORING_TOKEN` deve ser diferente por ambiente e enviado apenas em
header. Rotacione-o após exposição.

Teste manual/externo:

```bash
# Com READINESS_URL e MONITORING_TOKEN previamente injetados pelo cofre:
pnpm check:readiness
```

## Logs

Cada requisição recebe `x-request-id`, também devolvido ao cliente para suporte. Os
logs usam JSON com nível, evento, ambiente, timestamp e correlação. O sanitizador
remove chaves sensíveis inclusive em objetos aninhados. Não registrar corpo de
formulário, e-mail, IP, tokens, cookies, dados de pacientes ou dumps de erro do
provedor.

A Vercel está no plano Hobby: os logs de execução ficam disponíveis por 1 hora, sem
alertas nem envio para fora. Por isso os erros também ficam no banco (abaixo).

## Erros da aplicação

Desde 03/12/2026, sem fornecedor novo:

| Origem | Captura | Onde aparece |
| --- | --- | --- |
| Servidor (páginas, rotas, ações, proxy) | `onRequestError` em `src/instrumentation.ts` | log `app.error.server` na Vercel e `private.app_errors` |
| Navegador (erros não tratados, promessas rejeitadas, telas de erro da agenda e dos acordos) | `ClientErrorReporter` em `src/app/layout.tsx` → `POST /api/client-errors` | log `app.error.client` na Vercel e `private.app_errors` |

- **Sem dados pessoais:** `src/lib/observability/scrub.ts` troca e-mails,
  identificadores, CPF, telefones e tokens por marcadores e tira identificadores das
  rotas antes de registrar. Redirecionamentos e "não encontrado" do Next não contam.
- **Limites:** o navegador envia cada erro uma vez e até cinco por página; a rota
  aceita só a própria origem, até 4 KB e 30 envios a cada 10 minutos por IP. O banco
  grava no máximo 20 vezes o mesmo erro a cada 10 minutos.
- **Consulta:** `/admin/operacao`, seção "Erros da aplicação nos últimos 7 dias",
  agrupada por erro, com ocorrências, primeira e última vez e o resumo técnico
  (`digest`) para cruzar com os logs da Vercel enquanto existirem.
- **Retenção:** 90 dias, com limpeza diária (`purge-app-errors`, 06:30 UTC).
- **Rotina sugerida:** abrir a seção a cada dia de operação do piloto e após cada
  publicação. Não há alerta automático; um alerta por e-mail exigiria um envio a
  partir do banco ou outro serviço, a decidir.

Retenção inicial: 30 dias para logs operacionais e conforme política específica
para auditoria de negócio. A equipe deve acompanhar custos de ingestão e reduzir
ruído sem remover eventos de segurança.

## Responsabilidade

- responsável técnico: disponibilidade, erros e rollback;
- administrador da beta: impacto funcional e comunicação;
- encarregado definido pelo projeto: suspeita de privacidade;
- fornecedor: incidente comprovadamente localizado na plataforma.

Como produção ainda não está provisionada, a ativação do monitor externo e dos
destinos de alerta é um gate de lançamento, não uma configuração fictícia neste
repositório.

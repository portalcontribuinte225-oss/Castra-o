# Plano de implementação de consolidação do tratamento de erros em integrações e atendimento

## Origem

- Relatório da auditoria `/limpar tudo` concluída em 3 de dezembro de 2026, achados confirmados aprovados na conversa.
- Data do planejamento: `2026-12-03`.
- Classificação: `fullstack`.

## Resumo

Reutilizar a leitura de mensagens de erro em dois hooks do frontend e a resposta de erro idêntica em três rotas do backend.

## Escopo

### Dentro do escopo

`messageOf` nos hooks de configurações de e-mail e templates de WhatsApp. `sendFailure` nas rotas de e-mail, configurações de atendimento e atendimentos do WhatsApp.

### Fora do escopo

Mudanças no catálogo da Meta, nos templates aposentados, nas permissões e nos formatos diferentes de erro de outras rotas.

## Leitura de contexto

- `AGENT.md`.
- `.claude/skills/limpar/SKILL.md` e `.claude/skills/limpar/CATEGORIAS.md`.
- Relatório `/limpar tudo` e os pontos de código citados abaixo.

## Impacto por área

### Frontend

Usar uma função comum junto a `ApiError` para retornar uma mensagem presente em `ApiError` ou o fallback do chamador.

### Backend

Compartilhar a função de resposta entre as três rotas. Preservar o status, a máscara para falhas inesperadas e o corpo JSON atual. A rota de templates do WhatsApp tem uma variante que pode incluir `code`.

### Banco de dados

Sem impacto esperado. Migrations dependem de confirmação explícita, pois o ambiente pode apontar para produção.

### Infra e deploy

Sem impacto esperado.

## Arquivos provavelmente afetados

- `src/features/email/use-email-settings.ts` e `src/features/whatsapp-integration/use-whatsapp-templates.ts`
- `src/api.ts`, onde `ApiError` é definido
- `backend/src/routes/email.js`, `backend/src/routes/attendance-settings.js` e `backend/src/routes/whatsapp-attendance.js`
- Um módulo comum na camada HTTP do backend para a resposta compartilhada, se necessário

## O que será removido

- As duas declarações locais de `messageOf` após migrar os hooks.
- As três declarações locais de `sendFailure` após migrar as rotas.

## Estratégia de implementação

1. Comparar os fallbacks e a assinatura dos dois hooks, extrair o comportamento comum e manter cada texto no seu chamador.
2. Extrair a função idêntica das três rotas em um ponto comum da camada HTTP e ligar os chamadores.
3. Verificar mensagens para erro esperado e inesperado, status HTTP e formato JSON. Conferir que a rota de templates continua podendo devolver `code`.

## Regras de negócio identificadas

Um `ApiError` com mensagem não vazia fornece o texto ao frontend. O backend retorna o status e o texto do erro quando há status. Para falhas inesperadas, retorna `500` com a mensagem genérica do chamador.

## Regras multi-tenant e segurança

Preservar os middlewares, as permissões, a resolução do município e a mensagem genérica para falhas inesperadas. O tratamento comum mantém os detalhes de provedor e banco fora da resposta de falha inesperada.

## Validações necessárias

Cobrir `ApiError` com e sem mensagem, erro comum, status conhecido e erro inesperado. Conferir a variante com `code` na rota de templates.

## Testes necessários

### Frontend

Rodar `email-integration.test.tsx`, os testes existentes das integrações de WhatsApp e a suíte de `src`.

### Backend

Rodar `email-routes.test.js`, `attendance-settings.test.js`, os testes existentes de atendimento WhatsApp e a suíte completa. Adicionar cobertura de fallback apenas se faltar nos testes existentes.

### Conferência manual

Conferir o texto exibido quando uma configuração de integração falha em ambiente local.

## Comandos de validação sugeridos

```bash
npm run typecheck
npm test
node --test backend/test/*.test.js
npm run build
```

## Riscos e pontos de atenção

Unificar rotas com contratos diferentes pode perder o campo `code` ou mudar as mensagens de erro. A extração fica restrita às assinaturas e aos corpos idênticos.

## Perguntas em aberto

Nenhuma pergunta em aberto no escopo aprovado.

## Critérios de aceite

- As duplicações locais nos dois hooks e nas três rotas são removidas.
- Status, corpo JSON, mensagens de fallback e regras de acesso continuam iguais.

## Observações para a skill implementar

Aplicar o escopo deste plano com as regras de `AGENT.md`. Usar os testes existentes e complementar a cobertura onde houver um risco concreto de regressão. Conferir os demais planos da auditoria ao trabalhar em arquivos compartilhados, especialmente `src/styles.css`.

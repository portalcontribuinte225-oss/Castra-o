# Plano de implementação de limpeza do rascunho de solicitação

## Origem

- Relatório da auditoria `/limpar tudo` concluída em 3 de dezembro de 2026, achados confirmados aprovados na conversa.
- Data do planejamento: `2026-12-03`.
- Classificação: `frontend-only`.

## Resumo

Retirar dois parâmetros sem uso do hook de rascunho. O formulário continua usando esses valores para montar a ação de saída.

## Escopo

### Dentro do escopo

A desestruturação de `onBack` e `backLabel` em `useProcedureRequestDraft`.

### Fora do escopo

Alterações de navegação, texto da interface, envio da solicitação, payloads e histórico.

## Leitura de contexto

- `AGENT.md`.
- `.claude/skills/limpar/SKILL.md` e `.claude/skills/limpar/CATEGORIAS.md`.
- Relatório `/limpar tudo` e os pontos de código citados abaixo.

## Impacto por área

### Frontend

O hook passa a ler apenas os campos que usa. `ProcedureRequestForm` continua montando `exit` a partir de `onBack` e `backLabel`.

### Backend

Sem impacto esperado.

### Banco de dados

Sem impacto esperado. Migrations dependem de confirmação explícita, pois o ambiente pode apontar para produção.

### Infra e deploy

Sem impacto esperado.

## Arquivos provavelmente afetados

- `src/features/procedure-request/use-procedure-request-draft.ts`
- `src/features/procedure-request/procedure-request-form.tsx` como referência do comportamento de navegação
- `src/features/procedure-request/procedure-request-form-props.ts` como referência do contrato do formulário

## O que será removido

- A leitura local de `onBack` e a leitura com valor padrão de `backLabel` no hook.

## Estratégia de implementação

1. Conferir os consumidores do hook e o uso das duas propriedades no formulário.
2. Remover os dois campos da desestruturação do hook. Manter as propriedades públicas do formulário.
3. Conferir a saída com callback e rótulo personalizados, com rótulo padrão e sem callback.

## Regras de negócio identificadas

O botão de saída depende do callback fornecido ao formulário. O hook cuida dos dados do rascunho.

## Regras multi-tenant e segurança

A alteração fica na leitura das propriedades de navegação. O contexto de município, a autenticação e a submissão usam os caminhos atuais.

## Validações necessárias

O hook continua aceitando as propriedades do formulário pelo tipo atual e os dados do rascunho seguem validados pelas rotinas existentes.

## Testes necessários

### Frontend

Executar a suíte de `src`, incluindo os testes de anexos do formulário. Conferir que `noUnusedParameters` deixa de apontar os dois campos nesse hook.

### Backend

Executar a suíte de regressão do backend prevista no projeto.

### Conferência manual

Conferir o botão de saída e avançar pelas etapas de uma solicitação em ambiente local.

## Comandos de validação sugeridos

```bash
npm run typecheck
npm test
node --test backend/test/*.test.js
npm run build
```

## Riscos e pontos de atenção

Remover as propriedades do tipo público atingiria a navegação. A remoção fica na desestruturação do hook.

## Perguntas em aberto

Nenhuma pergunta em aberto no escopo aprovado.

## Critérios de aceite

- O hook deixa de desestruturar `onBack` e `backLabel`.
- O botão de saída continua aparecendo nas mesmas condições, com o mesmo texto e callback.

## Observações para a skill implementar

Aplicar o escopo deste plano com as regras de `AGENT.md`. Usar os testes existentes e complementar a cobertura onde houver um risco concreto de regressão. Conferir os demais planos da auditoria ao trabalhar em arquivos compartilhados, especialmente `src/styles.css`.

# Plano de implementação de agrupamento comum na agenda e no painel

## Origem

- Relatório da auditoria `/limpar tudo` concluída em 3 de dezembro de 2026, achados confirmados aprovados na conversa.
- Data do planejamento: `2026-12-03`.
- Classificação: `frontend-only`.

## Resumo

Consolidar a função de agrupamento usada na montagem da agenda e nas métricas de ocupação.

## Escopo

### Dentro do escopo

As duas declarações idênticas de `groupBy` e seus imports após a consolidação.

### Fora do escopo

Mudanças no calendário, nos indicadores, nas chaves de agrupamento e nos estilos.

## Leitura de contexto

- `AGENT.md`.
- `.claude/skills/limpar/SKILL.md` e `.claude/skills/limpar/CATEGORIAS.md`.
- Relatório `/limpar tudo` e os pontos de código citados abaixo.

## Impacto por área

### Frontend

Compartilhar uma função genérica de agrupamento entre os dois módulos. Manter o `Map`, a ordem de primeira ocorrência das chaves e a ordem dos itens em cada grupo.

### Backend

Sem impacto esperado.

### Banco de dados

Sem impacto esperado. Migrations dependem de confirmação explícita, pois o ambiente pode apontar para produção.

### Infra e deploy

Sem impacto esperado.

## Arquivos provavelmente afetados

- `src/features/agenda/agenda-data.ts`
- `src/features/dashboard/schedule-metrics.ts`
- Um módulo TypeScript comum no frontend para a função, caso a revisão de contexto confirme a ausência de equivalente reutilizável.

## O que será removido

- As duas declarações locais de `groupBy`, após extrair uma delas para o módulo comum.

## Estratégia de implementação

1. Conferir as chamadas atuais e os tipos de chave.
2. Extrair uma das implementações, com o mesmo contrato `Map<string, T[]>`, e atualizar os dois imports.
3. Comparar os resultados da agenda e do painel pelos testes de agendamentos, horários e ocupação.

## Regras de negócio identificadas

O agrupamento usa as funções de chave dos chamadores. Município, data e horário conservam os critérios que cada fluxo já aplica.

## Regras multi-tenant e segurança

Preservar a combinação de município e data nos pontos em que a agenda a utiliza. Evitar misturar contagens de municípios nos agregados do painel.

## Validações necessárias

Conferir lista vazia, chaves repetidas e ordem de inserção. Usar a implementação extraída com o alvo atual de TypeScript e navegador.

## Testes necessários

### Frontend

Rodar `agenda-data.test.ts`, `agenda-view.test.tsx`, `schedule-metrics.test.ts` e a suíte completa de `src`.

### Backend

Executar a suíte de regressão do backend prevista no projeto.

### Conferência manual

Comparar agenda e métricas de ocupação para um mesmo período e município.

## Comandos de validação sugeridos

```bash
npm run typecheck
npm test
node --test backend/test/*.test.js
npm run build
```

## Riscos e pontos de atenção

Reordenar os grupos ou alterar suas chaves pode mudar a apresentação e os totais. A extração deve copiar a lógica atual.

## Perguntas em aberto

Nenhuma pergunta em aberto no escopo aprovado.

## Critérios de aceite

- Agenda e painel usam uma implementação de agrupamento.
- Os resultados e a ordem preservam as expectativas dos testes de agenda e de ocupação.

## Observações para a skill implementar

Aplicar o escopo deste plano com as regras de `AGENT.md`. Usar os testes existentes e complementar a cobertura onde houver um risco concreto de regressão. Conferir os demais planos da auditoria ao trabalhar em arquivos compartilhados, especialmente `src/styles.css`.

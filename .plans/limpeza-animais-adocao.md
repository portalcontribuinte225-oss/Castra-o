# Plano de implementação de limpeza em animais e adoção

## Origem

- Relatório da auditoria `/limpar tudo` concluída em 3 de dezembro de 2026, achados confirmados aprovados na conversa.
- Data do planejamento: `2026-12-03`.
- Classificação: `fullstack`.

## Resumo

Reutilizar a normalização de microchip e a seleção de valores nas rotas de animais e adoção. Simplificar os aliases de status e um parâmetro sem uso no editor de adoção.

## Escopo

### Dentro do escopo

Quatro achados confirmados da auditoria. Duas consolidações no backend, os aliases de status de adoção e o callback de remoção de foto.

### Fora do escopo

Remoção da rota `/lookup`, mudanças nos formatos aceitos em óbito ou transferência e revisão de nomes de tela.

## Leitura de contexto

- `AGENT.md`.
- `.claude/skills/limpar/SKILL.md` e `.claude/skills/limpar/CATEGORIAS.md`.
- Relatório `/limpar tudo` e os pontos de código citados abaixo.

## Impacto por área

### Frontend

Consumir `AdoptionStatus` do contrato existente na adoção, na home, nas métricas e nos testes que importam aliases. Preservar o tipo do filtro da tela. O editor continua removendo fotos pelo índice.

### Backend

Fazer as duas rotas usarem a normalização de microchip já utilizada no cadastro de animais. Manter uma implementação para o `pick()` idêntico das duas rotas.

### Banco de dados

Sem impacto esperado. Migrations dependem de confirmação explícita, pois o ambiente pode apontar para produção.

### Infra e deploy

Sem impacto esperado.

## Arquivos provavelmente afetados

- `backend/src/routes/animals.js` e `backend/src/routes/adoptions.js`
- `backend/src/services/registered-animals/animal-data.js` e seus consumidores de normalização
- `shared/adoption-contract.js` como fonte de `AdoptionStatus`
- `src/features/adoption/adoption-status.ts`, `adoption-model.ts`, `adoption-view.tsx`, `adoption-confirmation.tsx`, `adoption-details-drawer.tsx` e `adoption-animal-editor.tsx`
- `src/features/dashboard/animal-metrics.ts`, `src/features/public-home/public-adoptions.tsx` e testes que importam os aliases

## O que será removido

- Os dois `normalizeMicrochip` locais das rotas.
- As duas funções locais `pick()` após ligar as rotas à implementação comum.
- `src/features/adoption/adoption-status.ts` após migrar todos os imports.
- O nome `photo` no callback de `filter` que remove foto pelo índice.

## Estratégia de implementação

1. Reusar `normalizeChip` nas duas rotas e conferir todas as entradas já aceitas.
2. Mover a implementação idêntica de `pick()` para um ponto comum do backend, com nome que explicite quais valores ela ignora. Migrar apenas animais e adoções.
3. Trocar os imports de status pelo contrato compartilhado. Ajustar a tipagem do estado do filtro onde necessário e apagar o arquivo de aliases.
4. Retirar o parâmetro sem uso do filtro de foto e validar o índice da foto principal após uma remoção.

## Regras de negócio identificadas

A normalização aplica a mesma conversão para texto, maiúsculas e remoção de caracteres fora de `A–Z` e `0–9`. O seletor das rotas ignora `undefined`, `null` e `""`, preservando `0` e `false`. A criação de solicitações conserva seu seletor próprio, que ignora apenas `undefined`.

## Regras multi-tenant e segurança

Preservar os middlewares, o município resolvido no servidor e o escopo das consultas. Manter as permissões de consulta, cadastro, adoção, óbito e troca de tutor.

## Validações necessárias

Conferir microchips com espaços, traços ou letras minúsculas, a validação atual de comprimento e a precedência dos valores enviados em atualizações. Confirmar os três status possíveis e a remoção de foto pelo índice.

## Testes necessários

### Frontend

Rodar os testes de cards de adoção, página pública e métricas. Ajustar os imports de status nos testes existentes.

### Backend

Rodar `animal-access-security.test.js`, `registered-animals.test.js`, `registered-animal-routes.test.js` e a suíte completa. Cobrir as diferenças entre `undefined`, `null`, `""`, `0` e `false` se os testes existentes não as exercitarem.

### Conferência manual

Conferir os filtros de adoção, a reativação e a remoção da foto principal e de uma foto secundária.

## Comandos de validação sugeridos

```bash
npm run typecheck
npm test
node --test backend/test/*.test.js
npm run build
```

## Riscos e pontos de atenção

Trocar o seletor por `||` ou `??` mudaria a precedência para alguns valores. Importar constantes com tipo mais estreito pode exigir tipar explicitamente o estado do filtro.

## Perguntas em aberto

Nenhuma pergunta em aberto no escopo aprovado.

## Critérios de aceite

- Uma normalização de microchip atende aos três pontos originais.
- As duas rotas usam o mesmo seletor e mantêm a precedência dos dados.
- Todos os consumidores usam `AdoptionStatus` e a remoção de fotos continua ajustando a foto principal.

## Observações para a skill implementar

Aplicar o escopo deste plano com as regras de `AGENT.md`. Usar os testes existentes e complementar a cobertura onde houver um risco concreto de regressão. Conferir os demais planos da auditoria ao trabalhar em arquivos compartilhados, especialmente `src/styles.css`.

# Plano de implementação de limpeza dos filtros e cabeçalhos de configuração

## Origem

- Relatório da auditoria `/limpar tudo` concluída em 3 de dezembro de 2026, achados confirmados aprovados na conversa.
- Data do planejamento: `2026-12-03`.
- Classificação: `frontend-only`.

## Resumo

Unificar o filtro de ativos de raças e bairros e remover o ramo de ícone sem consumidores do cabeçalho de modal.

## Escopo

### Dentro do escopo

O filtro de situação dos dois cadastros, a propriedade `icon` de `ModalHeader` e as duas regras do ícone.

### Fora do escopo

Redesenho dos modais e mudança de rótulos, permissões ou filtros adicionais.

## Leitura de contexto

- `AGENT.md`.
- `.claude/skills/limpar/SKILL.md` e `.claude/skills/limpar/CATEGORIAS.md`.
- Relatório `/limpar tudo` e os pontos de código citados abaixo.

## Impacto por área

### Frontend

Os dois cadastros passam a usar a mesma função de filtro. O cabeçalho mantém título, subtítulo, ações, fechamento e aparência atuais.

### Backend

Sem impacto esperado.

### Banco de dados

Sem impacto esperado. Migrations dependem de confirmação explícita, pois o ambiente pode apontar para produção.

### Infra e deploy

Sem impacto esperado.

## Arquivos provavelmente afetados

- `src/features/breeds/breeds-config.tsx` e `src/features/neighborhoods/neighborhoods-config.tsx`
- Um módulo comum do frontend para a lógica de filtro, se necessário
- `src/components/ui.tsx` e `src/styles.css`

## O que será removido

- As duas funções locais `matchesStatusFilter` após conectar o filtro comum.
- A propriedade `icon` e o trecho condicional que renderiza `.modal-header-icon` em `ModalHeader`.
- Os dois blocos destinados a `.modal-header-icon` em `src/styles.css`.

## Estratégia de implementação

1. Extrair a regra idêntica de filtro para um ponto comum e trocar as duas chamadas.
2. Conferir usos diretos e indiretos de `ModalHeader`, inclusive em testes. Remover a propriedade, o trecho JSX e seus seletores.
3. Validar os três estados do filtro e os cabeçalhos que usam as aparências padrão e de configuração.

## Regras de negócio identificadas

Em `all`, todos os itens passam. Em `active`, passam os itens cujo `active` é diferente de `false`, inclusive registros sem o campo. Em `inactive`, passam os itens com `active` igual a `false`.

## Regras multi-tenant e segurança

O filtro trabalha sobre os dados já carregados para o município. A remoção do ícone preserva ações e controles visíveis do modal.

## Validações necessárias

Checar as três opções de filtro e registros antigos com `active` ausente. Verificar que `.modal-header-icon` ficou sem referências e que o título e o fechamento mantêm sua acessibilidade.

## Testes necessários

### Frontend

Rodar `breeds.test.ts`, `neighborhoods.test.ts`, `config-ui.test.tsx` e a suíte completa de `src`.

### Backend

Executar a suíte de regressão do backend prevista no projeto.

### Conferência manual

Abrir os modais de raças e bairros, alternar os filtros e conferir os botões de fechar e salvar.

## Comandos de validação sugeridos

```bash
npm run typecheck
npm test
node --test backend/test/*.test.js
npm run build
```

## Riscos e pontos de atenção

Tratar `active` ausente como falso faria sumir registros antigos do filtro padrão. Remover apenas as regras associadas ao ícone.

## Perguntas em aberto

Nenhuma pergunta em aberto no escopo aprovado.

## Critérios de aceite

- Raças e bairros usam a mesma regra de filtro.
- `ModalHeader` fica sem a propriedade e o trecho de ícone, e o CSS fica sem os dois seletores associados.

## Observações para a skill implementar

Aplicar o escopo deste plano com as regras de `AGENT.md`. Usar os testes existentes e complementar a cobertura onde houver um risco concreto de regressão. Conferir os demais planos da auditoria ao trabalhar em arquivos compartilhados, especialmente `src/styles.css`.

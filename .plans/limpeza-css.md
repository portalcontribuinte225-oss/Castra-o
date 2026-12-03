# Plano de implementação de remoção de estilos duplicados e seletores órfãos

## Origem

- Relatório da auditoria `/limpar tudo` concluída em 3 de dezembro de 2026, achados confirmados aprovados na conversa.
- Data do planejamento: `2026-12-03`.
- Classificação: `frontend-only`.

## Resumo

Remover a primeira cópia de dois blocos CSS idênticos e limpar cinco classes órfãs de animais e adoção.

## Escopo

### Dentro do escopo

Os dois blocos duplicados e as cinco classes listadas em O que será removido.

### Fora do escopo

Reescrita da cascata do calendário, revisão geral de `!important`, alterações de layout e remoção do estilo de `ModalHeader`, tratada no plano de configurações.

## Leitura de contexto

- `AGENT.md`.
- `.claude/skills/limpar/SKILL.md` e `.claude/skills/limpar/CATEGORIAS.md`.
- Relatório `/limpar tudo` e os pontos de código citados abaixo.

## Impacto por área

### Frontend

Editar `src/styles.css` em pontos isolados. Manter posição e conteúdo das cópias posteriores e preservar os demais seletores de listas compartilhadas e blocos de mídia.

### Backend

Sem impacto esperado.

### Banco de dados

Sem impacto esperado. Migrations dependem de confirmação explícita, pois o ambiente pode apontar para produção.

### Infra e deploy

Sem impacto esperado.

## Arquivos provavelmente afetados

- `src/styles.css`
- `src/features/animal-services/animal-record-view.tsx` e `src/features/adoption/adoption-animal-editor.tsx` como referência de classes atuais

## O que será removido

- A primeira regra do grupo `.nr-shell .two-column-fields`, `.address-lookup-grid`, `.address-city-grid` e `.internal-microchip-row` com `gap: 10px` no mesmo contexto.
- A primeira regra idêntica de `.primary-action, .panel-header > .primary-action`, preservando a regra posterior e os estados do botão.
- Os seletores de `animal-detail-grid`, `animal-record-secondary-actions`, `animal-export-action`, `animal-record-actions` e `animal-photo-column`, inclusive em listas de seletores, seletores descendentes e regras responsivas. Apagar o bloco inteiro quando só houver seletores órfãos.

## Estratégia de implementação

1. Relocalizar as duas duplicações por seletor e comparar conteúdo, escopo de mídia e posição na cascata. Deletar as cópias anteriores.
2. Buscar as cinco classes no código e conferir classes construídas dinamicamente. Retirar as ocorrências do CSS mantendo os outros seletores do mesmo bloco.
3. Verificar que o CSS compila e conferir os pontos de interface atingidos em larguras desktop e móvel.

## Regras de negócio identificadas

Os seletores ainda usados e os valores efetivos das regras mantêm a cascata atual. A mudança retira regras redundantes e classes órfãs.

## Regras multi-tenant e segurança

A alteração é de estilo. Os componentes e seus controles de acesso seguem o código atual.

## Validações necessárias

Comparar a lista de regras antes e depois. Conferir que as cópias posteriores e estados como `:hover` e `:disabled` continuam presentes, e que os blocos de mídia mantêm os seletores ativos.

## Testes necessários

### Frontend

Executar o build do CSS e a suíte de `src`. Validar a remoção com busca pelos cinco nomes e pelas duas regras duplicadas.

### Backend

Executar a suíte de regressão do backend prevista no projeto.

### Conferência manual

Comparar o espaçamento de formulários, os botões primários e as telas de prontuário e adoção em desktop e celular.

## Comandos de validação sugeridos

```bash
npm run typecheck
npm test
node --test backend/test/*.test.js
npm run build
```

## Riscos e pontos de atenção

Mover a regra posterior alteraria a posição na cascata. Apagar uma lista inteira pode remover seletores compartilhados ainda usados.

## Perguntas em aberto

Nenhuma pergunta em aberto no escopo aprovado.

## Critérios de aceite

- Cada grupo duplicado permanece com uma única regra idêntica no contexto auditado.
- As cinco classes órfãs saem do CSS, preservando os demais seletores.
- Os estilos dos elementos ativos preservam a aparência esperada nas verificações desktop e móvel.

## Observações para a skill implementar

Aplicar o escopo deste plano com as regras de `AGENT.md`. Usar os testes existentes e complementar a cobertura onde houver um risco concreto de regressão. Conferir os demais planos da auditoria ao trabalhar em arquivos compartilhados, especialmente `src/styles.css`.

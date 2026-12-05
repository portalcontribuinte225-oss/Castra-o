# Plano de implementação — Clique e chegada na grade de Solicitações

## Origem

- Especificação e aprovação registradas na conversa sobre a grade principal de Solicitações.
- Data do planejamento — 2026-12-05.
- Classificação — `frontend-only`.

## Resumo

Restaurar a abertura do modal pelo clique na linha e reduzir a coluna **Ações** a um único ícone de **Registrar chegada**. Reutilizar o modal, a permissão e a operação de recepção existentes.

## Escopo

- Clique na linha de Solicitações e acesso pelo teclado por meio do botão de protocolo. Preservar o destino de Credenciamentos nas linhas dessa origem.
- Ícone de chegada para solicitações com visita confirmada para hoje e chegada pendente. Célula vazia quando a ação estiver indisponível.
- Registro direto quando houver uma visita elegível. Para várias visitas elegíveis, abrir a aba **Animais da solicitação** do modal existente, onde a equipe escolhe quem chegou.
- Pesagem e detalhes da recepção na aba **Animais da solicitação**. Análise documental e confirmação de agenda continuam no modal.
- A alteração é restrita à grade principal de Solicitações e aos pontos de abertura do modal necessários ao fluxo.

## Leitura de contexto

- `AGENT.md` e `.plans/recepcao-procedimento-e-padrao-de-grades.md`.
- Grade de Solicitações em `src/App.tsx` e os componentes `DataGrid` e `Button`.
- `RequestReceptionCell`, `RequestAnimalsTab`, `ReceptionFields`, `ProcessPreviewModal` e `useRequestActions`.
- Contrato `receptionVisits` e validações existentes em `backend/src/services/procedure-actions/procedure-reception.js`.

## Impacto por área

- **Frontend** — restaurar o clique na linha, renderizar o ícone de chegada com o `Button` do sistema e permitir abertura do modal na aba de animais quando necessário. Reaproveitar as notificações para sucesso e falha.
- **Backend, banco e infraestrutura** — usar o contrato, o endpoint, o armazenamento e o fluxo de publicação atuais.

Migrations não devem ser executadas sem confirmação explícita — o ambiente pode estar apontando para produção.

## Arquivos provavelmente afetados

- `src/App.tsx` — linhas e células da grade de Solicitações e abertura do modal.
- `src/components/data-grid.css` — acabamento do clique restrito às linhas de Solicitações.
- `src/features/process-modal/request-reception-cell.tsx` — componente a substituir por um botão dedicado à chegada no mesmo módulo ou em arquivo específico.
- `src/features/process-modal/process-modal.tsx` e, se necessário, `src/features/request-actions/request-actions.ts` — encaminhar a abertura para **Animais da solicitação** pelo fluxo atual de prévia.
- Testes de renderização e interação da grade e do modal.

## O que será removido

- Componente `RequestReceptionCell` com os controles de triagem, agenda e pesagem embutidos na linha.
- Atalhos **Analisar documentos**, **Revisar solicitação** e **Confirmar agenda** da coluna **Ações**.
- Formulário de peso, bloco expansível, textos de recepção, erro inline e travessão dessa coluna.
- Imports, props, estados e estilos que ficarem sem uso após a substituição.

## Estratégia de implementação

1. Usar o ponto de abertura existente no clique das células sem controle interativo. Manter o botão do protocolo como entrada por teclado e evitar disparo duplo em cliques no ícone ou no protocolo.
2. Reutilizar `resolveRequestProcedures`, `receptionVisits` e a data local da agenda para obter as visitas elegíveis. Renderizar um `Button` de ícone com nome acessível **Registrar chegada** na célula, sem borda ou texto visível.
3. Com uma visita elegível, chamar `REGISTER_ARRIVAL` com o animal e horário correspondentes. Com várias, abrir diretamente **Animais da solicitação** para a escolha individual. Bloquear cliques repetidos enquanto a gravação estiver pendente e usar as notificações do sistema para o retorno.
4. Remover a estrutura substituída e conferir os comportamentos da grade e do modal antes de rodar as validações do projeto.

## Regras de negócio e segurança

- Respeitar **Gerenciar solicitações**, o município da sessão e as validações do servidor. A chegada continua vinculada ao animal e à visita confirmada do dia.
- Excluir da ação solicitações encerradas, registros de credenciamento e visitas sem chegada pendente ou sem os pré-requisitos conhecidos pela interface. O servidor valida novamente a operação e a versão do processo.
- Para várias visitas, a equipe escolhe o animal e o horário na aba existente. O ícone da grade representa apenas a operação de chegada.
- A coluna **Ações** contém exclusivamente o ícone quando disponível. A pesagem e o andamento da recepção permanecem no modal.

## Validações e testes

- Clicar em uma célula de dados abre o modal correto. O protocolo abre o mesmo modal por teclado, sem duplicar a abertura.
- O ícone registra uma única visita, respeita o estado pendente e não dispara a abertura da linha. Com várias visitas elegíveis, abre a aba **Animais da solicitação** para seleção individual.
- Conferir célula vazia em solicitação sem horário de hoje, sem confirmação, encerrada, com chegada registrada ou com ação indisponível. Confirmar que a pesagem continua disponível no fluxo atual do modal.
- Conferir manejo de falha e conflito de versão pela notificação existente, sem conteúdo extra na célula.

## Comandos de validação

```bash
npm run typecheck
npm test
node --test backend/test/*.test.js
npm run build
```

## Riscos e pontos de atenção

- Propagação do clique pode abrir o modal junto com a ação de chegada. Tratar o evento sem mudar a semântica da tabela ou duplicar a navegação por teclado.
- Uma escolha automática com várias visitas pode registrar a chegada do animal errado. Encaminhar a escolha para a aba existente.
- A lista pode estar desatualizada. Usar o controle de versão da solicitação e atualizar a interface com o retorno da operação.

## Perguntas em aberto

Nenhuma.

## Critérios de aceite

- A linha da grade principal abre o modal em qualquer célula de dados.
- A coluna **Ações** mostra somente o ícone **Registrar chegada** quando aplicável e fica vazia nos demais casos.
- A chegada individual usa a operação existente e, quando houver várias visitas, o modal permite escolher qual registrar.
- O peso e os detalhes de recepção ficam em **Animais da solicitação**.

## Observações para a skill `implementar`

- Seguir `AGENT.md` e aproveitar os componentes, contratos e ações existentes.
- Remover os controles substituídos e preservar alterações locais de outras tarefas.

# Plano de implementação — Triagem e recepção

## Origem

- Especificação e esboço aprovados na conversa sobre a aba **Triagem e recepção** do modal de Solicitações.
- Data do planejamento: 05/12/2026.
- Classificação: fullstack.

## Resumo

Unificar **Análise de documentos** e **Animais da solicitação** em uma aba do modal de atendimento. A etapa atual abre automaticamente. A etapa concluída fica recolhida e pode ser consultada. Simplificar a grade de recepção e impedir a remoção de um procedimento após a chegada do animal para aquele atendimento.

## Escopo

### Dentro do escopo

- Aba **Triagem e recepção** com duas seções recolhíveis, usando os componentes de documentos, agenda e animais existentes.
- Deferimento gravado no próprio clique. Indeferimento com justificativa e confirmação. Transições visuais após resposta de sucesso do servidor.
- Ação **Confirmar agenda** na recepção, com o horário reservado e os bloqueios atuais. As ações de gestão do agendamento seguem acessíveis nos estados aplicáveis.
- Grade compacta com coluna **Peso (kg)** e ícones à direita para registrar chegada, salvar peso e remover procedimento, conforme a etapa.
- Bloqueio da remoção de procedimento na interface e no servidor após a chegada registrada para a visita correspondente.

### Limites do escopo

- O desenho se aplica ao modal de atendimento animal. Os modais de solicitações especiais, como credenciamentos, conservam suas abas e o fluxo de revisão atual.
- A grade externa de **Procedimento** continua sendo o local de registro do que foi realizado. A recepção opera com os dados e os critérios atuais de entrada nessa grade.

## Leitura de contexto

- [AGENT.md](../AGENT.md).
- [Modal de processo](../src/features/process-modal/process-modal.tsx), [rodapé](../src/features/process-modal/process-footer.tsx), [documentos](../src/features/process-modal/attachments-tab.tsx), [ações de anexos](../src/features/process-modal/use-attachment-actions.ts), [grade de animais](../src/features/process-modal/request-animals-tab.tsx) e [controles de recepção](../src/features/process-modal/request-reception.tsx).
- [Contrato de recepção](../shared/request-reception-contract.js), [estado da análise](../backend/src/services/documents/document-review-state.js), [aplicação das ações](../backend/src/services/procedure-actions/procedure-action-apply.js), [fluxo transacional](../backend/src/services/procedure-actions/procedure-action-handler.js) e [avisos ao tutor](../backend/src/services/request-change-notifications.js).
- [Plano de confirmação de agenda](confirmar-agenda-no-modal.md) e [plano de análise de documentos](analise-documentos-e-indeferimento.md).

## Impacto por área

### Frontend

- Reorganizar o modal e atualizar o atalho de recepção na grade de Solicitações. Manter o acesso a **Dados do tutor** e **Histórico** conforme as permissões vigentes.
- Derivar a etapa a partir da análise gravada, da reserva e das visitas. Usar controles de expansão acessíveis por teclado. Quando a seção ativa mudar após gravação, manter o foco em um controle visível.
- Reusar o envio de decisões e os controles de visualização, download, anexos complementares e correção. No atendimento animal, enviar um deferimento por clique e manter o estado pendente se a gravação falhar. O indeferimento segue o fluxo de correção existente.
- Mostrar **Confirmar agenda** em um único ponto. Usar a ação, o tratamento de reserva indisponível e o diálogo de reagendamento que já existem.
- Usar `DataGrid`, `Button` e `Input` existentes. Alinhar os controles à direita, com nomes acessíveis, dicas e área de clique adequada. Ativar o ícone de salvar peso quando houver valor válido e alterado. Preservar a gravação com Enter e a indicação de erro perto do campo.

### Backend

- Reusar as operações e validações de documentos, agenda, peso e chegada.
- Aplicar o bloqueio de remoção na operação existente, correlacionando o animal e o horário do procedimento com uma chegada gravada. Fazer a checagem dentro da transação que já bloqueia a solicitação para atualização e valida a versão.
- Preservar o registro de histórico e o comportamento atual de notificações. Cada gravação individual da análise pode emitir um aviso ao tutor pelos canais habilitados.

### Banco de dados

- Reusar os registros de recepção existentes em `workflow_data`. Sem alteração de esquema.
- Migrations não devem ser executadas sem confirmação explícita — o ambiente pode estar apontando para produção.

### Infra e deploy

- Sem impacto esperado.

## Arquivos provavelmente afetados

- `src/features/process-modal/` — `process-modal.tsx`, `process-labels.ts`, `process-footer.tsx`, `attachments-tab.tsx`, `use-attachment-actions.ts`, `request-animals-tab.tsx`, `request-reception.tsx` e `process-components.test.tsx`.
- `src/App.tsx` — atalho para abrir a recepção na grade de Solicitações.
- `backend/src/services/procedure-actions/procedure-action-apply.js` e `backend/test/request-procedure-actions.test.js` — validação de remoção após chegada.
- `shared/request-reception-contract.js` — reutilização da identificação de cada visita, com ajuste localizado se necessário para manter a mesma regra nas duas camadas.

## O que será removido

- Entradas e ramificações exclusivas das duas abas antigas no modal de atendimento animal. Reusar o conteúdo e os ramos ainda usados por outros tipos de solicitação.
- Entrada duplicada de **Confirmar agenda** no menu do atendimento animal após posicionar a ação na seção de recepção.
- No atendimento animal, a seleção de deferimento que exige uma gravação em lote posterior e os estados ou controles que ficarem sem uso nesse fluxo.
- Botão textual **Salvar peso**, lixeira posicionada junto ao nome do procedimento e textos repetidos da grade. Remover imports, propriedades e estilos exclusivos dos trechos substituídos.

## Estratégia de implementação

1. Mapear a aba única, o atalho de abertura e os estados de documentos, reserva e recepção a partir dos dados existentes. Preservar os pontos de entrada de solicitações especiais.
2. Integrar a análise de anexos e a ação de confirmação na mesma aba. Avançar a seção após confirmação da gravação pelo servidor e manter o conteúdo acessível para revisão posterior.
3. Reorganizar a grade e os ícones. Mostrar datas, horários e locais na linha apenas quando forem necessários para distinguir visitas. Manter a lixeira vinculada a cada procedimento quando houver vários para o mesmo animal.
4. Aplicar o bloqueio de remoção no frontend e no backend com a mesma correspondência de visita e validar erros, permissões e os casos com horários distintos.
5. Atualizar os testes afetados e executar as validações do projeto.

## Regras de negócio

- Com documentos obrigatórios pendentes, a seção de análise abre. A recepção fica recolhida com a informação que explica a espera.
- Após gravar o deferimento do último documento obrigatório, a seção de análise recolhe como **Concluída** e a recepção abre com o horário solicitado e **Confirmar agenda** quando os requisitos existentes forem satisfeitos. Documentos opcionais seguem disponíveis para consulta e análise.
- Solicitações sem análise obrigatória seguem a regra existente de liberação da agenda. Documento obrigatório indeferido mantém a pendência de correção conforme o fluxo vigente.
- Com a agenda confirmada para data futura, exibir **Aguardando a data agendada**. No dia agendado, abrir a recepção e disponibilizar o ícone de chegada nas visitas elegíveis.
- Após gravar a chegada, liberar a pesagem. A grade de **Procedimento** recebe o animal com agenda confirmada, chegada registrada e peso aferido salvo.
- A chegada de um animal bloqueia apenas a remoção dos procedimentos vinculados àquela visita. Outros animais e visitas continuam sujeitos às próprias condições de remoção.

## Regras multi-tenant e segurança

- Reutilizar a autorização atual de edição, análise e operação de procedimentos por município. Verificar a chegada pelos dados lidos do processo dentro da transação.
- Aplicar as verificações de permissão e versão nos mesmos pontos usados pelas ações atuais. Em caso de conflito, manter o estado gravado e orientar a atualização da tela com o retorno existente.

## Validações e testes

- Frontend: abrir na etapa correta em solicitação pendente, aprovada, confirmada para data futura e confirmada para hoje. Cobrir o atalho para recepção, o deferimento que falha, o motivo do indeferimento e a reserva indisponível. Conferir ícones, teclado, peso válido e leitura em tela estreita.
- Backend: manter a remoção permitida antes da chegada quando a ação já satisfaz as demais condições. Recusar remoção após chegada mesmo sem peso. Cobrir vários animais e visitas em horários distintos e preservar o controle de concorrência vigente.
- Conferência manual: percorrer um protocolo de teste da análise ao procedimento. Conferir uma solicitação com mais de um animal e verificar que cada linha avança de forma independente.

```bash
npm run typecheck
npm test
node --test backend/test/*.test.js
npm run build
```

## Riscos e pontos de atenção

- A gravação por clique muda a frequência potencial de avisos em relação ao lote. O comportamento segue o mecanismo de avisos já configurado e faz parte do escopo aprovado.
- Solicitações antigas podem ter dados parciais de agenda. Usar a resolução de visitas existente e o fluxo atual de recuperação de reserva.
- Evitar que a expansão da próxima etapa retire o foco do usuário ou oculte um erro de gravação.

## Perguntas em aberto

- Nenhuma. O deferimento individual e seu efeito possível nas notificações foram incluídos na proposta aprovada.

## Critérios de aceite

- As duas etapas ficam disponíveis na aba **Triagem e recepção**, com a etapa pertinente aberta ao entrar no modal.
- O último deferimento obrigatório gravado leva à seção de confirmação da agenda. Um erro de gravação mantém a análise pendente e apresenta o erro.
- No dia agendado, a grade permite registrar a chegada e salvar o peso por animal com os ícones alinhados à direita e sem informações repetidas.
- A remoção de um procedimento deixa de aparecer e é rejeitada pelo servidor após a chegada correspondente, inclusive quando a tela do operador estiver desatualizada.
- O encaminhamento à grade de **Procedimento** segue o estado real da agenda, da chegada e do peso.

## Observações para a skill implementar

- Usar este plano e o `AGENT.md` como fontes de contexto. Reutilizar os componentes e ações existentes, remover os trechos substituídos e limitar as mudanças ao fluxo aprovado.

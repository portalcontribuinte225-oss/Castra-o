# Plano de implementação — Recepção, Procedimento e padronização das grades

## Origem

- Especificação aprovada na conversa sobre a grade de Procedimento, as ações de recepção e o fluxograma.
- Referência visual: `atendimento-rapido-v2.1.html`, fornecido pelo usuário.
- Data do planejamento: 2026-12-05.
- Classificação: frontend + backend + persistência de dados no esquema atual.

## Resumo

Padronizar as listagens administrativas como grades compactas. Organizar o atendimento em três etapas: triagem e agenda, recepção e pesagem, e procedimento. A recepção registra chegada e peso por animal. O veterinário usa a grade de Procedimento para registrar e validar o que foi realizado. O fluxo fica disponível ao lado das notificações, com opção de download em PDF.

## Escopo

### Dentro do escopo

- Grades de Solicitações, Credenciamentos, Registro de animais e Adoção em lista, com cabeçalho único, linhas compactas, alinhamento de colunas e ações e rolagem horizontal em telas estreitas. Cada grade mantém as informações e ações próprias do seu fluxo.
- Ações de triagem e agenda antes da data. Acesso à análise de documentos e confirmação de agenda quando os requisitos atuais forem atendidos.
- Em Solicitações → Hoje, registrar chegada e peso aferido por animal. Mostrar os animais do protocolo, seus dados e seu andamento na aba **Animais da solicitação** do modal. Reutilizar o registro de recepção quando acessado de pontos diferentes.
- Grade de Procedimento conforme o HTML de referência, com uma linha por animal da visita, seleção individual e em lote e Finalizar acima. Incluir os detalhes clínicos e a emissão de receita no contexto do animal.
- Fluxograma na área de trabalho, ao lado das notificações, com download em PDF.

### Fora do escopo

- Novas ações ou novos resultados de cancelamento, indeferimento ou não comparecimento.
- Redesenho da galeria de Adoção, do portal público e das telas de configuração.
- Mudanças no catálogo de medicamentos, nas fórmulas de dose e nas regras de prescrição.

## Leitura de contexto

- `AGENT.md`, as decisões da conversa e `atendimento-rapido-v2.1.html`.
- `.plans/atendimento-rapido-procedimentos.md` e `docs/atendimento-rapido.md` para o comportamento existente de filtros, seleção, finalização e medicação.
- `src/App.tsx`, o componente `ListItemCard` e as listagens de Credenciamentos, Registro de animais e Adoção.
- `src/features/process-modal/`, `src/features/quick-attendance/` e o sino de notificações.
- Contratos compartilhados de procedimentos, agenda, permissões e histórico. Serviços existentes de ações de procedimento, bloqueio de atualização concorrente e visibilidade da solicitação.

## Impacto por área

### Frontend

- Criar uma base reutilizável para as quatro grades e aplicar o mesmo padrão à grade editável de Procedimento. Preservar a busca, os filtros, os contadores, as ações e a abertura de detalhes de cada listagem. Usar cabeçalhos acessíveis e controles operáveis por teclado.
- Em Solicitações, manter a barra com Hoje, Procedimento e Filtros. Usar os dados salvos para distinguir agenda confirmada, chegada registrada e pesagem concluída. Exibir ações da etapa ao lado do item pertinente. Em protocolos com vários animais, identificar explicitamente qual animal está sendo recebido ou pesado.
- Reorganizar o modal em **Análise de documentos**, **Animais da solicitação**, **Dados do tutor** e **Histórico**. Usar a aba de animais para dados e andamento da agenda e recepção. Reaproveitar as ações atuais de agenda e encerramento administrativo nos pontos em que se aplicam.
- Em Procedimento, usar a ordem **seleção e protocolo | animal | procedimento | medicamento | peso | dose | microchip | ações**. Exibir o peso registrado na recepção. Manter os medicamentos adicionais alinhados abaixo da linha correspondente. Por animal, oferecer detalhes de saúde e receita e aplicar as permissões atuais. Posicionar a seleção em lote no cabeçalho e o botão **Finalizar** acima da grade. Exibir o contador de animais da fila.
- No cabeçalho da área interna, incluir ícone com rótulo acessível **Fluxo de atendimento** ao lado do sino. Abrir o diagrama com as etapas **Triagem e agenda**, **Recepção e pesagem** e **Procedimento**, com um botão **Baixar PDF**.

### Backend

- Reaproveitar o fluxo versionado de ações da solicitação, incluindo o bloqueio transacional e o histórico. Adicionar operações de recepção para salvar chegada e peso com data, hora e autoria. Identificar o animal no processo e vincular o registro ao agendamento efetivamente confirmado pelo servidor.
- Validar a liberação no servidor e usar a mesma interpretação de elegibilidade na grade. Para finalizar, conferir agenda confirmada, chegada, peso aferido e procedimentos pendentes para a mesma visita. Usar o peso persistido na validação da dose e na gravação clínica. Uma alteração concorrente deve solicitar revisão e conservar os dados já salvos.
- Manter as transações independentes por solicitação na finalização em lote. Integrar as operações existentes de saúde e receita à grade, com validação por município e pelas permissões aplicáveis.
- Proteger os dados de recepção nos fluxos de criação e edição genérica e restringir a leitura à equipe autorizada. O acompanhamento público continua usando seus estados e dados próprios.

### Banco de dados

- Previsão de uso de `requests.workflow_data` para o estado da recepção e do histórico existente da solicitação para os eventos. A identidade do registro combina o animal com a visita confirmada, incluindo a identificação disponível do agendamento. Confirmar essa modelagem na implementação com os formatos de agenda vigentes.
- Usar o prontuário existente para persistir o atendimento concluído e o peso usado na validação. Uma solicitação anterior com agenda confirmada passa pela recepção para registrar presença e pesagem. Dados clínicos históricos já finalizados seguem consultáveis.
- Migrations não devem ser executadas sem confirmação explícita — o ambiente pode estar apontando para produção.

### Infraestrutura e deploy

- Usar o runtime e o fluxo de publicação vigentes. Gerar o PDF do fluxograma sob demanda com a biblioteca já usada pelos documentos e a mesma definição de conteúdo da versão exibida em tela.

## Arquivos provavelmente afetados

- `src/App.tsx`, `src/components/list-item-card.tsx` e os módulos `src/features/access-requests/`, `src/features/clinical-records/` e `src/features/adoption/`.
- `src/features/process-modal/`, `src/features/quick-attendance/`, `src/features/request-filters/` e `src/api.ts`.
- `shared/request-procedure-contract.js`, `shared/schedule-contract.js`, `shared/request-history-contract.js` e `shared/config-permission-contract.js`, conforme as ações adicionadas.
- `backend/src/routes/requests.js`, `backend/src/services/procedure-actions/`, a visibilidade da solicitação e os testes de autorização e atendimento.
- Cabeçalho junto a `src/features/staff-notifications/`, utilitários em `src/features/municipal-documents/` e `docs/atendimento-rapido.md`.

## O que será removido

- Renderização das listas em cartões e estilos exclusivos das variantes substituídas nas quatro telas. Remover `ListItemCard` e seus estilos quando a busca confirmar que todos os usos foram migrados.
- Cartões altos do modo Procedimento, rótulos repetidos por animal e os controles de seleção em lote fora do cabeçalho que forem substituídos pela seleção da grade.
- Editor clínico da aba **Procedimento e saúde** do modal. Remover seus controles, estilos, imports e lógica exclusivos após transferir as funções clínicas para a grade. Reutilizar diálogos e serviços que continuem necessários.
- Regra de liberação da fila baseada somente no status agendado e os caminhos clínicos substituídos que permitiriam finalizar sem passar pela recepção.

## Estratégia de implementação

1. Definir com os contratos existentes o registro da recepção por animal e agendamento. Ligar chegada e peso ao histórico, ao agendamento vigente, à autorização e ao controle de versão.
2. Integrar as ações na grade de Solicitações e os dados da recepção no modal. Reaproveitar os pontos de entrada para análise, confirmação e alteração da agenda.
3. Construir a grade de Procedimento na ordem do protótipo, alimentar a fila pela recepção e migrar a edição clínica do modal, incluindo saúde e receita.
4. Aplicar a grade compartilhada a Credenciamentos, Registro de animais e Adoção em lista. Conferir busca, filtros, navegação, paginação e ações existentes.
5. Adicionar o fluxograma ao cabeçalho e gerar o PDF com o mesmo conteúdo. Remover os componentes e estilos substituídos e validar a entrega completa.

## Regras de negócio identificadas

- Antes da data, a solicitação pode ter reserva, pendência documental ou agenda confirmada. Confirmar a agenda usa a reserva vigente e as validações atuais do processo.
- No dia, a recepção registra chegada por animal e depois o peso aferido. O registro de presença de um animal vale para os procedimentos dele agendados no mesmo horário. Procedimentos em outro horário têm a própria visita.
- A grade de Procedimento aceita apenas procedimentos pendentes de uma visita com agenda confirmada, chegada e peso válidos. O veterinário registra e valida o resultado e finaliza o atendimento.
- Um reagendamento vincula o próximo atendimento à recepção da nova visita. O histórico conserva os eventos da visita anterior. O fluxo atual determina os resultados de falta e cancelamento.
- Peso alterado antes da finalização exige revisão das doses afetadas de acordo com as regras atuais. A validação do servidor usa o valor salvo pela recepção.

## Regras multi-tenant e segurança

- Obter o município pela sessão e pelo vínculo persistido da solicitação. Resolver no servidor a relação entre protocolo, animal, procedimento e agendamento.
- Usar **Gerenciar solicitações** para a recepção e as permissões existentes de atendimento rápido, registro de procedimentos e emissão de receita para as ações clínicas correspondentes.
- Registrar o autor e o horário a partir da sessão e do servidor. Proteger o estado da recepção contra gravação em endpoints genéricos e exposição em respostas de acompanhamento público.
- O PDF do fluxograma é um guia operacional, com texto e diagrama do sistema, sem dados de solicitantes ou animais.

## Validações necessárias

- Conferir identificador do animal, agenda confirmada, data de atendimento, peso positivo na precisão aceita hoje e versão da solicitação.
- Tratar repetição da mesma ação, alteração concorrente do processo e reagendamento após registros de recepção. A finalização valida a elegibilidade atual sob bloqueio e grava resultado e prontuário na mesma transação por solicitação.
- Aplicar as validações existentes de medicamentos, doses, microchip quando necessário e receita. Validar o conteúdo e a ordem das etapas do diagrama e do PDF.

## Testes necessários

### Frontend

- Grades com cabeçalho único, filtros e ações equivalentes às listagens atuais, navegação por teclado e rolagem horizontal.
- Protocolo com vários animais e chegada parcial. O animal com chegada e sem peso continua aguardando na recepção. A grade de Procedimento mostra o peso salvo e seleciona individualmente ou em lote apenas os itens aptos para finalizar.
- Detalhes de saúde e receita na grade. Abertura do fluxograma pelo cabeçalho e download do PDF com as três etapas aprovadas.

### Backend

- Chegada e peso associados ao animal e ao horário corretos. Tentativas de finalizar sem agenda confirmada, chegada ou peso. Proteção contra gravação genérica e leitura indevida em acompanhamento público.
- Reagendamento após chegada, alterações concorrentes, mudança de peso após revisão da dose, autorização e isolamento entre municípios.
- Finalização parcial em lote, persistência no prontuário e preservação do histórico de resultados anteriores.

### Conferência manual

- Percorrer triagem, confirmação de agenda e recepção de dois animais do mesmo protocolo em momentos distintos. Conferir a entrada na grade somente após chegada e pesagem de cada um.
- Conferir a ordem e compactação das colunas do protótipo, seleção no cabeçalho, acesso a saúde e receita, finalização e histórico. Conferir as quatro listagens, o ícone ao lado das notificações e o PDF baixado.

## Comandos de validação sugeridos

```bash
npm run typecheck
npm test
node --test backend/test/*.test.js
npm run build
```

## Riscos e pontos de atenção

- Vincular a recepção ao protocolo inteiro ou somente à data pode liberar o animal ou o horário incorreto. A vinculação deve ser conferida pelo servidor a cada gravação e finalização.
- Uma edição em outra sessão ou uma nova pesagem pode invalidar a análise já feita na grade. Usar a versão existente e pedir revisão dos dados afetados.
- A movimentação da edição clínica exige conferir a autorização, os relatórios e as ações administrativas que dependiam do rodapé do modal.
- Cabeçalhos e ações compartilhados precisam preservar a abertura de detalhes e as particularidades das quatro telas. Testar a grade com rótulos longos, teclado e tela estreita.

## Perguntas em aberto

Nenhuma para o escopo aprovado.

## Critérios de aceite

- Solicitações, Credenciamentos, Registro de animais e Adoção em lista usam o mesmo padrão compacto de grade.
- A recepção consegue registrar a chegada e o peso de cada animal. A fila e a finalização em Procedimento dependem dos dois registros e de uma agenda confirmada para a visita.
- A grade de Procedimento segue a ordem do HTML, com seleção em lote e finalização, e centraliza as ações clínicas e a validação do que foi realizado.
- O modal da solicitação concentra a triagem, os dados do protocolo, a recepção e o histórico.
- O fluxograma pode ser aberto em um clique ao lado das notificações e baixado em PDF.

## Observações para a skill `implementar`

- Usar este documento como fonte do escopo, junto ao HTML de referência e ao `AGENT.md`.
- Implementar em etapas verificáveis, reutilizar as regras existentes e remover os caminhos e layouts substituídos conforme a seção de remoções.
- Qualquer migration depende de autorização explícita.

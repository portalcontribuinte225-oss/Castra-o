# Plano de implementação · Análise de documentos e indeferimento

## Origem

- Especificação aprovada no chat pela opção 1 da skill `planejar`.
- Data do planejamento em 28/11/2026.
- Classificação `frontend + backend + database`.

## Resumo

A equipe salva a análise de vários anexos de uma vez e o cidadão recebe um aviso com o resultado. O cidadão envia a correção na mesma solicitação e a equipe analisa a nova versão. A decisão sobre o pedido inteiro passa a ser registrada como **Indeferida** e usa o aviso reutilizável **Solicitação indeferida**.

## Escopo

- Análise em lote na aba **Análise de documentos**, nos pontos de entrada Solicitações e Agenda.
- Envio de documento corrigido pelo tutor na própria solicitação e nova análise no mesmo protocolo.
- Situação documental no pedido, liberação de **Confirmar Agenda** e situação geral na consulta por protocolo.
- Situação **Indeferida** para decisões sobre o pedido inteiro, com apresentação coerente nas telas, histórico, filtros, relatórios e avisos.
- Avisos **Análise de documentos** e **Solicitação indeferida**, usando a infraestrutura e os canais configurados no município.
- Conferência dos demais pontos da revisão dos avisos. Registrar o comportamento de **Contato alterado**, os parâmetros de **SMS** e o resultado de uma falha no **Lembrete de procedimento**.

## Leitura de contexto

- `AGENT.md`, `.claude/skills/planejar/SKILL.md` e decisões aprovadas no chat.
- `attachments-tab.tsx`, `process-modal.tsx`, `use-attachment-actions.ts`, `request-actions.ts` e a área **Minhas solicitações**.
- Rotas `requests.js` e `accessRequests.js`, serviços de documentos e o padrão de consulta com titular, município e bloqueio da solicitação.
- Contratos de situações, agenda, histórico e mensagens. Serviços de entrega e consulta por protocolo.
- A migration inicial de `requests.status` e a referência ao modelo `castracao_documentos_analisados` em `.plans/padrao-mensagens-acesso-por-cpf.md`.

## Impacto por área

### Frontend

- Exibir as colunas **Deferir** e **Indeferir** com caixas de seleção para cada anexo pendente. Marcar uma opção desmarca a outra do mesmo anexo. Ao marcar **Indeferir**, apresentar a justificativa na linha.
- Usar um botão **Salvar** para as decisões marcadas. Durante a gravação, impedir segundo envio. Em caso de erro, conservar as decisões e justificativas para correção ou nova tentativa.
- Exibir **Enviar documento corrigido** em **Minhas solicitações** para o anexo com pendência. O modal mostra o documento, o motivo e o campo de arquivo. **Enviar** atualiza a solicitação e exibe a nova versão como **Pendente de análise**.
- Atualizar lista, filtros, situação do processo, histórico, painel, relatórios e consulta para apresentar **Indeferida**. Na consulta pública, exibir situação e andamento geral para os pedidos já consultáveis.

### Backend

- Aproveitar `PATCH /requests/:id` para a gravação interna das decisões em `documentReviews[]`. Validar o lote antes do commit, registrar a revisão no histórico e gerar um evento **Análise de documentos** após a gravação das decisões.
- Criar uma ação autenticada de substituição de um anexo indeferido para o titular. Usar o padrão de busca do pedido por conta e município em `sourceRequest`, com bloqueio da linha na transação. Validar a versão atual do anexo, criar novo identificador e recibo com `createReceivedDocument` e registrar a substituição no histórico.
- Reutilizar a definição, as validações de conteúdo e os limites de arquivo do documento. Substituir a versão corrente no pedido e guardar no histórico os metadados da análise anterior.
- Registrar `INDEFERIDA` quando a equipe confirma uma decisão de indeferimento do pedido inteiro. Tratar como situação de encerramento nas regras do pedido e da agenda, liberando eventual reserva. Usar a transição para gerar o evento **Solicitação indeferida**.
- Aproveitar a decisão já existente no credenciamento para o mesmo aviso. Enviar ao e-mail de contato quando o aviso estiver habilitado no município. A identificação no texto pode usar o tipo do pedido, pois esse cadastro usa uma referência interna.

### Banco de dados

- Preparar uma migration nova para incluir `INDEFERIDA` na restrição de `requests.status`. A restrição atual aceita `NOVA`, `AGENDADA`, `REALIZADA` e `CANCELADA`.
- Reutilizar os campos existentes de documentos, histórico e dados do fluxo. Cada nova versão tem seu próprio identificador e recibo. Os estados da análise documental seguem as regras dos anexos obrigatórios.
- Tratar na leitura os registros com indeferimento antigo gravado como cancelamento, preservando a situação e o histórico dos demais cancelamentos.

> Migrations não devem ser executadas sem confirmação explícita — o ambiente pode estar apontando para produção.

### Infraestrutura e configuração

- Reutilizar as integrações de e-mail, WhatsApp e SMS e as configurações por município. O usuário coloca o link fixo do sistema diretamente nos templates.
- Conferir a existência de `castracao_documentos_analisados` no canal configurado para reaproveitar o modelo. O evento de análise volta ao catálogo do código. Aproveitar o evento e o modelo **Solicitação indeferida** já existentes.
- Fornecer os campos dos avisos aos templates de e-mail e WhatsApp. Usar o texto curto de cada aviso no catálogo de SMS, respeitando seus limites.

## Arquivos provavelmente afetados

- `src/features/process-modal/attachments-tab.tsx`, `use-attachment-actions.ts`, `attachment-rows.ts`, `process-modal.tsx`, `src/styles.css` e testes do modal.
- `src/features/tutor-access/tutor-area.tsx`, `src/App.tsx` em **Minhas solicitações**, `src/api.ts` e `src/features/request-access/public-request-tracking.tsx`.
- `src/domain.ts`, ações de solicitações, agenda, credenciamento, métricas do painel e relatórios do processo.
- `backend/src/routes/requests.js`, `accessRequests.js`, `backend/src/services/documents/document-reviews.js`, `request-documents.js` e o serviço de substituição de anexo.
- Serviços de agenda, histórico, consulta por protocolo e `backend/src/services/request-change-notifications.js`, `notifications/notification-events.js`, `notification-message.js` e adaptadores de envio.
- `shared/request-contract.js`, `request-procedure-contract.js`, `schedule-contract.js`, contratos de histórico, consulta, notificações e catálogos de mensagens.
- Nova migration versionada e testes relacionados a revisão de documentos, titularidade, agenda e notificações.

## O que será removido

- Botões **Deferir** e **Indeferir** que gravam decisões individuais na aba de anexos e as classes CSS exclusivas dos botões substituídos.
- Diálogo `REJECT_DOCUMENT` de indeferimento individual, seus callbacks de gravação imediata e os imports e estados exclusivos desse fluxo. Os diálogos usados nas demais ações continuam com seus consumidores.
- Caminho que grava novos indeferimentos de solicitação como `CANCELADA` com motivo `Indeferido` e a regra que usa essa combinação como gatilho de envio.
- Mapeamento da recusa do credenciamento para **Cancelada** na lista de solicitações.

## Estratégia de implementação

1. Preparar a migration e atualizar o contrato de situação. Aplicar `INDEFERIDA` na decisão do pedido inteiro, nas regras de encerramento, agenda, histórico, consulta e métricas, com leitura dos resultados já gravados.
2. Trocar a revisão individual pelos controles em lote. Usar a transação existente para validar, salvar e registrar as decisões. Atualizar a situação do pedido a partir dos documentos obrigatórios.
3. Acrescentar o modal de correção e a ação autenticada de substituição. Atualizar o painel do cidadão após o envio, e carregar a nova versão pendente na tela de análise da equipe.
4. Configurar os dois usos nos catálogos, preparar as variáveis com os dados gravados no servidor e acionar o envio após a confirmação da gravação. Usar o retorno de entrega no histórico e no feedback da equipe.
5. Validar as duas etapas do atendimento, a padronização de **Indeferida** e a entrega por canal. Registrar também a conferência dos demais avisos da revisão.

## Regras de negócio identificadas

- Cada anexo aceita uma decisão por vez. O indeferimento exige justificativa. **Salvar** aplica as decisões marcadas em conjunto e deixa os anexos sem marcação pendentes.
- Um documento obrigatório indeferido deixa a solicitação **Com pendência de documentos**, no mesmo protocolo. O cidadão usa **Enviar documento corrigido** e a nova versão entra como **Pendente de análise**.
- Ao salvar a nova análise, o cidadão recebe a mensagem atualizada. Com todos os obrigatórios deferidos, o aviso informa que os documentos foram aprovados e libera **Confirmar Agenda**. A confirmação da agenda é a ação que envia data e horário.
- Uma decisão de negar o pedido inteiro usa **Indeferida**. **Cancelada** identifica cancelamento ou desistência. O registro de **Não compareceu** tem sua regra operacional e seu aviso próprios.
- Cada salvamento de decisões gera um único evento de análise, com resultado consolidado quando houver várias decisões. A entrega usa os canais habilitados, o acompanhamento consentido e os contatos disponíveis na solicitação.

### Aviso Análise de documentos

Campos de nome, protocolo, documento e status do documento. O mesmo modelo recebe um anexo ou o resumo da análise em lote.

> Olá, {{nome}}!
>
> Há uma atualização na análise dos documentos da sua solicitação **{{protocolo}}**.
>
> **{{documento}} · {{status_documento}}**

### Aviso Solicitação indeferida

Campos de nome, tipo do pedido, protocolo quando disponível, motivo e orientação. A identificação pode reunir o tipo e o protocolo em um trecho já formatado. No credenciamento, usa o tipo do pedido com o e-mail informado pelo responsável.

> Olá, {{nome}}!
>
> Seu pedido de **{{tipo_solicitacao}}**, protocolo **{{protocolo}}**, foi analisado e não foi aprovado.
>
> O motivo é que {{motivo}}.
>
> {{orientacao}}

Em ambos os avisos, o usuário inclui a frase **Acesse o sistema para acompanhar sua solicitação.** e o link fixo nos templates do canal.

## Regras multi-tenant e segurança

- A sessão identifica o tutor e seu município. A ação verifica no servidor o titular, o município, a situação aberta e a versão indeferida do anexo. O servidor determina o tipo e o vínculo do documento a partir do que está gravado.
- A gravação de decisões exige o acesso da equipe no município e as permissões atuais de revisão. A substituição do arquivo é uma ação restrita ao próprio pedido do cidadão.
- Justificativa e envio de arquivo ficam na solicitação autenticada. A consulta pública projeta a situação geral e os eventos do processo. Avisos recebem apenas os motivos destinados ao cidadão.

## Validações necessárias

- Validar que cada decisão aponta para a versão pendente atual. Recusar decisões duplicadas, justificativas obrigatórias ausentes, versões já analisadas e anexos de outro pedido.
- Validar o arquivo corrigido pelas regras atuais de tipo, conteúdo, tamanho e limite do pedido. Revalidar o anexo e a situação dentro da transação.
- Confirmar o resultado dos documentos obrigatórios usando a regra que já controla **Confirmar Agenda**. Verificar liberação de reservas no indeferimento do pedido.
- Verificar que falhas de gravação impedem o envio e que falhas do provedor ficam registradas após uma gravação bem-sucedida.

## Testes necessários

### Frontend

- Marcação exclusiva na linha, justificativa inline e envio de várias decisões por **Salvar**. Preservação das escolhas quando a gravação falha.
- Abrir o modal de correção, anexar e enviar. Exibir o novo estado na solicitação e **Indeferida** nas visões afetadas.

### Backend

- Validar análise mista, gravação de todas as decisões ou nenhuma em caso de erro, um aviso por gravação bem-sucedida e proteção contra repetição após troca de versão.
- Cobrir anexos inválidos, pedido encerrado, acesso de outro tutor e acesso de outro município. Testar reenviar, analisar a nova versão e desbloquear a agenda após a aprovação.
- Cobrir indeferimento do pedido, liberação de reserva, leitura compatível, consulta pública com resposta mínima e campos dos avisos por canal. Exercitar falha de entrega com provedores simulados.

### Conferência manual

- Percorrer um protocolo de teste com dois anexos. Indeferir um deles, salvar, reenviar como tutor, deferir a nova versão e confirmar agenda.
- Conferir resultado atualizado, aviso em cada salvamento e apresentação de **Indeferida** para uma decisão sobre o pedido inteiro.

## Comandos de validação da implementação

```bash
npm run typecheck
npm test
node --test backend/test/*.test.js
npm run build
```

## Riscos e pontos de atenção

- Aplicar a atualização do banco antes de ativar a escrita de `INDEFERIDA` no ambiente correspondente, com autorização explícita para a migration.
- Salvar e substituir o anexo sob bloqueio da mesma solicitação para evitar que uma análise antiga seja aplicada à nova versão.
- Controlar o tamanho da solicitação ao substituir o arquivo e manter dados pessoais e anexos nas visões autorizadas.
- Verificar reservas, contagem de cancelamentos e registros de não comparecimento ao incluir a nova situação.

## Perguntas em aberto

- Conferir na configuração do canal se o modelo `castracao_documentos_analisados` segue disponível para reaproveitamento.
- Na revisão geral, verificar o gatilho de **Contato alterado** ao salvar **Meu perfil**, o preenchimento das variáveis de **SMS** e o tratamento de falha no **Lembrete de procedimento**.

## Critérios de aceite

- A equipe decide vários anexos de uma vez e **Salvar** aplica e notifica as decisões gravadas.
- O tutor envia uma correção na mesma solicitação. A equipe enxerga e analisa a versão nova com o mesmo fluxo.
- A aprovação de todos os obrigatórios atualiza o aviso e libera **Confirmar Agenda**. Um obrigatório indeferido mantém a pendência.
- O indeferimento do pedido inteiro é registrado e apresentado como **Indeferida**, com um aviso genérico preenchido para o tipo da solicitação.
- Os dois usos entregam as variáveis acordadas e o link fixo pode ser incluído pelo usuário no template.

## Observações para a skill implementar

- Usar o plano aprovado e seguir `AGENT.md`. A execução da migration exige autorização explícita.
- Reutilizar as transações, validações, histórico, permissões e integrações do projeto. Deletar os itens substituídos da seção **O que será removido**.

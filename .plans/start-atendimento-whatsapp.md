# Plano de implementação do START do WhatsApp

> Substituído em parte por `.plans/start-flow-producao.md`: não existem mais piloto com números de teste, Flow em rascunho nem conclusão simulada.

## Origem

- Requisitos descritos na conversa sobre o START do WhatsApp no sistema Proteção Animal.
- Proposta aprovada em 29 de novembro de 2026.
- Classificação `backend + database`. O backend decide a resposta a cada mensagem e o PostgreSQL registra o menu vigente e os envios pendentes.

## Resumo

Quando um cidadão escrever para um município com o START habilitado, o webhook verifica se já existe chamado humano aberto ou sessão ativa do Flow. Na ausência dos dois, oferece o menu inicial. A escolha **Falar com atendente** abre o chamado em Triagem. **Solicitar procedimentos** envia o Flow e o protocolo da solicitação é gerado na conclusão do formulário.

## Escopo

### Dentro do escopo

- Menu interativo de lista com as cinco opções aprovadas e processamento da opção escolhida pelo webhook.
- Encaminhamento para a Triagem, links para os serviços do portal e envio do Flow com sessão vinculada ao município e ao celular.
- Piloto com números autorizados, Flow em `mode: "draft"` e conclusão simulada.
- Registro dos envios e logs de diagnóstico com identificadores internos e códigos de resultado.

### Fora do escopo

Consulta de dados protegidos de microchip dentro da conversa, novas telas, publicação do Flow na Meta e conversão retroativa das conversas exigem escopo próprio.

## Leitura de contexto

- `AGENT.md` e requisitos aprovados na conversa.
- `.plans/central-atendimento-whatsapp.md` e `.plans/endpoint-whatsapp-flow.md`.
- `flow/contrato_endpoint.md` para o Flow ID.
- Recebimento em `backend/src/routes/whatsapp-webhook.js` e processamento em `backend/src/services/whatsapp-webhook/`.
- Roteamento em `backend/src/services/whatsapp-attendance/attendance-inbound.js` e persistência em `backend/src/repositories/whatsapp-attendances.js` e `whatsapp-messages.js`.
- Sessões e envio em `backend/src/routes/whatsapp-flow.js`, `backend/src/services/whatsapp-flow/flow-session.js`, `flow-test-send.js` e `screen-submit.js`.
- Links e acesso em `shared/request-access-contract.js`, `backend/src/services/public-url.js`, `backend/src/routes/animals.js` e `src/features/public-home/`.

## Impacto por área

### Frontend

O cidadão navega pelas páginas já disponíveis no portal. A Central usa os chamados enviados à Triagem pelo backend da rodada B.

### Backend

- O worker do webhook associa o evento a um município pelo `phone_number_id`, grava a mensagem uma vez e toma a decisão de roteamento com a conversa bloqueada.
- O menu usa uma lista interativa com identificadores estáveis para as cinco opções. O `list_reply` informa a opção e a mensagem de origem para conferência com o menu vigente. [Lista interativa da Meta](https://developers.facebook.com/documentation/business-messaging/whatsapp/messages/interactive-list-messages)
- O envio usa a Cloud API e o adaptador do município. O envio do formulário reaproveita a criação de sessão, a rota administrativa de teste e o endpoint criptografado do Flow.
- A configuração do START e o vínculo do Flow são definidos pelo master no escopo do município. A elegibilidade do piloto é conferida no backend antes do envio.

### Banco de dados

- Reaproveitar `whatsapp_conversations`, `whatsapp_messages`, `whatsapp_attendances` e `whatsapp_flow_sessions`.
- Criar uma migration aditiva para registrar respostas automáticas pendentes e identificar o menu vigente na conversa. Guardar o município, a conversa, a mensagem que gerou o envio, o tipo de resposta e o resultado. Usar chave de deduplicação para o mesmo evento e ação e índices para localizar pendências e o menu ativo.
- Consultar sessões válidas e incompletas por município e celular normalizado. A sessão de teste efetivamente enviada aos números do piloto usa uma marca de simulação definida pelo servidor. O token é persistido apenas como hash.
- A execução de migrations exige confirmação explícita, porque o ambiente pode estar apontando para produção.

### Infra e deploy

- Usar o PostgreSQL e o processo do backend existente para a fila. A transação que trata o webhook registra a intenção de envio. A chamada à Meta ocorre após o commit, com timeout e dentro da janela de atendimento. [Janela de atendimento da Meta](https://developers.facebook.com/documentation/business-messaging/whatsapp/messages/send-messages#customer-service-windows)
- O piloto admite somente números de teste autorizados. A liberação geral do START por município depende da publicação do Flow vinculado à conta na Meta.

## Arquivos provavelmente afetados

- `backend/src/services/whatsapp-webhook/process-event.js` e `worker.js` para a decisão e o processamento dos envios.
- `backend/src/services/whatsapp-attendance/attendance-inbound.js` para vincular mensagens e abrir a Triagem sob demanda.
- `backend/src/services/whatsapp-flow/flow-session.js`, `flow-test-send.js` e `screen-submit.js` para reaproveitar sessão, envio e conclusão simulada.
- `backend/src/repositories/whatsapp-flow-sessions.js` para localizar sessões ativas e persistir os dados do piloto.
- `backend/src/services/whatsapp-credentials.js` e `backend/src/routes/config.js` para validar as configurações por município.
- Service do menu, repositório de respostas pendentes, SQL novo em `backend/src/db/sql/` e registro em `backend/src/db/migrations.js`.
- Testes de webhook, Flow, envio e atendimento em `backend/test/`.

## O que será removido

Retirar a criação incondicional de chamado do ramo de `attendance-inbound.js` que recebe uma mensagem quando a conversa está sem chamado. Separar o ato de vincular uma mensagem ao chamado aberto da ação de abrir a Triagem. O roteador chama a abertura na escolha **Falar com atendente** para quem usa o START e encaminha os números fora do piloto conforme a regra da rodada B. Nos contatos atendidos pelo START, essa decisão também substitui a abertura automática na primeira mensagem após um encerramento.

## Estratégia de implementação

1. Integrar com a rodada B e validar o roteamento de entrada com a trava de conversa existente. Dar prioridade ao chamado aberto, depois à sessão ativa, e consultar o menu vigente apenas para quem estiver apto a receber o START.
2. Implementar a lista e validar `list_reply` pelo identificador da opção e pelo `context.id` da mensagem do menu. Correlacionar a escolha com o mesmo município e contato. Descartar seleção vencida ou de outro menu sem disparar a ação.
3. Registrar a resposta pendente na transação de processamento da mensagem. Impedir duplicação de menu e de ação por mensagens repetidas ou concorrentes. Antes do envio, conferir se a janela está aberta e se a situação do contato permite a resposta. Anotar a aceitação da Meta e atualizar o status pelos eventos de entrega.
4. Encaminhar **Falar com atendente** à Triagem existente. Gerar um único protocolo pela sequência compartilhada do município e manter as mensagens anteriores no histórico do contato.
5. Enviar o Flow quando a escolha for **Solicitar procedimentos**. Usar `interactive.type: "flow"`, `flow_id: "1521121836500658"` no município vinculado, `flow_action: "data_exchange"`, `flow_message_version: "3"` e `flow_cta: "Iniciar solicitação"`. Gerar um token aleatório com validade de 72 horas, vinculá-lo ao celular e gravar seu hash antes de enviar. [Envio de Flow pela Meta](https://developers.facebook.com/documentation/business-messaging/whatsapp/flows/guides/sendingaflow)
6. Reaproveitar o envio de teste restrito ao master e aplicar `mode: "draft"` para os números autorizados do piloto. Usar a conclusão simulada existente como base para percorrer o formulário sem reservar vaga nem gerar protocolo oficial. Em operação geral, enviar o Flow publicado.
7. Integrar os links do portal e executar as validações do projeto e a conferência do piloto autorizado.

## Regras de negócio

| Opção do menu | Ação |
| --- | --- |
| **Solicitar procedimentos** | Cria a sessão e envia o formulário. A solicitação é registrada na conclusão, pelo fluxo existente. |
| **Acompanhar solicitação** | Envia o link existente da consulta por protocolo com o município identificado. |
| **Consultar microchip** | Orienta o cidadão a entrar no portal autenticado e consultar os próprios animais. |
| **Animais para adoção** | Envia a página pública com a indicação do município e da seção de adoção. |
| **Falar com atendente** | Abre um chamado em Triagem, Aguardando e sem responsável. |

- Atendimento em **Aguardando** ou **Em atendimento** conta como chamado aberto. As mensagens recebidas seguem para esse chamado.
- Sessão ativa é uma sessão vigente e incompleta do Flow daquele município e celular. Durante a sessão, registrar as mensagens recebidas e aguardar sua conclusão ou expiração.
- Com a conversa elegível, enviar um menu e aguardar a interação enquanto ele estiver vigente. Após o encerramento do chamado ou a conclusão ou expiração da sessão, uma nova mensagem elegível pode gerar um menu novo.
- Confirmações de entrega, reações, mensagens de sistema e `nfm_reply` seguem os fluxos próprios de registro. `nfm_reply` continua vinculando a solicitação concluída ao histórico.

## Regras multi-tenant e segurança

- Resolver o município exclusivamente pelo vínculo único do `metadata.phone_number_id` do webhook autenticado. Identificador ausente ou ambíguo deixa o evento sem encaminhamento automático.
- Vincular a lista, o chamado, a sessão, o número remetente e o Flow ao mesmo município. Checar a associação do Flow à conta do remetente antes da ativação geral.
- Validar a assinatura Meta no corpo bruto e reutilizar o endpoint criptografado. A habilitação do piloto e o modo de envio vêm da configuração autorizada do servidor.
- Usar o endereço público validado e os fluxos atuais de confirmação de identidade do portal. A seleção de menu ou o número de microchip por si só é insuficiente para autorizar acesso a um cadastro.
- Registrar etapas, identificadores internos e códigos de erro controlados. Excluir telefones, texto da mensagem, tokens, assinaturas e respostas brutas da Meta dos logs.

## Validações necessárias

- Seleção de um dos cinco identificadores conhecidos, contexto de um menu vigente e remetente compatível com a conversa.
- Sessão ligada a município ativo e telefone normalizado, com token vigente e estado de conclusão respeitado.
- Configuração do Flow compatível com a conta do município e destinatário autorizado em rascunho.
- Janela de atendimento aberta no envio. Retransmissão só quando a falha puder ser distinguida de uma aceitação incerta pela Meta.

## Testes necessários

### Backend

- Primeira mensagem elegível envia uma lista com as cinco opções. Mensagens próximas e repetição do mesmo evento resultam em um único menu vigente.
- Aguardar, assumir, encerrar e retomar o contato. Sessão ativa impede o START e sessão concluída ou expirada permite o retorno ao menu na mensagem seguinte.
- Chamada explícita para atendimento abre um único chamado com protocolo, inclusive com cliques simultâneos. Seleção antiga, desconhecida ou de outro contato é recusada.
- Executar o cenário com o mesmo celular em dois municípios e confirmar que sessão, menu e protocolo usam o contexto correto.
- Verificar o payload do Flow, validade do token, restrição de rascunho aos números de teste, conclusão simulada e caminho publicado.
- Cobrir aceite da Meta, falha explícita, timeout de resultado incerto e eventos de entrega. Verificar que o log contém somente metadados autorizados.
- Validar persistência e concorrência no PostgreSQL local de teste com `WHATSAPP_WEBHOOK_TEST_DATABASE_URL` e autorização para executar a migration.

### Conferência do piloto

Enviar uma mensagem de um número de teste autorizado, confirmar as cinco opções e abrir o Flow em rascunho. Concluir a simulação e verificar o resultado no histórico. Em outra conversa elegível, escolher **Falar com atendente** e confirmar na Central o chamado em Triagem e suas mensagens.

## Comandos de validação sugeridos

```bash
npm run typecheck
npm test
node --test backend/test/*.test.js
npm run build
```

## Riscos e pontos de atenção

- A ordem da decisão é essencial. Abrir a Triagem antes do START faria o próprio chamado bloquear o menu.
- Um timeout na Cloud API pode acontecer depois de a Meta aceitar o envio. A fila precisa preservar esse resultado incerto e evitar disparar outra mensagem automaticamente.
- O Flow em `draft` ainda passa pelo backend. A marca de simulação precisa impedir a criação de solicitações, a reserva de vagas e o envio de notificações de conclusão no piloto.
- O handoff usa o schema e as permissões da rodada B. Validar a entrega integrada em PostgreSQL local antes da liberação do START.

## Perguntas em aberto

A aprovação adotou o portal autenticado para **Consultar microchip** e manteve as cinco opções restritas aos números autorizados enquanto o Flow estiver em rascunho.

## Critérios de aceite

- O cidadão elegível recebe o menu, e o chamado só é aberto ao escolher **Falar com atendente** dentro do START.
- Um chamado aberto ou uma sessão ativa impede novo menu. O retorno após encerramento, conclusão ou expiração respeita o estado da conversa.
- O Flow abre com token válido e os parâmetros aprovados. A conclusão no piloto simula o resultado sem alterar a agenda ou criar uma solicitação oficial.
- Os links do portal funcionam e as consultas protegidas continuam exigindo autenticação.
- Retransmissões, seleção antiga, concorrência e múltiplos municípios respeitam o vínculo da conversa. Os logs permitem rastrear o recebimento, a decisão e o envio preservando os dados do cidadão.

## Observações para a skill `implementar`

- Seguir `AGENT.md`, reaproveitar os contratos e módulos existentes e validar junto com a rodada B.
- Remover a abertura incondicional descrita no plano e manter o handoff explícito na regra do START.
- Aplicar migrations e publicar somente com as autorizações correspondentes.

## Operação do piloto

O START é configurado pelo master no endpoint existente `PUT /api/config/whatsapp?municipalityId=<UUID>`. Com o número, a conta do WhatsApp Business e o token já configurados, envie `start` com `mode` igual a `draft`, `flowId` igual a `1521121836500658` e `testPhones` com os celulares autorizados, incluindo DDD. O backend verifica o número e o Flow na conta da Meta. O endereço `APP_PUBLIC_URL` é usado nos links do portal.

Use dados fictícios para concluir o formulário no piloto. O backend devolve protocolo de teste na sessão. Para a operação geral, use `mode` igual a `published` após a publicação do Flow na Meta. Envie `start: null` para desabilitar o START no município.

Os logs `[WhatsApp webhook]` registram a fila de entrada e a ação do START. Os logs `[WhatsApp START]` registram a tentativa e o resultado do envio. A fila preserva o resultado incerto. Para um menu nessas condições, a próxima interação elegível pode gerar outro menu depois que o anterior expirar.

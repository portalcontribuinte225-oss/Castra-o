# Plano de implementação — Microchip nas solicitações

## Origem

- Especificação e aprovação registradas no chat do projeto.
- Planejamento aprovado em 06/12/2026, opção 1.
- Classificação **fullstack**. Envolve o formulário, o catálogo público, a validação de envio e o registro interno do procedimento.

## Resumo

O tutor informa se o animal já tem microchip ou reaproveita o número da ficha. A equipe pode conferir o número declarado e registrar uma microchipagem realizada na mesma visita. A lista externa de procedimentos passa a oferecer somente os tipos disponíveis ao público.

## Escopo

### Dentro do escopo

- Retirar Microchipagem da seleção externa de procedimentos no portal, para animal novo e cadastrado, e no WhatsApp.
- Exibir o checkbox **Microchipado** para o animal sem número conhecido no formulário web. Ao marcar, exibir o campo obrigatório. Ao desmarcar, limpar o valor digitado.
- Preencher automaticamente o número da ficha do animal selecionado. Exibir o número confirmado como somente leitura e distinguir o declarado com **A conferir**.
- Registrar o número digitado como declaração vinculada ao animal correto. Reutilizar a conferência interna existente para confirmação.
- Oferecer Microchipagem como complemento no seletor existente da grade **Procedimento** para registro na mesma visita.

### Fora do escopo

- Adicionar o checkbox ou a coleta de número de microchip ao WhatsApp.
- Alterar o catálogo interno, cancelar solicitações anteriores de Microchipagem ou reclassificar históricos.
- Alterar regras de agenda, recepção, pesagem, medicamentos ou prescrição.
- Publicar o Flow, fazer deploy ou alterar dados de ambientes nesta etapa.

## Leitura de contexto

- `AGENT.md`, `docs/registered-animals.md` e `docs/atendimento-rapido.md`.
- Formulário público, fluxo de animal cadastrado e montagem do envio em `src/features/procedure-request/`, `src/features/request-procedures/` e `src/features/registered-animals/`.
- Catálogo, envio e vínculo do animal em `backend/src/services/request-submission.js`, `backend/src/services/request-procedures.js` e `backend/src/services/registered-animals/`.
- Catálogo do Flow em `backend/src/services/whatsapp-flow/flow-catalog.js` e validação em `animal-form.js`.
- Grade de Procedimento, ações internas e recepção em `src/features/quick-attendance/`, `backend/src/services/procedure-actions/` e `shared/request-procedure-contract.js`.

## Impacto por área

### Frontend

- Usar o padrão de checkbox e input do formulário, com um estado independente para cada animal. A troca de animal deve carregar os dados dele e descartar a edição do anterior.
- Validar o número quando o checkbox estiver marcado, tanto ao avançar na etapa quanto no envio. Omitir o valor quando o checkbox estiver desmarcado. Para animal cadastrado, mostrar o estado da ficha e transportar apenas a nova declaração, quando aplicável.
- Integrar a seleção complementar ao seletor existente da grade **Procedimento**, mantendo a coluna de microchip vinculada à seleção de Microchipagem. Usar o mesmo fluxo de finalização e a proteção contra versão desatualizada.
- Quando o número estiver declarado, aproveitar o contexto de conferência do animal para a equipe confirmar pela operação interna existente.

### Backend

- Compartilhar o critério de disponibilidade pública entre catálogo do portal, contexto do animal cadastrado, WhatsApp e validação do envio. Validar IDs e atividade do tipo no município. Identificar o canal pelo contexto confiável do servidor.
- Reutilizar a normalização existente do chip. Carregar no servidor o cadastro autorizado do animal e aceitar a declaração apenas para esse animal. Preservar o número confirmado e o seu estado. Na criação de animal novo, gravar o dado declarado nos metadados existentes.
- Reutilizar a confirmação interna de microchip e sua detecção de duplicidade. Registrar a aplicação complementar na transação atual de finalização, com o vínculo ao mesmo animal e visita. Validar o tipo ativo no município, a permissão, a versão do pedido e o horário da visita com chegada registrada e peso aferido.
- Distinguir procedimento solicitado do complemento realizado no histórico. Preservar reservas e procedimentos de outros horários. Rejeitar duplicidade e manter a finalização atômica, inclusive se o chip estiver vinculado a outro animal.

### Banco de dados

O schema já tem `animals.microchip` para o valor confirmado, metadados para o declarado e armazenamento para procedimentos e visitas. A previsão é reutilizar esses dados sem migration nem alteração de schema.

Migrations não devem ser executadas sem confirmação explícita. O ambiente pode estar apontando para produção.

### Infra/Deploy

O catálogo do WhatsApp é servido pelo backend. A mudança planejada afeta o catálogo dinâmico. O escopo não prevê novos componentes no Flow nem publicação pela Meta.

## Arquivos provavelmente afetados

- `src/features/request-procedures/animal-fields.tsx`.
- `src/features/procedure-request/procedure-request-form.tsx`, `use-procedure-request-draft.ts` e `procedure-request-payload.ts`.
- `src/features/registered-animals/registered-request-selection.tsx` e `registered-request-data.ts`.
- `src/features/quick-attendance/quick-attendance-model.ts` e `quick-attendance-row.tsx`.
- `backend/src/services/request-submission.js`, `request-procedures.js` e `registered-animals/registered-request.js`.
- `backend/src/services/registered-animals/animal-handlers.js` e `animal-transitions.js`, conforme o reaproveitamento da confirmação.
- `backend/src/services/whatsapp-flow/flow-catalog.js`.
- `backend/src/services/procedure-actions/quick-attendance.js`, `procedure-action-input.js`, `procedure-action-handler.js` e `procedure-action-apply.js`, conforme o ponto de integração escolhido.
- Contratos compartilhados e testes existentes dos fluxos alterados.

## O que será removido

- A inclusão de Microchipagem na montagem das listas externas aptas para seleção. O tipo permanece no catálogo interno.
- A renderização permanente do input de microchip quando falta um número na ficha, incluindo o estado de campo vazio somente para leitura. Substituir pelo campo condicionado ao checkbox e remover estilos que ficarem sem uso.

## Estratégia de implementação

1. Aplicar a seleção de procedimentos públicos no portal, no contexto de animal cadastrado e no WhatsApp. Reutilizar essa regra na validação de envio externo, inclusive em seleção guardada de uma etapa anterior.
2. Adaptar o formulário e a montagem do envio aos três estados do animal. Usar a ficha do animal selecionado para preencher número confirmado ou declarado. Habilitar a edição da declaração quando a ficha está sem número.
3. Normalizar e persistir a declaração no fluxo de vínculo do animal, respeitando o valor já confirmado. Reutilizar a operação interna de confirmação e a verificação de duplicidade.
4. Integrar Microchipagem complementar ao seletor de **Procedimento** e registrar a aplicação no mesmo atendimento pela transação existente. Validar a visita a partir dos procedimentos já agendados e da recepção, sem criar uma reserva para o complemento.
5. Cobrir os fluxos nos testes existentes e executar as validações do projeto.

## Regras de negócio identificadas

- Um número pertence a um animal. O tutor autenticado fornece o contexto de seleção dos animais vinculados à sua conta.
- Animal sem número inicia com **Microchipado** desmarcado. Marcado exige um número válido. Desmarcar limpa a edição do formulário.
- Número informado pelo tutor é uma declaração. A conferência interna é que confirma o número. Uma declaração enviada não substitui um número confirmado, mesmo se a ficha tiver sido atualizada desde a abertura do formulário.
- A microchipagem interna continua disponível em solicitações internas. Quando realizada como complemento, entra no registro clínico da visita em que foi feita.
- A conferência de um chip existente usa a operação de confirmação. O registro de aplicação como procedimento exige uma microchipagem realizada.

## Regras multi-tenant e segurança

- Usar município e origem já estabelecidos pelo servidor para filtrar as opções e validar o envio.
- Em animal cadastrado, verificar o vínculo ativo entre tutor autenticado, animal e município. O número do chip, o CPF e o nome não concedem acesso à ficha.
- Usar as permissões internas atuais para conferência e Procedimento. Aceitar como complemento somente Microchipagem ativa no município da solicitação.
- Não divulgar a identidade do animal ou tutor de um código em conflito. A mensagem interna deve orientar conferência do vínculo.

## Validações necessárias

- Validar o preenchimento quando **Microchipado** estiver marcado e aplicar o formato e a normalização já aceitos no sistema.
- Rejeitar tipo de procedimento externo indisponível mesmo quando enviado diretamente ou reintroduzido por um rascunho antigo.
- Na finalização interna, validar versão do pedido, animal, município, chegada, peso, visita e duplicidade de resultado. Preservar registros antigos de Microchipagem já agendada.
- Ao confirmar chip, aplicar a unicidade existente e tratar conflito sem gravação parcial da microchipagem complementar.

## Testes necessários

### Frontend

- Animal novo com checkbox desmarcado, campo exibido ao marcar e preenchimento obrigatório. Desmarcar limpa o valor. Em solicitação com mais de um animal, o estado de cada um é independente.
- Animal cadastrado com chip confirmado, declarado ou ausente. Trocar a seleção carrega o número correto. O chip confirmado fica somente para leitura.
- Microchipagem ausente nas opções públicas e disponível na grade interna quando elegível. A seleção complementar habilita o input na mesma linha.

### Backend

- Envio público com Microchipagem recusado pelo servidor no portal e no WhatsApp. Procedimento interno já agendado continua finalizável.
- Declaração persiste separada do chip confirmado para animal novo e cadastrado. Solicitação com animal de outro tutor ou município é recusada. Envio desatualizado preserva o chip confirmado.
- Aplicação complementar grava procedimento, visita e histórico uma única vez. Cobrir ausência de permissão, recepção ou pesagem, versão desatualizada, tipo inativo, chip duplicado e outra visita do mesmo animal.

### Conferência manual

- Abrir o formulário externo para um animal novo e para dois animais do mesmo tutor com fichas diferentes. Conferir o checkbox, o preenchimento e a troca de seleção.
- Conferir uma declaração pela operação interna e finalizar uma microchipagem complementar na grade **Procedimento**. Verificar o Registro de animais e o histórico da visita.

## Comandos de validação sugeridos

```bash
npm run typecheck
npm test
node --test backend/test/*.test.js
npm run build
```

## Riscos e pontos de atenção

- A ficha do animal cadastrado é recarregada no servidor durante o envio. A declaração precisa ser preservada explicitamente nesse caminho, com a checagem do estado confirmado sob a transação existente.
- A grade usa procedimentos agendados para identificar a visita e validar chegada e pesagem. O complemento deve aproveitar o vínculo dessa visita e deixar intocados os procedimentos de outros horários.
- Portal, listagem de animal cadastrado e WhatsApp usam entradas diferentes do catálogo. Testar as três com a mesma regra pública e checar a resposta a uma seleção antiga.

## Perguntas em aberto

Nenhuma. A aprovação contempla o registro complementar na mesma visita e limita o checkbox ao formulário web.

## Critérios de aceite

- Microchipagem sai das opções públicas e continua disponível à equipe.
- O tutor vê o chip do animal correto ou consegue declarar um número pelo checkbox. O servidor preserva o chip já confirmado.
- A equipe pode confirmar o número declarado e registrar Microchipagem na grade **Procedimento** na mesma visita, com proteção contra duplicidade.
- Os fluxos de agenda, chegada, pesagem e histórico dos procedimentos agendados continuam operando com os registros existentes.
- Typecheck, testes de frontend e backend e build concluídos.

## Observações para a skill `implementar`

- Usar este plano e `AGENT.md` como referência, preservando alterações paralelas fora do escopo.
- Reutilizar componentes, permissões e transações existentes. Remover a renderização substituída e eventuais imports ou estilos que ficarem órfãos.
- Qualquer execução de migration exige autorização explícita.

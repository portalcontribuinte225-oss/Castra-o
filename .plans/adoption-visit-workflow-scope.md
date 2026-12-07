# Readequação do fluxo de adoção e visitas

## Contexto

O núcleo publica a ficha do animal, recebe interessados pela galeria pública e conduz a adoção no painel interno. O Registro de animais já tem uma identidade para vinculá-lo ao adotante, e a Agenda padrão municipal já controla a disponibilidade. Este escopo incorpora as decisões finais da conversa, incluindo o cadastro ampliado do animal, o uso das vagas existentes para a visita e a regra de numerar apenas a solicitação de procedimento.

## Problema

Hoje o cadastro para publicação tem identificação básica, descrição e fotos. Os demais dados que o atendimento veterinário usa podem ser cadastrados pela equipe desde a publicação. Falta um fluxo para marcar a visita em uma vaga da Agenda padrão, enviar o convite e ver automaticamente a confirmação do cidadão. A seleção reduz a lista ao interessado escolhido. A conclusão tem três abas, exige microchip e mistura os dados do tutor com campos do animal. O agendamento de procedimento requer localizar animal e tutor novamente.

## Objetivo

Cadastrar o animal uma vez e conduzir a seleção, a visita e a entrega pela ficha de adoção. Na conclusão, colher os dados do adotante e vinculá-lo ao animal cadastrado. Quando houver indicação de procedimento após a entrega, abrir a Agenda municipal em um modal com animal e tutor preenchidos. Só o salvamento da solicitação de procedimento gera protocolo.

## Decisão Técnica Desejada

- Reaproveitar a ficha do animal, o formulário de dados do tutor, a integração municipal com WhatsApp, o calendário e a disponibilidade da Agenda e a criação de Solicitações.
- Usar as vagas existentes da Agenda padrão. A visita aparece como **Visita de adoção** e ocupa uma vaga que também estaria disponível para atendimentos. A ocupação considera visitas e procedimentos no mesmo cálculo.
- Salvar os dados adicionais no cadastro que Solicitações usa para o animal e manter os campos clínicos acrescentados na ficha interna. O bairro para a solicitação posterior vem do vínculo com o tutor.
- Registrar entrega e vínculo com o tutor juntos. Abrir o modal de procedimento somente após o servidor confirmar a conclusão. O agendamento é uma ação opcional, posterior e retomável pela ficha da adoção concluída.
- Manter estados de adoção, visita e envio identificáveis. A confirmação do cidadão atualiza a visita na ficha e na Agenda. A conclusão da adoção depende da ação da equipe na entrega.

## Escopo Funcional

### Dentro do escopo

| Momento | Comportamento esperado |
| --- | --- |
| Cadastro e publicação | A equipe preenche os dados de publicação já existentes e acrescenta raça definida e raça, cor da pelagem, microchip quando houver, vermifugação, vacinação, histórico de doenças e alimentação. A ficha de adoção usa o cadastro único do animal e dispensa bairro nessa etapa. |
| Interesse | O cidadão usa **Quero adotar** para enviar os dados pelo formulário atual. Uma data sugerida pelo cidadão é uma preferência. O interesse entra na ficha do animal. |
| Seleção | O servidor escolhe um interessado no card da ficha. A seleção prepara a visita e mantém os demais interessados visíveis como **Aguardando**. Ao concluir a adoção, os que ainda aguardavam passam para **Não selecionado**. |
| Convite | A equipe escolhe uma data e um horário com vaga na Agenda padrão. O local vem do horário escolhido. A visita aparece como **Aguardando confirmação** e ocupa a vaga mesmo antes da resposta. O interessado recebe o convite pelo WhatsApp. A visita tem seu próprio registro, sem solicitação ou protocolo. |
| Confirmação e mudanças | A confirmação do cidadão atualiza a ficha e a Agenda. A equipe pode remarcar, cancelar ou chamar outro interessado. Cancelar ou remarcar libera a vaga anterior e invalida o convite correspondente. Uma visita realizada sem adoção permanece no histórico e o animal pode seguir para outro interessado. |
| Entrega | O servidor conclui a adoção em um modal de uma etapa. Nome e WhatsApp vêm do interessado escolhido. A equipe confere os dados, completa CPF válido e os demais campos do tutor. O sistema registra a entrega, marca o animal como **Adotado** e vincula o tutor atual no Registro. O histórico da entrega é o registro da adoção. |
| Procedimento opcional | **Concluir adoção** encerra a operação. **Concluir e agendar** salva a adoção e abre o calendário municipal com animal e tutor preenchidos. A equipe escolhe procedimento, data e horário com vaga. Ao salvar a reserva, o sistema cria uma solicitação com protocolo da sequência normal e vínculo com a adoção, o animal e o tutor. O bairro vem do tutor vinculado. |

Use o histórico existente para registrar quem selecionou, marcou ou alterou a visita e quem concluiu a adoção. Torne visíveis os erros de envio e de reserva. Quando o calendário estiver sem vagas ou a equipe fechar o modal, ofereça a retomada do agendamento na ficha já concluída.

### Fora do escopo inicial

- Redesenho da galeria, da ficha clínica ou dos filtros de Adoção. O cadastro para publicar recebe os campos adicionais descritos neste escopo.
- Agenda exclusiva, nova finalidade em regras de agenda ou configuração de capacidade específica para visitas.
- Agendamento de procedimentos pelo núcleo antes da conclusão da adoção.
- Protocolo para visita ou entrega, novo termo, impressão de comprovante e mensagens aos demais interessados após a conclusão. A solicitação de procedimento usa o protocolo já previsto em Solicitações.
- Correções paralelas de CEP, celular e dados históricos de outras solicitações.

## Requisitos de Frontend

- Ampliar **Cadastrar animal** e **Editar animal** com os campos do animal que Solicitações já usa. Reaproveitar componentes, rótulos e validações, com microchip condicionado à informação disponível e respostas de saúde opcionais. O bairro é preenchido nos dados do tutor.
- Usar a ficha lateral para seleção de interessado, consulta da visita e retomada do processo. Mostrar as ações de acordo com o estado da visita e da adoção.
- Usar o calendário da Agenda padrão para escolher a visita. Exibir **Visita de adoção** entre os compromissos do calendário e mostrar o estado da confirmação.
- Exibir no modal de conclusão os campos de tutor em uma única etapa. Remover as abas clínicas e a obrigatoriedade de preencher microchip na conclusão.
- Abrir, no caminho opcional, um modal com calendário e horários disponíveis. Preencher animal e tutor com a adoção que acabou de ser registrada. Manter no modal a escolha do procedimento, a seleção da vaga e a confirmação da reserva.
- Mostrar progresso, confirmação e erro na ação correspondente. Se a vaga tiver acabado, atualizar as opções e preservar a seleção do procedimento para tentar outro horário.

## Requisitos de Backend

- Gravar os dados adicionais no cadastro reutilizado em Solicitações, com acesso da equipe e do atendimento veterinário. Preservar a projeção de campos públicos da galeria.
- Aplicar as transições no servidor. Preservar a lista de interesses ao selecionar um candidato e limitar o convite ativo ao interessado e à visita vigentes.
- Validar a disponibilidade compartilhada na marcação e remarcação. Reservar uma vaga exata da Agenda padrão com o mesmo controle de concorrência usado em Solicitações. Enviar o convite após persistir a visita, registrar o resultado e oferecer nova tentativa para a mesma visita.
- Processar a confirmação do cidadão de forma idempotente. Cliques repetidos retornam o estado confirmado. Um convite expirado, cancelado ou substituído exibe uma resposta clara e preserva a visita vigente.
- Validar os dados do tutor e o vínculo do interessado escolhido, concluir a adoção e registrar o tutor atual de forma consistente. A ausência de microchip permite a conclusão. Preservar o histórico dos vínculos anteriores. O registro da entrega não usa a sequência de protocolos.
- Criar a solicitação e reservar a vaga pelo fluxo municipal existente. Usar os dados já registrados do animal e o endereço do tutor como referência para o bairro. Associar a origem **Núcleo de adoção** no servidor e vincular a adoção, o animal e o tutor. Gerar protocolo no mesmo salvamento bem-sucedido. Tentativas repetidas da mesma ação preservam uma única solicitação e uma única reserva.

## Requisitos de Banco de Dados

- Persistir a visita com uma referência à ocorrência e ao horário da Agenda padrão, a confirmação e o estado do envio. Usar as regras e os dias da agenda existente para capacidade. Persistir a referência da adoção na solicitação de procedimento.
- Reaproveitar a representação atual de raça, cor, microchip, saúde e cuidados no Registro de animais. Manter a associação entre ficha de adoção e cadastro único.
- Manter identificadores estáveis para o animal, o interessado, a visita e a solicitação. Persistir o tutor atual no Registro e os eventos no histórico da adoção.
- Descrever a migração necessária se o modelo atual precisar de campos ou restrições adicionais. A autorização de SQL e migrações segue o [AGENT.md](../AGENT.md).

## Requisitos de Segurança e Multi-Tenant

- Resolver o município no servidor e conferir o mesmo escopo para interessado, adoção, animal, tutor, vaga, canal de notificação e solicitação. Reusar as permissões da equipe para Adoção, Agenda e Solicitações na ação correspondente.
- Limitar a confirmação pública ao convite destinado à visita atual. Usar uma referência verificável com validade definida, sem dados pessoais na URL. A confirmação exige uma ação do cidadão, inclusive quando o WhatsApp abrir uma prévia do link. Na resposta pública, exibir apenas as informações necessárias sobre a visita.
- Tratar falhas de entrega do WhatsApp com o retorno do canal configurado e uma mensagem útil para a equipe. Deduplicar confirmações e reservas em caso de concorrência ou repetição de envio.

## Requisitos de Migração ou Compatibilidade

- Tratar interesses antigos sem estado explícito como **Aguardando** quando ainda estiverem ativos. Preservar adoções concluídas e processos em andamento criados antes do fluxo de visitas.
- Considerar que a seleção da versão atual pode ter excluído interesses. Uma eventual recuperação depende de uma fonte de dados confiável e é uma atividade própria.
- Existe uma alteração local parcial em [adoption-view.tsx](../src/features/adoption/adoption-view.tsx) que abre a conclusão logo após selecionar. O planejador deve considerar esse diff ao posicionar a etapa de visita.

## Requisitos de Testes

### Frontend

- Cadastrar ou editar para adoção salva os dados do animal e permite publicar sem bairro. Selecionar um interessado mantém os demais visíveis e abre o calendário padrão. A confirmação atualiza a ficha e a Agenda.
- Concluir a adoção usando só o formulário de tutor funciona para um animal sem microchip. **Concluir e agendar** abre o calendário após o sucesso com animal e tutor preenchidos. **Concluir adoção** encerra na ficha.
- Fechar o calendário ou receber conflito de vaga mantém a adoção acessível e permite retomar a reserva.

### Backend

- Testar cadastro e edição dos dados do animal, seleção, reserva de visita, confirmação repetida, convite substituído, cancelamento e tentativas entre municípios.
- Testar conclusão com CPF válido e animal sem chip, falha sem vínculo parcial e repetição sem duplicar o tutor ou o evento de entrega.
- Testar a disputa de uma mesma vaga entre visita e procedimento. Confirmar que só a criação da solicitação numerada avança o contador. Conferir a origem, a relação com a adoção e o uso do bairro do tutor.

### E2E

- **Visita sem adoção.** Publicar, receber interesses, reservar uma vaga, confirmar pelo WhatsApp e registrar o desfecho. Conferir a Agenda e a continuidade do animal no fluxo, com a sequência de protocolos intacta.
- **Adoção sem procedimento.** Concluir a entrega e conferir a ficha, o tutor no Registro e a sequência de protocolos intacta.
- **Adoção com procedimento.** Reservar pelo modal e conferir o protocolo único, o vínculo e os dados do animal em Solicitações e Agenda. Conferir também o comportamento de um link de visita substituído e a disputa pela última vaga.

## Arquivos Provavelmente Afetados

### Frontend

- [Cadastro para adoção](../src/features/adoption/adoption-animal-editor.tsx), [campos do animal em Solicitações](../src/features/request-procedures/animal-fields.tsx), [fluxo interno de adoção](../src/features/adoption/adoption-view.tsx), [ficha lateral](../src/features/adoption/adoption-details-drawer.tsx) e [modal de conclusão](../src/features/adoption/adoption-confirmation.tsx).
- [Agenda municipal](../src/features/agenda/agenda-view.tsx), [formulário do tutor](../src/features/tutor-data/tutor-fields.tsx) e [cliente da API](../src/api.ts).
- [Galeria pública](../src/features/public-home/public-adoptions.tsx) como referência para o formulário de interesse atual.

### Backend

- [Rotas de adoção](../backend/src/routes/adoptions.js), [processo de adoção](../backend/src/services/adoption-process.js), [interesses](../backend/src/services/adoption-interests.js), [dados do animal](../backend/src/services/registered-animals/animal-data.js) e [vínculo do animal com o tutor](../backend/src/services/registered-animals/adoption-animal.js).
- [Disponibilidade e reserva](../backend/src/services/schedule/schedule-booking.js), [criação de solicitações](../backend/src/services/request-creation.js) e [envio de templates do WhatsApp](../backend/src/services/whatsapp-template-sender.js).
- [Contrato de adoção](../shared/adoption-contract.js) e [contrato de solicitações](../shared/request-contract.js).

### Banco de Dados

- [Schema base](../backend/src/db/migrations.js) e [migração histórica de adoção](../backend/src/db/sql/2026-12-07-adoption-process.sql) como referência. A persistência nova deve ser definida no planejamento.

## Critérios de Aceite

- [ ] A equipe cadastra e publica os dados do animal aprovados, sem campo de bairro. Os dados estão vinculados ao animal do Registro.
- [ ] O servidor seleciona um interessado e os demais permanecem visíveis. A visita ocupa uma vaga da Agenda padrão que deixa de estar disponível para outro atendimento. O convite informa data, horário e local e a confirmação aparece automaticamente na ficha e na Agenda.
- [ ] Na conclusão, a equipe preenche somente os dados do tutor em uma etapa. O animal já cadastrado passa a **Adotado** e fica vinculado ao tutor no Registro, inclusive quando estiver sem microchip.
- [ ] A visita e a conclusão da adoção mantêm o histórico sem gerar protocolo. **Concluir e agendar** abre o calendário municipal com animal e tutor preenchidos, permite escolher procedimento, dia e horário e confirma a reserva no modal.
- [ ] Só a solicitação salva tem protocolo. Ela aparece com origem **Núcleo de adoção**, os dados reaproveitados do animal e o bairro do tutor. O atendimento aparece na Agenda.
- [ ] Um convite substituído não confirma uma visita nova. Uma vaga esgotada não desfaz a adoção. Repetir a confirmação ou a reserva não duplica registros.
- [ ] As validações de código previstas no AGENT.md passam na implementação.

## Perguntas Para o Planejamento

- Como incorporar a reserva de visita no cálculo da Agenda padrão sem alterar a capacidade configurada? Reaproveitar o bloqueio municipal na disputa da última vaga.
- Qual template de convite será habilitado no município de teste? Reaproveitar o envio municipal e a confirmação pelo link.
- Como preservar a origem e o vínculo da solicitação em criação, alteração e reabertura, usando os contratos atuais e o cadastro único do animal?

## Instruções Para a Skill Planejar

- Use esta task como entrada e leia o [AGENT.md](../AGENT.md) e os módulos citados. Classifique o impacto em frontend, backend, persistência e integração com WhatsApp.
- Detalhe as mudanças necessárias em etapas pequenas e revisáveis. Use identificadores técnicos em inglês e aproveite os contratos, componentes e serviços existentes.
- Gere o plano em `.plans/` e identifique o que precisa de validação em ambiente de teste e o que depende de autorização específica para o banco.

# Implementação do fluxo de adoção, visitas e procedimentos

## Origem

- [Escopo aprovado](adoption-visit-workflow-scope.md)
- Revisão aprovada em 07/12/2026 após a definição do cadastro ampliado, da Agenda padrão e da numeração exclusiva da solicitação.
- Classificação `frontend + backend + database`. O fluxo altera o cadastro para adoção, a Agenda e Solicitações, com persistência da visita, da confirmação e do vínculo com o procedimento.

## Resumo

A equipe cadastra e publica o animal com os dados usados no atendimento veterinário. O servidor seleciona um interessado, marca a visita em uma vaga da Agenda padrão e envia o convite pelo WhatsApp. O cidadão confirma pelo link e a ficha e a Agenda registram a resposta. Na entrega, a equipe confere os dados do tutor e o vincula ao animal existente. Se houver procedimento, a equipe confirma a reserva em um modal com animal e tutor preenchidos. O protocolo só é gerado quando essa solicitação é salva.

## Escopo

### Dentro do escopo

- Cadastro pela equipe, com raça definida e raça, cor da pelagem, microchip quando houver, vermifugação, vacinação, histórico de doenças e alimentação, além dos campos atuais de publicação.
- Seleção por card, preservação dos demais interesses, marcação, confirmação, remarcação, cancelamento e registro de visita sem adoção.
- Uso das vagas da Agenda padrão, com a visita exibida como **Visita de adoção** e ocupação compartilhada com procedimentos.
- Convite pelo WhatsApp, confirmação pelo cidadão sem login e atualização automática da ficha e da Agenda.
- Conclusão em um formulário de tutor, com registro da entrega e vínculo no Registro de animais, inclusive para animal sem microchip.
- Agendamento opcional posterior à conclusão, com solicitação identificada como **Núcleo de adoção**. Somente a solicitação salva gera protocolo e reserva a vaga do procedimento.

### Fora do escopo

- Agenda exclusiva, nova finalidade de regra ou capacidade separada para adoção.
- Redesenho da ficha clínica, da galeria ou dos filtros de Adoção. O cadastro atual para publicação recebe os campos adicionais.
- Procedimento agendado pelo núcleo antes de concluir a adoção.
- Protocolo para visita ou entrega, novo termo, impressão de comprovante e mensagem aos demais interessados após a conclusão. A solicitação decorrente do agendamento usa a sequência atual de Solicitações.
- Recuperação de interesses apagados na versão anterior e as correções paralelas de CEP, celular e registros de outras solicitações do v2.

## Leitura de contexto

- [AGENT.md](../AGENT.md), [escopo](adoption-visit-workflow-scope.md) e [revisão da Adoção](revisao-adocao-rolagem-e-processo.md).
- A ficha atual é operada em [adoption-view.tsx](../src/features/adoption/adoption-view.tsx) e [adoption-details-drawer.tsx](../src/features/adoption/adoption-details-drawer.tsx). O diff local em `adoption-view.tsx` abre a conclusão após selecionar e precisa ser considerado ao implementar o novo caminho.
- Os [campos do animal em Solicitações](../src/features/request-procedures/animal-fields.tsx) e a [representação do Registro](../backend/src/services/registered-animals/animal-data.js) já descrevem os dados que serão acrescentados ao cadastro para publicação. O bairro da solicitação posterior vem do tutor.
- A Agenda calcula capacidade com regras, ocorrências e reservas existentes. Solicitações internas usam a origem do cadastro para regras de documentos, atendimento e atualização. O agendamento do núcleo deve aproveitar esses comportamentos.
- O catálogo do WhatsApp atual aceita parâmetros no corpo do template e rejeita botões com URL variável. O convite usará um link no corpo do template.

## Impacto por área

### Frontend

- Ampliar **Cadastrar animal** e **Editar animal** com os campos aprovados de Solicitações. Reaproveitar a seleção de raça e a validação do microchip informado. As respostas de saúde aceitam dados desconhecidos. O cadastro para publicação dispensa bairro.
- Na ficha lateral, **Aceitar** abre a seleção de data, horário e local com o interessado identificado. A confirmação da ação **Marcar visita e enviar convite** grava a seleção e a reserva. Fechar antes de confirmar deixa a ação por fazer.
- Mostrar no calendário de visita os horários da Agenda padrão com vaga, usando o local da ocorrência escolhida. Na Agenda, exibir **Visita de adoção** e o estado da confirmação, com acesso à ficha pelas ações permitidas. Revalidar os dados enquanto a ficha ou a Agenda estiver visível.
- Disponibilizar uma tela pública curta para consultar e confirmar a visita pelo convite. Exibir o resultado da confirmação ou a mensagem correspondente a um convite inválido.
- Usar o formulário atual de tutor em uma única etapa. Nome e WhatsApp vêm do interessado escolhido. A equipe confere os dados e completa CPF válido e os demais campos do tutor. Usar o mesmo animal já cadastrado na ficha.
- **Concluir adoção** encerra na ficha. **Concluir e agendar** abre o modal do calendário após o sucesso do registro da entrega, com animal e tutor preenchidos. A equipe escolhe procedimento, data e horário e salva a reserva no próprio modal. Disponibilizar **Agendar procedimento** na ficha concluída para retomar depois, com tratamento de calendário vazio, perda de vaga e falha de comunicação.

### Backend

- Gravar os dados do animal no cadastro único usado no Registro e em Solicitações. A ficha interna lê os campos adicionais pelo vínculo existente. Preservar a projeção atual da galeria e os dados já registrados de animais antigos. Usar o modelo existente de microchip declarado e confirmado.
- Nas ações da ficha, registrar seleção e vaga de visita atomicamente. Controlar a visita vigente, remarcação e cancelamento sob o bloqueio de agenda. A autorização deriva do município operacional e das permissões das telas e ações envolvidas.
- Somar a reserva de visita e as reservas de procedimento no mesmo cálculo de disponibilidade. Cada visita ocupa uma vaga na ocorrência e no horário escolhidos. A listagem interna recebe as visitas por município e período. O calendário, a consulta pública de disponibilidade e o salvamento de solicitações usam o saldo atualizado, sem divulgar os dados dos interessados.
- Depois de persistir a visita, usar a configuração, a cota e o template habilitado do WhatsApp municipal. Registrar o resultado do envio. O reenvio usa a visita vigente, sem criar uma segunda reserva.
- Resolver um convite público somente para a visita vigente e dentro da sua validade. A consulta é somente leitura. A ação de confirmar grava a resposta de forma idempotente. Cliques repetidos devolvem o estado confirmado. Remarcação, troca de interessado e cancelamento invalidam o convite anterior.
- Na entrega, concluir a adoção, manter o histórico do vínculo anterior e registrar o tutor atual numa transação. Validar CPF e o interessado escolhido. Usar os dados já cadastrados do animal e permitir a conclusão sem chip. A seleção, a visita e a entrega são registros do fluxo de adoção e dispensam a criação de solicitação ou a alocação de protocolo.
- Para o procedimento, validar a adoção concluída, o animal, o vínculo do tutor, o procedimento ativo e a vaga. Construir a solicitação com os dados do Registro e o bairro do tutor vinculado. Usar a criação de solicitação com protocolo e reserva na mesma transação. O vínculo gravado pelo servidor dá origem à indicação **Núcleo de adoção** e mantém as regras internas de atendimento. A repetição da mesma operação retorna a solicitação já criada.

### Banco de dados

- Usar as regras e a capacidade atuais de `schedule_days`. Persistir visitas com município, adoção, interessado, referência exata da ocorrência e do horário, estado, confirmação e dados mínimos sobre o convite e o envio. Prever restrição para a visita vigente e índices por município, período e horário. Preservar o histórico quando houver remarcação, cancelamento ou visita sem adoção.
- Reutilizar a estrutura do Registro para identificação, microchip e cuidados. A ficha de adoção referencia o mesmo animal e o vínculo com o tutor fornece o bairro após a entrega.
- Persistir a referência da adoção e a identificação da operação que criou a solicitação de procedimento. Garantir idempotência sob concorrência com o escopo municipal.
- Atualizar o schema base e preparar uma nova migração aditiva conforme o AGENT.md. Preservar as migrações já aplicadas. Adoções antigas em andamento continuam acessíveis pelo caminho de conclusão.

> Migrations não devem ser executadas sem confirmação explícita — o ambiente pode estar apontando para produção.

### Integrações e deploy

Usar a integração WhatsApp e a URL pública configuradas no ambiente. O teste de entrega depende de um template de convite aprovado e habilitado para o município. Exibir falta de configuração ou falha de entrega na ficha, com possibilidade de nova tentativa para a mesma visita.

## Arquivos provavelmente afetados

- [adoption-animal-editor.tsx](../src/features/adoption/adoption-animal-editor.tsx), [animal-fields.tsx](../src/features/request-procedures/animal-fields.tsx), [adoption-view.tsx](../src/features/adoption/adoption-view.tsx), [adoption-details-drawer.tsx](../src/features/adoption/adoption-details-drawer.tsx), [adoption-confirmation.tsx](../src/features/adoption/adoption-confirmation.tsx), [tutor-fields.tsx](../src/features/tutor-data/tutor-fields.tsx) e [api.ts](../src/api.ts).
- [agenda-view.tsx](../src/features/agenda/agenda-view.tsx), [agenda-data.ts](../src/features/agenda/agenda-data.ts) e o calendário de [reschedule-dialog.tsx](../src/features/process-modal/reschedule-dialog.tsx) como referência para reaproveitamento.
- [Rotas de adoção](../backend/src/routes/adoptions.js), [processo de adoção](../backend/src/services/adoption-process.js), [repositório de adoções](../backend/src/repositories/adoptions.js), [dados do animal](../backend/src/services/registered-animals/animal-data.js) e [registro do vínculo do tutor](../backend/src/services/registered-animals/adoption-animal.js).
- [Reservas](../backend/src/services/schedule/schedule-booking.js), [edição de regras](../backend/src/services/schedule/schedule-rule-save.js), [disponibilidade](../backend/src/repositories/schedule-availability.js) e [criação de solicitações](../backend/src/services/request-creation.js).
- [Contrato de agenda](../shared/schedule-contract.js), [contrato de adoção](../shared/adoption-contract.js), [catálogo de templates](../shared/whatsapp-templates-contract.js), [envio de templates](../backend/src/services/whatsapp-template-sender.js) e [schema base](../backend/src/db/migrations.js).

## O que será removido

- Da proposta anterior, a finalidade exclusiva de visita nas regras de agenda, a configuração de horários próprios e a migração de finalidade em `schedule_days`.
- A substituição da lista de interesses pelo único selecionado ao iniciar a adoção. O estado de seleção passa a preservar os demais registros.
- A abertura direta do modal de conclusão após o aceite, presente no ajuste local. O aceite passa pelo agendamento da visita.
- As abas **Tutor**, **Procedimentos** e **Dados do Animal**, o estado da etapa, a navegação entre abas, os campos clínicos exclusivos e a exigência de preencher microchip na conclusão. Remover os imports, validações e estilos que ficarem órfãos. Preservar dados históricos já registrados.

## Estratégia de implementação

1. Compartilhar os campos aprovados de Solicitações com **Cadastrar animal** e **Editar animal** na adoção. Gravar identificação e cuidados no Registro. O bairro é obtido do tutor na etapa posterior.
2. Persistir visitas, convites e vínculos. Converter a visita em uma reserva de uma vaga exata e somá-la à disponibilidade atual. Preservar o tratamento dos agendamentos legados e proteger edições de horário que afetariam visitas futuras.
3. Integrar seleção, marcação, remarcação, cancelamento e desfecho na ficha. Exibir o compromisso na Agenda padrão. Preservar os demais interessados, liberar a vaga ao remarcar ou cancelar e registrar a visita sem solicitação.
4. Adicionar o template de convite ao catálogo e ligar o envio, após o registro da visita, à tela pública de confirmação. Atualizar ficha e Agenda sem depender de recarregar a página.
5. Simplificar a conclusão para os dados do tutor. Gravar vínculo, evento da entrega e estado **Adotado** na mesma transação, sem avançar a sequência de protocolos.
6. Integrar **Concluir e agendar** ao calendário e à criação de solicitações. Salvar a reserva e a solicitação numerada juntas, com vínculo de origem determinado no servidor, idempotência e retomada pela ficha.
7. Validar visita sem adoção, adoção sem procedimento e adoção com procedimento. Incluir cenários legados, permissões, disputa pela mesma vaga e falha de comunicação.

## Regras de negócio identificadas

- A data do interesse público é uma preferência. A vaga só é reservada quando a equipe marca a visita. O convite informa os dados efetivamente reservados.
- A confirmação do interessado altera o estado da visita. A visita ocorrida sem adoção permanece no histórico. Na entrega, a equipe conclui a adoção e os interessados que ainda aguardam passam para **Não selecionado**.
- A visita ocupa uma vaga da Agenda padrão desde a marcação, antes da confirmação pelo cidadão. A confirmação usa a mesma reserva. O procedimento, se escolhido, é agendado depois de concluir a adoção.
- A sequência de protocolos só avança quando uma solicitação de procedimento é salva. A publicação, a visita, a entrega e a abertura do calendário registram apenas seus próprios estados.
- Falha no WhatsApp mantém a visita registrada para reenvio. Falta de vaga clínica mantém a adoção concluída e permite retomar o agendamento pela ficha.

## Regras multi-tenant e segurança

- Conferir no servidor o município da adoção, animal, interessado, vaga, tutor, canal de WhatsApp e solicitação. Reaproveitar a autorização existente de Adoção, Agenda e Solicitações conforme a operação.
- Usar um link com referência opaca, expiração e vínculo à visita vigente. CPF, telefone e dados de tutor ficam fora da URL e da resposta pública. A atualização de confirmação exige ação explícita do cidadão para resistir a prévias automáticas.
- Usar o bloqueio municipal para conferir a última vaga e ordenar mutações que concorram com regras de agenda. As chamadas ao WhatsApp ocorrem após o commit.

## Validações necessárias

- Validar campos do animal reaproveitando as regras de Solicitações para raça, microchip informado e cuidados. O bairro vem do tutor após a adoção.
- Validar candidato ativo, estado da adoção e da visita, ocorrência da Agenda padrão, horário, local e disponibilidade compartilhada.
- Validar CPF, tutor escolhido e vínculo ao animal cadastrado na conclusão. Usar os dados já registrados para o animal e preservar seu microchip quando existente.
- Validar status concluído, município, tutor vinculado, procedimento de catálogo ativo, ocorrência e horário na reserva clínica. Em conflito, oferecer horários atualizados mantendo o procedimento selecionado.

## Testes necessários

### Frontend

- Cadastro sem bairro grava a identificação e os cuidados no Registro. Aceitar abre o calendário padrão e preserva os demais interessados. A confirmação aparece no mesmo estado na Agenda e na ficha.
- Conclusão em uma etapa para animal sem chip. **Concluir e agendar** abre o modal após salvar, com tutor e animal preenchidos. Fechar ou perder a vaga mantém a retomada na ficha.

### Backend

- Seleção e marcação atômicas, disputa entre visita e procedimento pela última vaga, cancelamento, remarcação, visita sem adoção, link antigo e confirmação repetida.
- Falha e reenvio do convite, conclusão com CPF válido e sem chip, preservação do vínculo em falha parcial e isolamento entre municípios.
- Reaproveitamento do animal e do bairro do tutor na solicitação vinculada. Protocolo somente no salvamento, origem exibida e repetição sem duplicar a reserva.

### Conferência manual

- **Visita sem adoção.** Cadastrar e publicar um animal, selecionar um interessado, reservar na Agenda padrão, confirmar pelo WhatsApp e registrar o desfecho. Conferir histórico, disponibilidade e sequência de protocolos.
- **Adoção sem procedimento.** Concluir a entrega e conferir o tutor e o animal no Registro. Verificar que a sequência de protocolos permanece intacta.
- **Adoção com procedimento.** Reservar pelo modal e conferir os dados reaproveitados, a reserva e o protocolo único em Solicitações e Agenda. Exercitar também remarcação, link antigo e concorrência na última vaga.

## Comandos de validação sugeridos

```bash
npm run typecheck
npm test
node --test backend/test/*.test.js
npm run build
```

## Riscos e pontos de atenção

- Visita e procedimento disputam a mesma capacidade. Contabilizar cada visita uma vez na ocorrência e no horário corretos, inclusive após a confirmação. Conferir reservas legadas gravadas por data e a edição de regras com visitas futuras.
- Os dados do animal alimentam a adoção e o atendimento. Evitar cadastros duplicados ou perda de dados de animais antigos durante a edição.
- A entrega e a reserva do procedimento são operações em momentos distintos. Preservar o estado concluído se o segundo passo falhar.
- A origem de cadastro é usada por documentos e atualizações. Usar a referência persistida à adoção para a indicação **Núcleo de adoção** e manter as regras de atendimento interno.
- Um convite pode ser reenviado, aberto por uma prévia ou chegar depois de uma remarcação. Testar confirmação explícita, invalidação do convite antigo e repetição segura.

## Perguntas em aberto

- Qual template de convite será habilitado para o teste de WhatsApp?

## Critérios de aceite

- [ ] A equipe preenche os campos aprovados do animal ao publicar e o Registro reutiliza os dados. O bairro é obtido do tutor depois da adoção.
- [ ] O servidor escolhe um interessado e os demais continuam visíveis. A visita ocupa uma vaga da Agenda padrão e a confirmação por WhatsApp aparece automaticamente na ficha e na Agenda.
- [ ] A equipe conclui em uma etapa com dados do tutor e o animal existente, inclusive sem microchip. A entrega e o tutor ficam registrados.
- [ ] **Concluir e agendar** abre o calendário com animal e tutor preenchidos e permite escolher procedimento, data e horário e confirmar no próprio modal.
- [ ] A sequência permanece intacta ao publicar, marcar visita, confirmar entrega ou apenas abrir o calendário. O salvamento da solicitação reserva a vaga e gera o protocolo normal. A solicitação tem origem **Núcleo de adoção**, com vínculo e dados de animal e tutor.
- [ ] Convites substituídos, conflitos de vaga e tentativas repetidas preservam o estado correto, sem duplicar visita, adoção ou solicitação.

## Observações para a skill implementar

- Use este plano e o escopo aprovado como referência. Siga o AGENT.md. Prefira alterações focadas, contratos compartilhados e identificadores novos em inglês.
- Remova os elementos listados no plano e os trechos exclusivos que perderem uso. Valide a versão final com os comandos acima.
- Autorizações de migração e de publicação seguem o fluxo do projeto.

## Configuração do convite

No catálogo de WhatsApp do município, vincular um template aprovado à finalidade **Convite para visita de adoção** e habilitá-lo. O corpo pode receber nome do animal, data, horário, local, endereço e deve incluir **Link de confirmação da visita**. O nome reconhecido pelo sistema é `castracao_convite_visita_adocao`. O link usa o endereço público já configurado no serviço.

A ficha consulta e marca visitas por `/api/adoptions/:id/visit`. O acesso público ao convite usa `/confirmar-visita-adocao`. O agendamento posterior usa `/api/adoptions/:id/procedure` e gera o protocolo somente quando a solicitação e a reserva forem gravadas.

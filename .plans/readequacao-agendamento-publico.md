# Plano de implementação da readequação do agendamento público

## Origem

- Escopo aprovado na conversa sobre o fluxo público da Agenda Normal e do BusCão.
- Data do planejamento — 08/12/2026.
- Classificação — frontend-only.

## Resumo

Colocar a escolha da agenda antes do cadastro para o cidadão avaliar as datas disponíveis logo no início. Usar o mesmo fluxo nas duas agendas e reaproveitar os componentes do portal. A disponibilidade definitiva é calculada pela quantidade de animais cadastrados e confirmada pelo servidor no envio.

## Escopo

### Dentro do escopo

- **Agenda → Animais → Tutor → Documentos, quando exigidos → Envio**.
- Entrada da Agenda Normal com local fixo e entrada do BusCão pelo botão **Quero participar**.
- Calendário que usa a disponibilidade municipal e modal de faixas que mostra o número de vagas.
- Retorno ao calendário por capacidade insuficiente, com preservação das fichas, dados do tutor e anexos.
- Mensagens curtas e botões que indicam a próxima etapa. Adaptação a smartphones com os componentes do projeto.

### Limites

O trabalho se aplica à solicitação pública de procedimento. A gestão municipal da agenda, os fluxos de balcão e de adoção, a configuração dos serviços e as regras de autenticação, documentação e reserva utilizam seus contratos atuais.

## Leitura de contexto

- `AGENT.md` e `.claude/skills/planejar/SKILL.md`.
- `src/features/public-home/public-home.tsx` e `campaign-banner.tsx`.
- `src/features/procedure-request/procedure-request-form.tsx`, `use-procedure-request-draft.ts` e `procedure-request-payload.ts`.
- `src/features/request-steps/request-steps.ts` e o fluxo de identificação de animal cadastrado em `src/features/request-requester/`.
- `src/features/schedule-picker/public-schedule-picker.tsx`, `campaign-appointment-fields.tsx` e `use-campaign-schedule.ts`.
- `src/features/registered-animals/use-schedule-availability.ts`, `procedure-intent.ts` e os pontos de integração em `src/App.tsx`.
- `src/components/button.tsx`, `src/components/config-dialog.tsx`, `src/components/modal-focus.ts` e o padrão de navegação `useBackLayer`.
- `shared/schedule-contract.js`, `backend/src/services/schedule/schedule-booking.js` e `backend/src/services/request-creation.js`.

## Impacto por área

### Frontend

- Transformar a agenda em primeira etapa do cadastro público. Exibir o calendário como parte do fluxo e usar o modal para a escolha do horário.
- Reutilizar os componentes, helpers, hooks e estilo de agenda do portal. O card do BusCão leva à seleção pelo botão **Quero participar**.
- Transportar a seleção por município, tipo de agenda, data, chave da ocorrência e horário. Reaproveitar o mecanismo de intenção que já transporta a seleção do BusCão para quem se autentica para usar uma ficha existente.
- Usar o mesmo formulário ao voltar para o calendário. Persistir as informações no rascunho durante a navegação entre etapas, inclusive anexos e estado de reaproveitamento de documentos.
- Tratar carregamento, erro, mês sem vagas e disponibilidade diferente da exibida no momento da seleção.

### Backend

Reutilizar o endpoint de disponibilidade e a criação de solicitação existentes. O servidor já verifica a ocorrência e o horário no município correto e reserva a quantidade de vagas correspondente aos animais, dentro da transação protegida pelo bloqueio municipal. A implementação cobre, no frontend, o retorno ao calendário para as rejeições de capacidade dos dois tipos de agenda.

### Banco de dados

A entrega usa o esquema atual.

> Migrations não devem ser executadas sem confirmação explícita — o ambiente pode estar apontando para produção.

### Infraestrutura e deploy

As APIs, dependências e configuração de deploy atuais atendem ao escopo.

## Arquivos provavelmente afetados

- `src/features/public-home/public-home.tsx` e `src/features/public-home/campaign-banner.tsx`.
- `src/features/schedule-picker/public-schedule-picker.tsx`, `campaign-appointment-fields.tsx`, `appointment-summary.tsx` e o componente compartilhado de escolha de faixas.
- `src/features/procedure-request/procedure-request-form.tsx`, `procedure-request-form-props.ts`, `use-procedure-request-draft.ts` e `procedure-request-payload.ts` nos pontos de seleção e retorno.
- `src/features/request-steps/request-steps.ts`, fluxo de identificação em `src/features/request-requester/` e integração do cadastro de animais existentes em `src/features/registered-animals/procedure-intent.ts` e `src/App.tsx`.
- Testes do calendário, do rascunho e das etapas públicas.

## O que será removido

- O calendário expandido e a escolha de faixa embutidos no card do BusCão, com o estado de expansão e os controles exclusivos dessa versão.
- A seleção duplicada de local e horário durante o cadastro público depois de uma escolha válida no novo calendário.
- As condições antigas que pulam ou restauram a etapa Agenda exclusivamente no caso de pré-seleção do BusCão. Reaproveitar os contratos e componentes que atendem aos outros fluxos e apagar imports e estilos exclusivos da versão retirada.

## Estratégia de implementação

1. Modelar uma seleção pública de agenda reutilizável. Guardar a chave da ocorrência e o tipo junto aos campos já usados para envio e reaproveitamento de ficha. Validar a consistência do município ao transportar a seleção.
2. Montar a entrada comum. A Agenda Normal mostra o local fixo. O BusCão mostra as paradas abaixo do seletor de mês, deixa uma parada já selecionada quando só houver uma e destaca as datas da parada escolhida. Trocar o município descarta a seleção anterior.
3. Reaproveitar o calendário do portal e introduzir a escolha de faixas em um modal pequeno. Exibir local, data, faixas e vagas. Uma Agenda Normal com opção única já preenche a seleção ao tocar no dia e mostra o horário no resumo quando informado.
4. Reordenar as etapas públicas. Mover a identificação de primeira solicitação ou de animal cadastrado para a entrada do cadastro. Preservar o fluxo de login e as regras de tutoria, elegibilidade, serviços, documentos, avisos e declaração. Ao mover o bairro herdado para depois dos dados do animal, usar o dado do tutor assim que estiver disponível e verificar lacunas antes do envio.
5. Conferir a capacidade ao avançar de **Animais** e durante a última conferência antes do envio. Se a faixa tiver menos vagas que o número de animais, informar a diferença e retornar ao calendário com o filtro pela quantidade real. Aplicar a mesma recuperação quando o servidor rejeitar um horário no envio.
6. Ajustar os textos, a navegação e o comportamento mobile. Conferir os fluxos público e com animal cadastrado, incluindo voltar, trocar data e corrigir lotação.

## Regras de negócio

- A seleção inicial serve de pré-seleção. O sistema grava a reserva e gera o protocolo no envio aceito.
- A quantidade vem das fichas de animais. A seleção inicial lista as vagas por faixa e começa com a capacidade mínima de um animal.
- Todos os animais da solicitação precisam caber na mesma faixa da ocorrência. Vagas de horários diferentes ficam separadas na contagem.
- A disponibilidade insuficiente ou alterada reabre o calendário do tipo selecionado. Na Agenda Normal, a pessoa escolhe outra data ou faixa no local fixo. No BusCão, pode escolher outra parada, data ou faixa.
- A escolha feita após um aviso retoma a etapa que a pessoa tentava concluir. Depois da validação das fichas, segue para **Tutor**. Em caso de lotação no envio, retorna à conferência para novo envio.
- Os tipos de solicitação ficam na ficha de cada animal e seguem a configuração vigente do município. Os requisitos de documentos continuam derivados dessas escolhas.
- O município e o vínculo com ficha cadastrada são conferidos pelos mecanismos atuais da sessão. A escolha de uma data por si só não amplia permissões.

## Mensagens e interface

- **Agenda** — “Escolha quando você pode levar seu animal.” A próxima ação é **Continuar para dados do animal**.
- **Animais** — “Preencha os dados do seu animal. Se for levar mais de um, adicione os outros aqui.” A próxima ação é **Continuar para dados do tutor**.
- **Tutor** — “Informe os dados da pessoa responsável pelos animais.”
- **Capacidade insuficiente** — “Você cadastrou 2 animais e o horário escolhido tem 1 vaga. Escolha uma data e um horário com vagas para os dois.” Usar a quantidade real no texto.
- **Conferência final** — Exibir local, data, horário quando informado e animais cadastrados junto da etapa de envio.
- No celular, os locais quebram em linhas abaixo do mês, o calendário cabe na largura e as datas têm área de toque adequada. O modal lista as faixas na vertical, com rolagem interna quando necessária, botão de continuar acessível e foco devolvido à data ao fechar.

## Validações e testes

- Agenda Normal com local fixo e rótulo correto, dia com uma opção e dia com várias faixas.
- BusCão com uma ou mais paradas, troca de mês, troca de parada e mesma data em ocorrências diferentes.
- Horário com capacidade para um animal, opção para dois e dia com duas vagas distribuídas em faixas diferentes.
- Troca de capacidade enquanto o formulário está aberto e durante o envio. Retorno com dados de tutor, animais e anexos preenchidos.
- Primeira solicitação e ficha existente, login e vínculo de município, bairro herdado do tutor, tipos configurados e documentos aplicáveis.
- Carregamento, erro e tentativa novamente, período sem horários, navegação por teclado e uso em tela estreita.
- Rodar `npm run typecheck`, `npm test`, `node --test backend/test/*.test.js` e `npm run build`.

## Riscos e pontos de atenção

- A agenda pode mudar depois da seleção inicial. Usar a chave da ocorrência e a validação final atual é essencial para preservar a reserva correta.
- O agendamento já escolhido precisa sobreviver à identificação do tutor, respeitando o município e o usuário autenticado.
- Alguns dados do animal dependem do tutor. A reordenação precisa deixar a validação do bairro no ponto em que a informação estiver disponível e manter os requisitos de envio.
- Abrir o calendário por capacidade insuficiente precisa usar o mesmo estado do formulário para preservar as informações digitadas.

## Perguntas em aberto

Nenhuma decisão de produto ficou pendente após a aprovação. Na Agenda Normal com opção única, tocar na data preenche a seleção e mostra o horário no resumo quando informado.

## Critérios de aceite

- A pessoa vê as datas disponíveis antes de preencher dados, tanto na Agenda Normal quanto no BusCão.
- O BusCão apresenta as paradas abaixo do mês e a Agenda Normal identifica o local fixo.
- O modal de horários usa componentes do projeto e funciona em smartphones.
- A sequência pública apresenta **Agenda, Animais, Tutor, Documentos quando aplicáveis e Envio**, com textos que orientam o próximo passo.
- Ao faltar capacidade, o calendário oferece outra opção para o grupo completo e permite continuar com o cadastro preservado.
- A reserva só se confirma no envio, após a validação do servidor.

## Observações para a skill implementar

- Seguir o `AGENT.md` e preservar os contratos de disponibilidade, autenticação e reserva.
- Reaproveitar os endpoints e componentes atuais.
- Remover os controles e caminhos substituídos descritos neste plano.

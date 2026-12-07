# Ajustar o fluxo de solicitação do BusCão

## Origem

- Escopo revisado no chat após a entrega de [Readequação da agenda do Buscão](readequacao-agenda-buscao.md).
- Plano aprovado em 07/12/2026.
- Classificação `frontend-only`. O backend já consulta a disponibilidade e reserva o horário por município, ocorrência e faixa.

## Resumo

Restaurar o visual do banner público do BusCão e aproveitar o calendário e os campos já usados pelo sistema. O morador pode escolher a parada e a faixa na home ou na etapa Agenda do formulário. A grid interna de Solicitações identifica o tipo de agenda em coluna própria.

## Escopo

### Home pública

- Restaurar as cores, a tipografia e o formato compacto do banner laranja original de Mutirão. Reaproveitar o estilo existente no Git antes da readequação.
- Mostrar as três próximas paradas publicadas no card em ordem de data. Cada linha apresenta a sexta-feira e seu local. A seleção usa o destaque visual da Agenda.
- Na parada selecionada, mostrar o endereço publicado, o mapa quando cadastrado e o campo **Faixa de horário**. Reaproveitar `RequestSelectField`, também usado em **Bairro**. Cada opção contém horário inicial, horário final e vagas. Faixas lotadas aparecem desabilitadas.
- **Ver todas as paradas** abre o calendário público existente filtrado para BusCão. A escolha segue o mesmo padrão de data, local e faixa do card.
- Habilitar **Quero participar** após selecionar uma parada e uma faixa disponível. Trocar a parada limpa a faixa anterior. O bairro de residência do tutor vem do cadastro ou do endereço informado no formulário.

### Formulário público

- Ao entrar pelo banner com parada e faixa escolhidas, usar **Você → Animal → Documentos**. Levar a data, a ocorrência, a faixa e o município para o cadastro, inclusive quando houver autenticação para usar um animal já registrado. O envio reconsulta a disponibilidade e usa a validação atual de reserva.
- Pela entrada **Solicitar procedimento**, usar **Você → Animal → Agenda → Documentos**. Na Agenda, mostrar as opções **Normal** e **BusCão**. Mostrar apenas as datas do tipo escolhido no calendário padrão e aguardar a escolha da pessoa. No BusCão, exibir o local publicado e oferecer o mesmo seletor de faixa da home.
- Antes do envio, mostrar o resumo do agendamento na etapa Documentos. Depois do envio, mostrar protocolo, data, faixa e local na tela de sucesso. Exibir endereço e link de mapa quando cadastrados.
- Se a faixa selecionada lotar ou ficar pequena para a quantidade de animais, reabrir a seleção de agenda e preservar dados e anexos do rascunho. Usar a mensagem de disponibilidade do fluxo atual.

### Solicitações internas

- Adicionar **Tipo de agenda** imediatamente após **Agenda**, com **Normal** ou **BusCão** para solicitações agendadas. Exibir `—` quando não houver agenda.
- Na coluna **Agenda**, mostrar data, horário ou faixa completa e bairro da parada quando disponível. Aproveitar `requestAppointment` e a resolução de agenda usada pelos filtros e pelas reservas anteriores à mudança.

### Fora do escopo desta task

- Organização do campo Microchip.
- Cabeçalho do painel de filtros e rolagem das grids internas.
- Galeria pública e barra interna de Adoção.
- Retirada de lote e CSV até confirmação específica.

## Leitura de contexto e arquivos provavelmente afetados

- `AGENT.md` e `.claude/skills/planejar/SKILL.md`.
- `src/features/public-home/public-home.tsx`, `src/features/public-home/public-home-controls.tsx`, `src/styles.css` e `src/features/schedule-picker/campaign-stops.tsx`.
- `src/features/schedule-picker/public-schedule-picker.tsx`, `src/features/schedule-picker/use-campaign-schedule.ts` e `src/features/schedule-picker/appointment-summary.tsx`.
- `src/features/request-steps/request-select-field.tsx`, `src/features/request-steps/request-form-layout.tsx`, `src/features/request-steps/request-stepper.tsx` e `src/features/request-steps/request-steps.ts`.
- `src/features/procedure-request/procedure-request-form.tsx`, `src/features/procedure-request/procedure-request-form-props.ts`, `src/features/procedure-request/use-procedure-request-draft.ts`, `src/features/procedure-request/procedure-request-payload.ts` e `src/features/registered-animals/procedure-intent.ts`.
- `src/App.tsx`, na grid de Solicitações e no repasse da escolha ao formulário autenticado.
- `backend/src/services/schedule/schedule-booking.js` e `shared/schedule-contract.js`, como referência dos contratos de disponibilidade, tipo de agenda e reserva.

## Impacto por área

- **Frontend.** Banner, escolha de parada e faixa, navegação entre etapas, resumo da solicitação e coluna da grid interna.
- **Backend.** Reuso dos endpoints e validações atuais de disponibilidade e reserva.
- **Banco e deploy.** Sem alteração de schema ou configuração prevista. Migrations não devem ser executadas sem confirmação explícita, pois o ambiente pode apontar para produção.

## O que será removido

- Campo **Digite seu bairro** e botões **Por bairro** e **Próximas paradas** do seletor de paradas.
- Listagem extensa com rolagem interna no banner da home, incluindo os estilos e o agrupamento que ficarem órfãos.
- Botões em formato de balão usados para exibir as faixas de horário.
- Priorização de paradas pelo bairro do tutor e atribuição do bairro da parada ao endereço do tutor no cadastro inicial.
- Ação **Alterar** no resumo de encerramento.
- Repetição do tipo **BusCão** dentro da coluna **Agenda**, após incluir **Tipo de agenda**.

## Estratégia de implementação

1. Restaurar o banner laranja e ligar suas linhas ao calendário e ao seletor de faixa existentes.
2. Carregar a seleção da home no formulário público, adaptar o indicador e a navegação de etapas e preservar a escolha ao passar pelo acesso do tutor.
3. Aplicar a seleção no calendário da entrada genérica e tratar a perda de disponibilidade com recuperação do rascunho.
4. Aproveitar o resumo atual no formulário e na conclusão. Incluir **Tipo de agenda** na grid de Solicitações.
5. Remover a lógica e o CSS substituídos. Validar os dois caminhos públicos e a grid interna antes de finalizar.

## Regras de negócio e isolamento por município

- Cada sexta-feira do BusCão corresponde à parada definida pela prefeitura no itinerário. Local e data são uma escolha única.
- Reservar a ocorrência e a faixa exatas escolhidas. O backend valida o município, a capacidade e o total de animais antes de registrar a solicitação.
- Limpar a seleção pública quando o município mudar. Um rascunho autenticado só pode receber a escolha se o usuário pertence ao município da parada.
- A solicitação nasce como **Nova**. A equipe segue as ações usuais no processo.

## Validações e testes

- Conferir o banner no desktop e no celular, quando autorizado, incluindo estados de parada selecionada, faixa indisponível e ausência de paradas futuras.
- Exercitar as duas entradas públicas, incluindo primeira solicitação, animal já registrado, troca de município e mais de um animal.
- Simular vagas esgotando antes do envio e verificar que a retomada mantém o rascunho e os anexos.
- Verificar a classificação **Normal**, **BusCão** e o estado sem data em Solicitações, incluindo reservas anteriores à revisão.
- Executar `npm run typecheck`, `npm test`, `node --test backend/test/*.test.js`, `npm run build` e `git diff --check`.

## Riscos e pontos de atenção

- A home mostra disponibilidade no momento da consulta. O backend decide a capacidade no momento da reserva.
- Fluxos com animal registrado e navegação Voltar precisam conservar a parada e a faixa válidas sem pular a conferência de dados.
- Paradas antigas podem ter endereço ou link incompletos. Mostrar apenas dados cadastrados.

## Pergunta em aberto

A retirada das ações em lote e da importação CSV depende de confirmação específica do usuário.

## Critérios de aceite

- O banner tem o visual original e permite escolher outra sexta e seu local com um clique.
- A faixa aparece no seletor padrão e pode ser escolhida na home ou no calendário do BusCão.
- O formulário omite a etapa Agenda só quando a parada e a faixa já estão escolhidas e disponíveis. Recupera o rascunho se for necessário escolher outra faixa.
- O resumo final mostra a reserva escolhida e o protocolo. A grid interna apresenta **Normal** e **BusCão** em **Tipo de agenda**.

## Observações para a skill implementar

- Seguir `AGENT.md` e o escopo aprovado neste documento.
- Apagar o código substituído descrito em **O que será removido**.
- A task termina antes de começar as demais. Finalização e publicação seguem autorizações próprias.

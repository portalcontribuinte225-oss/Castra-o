# Plano de implementação — Cadastro, visita e procedimentos na Adoção

## Origem

- Especificação aprovada na conversa sobre o modal de cadastro e o fluxo de Adoção.
- Referência anterior: [Implementação do fluxo de adoção, visitas e procedimentos](adoption-visit-workflow.md). Este plano atualiza a seleção do interessado e a forma de combinar a visita.
- Data do planejamento: 08/12/2026.
- Classificação: `fullstack`. O cadastro muda no frontend, e o backend passa a aceitar a seleção do interessado sem reserva de visita. O esquema existente atende ao fluxo.

## Resumo

Adequar o modal de cadastro e edição ao conteúdo atual e reaproveitar os componentes de identificação, microchip e saúde do formulário de solicitação. A equipe seleciona o interessado e combina a visita diretamente pelo WhatsApp. Na entrega, conclui a adoção com os dados do tutor. Se houver indicação de procedimento, usa a Agenda Normal do município após a conclusão.

## Escopo

### Dentro do escopo

- Cadastro e edição para adoção com modal responsivo, fotos e descrição pública, identificação do animal, microchip e saúde.
- Aceite por interessado, contato pelo WhatsApp, histórico da seleção e confirmação da entrega com vínculo ao tutor.
- Consulta e encerramento de visitas já registradas e confirmação de convites já emitidos conforme as regras atuais.
- Agendamento opcional de procedimento pela Agenda Normal após a conclusão, pelo fluxo padrão de Solicitações.

### Limites

- Alterações de esquema, migração de dados, integração nova com o WhatsApp, novos templates e mudanças no formulário público de interesse ficam fora do escopo.
- O ajuste de pelagem se limita ao formulário de adoção. Valores existentes permanecem no cadastro e no histórico.

## Leitura de contexto

- `AGENT.md` e `.plans/adoption-visit-workflow.md`.
- `src/features/adoption/` para o cadastro, o aceite, a ficha, a conclusão e o calendário.
- `src/features/request-procedures/animal-fields.tsx` e `request-microchip-field.tsx` para os componentes atuais.
- `backend/src/routes/adoptions.js`, `backend/src/routes/adoption-visits.js` e os serviços de adoção, criação de solicitações e disponibilidade.

## Impacto por área

### Frontend

- Aumentar a largura e a altura útil do modal em telas amplas dentro dos limites da janela. Usar o corpo como região única de rolagem, com cabeçalho e rodapé fora dela. Em telas estreitas, distribuir as seções em uma coluna com controles próprios do formulário e evitar rolagem horizontal. Compactar fotos e prévias e manter a descrição da galeria acessível.
- Reutilizar `OptionCardGroup`, os campos de solicitação, `AnimalBreedChoice`, `AnimalBreedDescription`, `RequestMicrochipField` e `AnimalHealthFields`. Compor a identificação compartilhada sem duplicar regras de raça e espécie e sem alterar a experiência dos formulários de solicitação. Usar seletores compactos para espécie, sexo e raça definida. Colocar nome e idade na mesma linha quando couber, com o campo Raça ao lado da idade quando aplicável. Preservar o armazenamento da idade em meses e os limites do cadastro.
- Exibir **Já tem microchip** com o campo visível e bloqueado até marcar. Preservar a proteção do microchip já confirmado. Manter opcionais as respostas sobre vermífugo, vacinação, doenças e alimentação.
- Fazer **Aceitar** executar a ação `START` e atualizar a ficha. Mostrar **Conversar no WhatsApp** para o interessado selecionado com telefone normalizado. O servidor registra a escolha. A equipe abre a conversa e envia a mensagem. Exibir falha de seleção e manter a ação disponível para nova tentativa. Tratar telefone indisponível ou inválido sem abrir uma conversa incorreta.
- Manter a preferência de visita disponível como referência. Exibir visita e convite já registrados na ficha pelos dados existentes. A conclusão continua no formulário de tutor. **Concluir e agendar** abre o modal de procedimento somente após a conclusão bem-sucedida. **Agendar procedimento** permite retomar depois na ficha concluída.
- Simplificar o modal de agenda para procedimento. Exibir animal e tutor vinculados e oferecer apenas vagas da Agenda Normal. Em conflito de vaga, atualizar a disponibilidade e manter o procedimento escolhido.

### Backend

- Liberar `AdoptionProcessAction.START` no `PATCH /api/adoptions/:id` autorizado e reutilizar `adoptionProcessChange` sob o bloqueio do registro. Validar que o animal está disponível e que o interessado pertence à ficha do município. Gravar seleção, status e histórico. Seleções concorrentes preservam uma única escolha. O aceite não cria reserva nem solicitação e não envia mensagem.
- Preservar a conclusão transacional com o tutor e o animal registrado. Ao concluir, usar os estados existentes para o interessado selecionado e para os demais. Preservar o encerramento das reservas legadas e a leitura e confirmação dos convites já emitidos, com a validade atual.
- Na solicitação de procedimento, preservar a exigência de adoção concluída e validar, sob o bloqueio municipal, que a ocorrência pertence à Agenda Normal do mesmo município. Reutilizar a validação de disponibilidade e a transação que vincula adoção, animal e tutor e que gera o protocolo. Manter a idempotência da operação. A solicitação entra no fluxo normal de confirmação da agenda.

### Banco de dados

O esquema atual comporta seleção, histórico, vínculo do tutor e solicitação de procedimento. As visitas já salvas continuam consumindo vaga até o encerramento conforme a regra atual.

> Migrations não devem ser executadas sem confirmação explícita — o ambiente pode estar apontando para produção.

### Infraestrutura e deploy

Sem impacto esperado em dependências, credenciais ou infraestrutura.

## Arquivos provavelmente afetados

- `src/features/adoption/adoption-animal-editor.tsx`, `src/features/request-procedures/animal-fields.tsx` e `src/styles.css`.
- `src/features/adoption/adoption-view.tsx`, `adoption-details-drawer.tsx`, `adoption-schedule-dialog.tsx` e `src/api.ts`.
- `backend/src/routes/adoptions.js`, `backend/src/routes/adoption-visits.js`, `backend/src/services/adoption-visits.js` e `backend/src/services/adoption-procedures.js`.
- Serviço de reserva de Solicitações e auxiliares usados exclusivamente pela criação antiga de visitas, conforme suas referências.
- Testes existentes do cadastro de adoção, transições, visitas legadas e criação de solicitações.

## O que será removido

- Campo **Cor da pelagem** e o preenchimento específico desse campo no editor de adoção. Os valores armazenados continuam disponíveis aos fluxos que já os usam.
- Composição antiga de espécie e sexo no editor e regras CSS substituídas no modal.
- Abertura do calendário pelo aceite e ações de marcar ou remarcar visita na Agenda Normal. Remover a variante de visita do modal de agenda, seu estado de seleção e os textos de reserva de visita.
- Chamada `bookAdoptionVisit` do frontend, rota de criação e remarcação de visita, serviço de reserva de visita e auxiliares usados exclusivamente por essa escrita. O tratamento de visitas existentes, dos convites válidos e da ocupação legada continua no fluxo.

## Estratégia de implementação

1. Reorganizar o cadastro e a edição com os campos compartilhados e o modal ampliado. Conferir a edição de fichas antigas, inclusive idade, raça fora do catálogo, microchip confirmado, fotos e dados de saúde.
2. Reutilizar a ação de seleção no backend e ligar o botão **Aceitar** ao registro do interessado. Disponibilizar a conversa no WhatsApp na ficha. Remover o caminho de criação e remarcação de visita pela agenda e verificar as referências legadas.
3. Validar a conclusão da adoção com o tutor e o animal existentes, com ou sem visita registrada. Manter o tratamento de cancelamento e o encerramento da visita legada quando aplicável.
4. Restringir o modal de procedimento à Agenda Normal e aplicar a mesma restrição no servidor sob o bloqueio de reserva. Usar procedimento configurado, vaga disponível e endereço do tutor na solicitação normal.
5. Atualizar testes de frontend e backend e executar as validações obrigatórias do repositório.

## Regras de negócio, permissões e validações

- Município e permissões vêm do contexto operacional autenticado. A seleção exige permissão de operar Adoção. O procedimento exige também acesso e permissão de gerenciar Solicitações.
- **Aceitar** seleciona um interessado do animal e registra a transição no histórico. Combinar horário no WhatsApp é trabalho da equipe. A preferência informada pelo cidadão é referência de contato.
- A confirmação da entrega registra o tutor no animal existente. Usar CPF e telefone válidos conforme as regras atuais. A adoção pode ser concluída sem microchip; se o chip for declarado, aplicar a validação existente.
- A disponibilidade usa a vaga do horário exato da Agenda Normal municipal. A validação e a reserva devem ocorrer na mesma transação da criação da solicitação. Um conflito preserva a adoção concluída e permite retomar o calendário.
- A publicação do animal, o aceite, a visita, a conclusão e a abertura do calendário dispensam protocolo. O protocolo é gerado ao salvar a solicitação de procedimento e segue a sequência padrão.

## Testes e critérios de aceite

- Cadastro e edição exibem identificação, raça condicional, microchip bloqueado antes da seleção, saúde opcional, fotos e descrição. Os campos permanecem acessíveis em telas amplas e estreitas, inclusive os que ficavam atrás do rodapé.
- Aceitar seleciona a pessoa correta e disponibiliza o WhatsApp sem abrir calendário. Uma seleção inválida, concorrente ou de outro município é recusada. A seleção não grava visita, solicitação ou protocolo.
- Uma adoção iniciada pelo novo fluxo pode ser concluída com os dados do tutor. Visitas e convites existentes continuam consultáveis conforme seu estado e validade, e reservas legadas são encerradas pela regra atual.
- O calendário de procedimento abre somente após a conclusão da adoção. Escolher e salvar uma vaga normal válida consome uma vaga, registra a solicitação vinculada e gera um protocolo. Testar tentativa repetida, última vaga disputada, ocorrência de campanha e ocorrência de outro município.
- Conferir no frontend estados de carregamento, erros e indisponibilidade, além de regressões nos formulários de solicitação.
- Executar `npm run typecheck`, `npm test`, `node --test backend/test/*.test.js` e `npm run build`.

## Riscos e pontos de atenção

- Preservar reservas legadas para evitar liberar horários de compromissos já assumidos. Restringir a remoção a peças exclusivas de novas reservas de visita ou remarcação.
- Aplicar a restrição de Agenda Normal no servidor antes de gerar número. Usar o bloqueio e o cálculo de disponibilidade existentes para evitar sobre-reserva.
- Manter o salvamento dos dados clínicos úteis no Registro de animais ao editar uma ficha e ao criar a solicitação posterior.

## Perguntas em aberto

O plano aprovado adota o contato manual pelo WhatsApp e preserva as reservas legadas até seu encerramento pelo fluxo atual.

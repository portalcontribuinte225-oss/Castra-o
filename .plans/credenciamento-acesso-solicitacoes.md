# Plano de implementação de Credenciamento, acesso e solicitações próprias

## Origem

- [Escopo aprovado](../escopo-credenciamento-acesso-solicitacoes.md).
- Plano aprovado pela opção 1 em 06/12/2026.
- Classificação **frontend + backend + banco**. A entrega muda o formulário, a análise, o primeiro acesso, o recorte de solicitações e o schema de credenciamentos.

## Resumo

O formulário público registra um credenciamento com protocolo. A equipe defere ou indefere no painel interno. O deferimento cria a conta e seus vínculos em uma única transação. Depois de confirmar o e-mail e definir a senha no primeiro acesso, o titular pode criar e consultar as próprias solicitações. O indeferimento encerra o pedido com parecer. Uma nova tentativa começa no formulário público e recebe outro protocolo.

## Escopo

### Dentro do escopo

- Validação do formulário de ONG e protetor, preenchimento de cidade e UF pelo CEP, protocolo e prevenção de duplicidade de pedidos pendentes.
- Grade e análise interna de Credenciamentos, decisão definitiva e consulta aos dados da decisão.
- Conta externa vinculada ao credenciamento, ao município, ao setor e ao grupo Credenciado. Exibição da conta em Configurações → Usuários.
- Primeiro acesso por iniciativa do titular, Meus dados e criação e consulta de solicitações próprias.
- Migração dos bancos existentes e validação da instalação nova.

### Fora do escopo

- Notificações de credenciamento, acompanhamento público, reabertura, Dashboard e Adoção.
- Mudanças na grade de Solicitações além da integração já existente com credenciamentos e da disponibilidade de solicitações próprias para o credenciado.
- Mudanças em provedores, configurações de deploy e outros módulos. A confirmação de identidade aproveita o canal de autenticação existente.

## Leitura de contexto

- `AGENT.md`, o escopo aprovado e `.plans/padronizacao-grades-e-protocolo-credenciamento.md` como referência da entrega anterior.
- `backend/src/routes/accessRequests.js`, `backend/src/services/access-request-creation.js`, `backend/src/repositories/document-numbers.js`, `backend/src/db/migrations.js` e `shared/access-request-contract.js`.
- `backend/src/services/auth/internal-user-team.js`, `backend/src/services/config-permission.js`, `backend/src/tenant.js`, `backend/src/repositories/auth-users.js`, `backend/src/services/auth/` e `backend/src/services/request-access/`.
- `backend/src/routes/requests.js`, `backend/src/repositories/request-list.js`, `backend/src/services/request-creation.js` e `backend/src/services/request-visibility.js`.
- `src/features/access-requests/`, `src/features/access-request/`, `src/features/tutor-access/`, `src/features/request-access/`, `src/features/address/`, `src/features/clinical-records/clinical-record-view.tsx`, `src/components/data-grid.tsx`, `src/components/grid-pagination.tsx`, `src/api.ts` e os trechos correspondentes de `src/App.tsx`.

## Impacto por área

### Frontend

- Formulário público. Usar as rotinas já existentes de CPF, CNPJ e CEP. Manter CPF e CNPJ opcionais conforme o escopo aprovado e validar dígitos quando informados. Renderizar erros junto aos campos, uma mensagem clara para duplicidade e o protocolo na confirmação. Verificar o preenchimento da cidade e da UF quando o CEP não retorna logradouro.
- Grade. Reutilizar `DataGrid`, a barra e o painel de filtros e o controle de paginação. Protocolo na primeira coluna, endereço no modal, cabeçalho fixo, rolagem interna e linha acionável por mouse e teclado. Filtros de Status, Tipo e Setor com contagens e atalho Pendentes. Tamanhos de página 30, 50 e 100. Redefinir a página ao mudar filtros, busca ou município. Tratar carregamento, erro, lista vazia e redução do total após uma decisão.
- Modal. Pedidos pendentes permitem deferir e indeferir, com parecer obrigatório para indeferimento. Pedidos decididos mostram decisão, parecer, analista, data, hora e, quando aplicável, identificação da conta criada e acesso à ficha para quem pode abrir Configurações → Usuários. Se receber `409`, recarregar o pedido e mostrar a decisão registrada.
- Acesso. Integrar o primeiro acesso de credenciado à entrada existente. A confirmação do e-mail e a definição de senha devem funcionar para ONG e protetor antes de habilitar a sessão normal. A área da conta expõe Meus dados e as próprias solicitações. Em Configurações, exibir a origem da conta com base no vínculo persistido.

### Backend

- Validar e normalizar identificadores antes de verificar duplicidade. A proteção no banco deve garantir unicidade de cada identificador não vazio entre pedidos pendentes do mesmo município. Converter conflito esperado em `409` com mensagem genérica, sem devolver protocolo, dados de terceiros ou existência de conta prévia na resposta pública. Registrar erros inesperados com identificador de correlação e sem dados sensíveis.
- Reutilizar `DocumentSequence.PROTOCOL` e reservar o número na mesma transação da criação. A paginação e as contagens de Credenciamentos devem aplicar os mesmos critérios de busca e autorização. Manter a integração da lista mista de Solicitações pelo mesmo recorte municipal, sem depender da página aberta na grade de Credenciamentos.
- Na análise, bloquear a linha e validar o estado antes de criar qualquer conta. A alteração de status, a criação da conta, o vínculo do credenciamento, a configuração de setor e grupo e a auditoria devem ser persistidos em uma transação. Em conflito de e-mail, manter o pedido pendente e devolver uma mensagem clara ao analista. Resolver o setor pelo cadastro municipal e aproveitar o mecanismo de vínculo de usuários em `castragestao:teams`. Preparar os setores ONGs e Protetores e o grupo Credenciado como padrões onde faltarem, preservando cadastros correspondentes que já existam.
- O primeiro acesso parte da conta criada na aprovação. Reaproveitar o mecanismo de desafio por e-mail, limites de tentativa, expiração, uso único, validação de senha e atualização de sessão. A entrada de primeiro acesso de tutor, baseada em CPF e pedido de atendimento, continua com seu contrato atual. Vincular o desafio à conta, ao município e à finalidade de primeiro acesso. Habilitar login normal da conta credenciada após a senha ser definida.
- Distinguir conta externa de usuário da equipe nas regras de autorização. A listagem de solicitações deve aplicar tanto a titularidade quanto o município. Auditar também detalhe, histórico, documentos e operações que tocam dados de solicitações. Na criação autenticada, atribuir a titularidade a partir da sessão.

### Banco de dados

- Preparar migração nova para o banco existente com `access_requests.protocol` e unicidade por município. Se houver registros sem protocolo, preencher em ordem de criação, com desempate estável, respeitando a sequência compartilhada e os números já emitidos. Conferir registros sem município e duplicidades pendentes antes de aplicar restrições. Apontar conflitos para tratamento explícito, preservando os registros.
- Preparar a proteção contra duplicidade concorrente dos identificadores normalizados e os índices necessários para a grade. Usar os vínculos de usuário criado e usuário revisor já existentes quando forem suficientes. Persistir referências estáveis ao setor e ao grupo no modelo já usado pelo município. Atualizar o schema base para instalações novas.
- Conferir a compatibilidade entre a versão em uso e a migração antes da virada local e web, incluindo a coluna usada pelo fluxo anterior de credenciamento. Conferir a estrutura com os dados existentes, mesmo que as tabelas estejam vazias após a limpeza.

> Migrations não devem ser executadas sem confirmação explícita — o ambiente pode estar apontando para produção.

### Infra e deploy

- A aplicação no Render exige coordenação entre a migração aprovada e o deploy da versão que usa o protocolo e o novo fluxo. Confirmar o schema e as validações antes de publicar. A limpeza de colunas de outros módulos fica na entrega correspondente.

## Arquivos provavelmente afetados

- `backend/src/routes/accessRequests.js`, `backend/src/services/access-request-creation.js`, repositórios de credenciamento e de configuração municipal, `backend/src/db/migrations.js` e uma migração nova em `backend/src/db/sql/`.
- `backend/src/repositories/auth-users.js`, serviços de autenticação e sessão em `backend/src/services/auth/`, `shared/auth-contract.js`, `backend/src/repositories/request-list.js` e os pontos de leitura e criação de solicitações que precisam do recorte de titularidade.
- `shared/access-request-contract.js`, `src/features/access-requests/`, `src/features/access-request/`, `src/features/tutor-access/`, `src/features/request-access/`, `src/api.ts` e os trechos de Credenciamentos, Meus dados, Solicitações e usuários em `src/App.tsx`.

## O que será removido

- Gerador e retorno de senha temporária do fluxo de aprovação. Remover também a caixa de exibição da senha e os tipos, estados e props usados exclusivamente por ela.
- Envio automático no indeferimento e consumo da resposta de notificação específico do módulo de Credenciamento.
- Montagem provisória da conta e do setor de credenciado no frontend após aprovação. O painel passa a ler os vínculos gravados no backend.
- Paginação e contagens locais da grade dedicada de Credenciamentos que forem substituídas pelas versões do servidor, incluindo helpers e imports que perderem uso.

## Estratégia de implementação

1. Definir os contratos de consulta, revisão e primeiro acesso. Preparar a migração, o recorte municipal e a proteção de duplicidade. Preservar os diffs de outras tarefas na `main`.
2. Implementar criação com protocolo e revisão transacional. Persistir os vínculos e garantir que erros ou concorrência preservem a decisão já válida.
3. Integrar primeiro acesso, sessão e regras de titularidade para Meus dados e Solicitações, reutilizando os serviços do projeto.
4. Integrar formulário público, grade paginada, modal de leitura e ficha da conta. Remover o código substituído.
5. Validar os fluxos, o caso de concorrência e o isolamento entre municípios. A aplicação da migração e a publicação seguem suas autorizações próprias.

## Regras de negócio identificadas

- Apenas **Pendente** aceita decisão. **Deferido** cria acesso. **Indeferido** registra parecer e permite outro envio com novo protocolo.
- A duplicidade considera e-mail, CPF ou CNPJ quando informado e se aplica a pedidos pendentes no mesmo município.
- O protocolo segue a sequência anual compartilhada das solicitações por município.
- O credenciado inicia o acesso e escolhe a senha após confirmar a identidade.

## Regras municipais e segurança

- Resolver o município público pelo cadastro ativo. Usar o município da sessão para contas municipais e seleção autorizada para contas globais.
- Exigir permissão de Credenciamentos para leitura e decisão internas. O link para o usuário respeita a autorização de Configurações → Usuários.
- Restringir as operações da conta credenciada à própria conta e às próprias solicitações. Verificar autorização em cada rota relevante, inclusive por acesso direto.
- Ao iniciar a confirmação do e-mail, manter resposta pública neutra e limitar tentativas para reduzir enumeração e abuso. Garantir validade limitada e uso único ao confirmar.

## Validações necessárias

- Status de decisão, parecer de indeferimento, identificadores, município, tamanho e número da página e filtros.
- Duplicidade concorrente, consistência do contador, conflito de e-mail e falha durante a gravação dos vínculos.
- CEP geral com cidade e UF e erro por campo no formulário. Erros da API com resposta adequada e correlação para falhas internas.

## Testes necessários

### Frontend

- Protocolo na confirmação, erros por campo, CEP geral, duplicidade, navegação por teclado na grade, filtros e paginação, modal decidido em leitura e atualização após `409`.
- Primeiro acesso de ONG e protetor, sessão após a confirmação e exibição das próprias solicitações e dos dados da conta.

### Backend

- Decisão simultânea com uma única gravação, rollback em falha de criação ou vínculo, conflito de e-mail, reenvio após indeferimento e duplicidade concorrente.
- Isolamento de leitura e escrita entre titulares e municípios. Verificar tanto a lista quanto o acesso direto por ID, histórico e documentos quando aplicáveis.
- Expiração, repetição de código, município incorreto e sessão antes e depois da definição de senha. Preservar o primeiro acesso do tutor.
- Validação da preparação da migração em ambiente isolado, incluindo base existente, base vazia, sequência já usada e detecção de dados conflitantes.

### Conferência manual

- Enviar um credenciamento de teste, conferir o protocolo, deferir e localizar a conta em Usuários. Fazer o primeiro acesso pelo e-mail de teste, criar uma solicitação e conferir a titularidade.
- Indeferir outro pedido com parecer, abrir novamente em leitura e enviar um novo formulário para conferir o novo protocolo.

## Comandos de validação sugeridos

```sh
npm run typecheck
npm test
node --test backend/test/*.test.js
npm run build
```

## Riscos e pontos de atenção

- O recorte atual de listagem é específico de tutor. A ampliação para credenciados precisa de controles de titularidade e município em todos os pontos de entrada relevantes.
- A migração deve preservar protocolos emitidos e tratar duplicidades pendentes sem apagar registros. A versão em uso no Render depende da compatibilidade de schema até o deploy.
- A verificação de identidade por e-mail depende de canal de autenticação configurado no município. Nos testes, usar um canal controlado e contas fictícias.
- Há alterações de outras entregas na `main`, inclusive em integrações. Preservar os diffs locais e revisar o conjunto efetivo antes de finalizar.

## Perguntas em aberto

Nenhuma dúvida de produto em aberto no escopo aprovado. A execução das migrations e a publicação dependem das autorizações correspondentes.

## Critérios de aceite

- O credenciamento público é validado, bloqueia duplicidades pendentes e mostra protocolo oficial. Um novo envio após indeferimento recebe outro protocolo.
- A grade é paginada pelo servidor e mantém filtros, contagens e recorte municipal coerentes.
- Uma decisão concluída abre em consulta. A segunda tentativa de decidir recebe `409`.
- A aprovação grava os vínculos e disponibiliza a conta em Usuários. Se a conta ou o vínculo falhar, o pedido permanece pendente.
- O credenciado confirma a identidade, define sua senha e acessa Meus dados e as próprias solicitações. Acesso a registros de terceiros e de outros municípios é bloqueado.
- A migração preserva os registros e a numeração emitida. As validações do projeto passam na versão da entrega.

## Observações para a skill `implementar`

- Seguir o `AGENT.md`, preservar as alterações locais de outras tarefas e reutilizar contratos, serviços e componentes existentes.
- Remover as implementações substituídas nos arquivos indicados.
- Preparar a migração sem executá-la nos bancos local ou web até autorização explícita.

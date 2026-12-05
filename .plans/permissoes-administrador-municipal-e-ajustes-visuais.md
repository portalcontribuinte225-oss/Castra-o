# Permissões do administrador municipal e ajustes visuais

## Origem

- Proposta aprovada na conversa sobre o administrador municipal padrão, os blocos de Configurações e os botões com apenas ícone.
- Data do planejamento: 2026-12-05.
- Classificação: frontend + backend + banco de dados. A etapa de banco consiste em atualizar dados existentes no esquema atual.

## Resumo

Completar as permissões municipais da conta padrão de cada município. Delimitar com o cinza claro do sistema os blocos no editor de permissões e as seções de Configurações. Aplicar o destaque com faixa verde na sidebar de Configurações e padronizar os botões com apenas ícone.

## Escopo

### Dentro do escopo

- Administrador municipal padrão, incluindo contas já cadastradas, por município.
- Rótulos genéricos **Administrador municipal** e **Município**. Quando a interface mostrar o nome real, resolvê-lo a partir do cadastro do município selecionado.
- Blocos no editor de permissões, seções e destaque da sidebar de Configurações.
- Botões de ação com apenas ícone, incluindo Visualizar, Baixar, Fechar, Recolher ou expandir sidebar e equivalentes.

### Fora do escopo

- Alteração da hierarquia de papéis ou das ações exclusivas da administração da plataforma.
- Mudanças nos fluxos de documentos, anexos, menus ou permissões de outros perfis.

## Leitura de contexto

- `AGENT.md` e proposta aprovada na conversa.
- `backend/src/municipalityDefaults.js`, `backend/src/db/default-group-attendance-permissions.js` e `backend/src/routes/municipalities.js`.
- `backend/src/services/config-permission.js`, `shared/config-permission-contract.js` e `backend/src/routes/message-quota.js`.
- `src/App.tsx`, `src/styles.css`, `src/components/button.tsx`, `src/components/ui.tsx` e `src/features/permissions/workspace-permission-tree.tsx`.
- Cabeçalhos de modal e ações de anexos em `src/features/process-modal/`.

## Impacto por área

### Frontend

- Delimitar cada bloco de permissões e cada seção de Configurações com o cinza claro já usado no sistema. Preservar a leitura da hierarquia entre cabeçalhos e subabas.
- Aplicar à tela ativa da sidebar de Configurações uma faixa verde forte à esquerda e um preenchimento verde suave em formato retangular. Preservar o recuo das subabas, a seta de expansão e `aria-current` na tela ativa.
- Reutilizar o componente de botão para padronizar ações que usam apenas ícone. O estado de repouso usa fundo transparente. O hover usa fundo suave e o foco de teclado fica visível. Preservar área de clique, nomes acessíveis, dicas, estados desabilitados e indicadores semânticos de seleção. **Fechar** usa ícone vermelho.
- Revisar os rótulos de perfil e município no escopo da entrega. Associar o nome mostrado ao município selecionado no cadastro.

### Backend

- Identificar a conta padrão com o marcador `is_default_admin` do cadastro autenticado, o papel de administrador municipal e o vínculo com o município. Usar `buildDefaultPermissionGroup` e o catálogo compartilhado para completar as permissões municipais em menus, telas, ações e Central de Atendimento.
- Preservar o status da conta e as restrições de papel e município. A edição de contratos de mensagens, as credenciais de plataforma e as demais operações globais seguem as verificações existentes.
- Para a conta padrão já cadastrada, conferir os vínculos antes de alterar o grupo. Se ele for compartilhado com outros usuários ou for um grupo customizado, preservar o cadastro original e vincular a conta padrão a um grupo próprio com o conjunto municipal aprovado. Usar os identificadores do cadastro e tratar cada município isoladamente.
- Conferir a permissão efetiva e o que aparece marcado no editor após a atualização, inclusive em registros antigos com permissões legadas.

### Banco de dados

- Preparar atualização de dados idempotente e transacional, usando o cadastro de usuários e as configurações de grupos e equipes existentes. Conferir os privilégios antes e depois por município e garantir que outros membros de um grupo compartilhado mantenham suas concessões.
- A execução da atualização fica condicionada à autorização explícita para o banco de destino. Migrations não devem ser executadas sem confirmação explícita — o ambiente pode estar apontando para produção.

### Infraestrutura e deploy

A entrega usa o runtime, as configurações e o fluxo de publicação atuais.

## Arquivos provavelmente afetados

- `src/App.tsx` e `src/styles.css` para a sidebar e as superfícies de Configurações.
- `src/components/button.tsx`, o componente de fechar, `src/components/ui.tsx` e componentes de modais, anexos e outras áreas que tenham controles equivalentes.
- `src/features/permissions/workspace-permission-tree.tsx` para os blocos do editor.
- `backend/src/municipalityDefaults.js`, o serviço de permissões, o contrato compartilhado e a rotina de atualização das contas padrão já criadas.
- Testes existentes de navegação, controles e permissões do administrador municipal.

## O que será removido

- O destaque em cápsula da tela ativa na sidebar de Configurações, substituído pela faixa lateral com preenchimento suave.
- As regras e classes locais responsáveis pelos contornos permanentes redondos e quadrados dos botões com apenas ícone, à medida que forem substituídas pelo padrão compartilhado.
- A variação de formato entre os controles de Visualizar e Baixar nos diferentes tipos de anexo.

## Estratégia de implementação

1. Reaproveitar o catálogo de permissões e o vínculo da conta municipal padrão. Preparar a atualização idempotente e conferir o impacto sobre grupos compartilhados.
2. Aplicar os rótulos genéricos, o cinza dos blocos e o destaque retangular da tela ativa em Configurações.
3. Padronizar os botões com apenas ícone. Migrar os exemplos de sidebar, cabeçalhos de modal e anexos e revisar controles equivalentes no restante da interface.
4. Validar a autorização no backend e na interface, o escopo por município e a consistência dos estados dos botões.

## Validações e critérios de aceite

- A conta municipal padrão recebe as permissões municipais previstas e mantém seu status cadastral. A atualização pode ser repetida sem multiplicar grupos ou alterar vínculos indevidamente.
- Contas comuns mantêm as permissões anteriores quando compartilham um grupo com o administrador padrão. A tentativa de editar contrato de mensagens segue bloqueada para contas municipais.
- A seção selecionada em Configurações usa a faixa verde à esquerda e o preenchimento suave. O recuo e a seta continuam indicando a estrutura da navegação.
- Os botões com apenas ícone aparecem com área de clique consistente e superfície transparente em repouso. Hover e foco são visíveis, e Fechar mantém o ícone vermelho. Visualizar e Baixar têm a mesma apresentação nas linhas de anexos.
- Executar `npm run typecheck`, `npm test`, `node --test backend/test/*.test.js` e `npm run build` na implementação.

## Riscos e pontos de atenção

- Alterar um grupo compartilhado pode conceder acessos a usuários comuns. A verificação de vínculos e a atualização por município devem preceder a alteração dos dados.
- Os componentes têm classes locais com tamanhos e contornos diferentes. A migração para o padrão compartilhado precisa preservar os estados funcionais e acessíveis de cada botão.

## Perguntas em aberto

Nenhuma.

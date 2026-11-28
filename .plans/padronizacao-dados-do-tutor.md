# Plano de implementação — Padronização dos dados do tutor

## Origem

- Especificação aprovada na conversa sobre Meu perfil, Dados do tutor, troca de tutor e página inicial.
- Data do planejamento: 28/11/2026.
- Classificação: fullstack. O frontend passa a exibir o mesmo formulário de tutor e o backend permite que o tutor autenticado salve seu próprio cadastro.

## Resumo

**Meu perfil** abre um modal no padrão da aba **Dados do tutor** do Processo. Nele, o tutor pode editar seus dados, confirmar ou alterar seus contatos e trocar a senha. Os formulários de cadastro e troca de tutor reutilizam o mesmo bloco de campos. A página inicial mostra apenas **adotados** e **procedimentos** e retira **Denunciar** do cabeçalho e do menu móvel.

## Escopo

### Dentro do escopo

- Modal de **Meu perfil** com formulário cadastral editável, confirmação de contato e seção **Alterar senha**.
- Formulário compartilhado para **Dados do tutor** no Processo, **Troca de tutor**, análise da troca, nova solicitação e confirmação de adoção.
- Salvamento de nome e endereço pelo próprio tutor e leitura do cadastro atualizado em processos vinculados e novos pedidos.
- Página inicial com os cartões **adotados** e **procedimentos** e com o acesso **Denunciar** retirado da navegação pública.

### Fora do escopo

- Alteração do CPF do titular ou do microchip pelo salvamento de perfil.
- Alterações nas regras de criação de conta, troca obrigatória de senha, recuperação de senha ou aprovação da troca de tutor.
- Alimentação dos cartões públicos com novos dados ou consultas. Hoje ambos os valores são fixos em zero.
- Mudança no processamento, nas permissões ou nos registros de denúncia. A alteração aprovada cobre o botão da navegação pública.

## Leitura de contexto

- `AGENT.md` define o isolamento por município, as regras de validação e o uso do acesso ao banco existente.
- `src/features/tutor-data/tutor-data-tab.tsx` é a referência de campos, agrupamento e edição no Processo.
- `src/features/tutor-access/tutor-profile.tsx` exibe o perfil e confirma contatos. `tutor-area.tsx` monta a aba de senha separada.
- `src/features/animal-services/animal-transfer-form.tsx` coleta os dados do novo tutor. `src/features/process-modal/special-request-sections.tsx` os mostra no Processo.
- `src/features/tutor-access/tutor-step-fields.tsx` reúne dados na nova solicitação. A confirmação de adoção tem seu próprio bloco de tutor em `src/App.tsx`.
- `backend/src/services/auth/profile-handlers.js` tem a leitura do perfil e os desafios de contato. `backend/src/services/auth/tutor-data-handlers.js` contém o salvamento do Processo.
- `src/features/public-home/public-metrics.tsx` define os cartões. O cabeçalho e o menu móvel recebem a mesma lista de serviços de `src/App.tsx`.

## Campos e regras de negócio

Usar o mesmo conjunto de campos, na seguinte ordem, em todos os blocos de dados do tutor abrangidos por este plano.

| Grupo | Campos |
| --- | --- |
| Dados do tutor | Nome completo, CPF, E-mail e Telefone |
| Endereço | CEP, UF, Endereço completo, Bairro e Cidade |

- **Endereço completo** recebe rua, número e complemento. Usar a representação existente no perfil. O número que já existe separado em dados persistidos continua disponível para leitura e documentos, evitando omissão ou duplicação.
- No próprio perfil, o CPF vinculado é exibido somente para leitura. Na nova solicitação e na troca, usar o CPF conforme a regra de identificação daquele fluxo. Na análise da troca, mostrar o CPF do novo tutor para conferência.
- O microchip identifica o animal. No fluxo de transferência, aparece como referência do animal selecionado. Os campos de tutor não alteram esse valor.
- Manter a obrigatoriedade e as permissões de cada contexto. O motivo da transferência e os demais dados da solicitação ou da adoção pertencem à operação correspondente.
- Reutilizar máscaras, validações, busca de CEP e opções de bairro existentes. Permitir a digitação manual onde o fluxo atual permite, inclusive quando o CEP não puder ser consultado.

## Impacto por área

### Frontend

- Extrair a apresentação dos campos da aba **Dados do tutor** para um bloco reutilizável. Separar apresentação, valores e validação das ações específicas de cada tela.
- Abrir **Meu perfil** como modal acessível, com foco inicial e retorno ao botão que o abriu. Usar o mesmo estilo de campos, agrupamento de seções e organização do Processo.
- Oferecer **Editar dados** e **Salvar alterações** no modal. Exibir carregamento, erro e confirmação. Atualizar o perfil e o nome exibido na sessão após sucesso.
- Colocar a confirmação nos campos de e-mail e telefone. Reaproveitar o desafio atual, incluindo senha atual, prazo, novo envio e confirmação por código. O contato registrado continua válido até a confirmação do novo.
- Embutir **Alterar senha** no modal de perfil com ação de salvar própria. Reaproveitar **Senha atual**, **Nova senha** e **Confirmar nova senha**, a renovação de sessão e as mensagens existentes. Cadastro, contato e senha têm ações independentes, evitando submeter dados de uma seção ao salvar outra.
- Usar o bloco compartilhado no Processo, na criação e na análise da troca, na solicitação e na confirmação de adoção. Na análise da troca, exibir os campos de endereço separadamente, incluindo CEP.
- Na página inicial, manter dois cartões centralizados e responsivos, **adotados** e **procedimentos**. Retirar o cartão **ONGs parceiras**. Retirar **Denunciar** da lista comum ao cabeçalho e ao menu do celular.

### Backend

- Ampliar a leitura de perfil autenticado para devolver os campos de endereço do perfil e a versão que já está disponível no banco.
- Adicionar salvamento do próprio perfil ao módulo `/auth/tutor/profile`. Aceitar somente os campos cadastrais editáveis de nome e endereço. Resolver usuário, papel e município pelo contexto autenticado.
- Reaproveitar normalização e validações do Processo. Atualizar nome e perfil com consistência, validar concorrência com a versão do perfil e registrar a alteração sem valores de credenciais.
- Mostrar o perfil atualizado nos processos vinculados e usar o cadastro nos novos pedidos. Preservar os dados registrados no aceite dos requerimentos e nos pedidos encerrados. Revisar os pontos que hoje carregam ou propagam snapshots do tutor.
- Manter o envio e a confirmação de códigos de contato e a troca de senha nas operações atuais. Para pedidos em andamento, aplicar o destino de aviso confirmado conforme a preferência já registrada.
- Manter o vínculo da transferência com o animal e o CPF do novo tutor sob as validações existentes. Os ajustes de campos da transferência usam os atributos que seu contrato já aceita.

### Banco de dados

Os campos previstos já existem no perfil, no vínculo de tutor e nas solicitações. **Endereço completo** usa a coluna de endereço. O plano usa o schema atual.

> **Migrations não devem ser executadas sem confirmação explícita — o ambiente pode estar apontando para produção.**

### Infraestrutura e publicação

O modal usa as rotas e os canais de autenticação existentes. A página inicial altera a navegação e a apresentação dos cartões.

## Arquivos provavelmente afetados

- `src/features/tutor-data/`, `src/features/tutor-access/` e `src/api.ts` para o formulário, o modal de perfil e a operação de salvar.
- `src/features/animal-services/animal-transfer-form.tsx`, `src/features/process-modal/special-request-sections.tsx` e `src/features/address/` para os campos de transferência e endereço.
- `src/features/tutor-access/tutor-step-fields.tsx` e os trechos de confirmação de adoção e serviços públicos em `src/App.tsx`.
- `src/features/public-home/public-metrics.tsx` e testes do menu público para os cartões e a navegação.
- `backend/src/routes/auth.js`, `backend/src/services/auth/profile-handlers.js`, `backend/src/services/auth/tutor-data-handlers.js`, `backend/src/repositories/tutor-profiles.js` e `docs/tutor-access.md`.

## O que será removido

- A aba, o botão de navegação e o estado da tela separada **Alterar senha** da área do tutor.
- O painel antigo de **Meu perfil**, com resumo e seletor genérico de contato, após mover a confirmação para os campos correspondentes.
- Os blocos repetidos de campos que forem substituídos pelo formulário compartilhado.
- O campo visual **Número** separado nos formulários de tutor abrangidos, depois de adaptar a leitura legada e o campo **Endereço completo**.
- O cartão **ONGs parceiras** e seu ícone quando ficar sem uso.
- A entrada **Denunciar** no cabeçalho público e no menu do celular, removida da lista compartilhada de serviços.

## Estratégia de implementação

1. Extrair os campos comuns e alinhar máscaras, rótulos e validações ao padrão do Processo.
2. Implementar a leitura completa e o salvamento do próprio perfil, com escopo autenticado e controle de concorrência.
3. Compor o modal com edição cadastral, confirmação de contatos e troca de senha. Retirar as telas substituídas.
4. Aplicar o formulário nas demais superfícies de tutor, respeitando a identificação de cada fluxo e a compatibilidade dos documentos.
5. Ajustar os cartões e a lista de serviços públicos. Atualizar documentação e validar telas e contratos.

## Regras multi-tenant e segurança

- Ler e salvar o perfil pelo usuário autenticado e pelo município da sessão. O endereço residencial não muda o município do acesso.
- Isolar a edição do próprio perfil da edição de atendimento, mantendo a autorização de cada rota.
- Proteger CPF, microchip, vínculo, papel e credenciais na operação de edição cadastral. Usar a confirmação de contato e a mudança de senha nos endpoints próprios.
- Usar os vínculos persistidos para mostrar dados atualizados em processos do tutor. Preservar requerimentos aceitos e dados de pedidos encerrados.
- Tratar alterações concorrentes entre perfil e atendimento sem sobrescrever silenciosamente dados desatualizados.

## Validações e testes

### Frontend

- Abrir o modal de perfil, conferir a ordem dos campos e o CPF somente para leitura, editar e voltar aos dados salvos.
- Confirmar e-mail ou telefone e trocar a senha dentro do mesmo modal. Exercitar sucesso, erro, expiração de código e recuperação de foco.
- Conferir o mesmo conjunto de campos no Processo, na troca, na análise, na solicitação e na adoção. Exercitar endereços novos e endereços que já têm número separado.
- Conferir os dois cartões, o rótulo **procedimentos** e a ausência de **ONGs parceiras** e **Denunciar** no cabeçalho e menu móvel.

### Backend

- Ler e salvar o próprio cadastro, recusar campos protegidos e impedir acesso por outra conta ou prefeitura.
- Conferir concorrência, auditoria, confirmação de contatos e renovação de sessão após troca de senha.
- Verificar o cadastro atualizado nos processos vinculados e novos pedidos. Confirmar a preservação dos dados de requerimentos aceitos e pedidos encerrados.
- Conferir payload e leitura da transferência e dos PDFs com endereço completo e com dados anteriores.

### Conferência manual

Verificar o modal de perfil no computador e no celular, o fluxo completo de confirmação de contato e troca de senha, os campos da troca e da adoção e os dois cartões e menus da página inicial.

## Comandos de validação da implementação

```bash
npm run typecheck
npm test
node --test backend/test/*.test.js
npm run build
```

## Riscos e pontos de atenção

- Endereços mais antigos podem guardar o número em campo próprio ou no texto de endereço. Garantir que a padronização mantenha o número e o complemento nos documentos, sem duplicar.
- A edição interna atualmente propaga dados para alguns pedidos em andamento. Distinguir a leitura do cadastro atualizado dos dados registrados no aceite ao compartilhar a lógica.
- Edição cadastral, confirmação de contato e alteração de senha podem ocorrer em sessões diferentes. Conferir conflitos e manter os mecanismos do sistema para invalidar desafios vencidos ou desatualizados.
- A lista de serviços atende às duas apresentações da página pública. Testar cabeçalho e menu do celular com a lista efetiva.

## Perguntas em aberto

A versão aprovada adota **Endereço completo**, preserva os requerimentos já aceitos e mantém os cartões como ajuste de apresentação.

## Critérios de aceite

- **Meu perfil** abre um único modal, permite editar os campos aprovados e trocar a senha. O CPF fica em leitura no próprio perfil.
- O formulário padrão é reutilizado nas telas previstas e o microchip só identifica o animal.
- A confirmação de contatos e a segurança da troca de senha continuam disponíveis no modal.
- A atualização cadastral fica disponível nos processos vinculados e em novos pedidos. Os documentos já registrados preservam os dados do aceite.
- A página inicial mostra **adotados** e **procedimentos**. **ONGs parceiras** sai dos cartões e **Denunciar** sai do cabeçalho e menu móvel.

## Observações para a skill `implementar`

Seguir `AGENT.md`, reaproveitar os componentes e serviços existentes e retirar as versões substituídas listadas no plano. Usar dados e transportes simulados para testar a alteração de contatos e de senha.

# Plano de implementação — Configuração de medicamentos

## Origem

- Especificação: texto anexado à conversa com o título **Implementação — Configuração de dosagem de medicamentos**.
- Escopo aprovado: primeira etapa, restrita a **Configurações → Medicamentos**, com o mesmo modal para criar e editar.
- Data do planejamento: 2026-12-04.
- Classificação: fullstack, com persistência na tabela de configurações existente.

## Resumo

Criar um catálogo municipal de medicamentos com regras de dosagem por espécie, raça e sexo. A equipe pode cadastrar e revisar parâmetros, e o veterinário autorizado pode aprovar as regras. A tela segue os padrões dos cadastros existentes.

## Escopo

### Dentro do escopo

- Entrada **Medicamentos** em Configurações, com lista municipal, ação **Novo** e ação **Editar**.
- Um modal para ambas as ações, com nome, concentração e limites opcionais e grade de regras disponível desde a criação.
- Seleção múltipla de espécies, raças e sexos, com filtragem das raças pelas espécies selecionadas.
- Validação, salvamento, aprovação e auditoria das regras.

### Fora do escopo

- Cálculo de sugestões, conversão de unidades e integração com Procedimentos.
- Alterações no prontuário, na receita ou em atendimentos existentes.
- Protocolos, agrupamentos de medicamentos, cadastros paralelos de animais ou preenchimento inicial de dosagens.

## Leitura de contexto

- `AGENT.md`
- Especificação anexada e refinamentos aprovados na conversa
- `src/App.tsx`, `src/features/breeds/breed-form-modal.tsx`, `src/components/multi-select-dropdown.tsx`
- `src/features/request-procedures/animal-fields.tsx`, `shared/breed-options-contract.js`, `shared/config-permission-contract.js`
- `backend/src/routes/config.js`, `backend/src/routes/attendance-settings.js`, `backend/src/services/config-permission.js`
- `backend/src/repositories/config-values.js`, `backend/src/services/registered-animals/animal-history-handlers.js`

## Impacto por área

### Frontend

Adicionar a entrada **Medicamentos** ao menu de Configurações e aos itens editáveis dos grupos de permissão. Usar o catálogo de Raças como referência para lista e modal. Reaproveitar o cabeçalho, os campos, botões e multisseletores do sistema. Em **Novo**, iniciar os campos vazios. Em **Editar**, carregar dados, regras e situação de aprovação. Mostrar estados de carregamento, lista vazia, erro de salvamento e conflito de edição.

### Backend

Adicionar uma rota autenticada de configurações de medicamentos, seguindo o padrão de Central de atendimento. Carregar o catálogo dentro do município selecionado. Salvar e aprovar por medicamento. Centralizar as validações e reaproveitar o repositório de configurações, incluindo a gravação auditada na mesma transação.

### Banco de dados

Persistir o catálogo como configuração municipal. Cada medicamento e regra têm identificador estável. Usar a gravação transacional existente e verificar a versão do medicamento dentro da transação antes de atualizar ou aprovar, de modo que uma edição concorrente da mesma ficha retorne conflito.

Não há migration prevista. Migrations não devem ser executadas sem confirmação explícita — o ambiente pode estar apontando para produção.

### Infra e deploy

Sem impacto esperado.

## Arquivos provavelmente afetados

- `src/App.tsx` na navegação, permissões e montagem da área.
- `src/api.ts` e novo módulo em `src/features/medications/`.
- `shared/config-permission-contract.js` e contrato da configuração de medicamentos.
- `backend/src/server.js`, `backend/src/routes/config.js` e nova rota em `backend/src/routes/`.
- Novo serviço de validação em `backend/src/services/`, usando `backend/src/repositories/config-values.js`.

## O que será removido

Nenhuma remoção prevista nesta implementação.

## Estratégia de implementação

1. Definir o contrato do catálogo municipal e o item de permissão de **Medicamentos**.
2. Implementar leitura, gravação e aprovação com escopo municipal, validação dos catálogos de origem, tratamento de concorrência e auditoria.
3. Montar a lista e o modal unificado com os componentes existentes. Exibir opções de espécies e raças do município selecionado e reutilizar os valores de sexo do formulário do animal.
4. Conectar os botões de adição e remoção de regras, o salvamento explícito e a aprovação de regras selecionadas. Exibir erros junto aos campos ou linhas correspondentes.
5. Verificar os critérios de aceite e rodar as validações do projeto.

## Regras de negócio identificadas

- O nome identifica o medicamento na lista. Concentração em mg/mL e limites de dosagem são opcionais. Os limites usam uma unidade explícita.
- Cada regra tem pelo menos uma espécie, uma quantidade de referência decimal, uma unidade de dose e um peso de referência em kg. As unidades iniciais são mg e mL.
- Raça e sexo sem seleção representam qualquer valor da característica dentro das espécies selecionadas. Se houver raças selecionadas, a regra cobre somente essas raças. Uma espécie que precise de cobertura geral fica em uma linha própria.
- Uma regra com restrição de raça e sexo é mais específica que uma regra com apenas uma dessas restrições. A regra geral de espécie tem a menor prioridade. Regras da mesma prioridade que podem corresponder ao mesmo animal geram erro nas linhas conflitantes.
- Regras começam como rascunho. A aprovação registra autor e data. Editar os parâmetros de uma regra aprovada devolve a regra para rascunho. Alterar concentração ou limites do medicamento devolve suas regras aprovadas para rascunho.

## Regras multi-tenant e segurança

- Resolver o município no servidor pelo mecanismo existente. A administração global seleciona o município conforme as permissões do sistema.
- Exigir autenticação interna e a permissão de **Medicamentos** na API e na navegação.
- Exigir também permissão de registro clínico no município e CRMV cadastrado para aprovar. Obter a autoria e o CRMV da sessão autenticada.
- Validar as referências de espécie e raça com os catálogos do município da operação. A API rejeita IDs externos mesmo quando enviados diretamente.
- Auditar salvamento e aprovação, incluindo município, autor e registro afetado.

## Validações necessárias

- Nome preenchido e unidade compatível com o conjunto de unidades de dose.
- Quantidade e peso de referência decimais positivos. Concentração positiva quando informada. Limites válidos na unidade indicada e mínimo menor ou igual ao máximo quando ambos estiverem preenchidos.
- Espécie obrigatória, raça vinculada à espécie selecionada e sexo pertencente aos valores do formulário do animal.
- Regras duplicadas ou sobrepostas com a mesma prioridade sinalizadas no salvamento e na aprovação.
- Revisão atual do medicamento no salvamento e na aprovação. Reter o formulário preenchido quando a API retornar erro.

## Testes necessários

### Frontend

- **Novo** e **Editar** apresentam o mesmo conjunto de campos, com valores iniciais coerentes.
- Selecionar outro conjunto de espécies filtra as raças e retira da seleção as raças incompatíveis.
- Uma resposta de erro do servidor preserva os valores digitados e indica as linhas que precisam de correção.

### Backend

- Isolamento entre municípios e permissão de leitura, edição e aprovação.
- Validação de vínculos dos catálogos, decimais, unidades e limites.
- Regra geral com regra mais específica aceita. Sobreposição de mesma prioridade recusada.
- Aprovação com autoria da sessão, retorno para rascunho após alteração e conflito de edição concorrente.

### Conferência manual

- Criar um medicamento com duas regras, salvar e reabrir para editar.
- Conferir o filtro de raças, os estados da aprovação e a mensagem em uma regra conflitante.

## Comandos de validação

```bash
npm run typecheck
npm test
node --test backend/test/*.test.js
npm run build
```

## Riscos e pontos de atenção

- A permissão da tela e a autorização da API precisam aplicar a mesma regra municipal.
- A interface deve deixar claro que uma linha com raças selecionadas cobre apenas aquelas raças.
- A alteração de concentração ou limites deve atualizar o cadastro e a situação das regras na mesma transação.

## Perguntas em aberto

O plano adota a aprovação por veterinários com acesso a **Medicamentos**, permissão de registro clínico no município e CRMV cadastrado. A designação de um responsável exclusivo por município depende de solicitação específica.

## Critérios de aceite

- A equipe autorizada abre **Configurações → Medicamentos** e gerencia o catálogo do município.
- **Novo** e **Editar** usam o mesmo modal e oferecem todos os campos de configuração da dosagem.
- A equipe adiciona e remove regras na grade, com raças filtradas e os seletores alimentados pelas fontes existentes.
- A API persiste o cadastro sem perder alterações concorrentes, impede conflitos entre regras e exige o acesso clínico previsto para aprovar.
- As regras aprovadas exibem a situação vigente e voltam para rascunho quando seus parâmetros de dosagem mudam.

## Observações para a implementação

- Seguir `AGENT.md` e reutilizar os componentes, permissões, transações e auditoria existentes.
- Entregar o catálogo e a aprovação das regras como uma etapa completa. A integração com Procedimentos será planejada separadamente.

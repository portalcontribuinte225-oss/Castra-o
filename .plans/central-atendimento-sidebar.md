# Plano de implementação — Central de Atendimento na sidebar

## Origem

- Proposta aprovada em conversa em 16/12/2026, com a captura das quatro abas horizontais em Configurações.
- Referências do projeto em [Organização de Configurações](organizacao-configuracoes.md) e [Horários, mensagens automáticas e inatividade](central-atendimento-horarios-mensagens-inatividade.md).
- Classificação `frontend-only`. A mudança afeta a navegação e o catálogo compartilhado de telas. A autorização, as APIs e as regras de atendimento permanecem iguais.

## Resumo

Transformar **Configurações → Central de Atendimento** em uma seção expansível da barra lateral, seguindo o padrão de **Integrações**. A tela selecionada na barra lateral determina qual formulário aparece na área de conteúdo. Os quatro formulários continuam disponíveis com a mesma permissão.

## Escopo

### Dentro do escopo

- Manter a Central de Atendimento na posição atual, logo após Integrações. Mostrar os submenus nesta ordem.
  1. Menu
  2. Horários
  3. Mensagens automáticas
  4. Inatividade
- Ao clicar no título da Central, expandir ou recolher os submenus sem trocar a tela ativa nem descartar edições. Reutilizar a seta, o recuo, o destaque verde e o comportamento de teclado de Integrações.
- Restaurar a última tela acessada e expandir a seção correspondente. Resolver o acesso direto antigo da Central para Menu quando autorizado.
- Preservar a navegação no celular, o atalho **Personalizar boas-vindas** e as proteções de edição e salvamento.

### Fora do escopo

- Paginação das grades, já tratada separadamente.
- Alterações na tela operacional de atendimento pelo WhatsApp, nos formulários de negócio, nas automações, nas mensagens enviadas ou nas integrações.
- Permissões separadas por submenu, mudanças em APIs, banco, infraestrutura ou publicação.

## Leitura de contexto

- `AGENT.md`, proposta aprovada e planos de referência.
- `shared/config-permission-contract.js` e `backend/src/routes/attendance-settings.js`.
- `src/App.tsx` e os módulos de navegação e configuração em `src/features/workspace/`.
- Componentes, controles de edição e testes em `src/features/attendance-settings/`.

## Impacto por área

### Frontend

Usar o catálogo de configurações e a navegação existente para selecionar as quatro telas. Manter uma única instância das configurações da Central por município durante a troca entre os submenus. Preservar os estados de carregamento, erro, nova tentativa, ausência de município, salvamento e confirmação. O destaque da sidebar deve acompanhar também a navegação iniciada pelo atalho de boas-vindas.

### Backend

Sem alteração prevista em rotas, serviços, repositórios, relatórios ou PDFs. Como o catálogo de navegação também alimenta a árvore de permissões, verificar que a Central continua representada por uma única permissão e que a API mantém a autorização existente.

### Banco de dados

Nenhuma mudança de esquema, dados ou migration necessária.

Migrations não devem ser executadas sem confirmação explícita — o ambiente pode estar apontando para produção.

### Infraestrutura e deploy

Sem alterações em variáveis de ambiente, Render, build, filas ou processamento periódico. Este plano não inclui publicação.

## Arquivos provavelmente afetados

- `shared/config-permission-contract.js` — identificadores das telas e seção expansível com permissão única.
- `src/App.tsx` — somente os trechos de seleção, navegação da sidebar e comunicação com a área de configurações.
- `src/features/workspace/workspace-navigation.ts` — restauração da localização atual e compatibilidade com acessos anteriores.
- `src/features/workspace/workspace-settings.tsx` — renderização da Central para os quatro destinos e integração com a navegação.
- `src/features/attendance-settings/attendance-settings-view.tsx` — seleção externa da tela, estados de edição e atalho de boas-vindas.
- `src/features/workspace/workspace-navigation.test.ts`, `src/features/attendance-settings/attendance-automation.test.tsx` e testes relacionados de permissões e formulários.

## O que será removido

- A declaração da Central como seção de acesso direto em `WORKSPACE_SETTINGS_SECTIONS`.
- O bloco de navegação horizontal e os quatro botões de seleção de tela em `AttendanceSettingsView`.
- A lista local de abas, o estado local de seleção e as chamadas de troca de aba substituídas pela navegação da sidebar.
- Os imports de ícones, tipos e estilos exclusivos da barra horizontal que ficarem sem uso.
- As expectativas de testes que exigem acesso direto ou a presença dos quatro botões horizontais, substituídas por verificações dos novos destinos.

Deletar os elementos substituídos. Não manter cópias ocultas, comentadas ou desativadas por flags. Preservar os formulários, o botão de nova tentativa e os demais controles funcionais.

## Estratégia de implementação

1. No catálogo compartilhado, seguir o padrão de seção expansível de Integrações e o de permissão comum de Classificação animal. Centralizar os identificadores dos quatro destinos. Associar a seção e cada tela à permissão existente `WorkspaceConfig.ATTENDANCE`.
2. Reutilizar a filtragem de telas autorizadas, a expansão, a seleção e a persistência da navegação de Configurações. Tratar localizações antigas da Central, inclusive `attendance_settings` e `attendance_menu`. Sem um destino válido, selecionar Menu se houver acesso ou seguir a regra geral de tela autorizada.
3. Passar a tela selecionada para a área da Central. Manter o carregamento e a edição associados ao município ativo. Remover a navegação horizontal e sua seleção local.
4. Fazer **Personalizar boas-vindas** navegar para **Mensagens automáticas**, abrir o editor de Boas-vindas e atualizar o destaque na sidebar na mesma ação.
5. Preservar os bloqueios de troca durante salvamentos e edição de itens do Menu ou de mensagens. Proteger alterações pendentes em Horários e Inatividade contra descarte silencioso. Recolher a seção não deve desmontar o formulário atual.
6. Atualizar testes de navegação, permissões e renderização. Executar as validações do projeto ao concluir a implementação.

## Regras de negócio identificadas

- O título da seção controla a expansão. Cada submenu seleciona uma tela.
- Uma única permissão de configuração libera as quatro telas. A permissão de atendimento operacional permanece independente.
- Os formulários continuam usando as regras, validações e operações de salvamento existentes. Preservar a sincronização dos avisos compartilhados entre Mensagens automáticas e Inatividade.

## Regras multi-tenant e segurança

- Usar o município selecionado pelo fluxo atual de Configurações e manter a identificação do componente por município.
- Ao trocar de município, evitar que dados, rascunhos ou respostas pendentes do anterior apareçam no novo contexto.
- Validar a localização restaurada contra as seções disponíveis para o usuário atual. A localização salva não concede acesso.
- Manter a autorização da API por `ATTENDANCE_SETTINGS_CONFIG_ITEM` e o isolamento por município. Nenhum impacto esperado em relatórios ou PDFs.

## Validações necessárias

- Verificar se o destino pertence à seção autorizada e se a restauração funciona com destino válido, ausente, antigo ou inválido.
- Manter os estados de erro e nova tentativa acessíveis. Não exibir confirmações de outra tela como resultado da tela atual.
- Preservar as validações dos quatro formulários e os formatos das requisições existentes.

## Testes necessários

### Frontend

- Verificar a ordem dos quatro destinos, o estado expansível da Central, a indicação de tela ativa e a ausência da barra horizontal.
- Cobrir usuários com e sem acesso, a permissão única no editor de grupos e a restauração da sessão atual e de sessões antigas.
- Exercitar a troca de submenu, o atalho de boas-vindas, as proteções de edição e salvamento, a troca de município e os estados de erro e carregamento.

### Backend

Executar a suíte existente, com atenção aos testes de autorização das configurações da Central e de isolamento municipal, pois o catálogo compartilhado alimenta a árvore de permissões.

### Conferência manual na tela

- Conferir no computador e no celular a seta de expansão, o recuo, o destaque verde, a leitura integral dos rótulos e a navegação por teclado. Conferir `aria-expanded`, `aria-current` e foco visível.
- Expandir e recolher a seção com um formulário aberto. Selecionar cada submenu e recarregar a página. No celular, verificar que selecionar uma tela fecha o menu lateral.
- Abrir Boas-vindas pelo Menu e conferir o editor e o submenu ativo. Verificar que uma troca de tela não descarta edições inadvertidamente.

## Comandos de validação sugeridos

Durante a implementação, executar uma vez ao final.

```bash
npm run typecheck
npm test
node --test backend/test/*.test.js
npm run build
```

## Riscos e pontos de atenção

- Criar permissões duplicadas ao transformar um acesso direto em várias telas.
- Perder a seleção em sessões anteriores ou manter o destaque em Menu após abrir Boas-vindas.
- Descartar rascunhos ao trocar de tela ou carregar dados de outro município.
- Deixar duas fontes de seleção divergentes entre a sidebar e o conteúdo.

## Perguntas em aberto

Nenhuma. A proposta aprovada mantém a permissão única e o padrão visual de Integrações.

## Critérios de aceite

- A Central expande e recolhe na sidebar, com os quatro submenus na ordem aprovada e sem a barra horizontal anterior.
- A tela ativa, o destaque, a navegação por teclado, o comportamento no celular e a restauração da sessão funcionam de forma consistente.
- O atalho de boas-vindas abre o editor correto. A navegação preserva a proteção das edições e dos salvamentos.
- As permissões e o isolamento por município permanecem válidos. As validações do projeto passam sem novas falhas.

## Observações para a skill implementar

Seguir `AGENT.md`, manter a alteração focada e excluir os elementos substituídos. Preservar as demais mudanças locais, incluindo a paginação. A aprovação deste plano autoriza apenas o salvamento do documento. A implementação depende de uma chamada separada a `/implementar`.

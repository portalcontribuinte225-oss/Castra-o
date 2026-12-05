# Organização de Configurações

## Origem

- Proposta aprovada na conversa sobre a ordem das telas e as permissões de Configurações.
- Data do planejamento: 2026-12-05.
- Classificação: fullstack. A navegação muda no frontend e a API passa a aplicar permissões por seção de configuração.

## Resumo

Distribuir as telas de Configurar Ambiente entre seções que acompanham a ordem de configuração do município. Usar na sidebar o mesmo destaque verde da navegação principal, em dimensões adequadas aos itens subordinados. Preservar os acessos dos grupos que já têm a permissão Ambiente.

## Escopo

Esta entrega abrange a sidebar de Configurações, o editor dos grupos e a autorização das operações de configuração correspondentes.

| Ordem | Seção | Telas |
| --- | --- | --- |
| 1 | Município | Dados gerais, Bairros |
| 2 | Equipe e acessos | Setores, Grupos de permissão, Usuários |
| 3 | Classificação animal | Espécies, Raças, Portes |
| 4 | Solicitações | Tipos de documentos, Tipos de solicitação |
| 5 | Regras de agenda | Acesso direto à configuração de horários, vagas, locais e recorrência |
| 6 | Medicamentos | Acesso direto ao catálogo, às regras de dosagem e aos vínculos com procedimentos |
| 7 | Integrações | WhatsApp, E-mail, SMS, IA para documentos |
| 8 | Menu da Central | Acesso direto às opções exibidas no WhatsApp e ao encaminhamento para setores |

## Leitura de contexto

- `AGENT.md` e a proposta aprovada na conversa.
- Catálogo de abas, seleção de Configurações, filtros e renderização das telas em `src/App.tsx`.
- Persistência da navegação em `src/features/workspace/workspace-navigation.ts`.
- Catálogo e regra compartilhada em `shared/config-permission-contract.js`.
- Configurações, agenda e autorização em `backend/src/routes/config.js`, `backend/src/routes/schedule.js` e `backend/src/services/config-permission.js`.

## Impacto por área

### Frontend

- Reorganizar o catálogo de navegação e reaproveitar os componentes, formulários e ações das telas existentes.
- Preservar a última tela visitada. Resolver as subabas salvas de Configurar Ambiente para seus novos destinos antes de verificar o acesso. Quando o destino estiver indisponível para o usuário, usar uma tela autorizada ou o estado vazio de Configurações.
- Exibir cada seção expansível quando houver pelo menos uma tela acessível nela. Usar os papéis e permissões de cada tela, inclusive quando uma seção reunir telas com regras diferentes.
- Aplicar verde suave, borda de 1 px e altura menor, na faixa de 34 px. Marcar a tela ativa, recuar as subabas e indicar a seção aberta com a seta e um tratamento visual discreto. Preservar o foco pelo teclado.
- Organizar a árvore de permissões conforme a navegação e usar os novos acessos ao abrir o editor de um grupo legado.

### Backend

- Dividir Ambiente em quatro permissões. **Bairros** controla a configuração de bairros. **Classificação animal** cobre espécies, raças e portes. **Configuração de solicitações** cobre os catálogos de documentos e tipos de solicitação. **Regras de agenda** cobre as regras de agendamento.
- Aplicar o vínculo entre tela e permissão usando o contrato compartilhado. Conferir os caminhos específicos de gravação e os caminhos genéricos para as mesmas configurações, incluindo a rota própria de regras de agenda. Preservar as restrições por papel, o escopo de município e as leituras compartilhadas usadas nos fluxos públicos e operacionais.
- Interpretar o acesso legado a Ambiente como os quatro acessos equivalentes para grupos já salvos. Aplicar essa interpretação tanto no editor quanto na autorização. Ao salvar um grupo, registrar as seleções novas e retirar o identificador legado daquele grupo para que um acesso desmarcado não volte por compatibilidade. Adotar os novos acessos nos grupos padrão de novos municípios.
- Manter Aprovar dosagens como ação em Medicamentos e aplicar as permissões existentes para Dados gerais, Equipe e acessos, Integrações e Menu da Central.

### Banco de dados e infraestrutura

A divisão usa os grupos já persistidos no formato atual. A compatibilidade é aplicada na leitura e a seleção passa ao novo formato quando o grupo for salvo. A proposta dispensa alteração de esquema e de infraestrutura.

Migrations não devem ser executadas sem confirmação explícita — o ambiente pode estar apontando para produção.

## Arquivos provavelmente afetados

- `src/App.tsx` e `src/styles.css`, nos trechos de navegação, seleção e renderização de Configurações.
- `src/features/workspace/workspace-navigation.ts` e os testes de navegação.
- `shared/config-permission-contract.js` e o editor em `src/features/permissions/`.
- `backend/src/routes/config.js`, `backend/src/routes/schedule.js`, `backend/src/services/config-permission.js`, `backend/src/municipalityDefaults.js` e os testes de autorização correspondentes.

## O que será removido

- O item genérico **Configurar Ambiente**, seu agrupamento de sete abas e as ramificações de renderização substituídas pelos novos destinos.
- A opção selecionável **Ambiente** na árvore de permissões. O identificador antigo fica restrito à leitura de grupos existentes e à adaptação de estado de navegação salvo.
- A regra de destaque com barra lateral de 3 px na sidebar de Configurações, substituída pelo estilo compacto da tela ativa.

## Estratégia de implementação

1. Definir os destinos e as permissões novas no contrato compartilhado, incluindo a leitura de grupos antigos e a gravação da seleção explícita.
2. Reorganizar a sidebar e a árvore de permissões. Adaptar a seleção da tela e a restauração de navegação, reutilizando os formulários existentes.
3. Aplicar os acessos novos nas gravações da API e nos grupos padrão. Conferir que os filtros e os formulários usam o município autorizado.
4. Validar a transição, a hierarquia visual e as permissões efetivas.

## Validações e critérios de aceite

- A sidebar segue a ordem aprovada. Regras de agenda, Medicamentos e Menu da Central abrem diretamente. A indicação de seleção acompanha a tela ativa e o foco pelo teclado é visível.
- Uma subaba salva no agrupamento antigo abre no destino novo quando autorizado. Seções aparecem apenas com telas acessíveis.
- Um grupo legado com Ambiente conserva os quatro acessos equivalentes. Um grupo com acesso parcial consegue gravar somente nas configurações autorizadas. Um acesso removido permanece desmarcado depois de salvar e reabrir o editor.
- Os testes de API cobrem gravações diretas, a hierarquia de Configurações, as restrições por papel e chamadas com município diferente do autorizado.
- Executar `npm run typecheck`, `npm test`, `node --test backend/test/*.test.js` e `npm run build` na implementação.

## Riscos e pontos de atenção

- Uma seção visual pode reunir permissões de origens diferentes. A regra deve valer por tela, tanto na navegação quanto na API.
- A compatibilidade de grupos antigos deve preservar os acessos atuais. Ao editar um grupo, a seleção explícita passa a prevalecer para evitar concessões involuntárias.
- A configuração de agenda e a agenda operacional têm entradas próprias. A autorização para gravar regras deve ser verificada em cada rota capaz de alterá-las.

## Perguntas em aberto

Nenhuma.

# Plano de implementação da hierarquia de permissões

## Origem

- Especificação aprovada na conversa sobre simplificação dos grupos de acesso e das permissões por módulo.
- Data do planejamento: 2026-12-05.
- Classificação: fullstack. O modal passa a organizar as permissões em uma hierarquia e a API aplica as mesmas regras aos acessos diretos.

## Resumo

Organizar as permissões do menu às telas e às ações. Adotar uma lista neutra e expansível no modal. Usar Administração municipal e Operação como grupos padrão. Transformar Prontuário em Registro de animais para consulta, com o histórico alimentado pelos registros do processo.

## Escopo

### Hierarquia do modal

| Geral, telas do menu | Telas ou ações subordinadas |
| --- | --- |
| Dashboard | Acesso à tela |
| Solicitações | Gerenciar solicitações, registrar procedimentos e emitir receitas |
| Agenda | Acesso à tela |
| Credenciamentos | Acesso à tela |
| Adoção | Acesso à tela |
| Registro de animais | Consulta ao cadastro e ao histórico |
| Relatórios | Acesso à tela |
| Central de Atendimento | Atender e supervisionar |
| Configurações | Ambiente, Usuários e setores, Permissões, Medicamentos, Integrações e Menu da Central. Aprovar dosagens fica em Medicamentos. |

- Exibir em **Geral** as telas que podem aparecer no menu. Mostrar ações apenas quando houver necessidade de delegação. **Configurações** governa as suas telas e cada tela governa suas ações.
- Uma tela sem acesso bloqueia suas ações, inclusive por URL ou requisição direta. Usar as permissões já existentes onde representarem a mesma capacidade. Centralizar o catálogo e as dependências em um contrato compartilhado pelas verificações de interface e servidor.
- Usar uma lista expansível com superfície neutra, bordas discretas e o verde padrão para seleção e foco. Reaproveitar os controles e a navegação por teclado do sistema.

### Grupos e compatibilidade

- Usar **Administração municipal** e **Operação** como grupos padrão. Preservar os identificadores, os vínculos de usuários e os grupos já cadastrados, inclusive grupos personalizados.
- Mapear os grupos existentes pelo acesso efetivo anterior. Não converter uma permissão antiga em um conjunto mais amplo de ações. Tratar em particular combinações parciais na Central de Atendimento, sem outorgar supervisão por mera permissão de operação.
- Manter a autorização por papel e os limites de município já aplicados pelo servidor, inclusive as operações reservadas à administração global. O catálogo deve refletir essas restrições. Não alterar o fluxo público e de tutores.

### Registro de animais e processos

- Renomear **Prontuário** para **Registro de animais** na navegação relevante, preservando a resolução de links existentes. Exibir cadastro, histórico e documentos permitidos para leitura.
- Retirar o formulário e o endpoint de registro clínico direto do Registro de animais. Manter o repositório e os dados clínicos usados pelos registros feitos em **Solicitações** e pelo atendimento rápido. Preservar os atendimentos, receitas, documentos e autorias já gravados.
- Colocar as ações **Registrar procedimentos** e **Emitir receitas** sob **Solicitações**. Aplicar as verificações nas operações correspondentes do processo e na abertura e gravação do atendimento rápido. O acesso de consulta ao Registro de animais deixa de ser o pré-requisito técnico dessas ações.
- Colocar **Aprovar dosagens** sob **Configurações → Medicamentos**. Aplicar essa regra tanto ao estado do botão de aprovação quanto à gravação na API. Preservar o autor e o histórico de aprovações.

## Leitura de contexto

- `AGENT.md`
- `src/App.tsx`, `src/styles.css` e os componentes de Configurações
- `shared/config-permission-contract.js`, `shared/animal-history-contract.js` e `shared/whatsapp-attendance-contract.js`
- `backend/src/services/config-permission.js`, `backend/src/routes/config.js` e `backend/src/municipalityDefaults.js`
- Rotas e serviços de animais, procedimentos, atendimento rápido e medicamentos

## Impacto por área

### Frontend

- Substituir o catálogo visual fragmentado por categorias subordinadas ao menu. Reusar os componentes existentes de Configurações e a convenção de foco e seleção.
- Ajustar a exibição de telas e ações conforme as permissões efetivas. Remover os controles de gravação direta do Registro de animais.

### Backend

- Centralizar as dependências de acesso e aplicar as verificações aos pontos de entrada afetados, com o município resolvido no servidor.
- Preservar os contratos de leitura e o armazenamento dos grupos. Mapear permissões antigas apenas quando equivalerem ao acesso existente. Revisar a construção dos grupos padrão sem reatribuir usuários existentes indiscriminadamente.

### Banco de dados e infraestrutura

- Reusar as configurações de grupos já persistidas e os registros de histórico. O plano não exige mudança de esquema.
- Migrations não devem ser executadas sem confirmação explícita — o ambiente pode estar apontando para produção.

## Arquivos provavelmente afetados

- `src/App.tsx`, `src/styles.css` e os componentes de permissões e processo afetados.
- `src/api.ts` e `src/features/clinical-records/`, nos trechos ligados à gravação direta e à consulta do histórico.
- `shared/config-permission-contract.js`, `shared/animal-history-contract.js` e pontos de integração com as permissões da Central.
- `backend/src/services/config-permission.js`, `backend/src/routes/config.js`, `backend/src/municipalityDefaults.js` e os serviços e rotas de animais, procedimentos e medicamentos envolvidos.
- Testes de permissões, isolamento por município, registro de animais, procedimentos, Central e aprovação de dosagens.

## O que será removido

- Cards coloridos por categoria e os estilos exclusivos dessa apresentação, substituídos pela lista hierárquica.
- Botão, formulário, chamada da API e rota de gravação direta de atendimento via Registro de animais. Remover validações, imports e testes exclusivos da rota se ficarem sem uso.
- Regras que usam a edição do Prontuário como pré-requisito para registrar procedimentos, operar o atendimento rápido ou aprovar dosagens. A leitura das permissões historicamente salvas segue a regra de compatibilidade aprovada.

## Estratégia de implementação

1. Definir o catálogo e a regra de permissão efetiva para menu, tela e ação. Mapear os casos legados sem ampliar o acesso e manter o escopo do município.
2. Atualizar o modal e a navegação para refletir a hierarquia. Definir os grupos padrão e preservar os vínculos dos existentes.
3. Tornar Registro de animais somente leitura. Aplicar a autorização das ações de Solicitações, Central e Medicamentos em seus pontos de entrada normais.
4. Testar permissões efetivas, ações bloqueadas pela tela pai, alterações de grupos, chamadas diretas e compatibilidade dos fluxos históricos.

## Validações e critérios de aceite

- Geral controla as entradas do menu, Configurações controla suas telas e as telas controlam as ações expostas. A hierarquia é aplicada na interface e na API.
- Registro de animais exibe o histórico sem oferecer gravação direta. Registros criados em Solicitações continuam aparecendo no histórico.
- Procedimentos, atendimento rápido, receitas e aprovação de dosagens têm as permissões aplicadas dentro de seus módulos. A aprovação pode ser delegada em Medicamentos sem conceder acesso ao Registro de animais.
- Um usuário sem a permissão efetiva ou de outro município não consegue executar a ação protegida pela API. Grupos existentes e seus vínculos permanecem válidos.
- Executar `npm run typecheck`, `npm test`, `node --test backend/test/*.test.js` e `npm run build`.

## Riscos e pontos de atenção

- A atualização de permissões antigas precisa preservar combinações finas. Um novo agrupamento visual não deve promover automaticamente operadores à supervisão ou unir, como concessão única, ações que antes tinham acessos diferentes.
- Algumas permissões de configuração convivem com restrições por papel. O modal e a API precisam continuar concordando sobre o acesso efetivo.
- O Registro de animais continua dependendo dos registros clínicos e dos documentos emitidos em processos. A remoção da gravação direta não deve eliminar os caminhos compartilhados de persistência e leitura.

## Perguntas em aberto

Nenhuma pergunta em aberto.

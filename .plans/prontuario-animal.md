# Plano de implementação do Prontuário animal

## Origem

- Especificação consolidada na conversa sobre a tela Prontuário, na revisão do histórico do Claude e na auditoria dos fluxos de animais, adoção, busca, histórico, relatórios e receitas.
- Proposta aprovada em 3 de dezembro de 2026.
- Classificação `frontend + backend + database`.
- Referência da auditoria no código `899655e`. Relocalizar os símbolos e conferir os consumidores ao implementar.

## Resumo

Criar uma tela clínica para a equipe municipal e consolidar os caminhos que identificam um animal e exibem seu histórico. O ID de `animals` identifica o animal nos vínculos, nas consultas, nos eventos e nos documentos. A grade usa a busca do topo e lista os animais do município, incluindo fichas de adoção sem tutor ou microchip. A ficha reúne o histórico e o atendimento clínico. O CRMV cadastrado no usuário fornece o registro profissional usado nas novas emissões.

## Escopo

### Dentro do escopo

- Vínculo canônico das adoções e solicitações ao animal, correção do escopo municipal na confirmação de adoção e reconciliação dos vínculos antigos comprovados.
- Busca paginada de animais no servidor, integrada à lupa do topo, com nome do animal, nome e CPF do tutor atual e microchip.
- Histórico único por animal, com eventos identificáveis, vínculo com a origem, resumo compartilhado pela tela e pelo PDF e acesso aos eventos além da primeira página.
- Histórico do animal em Meus animais, Detalhes da solicitação em Minhas solicitações e relatório operacional em Relatórios.
- Menu Prontuário, grade, ficha, PDF clínico, registro de atendimento, permissões de consulta e escrita e CRMV no cadastro de usuários.
- Remoção dos caminhos e estilos substituídos depois da migração de seus consumidores.

### Fora do escopo

- Mudanças na busca das outras telas, no relatório operacional, na aba Histórico do processo e na emissão dos documentos próprios da solicitação.
- Renomeação ou exclusão de tabelas existentes, descarte de registros históricos e fusão automática de vínculos ambíguos.
- Mudanças em ambiente, configuração de deploy e dependências.

## Leitura de contexto

- `AGENT.md` e `.claude/skills/planejar/TEMPLATE_planejar.md`.
- `backend/src/routes/animals.js`, `backend/src/routes/adoptions.js`, `backend/src/repositories/registered-animals.js` e `backend/src/services/registered-animals/`.
- `backend/src/services/config-permission.js`, `backend/src/middleware/auth.js` e `backend/src/tenant.js`.
- `backend/src/db/migrations.js`, `backend/src/services/auth/internal-user-handlers.js` e os serviços de ações de procedimento.
- `src/App.tsx`, `src/api.ts`, telas de animais registrados, histórico do animal, Relatórios e geradores de PDFs municipais.
- `shared/animal-contract.js`, `shared/request-procedure-contract.js` e o contrato de permissões.

## Impacto por área

### Frontend

- Adicionar Prontuário ao menu da equipe e ao catálogo de permissões de grupo. Usar a busca do topo na grade dessa tela. Mostrar carregamento, lista vazia, erro e paginação. Reiniciar a página ou o cursor ao mudar município, busca ou filtros, e descartar respostas de consultas anteriores.
- A grade identifica o animal e mostra microchip e sua situação, tutor atual e CPF quando autorizado. Abrir a ficha pelo ID. Incluir animais de adoção sem tutor e aceitar animais sem microchip. O filtro com microchip usa o estado confirmado. O chip declarado aparece identificado como tal.
- Na ficha, exibir os dados do animal, tutores, procedimentos, receitas, documentos autorizados, linha do tempo e atendimentos clínicos. O registro inclui peso medido, anamnese, exame, anestesia, medicamentos com dose, via, intervalo e duração, e vacinas.
- Reutilizar os componentes de tela, botão, formulário e PDF municipal. O Prontuário tem seu PDF clínico. Meus animais tem o Histórico do animal e seu PDF com a projeção do tutor. Minhas solicitações conserva os Detalhes da solicitação, o requerimento e os demais documentos próprios do pedido.
- Adicionar CRMV ao cadastro do usuário e preencher a identificação profissional nas novas emissões pelo cadastro autorizado. Tratar a falta do CRMV no fluxo que exige o registro.

### Backend

- Reutilizar o resolvedor de município e os serviços de animais registrados. Dar à adoção um vínculo explícito com `animals.id` desde a criação da ficha, inclusive sem tutor e sem chip. Criar ou ligar o cadastro e a ficha na mesma transação. Uma confirmação atualiza o vínculo de tutor do município da operação e mantém os vínculos de outros municípios.
- Oferecer uma consulta de equipe paginada e uma leitura por ID. Usar os mesmos critérios de escopo municipal em lista, detalhes, histórico, documentos e escrita clínica. A busca combina os campos da grade sem usar semelhança de nome, CPF ou chip como autorização.
- Formar uma leitura normalizada do histórico com ID de evento, animal, data, tipo e referência estável à origem. Unir os fatos pelo vínculo real entre animal e solicitação, inclusive para o animal secundário sem chip. Consolidar duas projeções do mesmo fato sem apagar eventos distintos do mesmo pedido. Calcular próxima agenda futura e último procedimento concluído a partir dos estados e datas reais.
- Entregar projeções próprias para equipe e tutor a partir das mesmas fontes, com os campos necessários para cada público. Buscar documentos por referências autorizadas, sem duplicar o conteúdo dos anexos e o payload integral do pedido em cada evento.
- Registrar o atendimento clínico e a autoria no servidor. Usar o usuário autenticado e o CRMV autorizado para a identificação profissional. Reutilizar a numeração e o versionamento das receitas existentes. Preservar o nome e o CRMV gravados em cada emissão anterior. O histórico referencia os registros clínicos e as receitas sem copiar seus dados como segunda fonte.

### Banco de dados

- Preparar mudanças incrementais para o CRMV no cadastro do usuário, o registro dos atendimentos clínicos e o preenchimento dos vínculos explícitos de animais quando necessário. Aproveitar `animals`, `adoptions.animal_id`, `animal_tutors` e `animal_records`. Usar os vínculos comprovados de cada animal em `requests.animals[]` e as referências existentes no histórico.
- Inventariar vínculos, confrontar contagens antes e depois e produzir uma relação de casos ambíguos para conferência. A reconciliação deve poder ser repetida sem duplicar animais, tutores ou eventos. Não usar microchip declarado, CPF ou nome isolado como prova de identidade. Não descartar históricos, acervos de receitas ou fichas sem correspondência.
- Usar SQL incremental novo conforme o padrão atual do projeto. Validar em banco de teste novo e em base representativa já populada. Coordenar a mudança de leitores e escritores com a aplicação autorizada da migração.

**Migrations não devem ser executadas sem confirmação explícita — o ambiente pode estar apontando para produção.**

### Infra e deploy

Usar a infraestrutura atual. Paginador no servidor para a grade e o histórico. Manter a geração de PDFs no fluxo municipal existente, sem carregar anexos integrais na grade. A execução de migrações segue o fluxo de autorização do projeto.

## Arquivos provavelmente afetados

- `backend/src/routes/animals.js`, `backend/src/routes/adoptions.js` e `backend/src/repositories/registered-animals.js`.
- `backend/src/services/registered-animals/`, incluindo o vínculo de solicitações e as transições de tutor e microchip.
- `backend/src/services/config-permission.js`, `backend/src/middleware/auth.js`, `backend/src/municipalityDefaults.js` e `shared/config-permission-contract.js`.
- `backend/src/services/auth/internal-user-handlers.js`, leitura da sessão e serviços de ações de procedimentos.
- `backend/src/db/sql/` para as migrações novas e os pontos de registro previstos no fluxo de schema do projeto.
- `src/App.tsx`, `src/api.ts`, novo módulo da tela clínica, `src/features/registered-animals/`, `src/features/animal-services/`, `src/features/tutor-access/` e `src/features/reports/`.
- `src/features/municipal-documents/animal-record-pdf.ts`, a área de receitas e os testes dos PDFs. Renomear o gerador atual para refletir o Histórico do animal.
- `src/styles.css`, no seletor de detalhes do tutor e nas regras do histórico. Testes das rotas, dos contratos, das telas e dos PDFs.

## O que será removido

- O botão antigo Prontuário de Relatórios, a detecção CPF ou microchip exclusiva do botão, seus estados de geração e erro e os callbacks exclusivos no módulo e em `src/App.tsx`.
- O botão de baixar o histórico no modal Minhas solicitações e o caminho do gerador que monta um PDF de animal a partir dos dados ou eventos de um pedido. Preservar os geradores e botões do requerimento e dos outros documentos próprios da solicitação.
- O título e os nomes `prontuario-*` usados nos detalhes do tutor. Substituir as classes nos consumidores atuais, inclusive a seção de documentos, e deletar os seletores antigos. Consolidar as regras sobrepostas do histórico e remover comentários sobre classes já retiradas.
- Os cálculos locais duplicados de resumo, os campos redundantes do payload de consulta e a montagem antiga de eventos, depois que tela e PDF usarem a mesma leitura.
- O cliente de consulta individual por microchip quando os chamadores tiverem migrado para leitura por ID. Retirar `POST /animals/lookup` e o caminho legado de `POST /animals/consult` que se tornar redundante após confirmar os consumidores externos e concluir o corte para as rotas definitivas.
- Leitores de receitas e vínculos antigos quando o inventário e a conversão comprovarem que os dados correspondentes continuam legíveis pelo contrato único. A retirada dos adaptadores depende da preservação desse acervo.

## Estratégia de implementação

1. Mapear consumidores de consulta, documentos e receitas. Inventariar adoções sem vínculo, solicitações de vários animais e os formatos históricos. Confirmar o critério de vínculo municipal e reservar revisão manual para casos ambíguos.
2. Preparar a estrutura incremental e implementar as escritas canônicas de adoção e vínculo. Corrigir o encerramento de vínculos de tutor para respeitar o município. Conferir a reconciliação em base de teste e provar que ela é idempotente.
3. Implementar as permissões, a busca paginada de equipe e a leitura por ID. Implementar a linha do tempo única, suas projeções e os resumos compartilhados.
4. Migrar o Histórico de Meus animais e seu PDF para a leitura definitiva. Renomear os detalhes da solicitação e remover os atalhos de Relatórios e do modal do tutor. Remover lógica, estados e CSS que ficarem sem consumidores.
5. Implementar o CRMV no cadastro, os atendimentos clínicos e a ficha de Prontuário. Conectar o menu e a lupa aos novos endpoints e reutilizar a emissão municipal de documentos.
6. Validar os leitores antigos antes da sua retirada, revisar a contagem dos registros e repetir os testes de isolamento e de autorização. Aplicar a retirada dos caminhos antigos após o corte validado, sem manter caminhos funcionais paralelos.

## Regras de negócio identificadas

- O ID identifica um animal. Microchip e CPF são identificadores de busca. O CPF buscável é o do tutor atual.
- A grade inclui animais vinculados ao município, inclusive os de adoção sem tutor. O filtro com microchip considera o chip confirmado. Chip declarado e chip ausente são apresentados de forma distinta.
- Os eventos mantêm sua origem, data e autoria. A próxima agenda seleciona um agendamento futuro. O último procedimento considera apenas realizações.
- O prontuário clínico pertence à equipe autorizada. O tutor vê o Histórico dos seus animais conforme as regras de titularidade e acesso a documentos.
- O CRMV identifica o profissional nas escritas clínicas que o exigem. Uma alteração no cadastro profissional produz efeitos nas novas emissões. As versões anteriores conservam sua identificação de emissão.

## Regras multi-tenant e segurança

- Resolver o município pelo contexto autenticado no servidor, com seleção explícita nos fluxos que já admitem seleção de município. Aplicar o escopo em todas as leituras, escritas, vínculos, exportações e consultas de anexos.
- Validar permissões de consulta e escrita no servidor. Exibir CPF completo somente na grade de equipe autorizada. Aplicar as mesmas verificações ao abrir diretamente a ficha, baixar o PDF ou carregar um documento.
- Verificar titularidade no Histórico do tutor. Preservar as regras existentes de acesso a anexos. Usar respostas com campos explícitos e mensagens genéricas para falhas inesperadas.
- Ao confirmar adoção ou trocar tutor, preservar os vínculos ativos de outros municípios. Conferir identidade e escopo antes de qualquer reutilização de um animal pelo microchip.

## Validações necessárias

- Validar ID, município resolvido, permissão, campos da busca, filtros e paginação no servidor. Normalizar CPF e microchip preservando os estados de declaração e confirmação.
- Validar a consistência de chaves entre animal, solicitação, adoção e evento. Para cada evento, confirmar ID estável, data, origem e aplicação da regra de desduplicação.
- Validar autoria, CRMV e conteúdo do registro clínico. Validar que alterações no perfil profissional preservam a versão das emissões anteriores.
- Comparar a aparência e a origem dos dados dos PDFs municipais e o comportamento de carregamento, erro, vazio e paginação da grade e do Histórico.

## Testes necessários

### Frontend

- Cobrir lupa do topo, mudanças de município e filtros, busca por CPF e microchip, paginação, animal adotável sem tutor, animal sem chip e estados de erro e vazio.
- Cobrir nomes e navegação das quatro áreas, documentos próprios da solicitação, remoção dos atalhos e permissão de edição na ficha.
- Conferir conteúdo e rótulos dos PDFs, inclusão de tutores e eventos conforme a projeção e persistência da autoria das receitas.

### Backend

- Testar isolamento entre municípios na busca, na abertura direta, no histórico, nos documentos e nas escritas. Cobrir equipe com consulta, equipe sem consulta, escrita clínica e tutor atual ou anterior.
- Testar adoção sem chip, confirmação de adoção sem alterar vínculo de outro município, solicitações com dois animais, animal secundário sem chip, duplicidade de abertura e eventos distintos ligados ao mesmo pedido.
- Testar agenda futura, último procedimento realizado, CRMV cadastrado e emissões antigas. Validar a migração em banco novo e base populada, incluindo repetição, contagens e saída de vínculos ambíguos.

### Conferência manual

- Conferir desktop e celular com perfil autorizado e com perfil de tutor. Buscar por nome, CPF e chip, abrir um animal sem chip e conferir a continuidade da linha do tempo.
- Comparar Relatórios, Detalhes da solicitação e Histórico do animal com seus documentos. Conferir o Prontuário clínico e o PDF da equipe após um atendimento em ambiente de teste.

## Comandos de validação sugeridos

~~~bash
npm run typecheck
npm test
node --test backend/test/*.test.js
npm run build
~~~

Executar a validação de banco em ambiente de teste apropriado conforme a autorização do projeto.

## Riscos e pontos de atenção

- Um vínculo ambíguo pode juntar animais diferentes ou misturar dados de municípios. Preservar o dado e encaminhar o vínculo para revisão.
- A retirada de uma rota com cliente externo ou de um leitor histórico sem conversão pode ocultar registros. Confirmar consumo e integridade antes do corte.
- O caminho de consultas pode devolver contatos e documentos além do necessário ou pesar demais em históricos grandes. Usar paginação, projeções autorizadas e referências aos anexos.
- Misturar data do atendimento com data da solicitação, ou o CRMV atual com o da emissão, altera a leitura de fatos passados. Preservar cada data e a identificação da emissão.

## Perguntas em aberto

O escopo e os critérios de busca, filtro e permissão foram aprovados. A execução depende de verificar consumidores externos das rotas antigas e inventariar os registros em formatos anteriores. Os casos ambíguos levantados no inventário precisam de decisão individual antes de vinculação.

## Critérios de aceite

- A busca do Prontuário usa a lupa do topo, pagina animais do município e abre a ficha pelo ID. A grade inclui adoções sem tutor, aplica os filtros de chip e mostra CPF completo somente a quem pode consultar.
- Animais de uma mesma solicitação aparecem pelos seus vínculos próprios. A linha do tempo apresenta cada fato uma vez, com data, autoria e origem, e carrega os eventos das páginas seguintes.
- O isolamento municipal vale da busca à escrita e aos documentos. Uma adoção não encerra vínculo de outro município. Tutor e equipe recebem as projeções autorizadas.
- O prontuário registra o atendimento clínico, lê o CRMV do cadastro autorizado e conserva a identidade já registrada nas receitas emitidas.
- Meus animais apresenta Histórico e seu PDF. Minhas solicitações apresenta Detalhes da solicitação e seus próprios documentos. Relatórios mantém o fluxo operacional.
- Os antigos caminhos de interface e estilos foram removidos. A retirada de rotas e leitores antigos respeita a conferência dos consumidores e a preservação do acervo.
- Typecheck, suítes de testes e build passam. A integridade dos vínculos e a ausência de duplicação após a execução repetida da reconciliação foram verificadas em banco de teste.

## Observações para a skill implementar

Usar este plano como fonte principal junto a `AGENT.md`. Dividir a implementação conforme a ordem indicada, com validação explícita da transição entre vínculos, leitura, telas e retirada de caminhos antigos. Deletar os trechos substituídos no corte. Manter migrações aplicadas e dados históricos intactos e executar migrações novas apenas com confirmação explícita.

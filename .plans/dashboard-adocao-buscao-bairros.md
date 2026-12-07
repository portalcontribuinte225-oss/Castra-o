# Plano de implementação do Dashboard de Adoção, BusCão e Bairros

## Origem

- Especificação aprovada na conversa sobre as abas do Dashboard e o gráfico de procedimentos realizados por bairro.
- Data do planejamento — 07/12/2026.
- Classificação — fullstack.

## Resumo

Dar visibilidade à adoção e ao BusCão na Visão geral. Criar uma aba de Adoção com dados reais do município, identificar as vagas da Agenda Normal e do BusCão no mesmo gráfico e mostrar o ranking de procedimentos realizados na aba Bairros.

## Escopo

- O Dashboard apresenta sete abas na ordem atual, com Adoção adicionada após Animais. A lista fica **Visão geral, Fila, Agenda e horários, Bairros, Equipe, Animais e Adoção**.
- Os cards de **Adoção** e **BusCão** aparecem juntos na Visão geral, com o mesmo padrão visual. O card de BusCão usa laranja e o nome da campanha.
- A aba **Adoção** expõe indicadores do programa, a série de adoções concluídas e a distribuição das visitas por situação. A aba **Animais** apresenta perfil, atendimentos, peso, microchip e origem das solicitações.
- A comparação de vagas mostra **Agenda Normal** e **BusCão** lado a lado. Os dois tipos aparecem juntos com o período já selecionado no Dashboard.
- O gráfico **Procedimentos realizados por bairro** aparece acima da tabela detalhada em Bairros. As colunas são verticais e ordenadas pela quantidade de procedimentos realizados.

### Limites

O trabalho cobre a leitura e a apresentação de métricas. Fluxos de adoção, agendamento, atendimento, notificações, exportação e permissões operacionais seguem seus contratos atuais.

## Leitura de contexto

- `AGENT.md` e `.claude/skills/planejar/TEMPLATE_planejar.md`.
- `src/App.tsx`, `src/api.ts`, `src/features/dashboard/` e `src/features/agenda/agenda-data.ts`.
- `shared/adoption-contract.js`, `shared/schedule-contract.js` e `shared/request-procedure-contract.js`.
- `backend/src/tenant.js`, `backend/src/routes/adoption-visits.js`, `backend/src/routes/requests.js`, `backend/src/repositories/adoption-visits.js`, `backend/src/repositories/request-list.js` e `backend/src/repositories/municipality-public-metrics.js`.
- `backend/src/services/procedure-actions/procedure-action-apply.js`, `backend/src/services/schedule/schedule-booking.js` e a definição das tabelas em `backend/src/db/migrations.js`.

## Impacto por área

### Frontend

- Adicionar a aba ao enum e à navegação existentes. Usar a seleção de município que o aplicativo já passa ao Dashboard e o controle global de período.
- Carregar os dados municipais de adoção e de reservas dentro do Dashboard. Reutilizar o padrão de requisições canceláveis do projeto. Durante a carga ou em caso de falha, mostrar o estado correspondente nos indicadores afetados. Exibir zero quando a consulta concluída retornar zero.
- Reutilizar o padrão de cards e os componentes `ChartPanel`, `TimeLineChart` e `CategoryBarChart`. A comparação de agenda usa rótulos textuais e laranja no BusCão. O gráfico de bairros usa colunas verticais, valor no topo e leitura dos dados por meio do padrão acessível de tabela dos gráficos.
- Alimentar os gráficos e cards relacionados a vagas com a mesma alocação por ocorrência e município. Manter disponíveis os indicadores atuais de ocupação e próximas vagas com as reservas de visita incorporadas.

### Backend

- Expor uma leitura dedicada ao Dashboard, seguindo as camadas rota, serviço e repositório. Proteger com autenticação e `WorkspaceMenu.DASHBOARD`. A autorização operacional da Agenda e do módulo Adoção segue independente.
- Consultar `adoptions` para indicadores atuais e contagens por data efetiva de adoção. Consultar `adoption_visits` para contagens por situação e data da visita, próximas visitas marcadas e quantidade de reservas por município, ocorrência, data e horário.
- Aproveitar as solicitações resumidas que o Dashboard já recebe para o gráfico de bairros. A projeção atual inclui os animais, procedimentos, município e dados de bairro necessários.
- Retornar contagens agrupadas e apenas os campos necessários de reserva. Aplicar os limites de datas derivados do período visível, da comparação com o período anterior quando usada e das ocorrências futuras que alimentam as vagas livres. Manter as consultas parametrizadas e aproveitar os índices existentes.

`GET /api/dashboard/adoption` recebe `from` e `to` inclusivos, `reservationsThrough` para o horizonte das próximas vagas e `municipalityId` conforme o escopo da sessão. A resposta agrupa adoções por dia efetivo, visitas por situação no período e reservas por município, ocorrência, data e horário. Os totais atuais de animais disponíveis, em adoção, interesses e próximas visitas acompanham a resposta.

### Banco de dados

As tabelas `adoptions`, `adoption_visits` e `requests` já fornecem os campos necessários. A entrega usa consultas sobre o esquema existente.

> Migrations não devem ser executadas sem confirmação explícita — o ambiente pode estar apontando para produção.

### Infraestrutura e deploy

Sem impacto esperado em dependências, variáveis de ambiente, configuração de deploy ou serviços externos.

## Arquivos provavelmente afetados

- `src/features/dashboard/dashboard-view.tsx`, `dashboard-period.ts` e `dashboard-data.ts`.
- `src/features/dashboard/tabs/overview-tab.tsx`, `animals-tab.tsx`, a nova `adoption-tab.tsx`, `schedule-tab.tsx` e `neighborhoods-tab.tsx`.
- `src/features/dashboard/animal-metrics.ts`, `schedule-metrics.ts`, `neighborhood-metrics.ts` e `request-outcome.ts`, mais os testes correspondentes. Criar o módulo de métricas de adoção se o contrato justificar a separação.
- `src/api.ts`, a rota de leitura do Dashboard, seu serviço e repositório, o registro da rota em `backend/src/server.js` e os testes do contrato.
- `src/features/dashboard/charts/category-bar-chart.tsx` ou os estilos de Dashboard em `src/styles.css` caso seja necessário ajustar a cor das séries ou a leitura em telas menores.

## O que será removido

- O rótulo **Animais e adoção**. Mover os cards e gráficos de adoção reaproveitáveis para a aba Adoção e remover a duplicação da aba Animais.
- O painel **O que se pede em cada bairro**, sua chamada a `HeatMatrix`, a função `neighborhoodTypeMatrix` e o teste específico da matriz. `HeatMatrix` e `MatrixData` atendem também ao gráfico de entradas em Agenda e horários.
- O contrato de lista `adoptionAnimals` que o Dashboard recebe vazia por padrão e os cálculos locais substituídos pelos indicadores da consulta. Remover funções, tipos, fixtures e imports que perderem todos os consumidores.
- O uso da última edição da ficha como estimativa da data de adoção.

## Estratégia de implementação

1. Definir o contrato de leitura para os totais atuais, as séries por data, os estados das visitas e as reservas necessárias à ocupação. Reaproveitar as categorias e regras dos contratos compartilhados.
2. Implementar e testar a leitura autenticada por município. Limpar resultados da seleção anterior ao mudar município ou período e cancelar respostas obsoletas.
3. Montar as abas **Animais** e **Adoção**, integrar a série de adoções e a situação das visitas e exibir os cards de Adoção e BusCão na Visão geral.
4. Usar o tipo das ocorrências na comparação de vagas. Combinar as reservas de solicitações e de visitas com a alocação existente, validando os totais do Dashboard com a Agenda nas mesmas datas.
5. Calcular o ranking de procedimentos por bairro e colocar o gráfico acima da tabela. Deletar os elementos substituídos e atualizar os testes das abas e das métricas.
6. Validar todas as camadas com os comandos do projeto e registrar os cenários de conferência na interface.

## Regras de negócio

### Adoção

- **Disponíveis hoje** conta animais com status `AVAILABLE`. Caso o painel mostre também **Em adoção agora**, a contagem usa `IN_PROGRESS`.
- **Visitas marcadas** conta as próximas visitas pendentes ou confirmadas, pelo horário agendado. É um indicador atual.
- **Adoções concluídas** e a série temporal usam `adopted_at` nos registros adotados. Registros adotados sem data ficam fora dos totais e séries por período.
- A distribuição de visitas usa a data agendada e a situação atual armazenada. Mostrar **Aguardando confirmação**, **Confirmadas**, **Realizadas com adoção** e **Realizadas sem adoção**. As visitas canceladas ou substituídas por remarcação ficam fora desses grupos. Confirmação do agendamento e resultado da visita são indicadores distintos.

### Agenda e BusCão

- Classificar os horários pelo tipo da ocorrência. Usar os valores existentes de `ScheduleKind` e o tratamento compartilhado para ocorrências legadas.
- Comparar vagas ofertadas e ocupadas na mesma base dos indicadores históricos de ocupação do Dashboard. Usar o mesmo total de BusCão no card da Visão geral e no gráfico.
- Incluir a reserva da visita na ocorrência exata da Agenda Normal, com uma vaga por visita. Reaproveitar `adoptionVisitBooking`, a alocação compartilhada e a regra da Agenda para considerar reservas. Uma remarcação cancela a reserva anterior. Uma solicitação de procedimento criada após a adoção ocupa a própria reserva conforme as regras municipais.

### Bairros

- A unidade do gráfico é um procedimento realizado. Contar o resultado individual, inclusive em processo com outros procedimentos em aberto. Incluir procedimentos complementares concluídos e tratar duplicatas pela identidade do procedimento no animal dentro da solicitação.
- Usar a data registrada no resultado do procedimento. O fluxo atual grava o momento de conclusão no procedimento. Para dados legados, usar a data do atendimento quando o registro identificar o procedimento realizado e trouxer uma data válida. Reaproveitar o resolvedor compartilhado para dados antigos, sem inferir procedimentos individuais de um simples total de solicitações concluídas.
- Agrupar pelo bairro do animal e usar o bairro do tutor como alternativa quando estiver vazio, com a mesma normalização da tabela. Diferenciar municípios com bairros homônimos na visão global e identificar registros sem bairro. Ordenar por total decrescente, com desempate alfabético.
- A tabela detalhada mantém a unidade de cada coluna. **Realizadas** conta solicitações concluídas. **Animais atendidos** conta animais por atendimento. O gráfico conta procedimentos.

## Regras multi-tenant e segurança

- Resolver o município com os mecanismos de `backend/src/tenant.js`. Um operador municipal lê seu município. A seleção ou agregação global fica limitada aos perfis globais já autorizados.
- Autorizar a leitura pela permissão de Dashboard. Testar a tentativa de trocar o município pela requisição e o acesso por perfil sem a permissão.
- A resposta do Dashboard contém métricas e os dados de horário e ocorrência necessários à reserva. Fichas, fotos, contatos, dados de tutores e interessados e credenciais de convite ficam nos respectivos fluxos operacionais.

## Validações necessárias

- Validar datas, ordem do intervalo e município no backend. Usar o dia civil de referência da agenda municipal para datas e limites de período.
- Cobrir valores zero, períodos sem registros e estados de carregamento e falha.
- Confirmar que o tipo da vaga segue a ocorrência correta em reagendamento e em datas que tenham Agenda Normal e BusCão.
- Conferir leitura do nome dos bairros e dos valores das colunas em telas largas e estreitas.

## Testes necessários

### Frontend

- As sete abas, os dois cards juntos e o gráfico de Bairros acima da tabela.
- Troca de município e período, adoção antiga sem data, status de visitas e contagem atual de visitas marcadas.
- Ocupação com Agenda Normal e BusCão no mesmo dia, reserva de visita, liberação após remarcação e vagas futuras.
- Dois procedimentos no mesmo animal, procedimento complementar, processo parcialmente concluído e registros legados. Bairro do tutor como alternativa, bairros homônimos em municípios diferentes e ordenação.

### Backend

- Leitura municipal, visão global autorizada, rejeição de acesso sem permissão, datas inválidas e formato da resposta sem dados pessoais.
- Adoções concluídas dentro e fora do período, visitas canceladas e remarcadas e contagem de reservas pela identidade da ocorrência.

### Conferência manual

- Conferir os cards da Visão geral e os gráficos de Adoção após selecionar um município que tenha visita e adoção registradas.
- Comparar a ocupação em Agenda e horários com a Agenda em uma data que tenha ocorrências dos dois tipos.
- Comparar o ranking de Bairros com os procedimentos individuais realizados em solicitações do período.

## Comandos de validação sugeridos

```bash
npm run typecheck
npm test
node --test backend/test/*.test.js
npm run build
```

## Riscos e pontos de atenção

- Exibir zero durante uma falha confunde falta de dados com ausência confirmada de registros.
- Misturar o estado atual das visitas com o período da série pode dar a impressão de que os indicadores têm a mesma base. Rotular cada medida com sua referência.
- Classificar reservas pelo pedido, horário ou nome do local pode misturar Agenda Normal e BusCão. A classificação pertence à ocorrência.
- Solicitação concluída, animal atendido e procedimento realizado têm unidades diferentes. O histórico pode não registrar o detalhe suficiente para atribuir alguns procedimentos antigos ao período.

## Perguntas em aberto

Nenhuma pergunta pendente após a aprovação do plano. O indicador **Visitas marcadas** segue a definição proposta de próximas visitas pendentes ou confirmadas.

## Critérios de aceite

- O Dashboard apresenta sete abas. **Visão geral** mostra Adoção e BusCão juntos com dados do município selecionado.
- A aba **Adoção** exibe a série pela data efetiva de adoção e a situação das visitas. **Animais** apresenta os indicadores do cadastro e atendimento.
- O gráfico de vagas mostra Agenda Normal e BusCão juntos, com o BusCão em laranja e nomeado. Uma remarcação de visita atualiza a ocupação sem duplicar a reserva.
- A aba **Bairros** exibe as colunas de procedimentos realizados em ordem decrescente acima da tabela detalhada e usa o bairro do animal ou do tutor como acordado.
- A leitura respeita permissões, escopo municipal e estados de carregamento e erro. As validações obrigatórias do projeto passam.

## Observações para a skill implementar

- Seguir `AGENT.md` e usar este documento como escopo.
- Reaproveitar os contratos de procedimentos, adoção e agenda e os componentes de gráfico.
- Deletar os elementos listados em **O que será removido** e atualizar as coberturas correspondentes.

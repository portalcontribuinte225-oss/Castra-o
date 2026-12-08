# Plano de implementação — Dashboard gerencial

## Origem

- Especificação aprovada na conversa: período inicial aberto, planejamento futuro e revisão visual das sete abas do dashboard.
- Data do planejamento: 08/12/2026.
- Classificação: **fullstack**. O filtro e o layout mudam no frontend. A consulta de adoção precisa aceitar limites opcionais no backend.

## Resumo

Abrir o dashboard com os campos **De** e **Até** vazios, mostrando o histórico disponível e as agendas futuras cadastradas. Aplicar o período a cada indicador pela data do evento correspondente e identificar os indicadores que mostram a situação de hoje. Reorganizar as sete abas com grades responsivas, gráficos de tamanho proporcional ao conteúdo e uma hierarquia que destaque a leitura principal de cada tela.

## Escopo

### Dentro do escopo

- Controle de período com limites opcionais, individuais, inclusivos e limpáveis.
- Revisão de métricas, séries, calendário e reservas para o período aberto e para intervalos só no passado ou só no futuro.
- Layout, ordem, dimensões e estados vazios das sete abas. Reutilizar Recharts, `ChartPanel`, gráficos, calendário, tabela e componentes de UI do projeto.
- Contrato e consulta de adoção e reservas, com a cobertura de testes correspondente.

### Fora do escopo

- Troca ou atualização da biblioteca de gráficos. Alterações nos fluxos de solicitação, adoção, agenda operacional ou relatórios. Mudanças de esquema, dependências ou infraestrutura.

## Leitura de contexto

- `AGENT.md` e `.plans/dashboard-adocao-buscao-bairros.md`.
- `src/features/dashboard/dashboard-view.tsx` inicializa em 90 dias e ignora a limpeza dos campos. `dashboard-period.ts` resolve datas vazias como hoje e troca a ordem de limites invertidos.
- `src/features/dashboard/schedule-metrics.ts` restringe parte das medidas a hoje. A busca do próximo dia e a soma das vagas futuras usam as ocorrências sem considerar o filtro.
- `src/features/dashboard/time-series.ts` limita as séries realizadas a hoje. Este limite corresponde à natureza desses eventos. A Agenda deriva suas ocorrências pelo contrato compartilhado `shared/schedule-contract.js`.
- `backend/src/services/dashboard-adoption.js` exige `from`, `to` e `reservationsThrough`. O repositório usa estes intervalos para agregações de adoção, situações de visita e ocupação da agenda.
- `src/features/dashboard/tabs/`, `src/features/dashboard/charts/`, `src/styles.css` e as suítes de teste da feature.

## Impacto por área

### Frontend

Separar o intervalo informado pelo usuário do domínio finito utilizado para desenhar séries e calendários. Um limite ausente deve liberar a filtragem naquela direção. Os gráficos devem calcular sua extensão a partir dos eventos disponíveis e dos limites preenchidos, com agrupamento adequado à duração e estados vazios compactos. A escala histórica e a extensão futura da agenda têm fontes diferentes. Manter as ocorrências configuradas, inclusive as recorrentes e suas exceções, como origem do calendário.

Os campos ficam visualmente vazios na abertura. Permitir limpar cada um, manter a seleção ao trocar de aba e apresentar mensagem associada aos campos quando o intervalo estiver invertido ou inválido. Reaproveitar cancelamento, carregamento, erro e tentativa novamente da consulta. Evitar apresentar zeros ou dados de outro município enquanto a fonte correspondente carrega ou falha.

| Aba | Distribuição e leitura |
| --- | --- |
| Visão geral | Série **Entradas e realizadas** em largura total. Abaixo, **Fila atual por etapa**, **Agenda Normal × BusCão** e **Pede atenção hoje** na mesma linha quando couberem. A pizza mantém o laranja do BusCão e compara vagas ocupadas no histórico e reservas futuras, com unidade e recorte explícitos. |
| Fila | **Idade da fila** ao lado do funil. **Tempo até concluir** com mais largura e **Encerradas sem atendimento** ao lado. Incorporar **Quando as solicitações chegam**. |
| Agenda e horários | Calendário em destaque, com resumo de vagas por tipo ao lado em painel largo. Aproximar os gráficos de ocupação e faltas por horário quando os rótulos couberem. Parear ocupação por dia da semana e por unidade. |
| Bairros | Colunas verticais de **Animais atendidos por bairro** em largura total e tabela detalhada logo abaixo, alimentadas pela mesma contagem. Preservar a ordenação e a leitura dos bairros homônimos de municípios diferentes. |
| Equipe | **Recebidas e encerradas por pessoa** ao lado de **Fila por setor**, com espaço maior para os nomes das pessoas. Mostrar pessoas e setores com zero. |
| Animais | **Espécie** ao lado de **Sexo**, seguidos de **Peso aferido** e **Origem das solicitações**. Compactar o estado sem pesagens. |
| Adoção | Linha do tempo em área maior, **Situação das visitas** ao lado e destaque para as próximas visitas. |

A grade de indicadores deve acompanhar o número de cards. A largura do painel deve orientar o pareamento e o empilhamento de gráficos. Reduzir altura mínima em séries curtas e estados vazios, e evitar esticar o card curto até a altura do vizinho. Preservar rótulos, legendas e tabelas de dados acessíveis. No celular, empilhar na ordem de leitura e conter rolagens necessárias de tabelas ou gráficos no próprio componente.

### Backend

Manter a rota de dashboard e aceitar limites opcionais independentes. Validar datas reais e rejeitar parâmetros malformados ou invertidos. Gerar a query no cliente omitindo limites não preenchidos. No repositório, aplicar cada condição de tempo somente quando houver limite, preservando a inclusão do último dia e o fuso `America/Sao_Paulo` adotado nas agregações atuais.

Separar o intervalo dos indicadores de adoção e de visitas da janela de reservas necessária para medir a capacidade. Manter `reservationsThrough` como limite técnico derivado das ocorrências configuradas e buscar as reservas relevantes para as ocorrências do recorte, inclusive as futuras. Preservar as agregações no banco, o contrato da resposta, o uso das reservas de adoção que consomem vagas e a exclusão de reservas canceladas pela regra existente.

### Banco de dados

Impacto esperado nas consultas parametrizadas existentes. Sem mudanças previstas no esquema, índices ou migrations. Migrations não devem ser executadas sem confirmação explícita — o ambiente pode estar apontando para produção.

### Infra e deploy

Sem mudanças previstas. Preservar o carregamento sob demanda do dashboard e da biblioteca de gráficos.

## Arquivos provavelmente afetados

- `src/features/dashboard/dashboard-view.tsx`, `dashboard-period.ts`, `dashboard-data.ts`, `time-series.ts` e o controle de comparações em `tabs/overview-tab.tsx`.
- `src/features/dashboard/schedule-metrics.ts`, `overview-metrics.ts`, `neighborhood-metrics.ts`, métricas de adoção e componentes de `tabs/` e `charts/`.
- `src/styles.css`, nos estilos do dashboard.
- `src/api.ts`, `src/features/dashboard/dashboard-adoption-data.ts` e `use-dashboard-adoption.ts`.
- `backend/src/services/dashboard-adoption.js`, `backend/src/repositories/dashboard-adoption.js` e `backend/test/dashboard-adoption.test.js`.
- Suítes de dashboard no frontend que cobrem período, abas, agenda, bairros e adoção.

## O que será removido

- A abertura fixa nos últimos 90 dias, o preenchimento implícito com a data de hoje, a troca silenciosa da ordem dos limites e o tratamento que impede a limpeza do campo. Remover `DashboardPeriod`, `PRESET_DAYS`, `typedRangeOf` e imports se ficarem sem uso após a migração dos consumidores.
- A montagem da pizza **Onde está o volume** e seu cálculo misto `volumeParts`, com imports e cobertura obsoletos. Reutilizar a biblioteca e os componentes que ainda atendem outros gráficos.
- A montagem de **Quando as solicitações chegam** na aba Agenda. Reaproveitar o gráfico na aba Fila.
- As regras de grade, alturas mínimas e espaçamentos do dashboard que forem substituídas pelo novo layout. Remover as restrições até hoje dos indicadores de agenda que passam a exibir capacidade futura. Preservar o recorte histórico de indicadores de resultado.

## Estratégia de implementação

1. Atualizar a representação do período no painel e no contrato de adoção. Cobrir limites opcionais, inclusividade, inversão, limpeza, ausência de dados e troca de município.
2. Ajustar as consultas de adoção e reservas. Preservar autorização, agregação parametrizada e associação das reservas ao município, à ocorrência e ao horário corretos.
3. Revisar os cálculos por evento. Separar capacidade futura e resultados históricos, conferir as reservas e aplicar o filtro também ao próximo dia disponível. Limitar as séries ao domínio relevante, mantendo disponíveis todos os registros do recorte.
4. Unificar a contagem do gráfico e da tabela de Bairros. Reutilizar os desfechos por animal, deduplicar vínculos confiáveis por município e bairro e definir a chave do legado pela solicitação e posição do animal. Manter os dados da tabela detalhada.
5. Implementar a reorganização visual começando pela Visão geral e Agenda e aplicar o mesmo padrão às demais abas. Remover as montagens, cálculos e estilos substituídos.
6. Rodar as validações do projeto e conferir os critérios de aceite em intervalos passados, futuros, mistos e vazios e em larguras diferentes.

## Regras de negócio identificadas

- **De e Até vazios** incluem todos os dados disponíveis. **Só De** inclui o dia em diante. **Só Até** inclui até o dia. **Ambos preenchidos** incluem os dois dias de ponta. Usar o dia municipal nos limites.
- Entradas usam o registro da solicitação. Conclusões usam a data do desfecho ou atendimento conforme o indicador. Agenda e visitas usam a data agendada. Animais atendidos entram pela realização do procedimento, com a compatibilidade já existente para dados legados.
- Fila atual, alertas de hoje e estoque atual de adoção são retratos do momento. Identificar esse recorte no card. A comparação anterior só cabe com dois limites explícitos, mesma duração e um indicador comparável.
- Vagas ofertadas, livres e reservadas são medidas de capacidade. Uma solicitação pode consumir mais de uma vaga. Usar a alocação existente e manter visível a diferença entre reserva futura, comparecimento, falta e realização.
- Usar o bairro do animal, com o do tutor como alternativa. Contar um animal uma vez por bairro no período quando houver identificação confiável. Nos registros sem vínculo, manter a unidade de contagem por animal da solicitação. Evitar estimar identidade por nome ou características.

## Regras multi-tenant e segurança

- Preservar `auth`, `WorkspaceMenu.DASHBOARD`, `pickMunicipalityId` e o escopo autorizado em agregações, reservas e séries. A visualização global continua condicionada à autorização existente.
- Preservar os predicados de município nas consultas e o agrupamento por município nas reservas e nos bairros. Usar parâmetros SQL e manter as respostas agregadas.
- Ao trocar de município ou período, cancelar ou descartar respostas antigas pela chave da consulta. Testar que dados, contagens e reservas do município anterior não aparecem na nova seleção.

## Validações e testes necessários

### Frontend

- Cobrir os quatro modos de período, limpeza, datas iguais, ausência de dados, inversão e limites no dia municipal. Conferir que a indicação de comparação aparece somente no recorte definido.
- Exercitar agenda só futura, intervalo misto e intervalo passado. Conferir ocupação futura, falta, disponibilidade, múltiplas vagas na mesma solicitação e visita de adoção que consome vaga. Conferir previsão de próximo dia dentro do filtro.
- Cobrir contagem de animal com vários procedimentos, mesmo animal em mais de uma solicitação no bairro, registros sem identificação, bairro alternativo e bairros homônimos. Conferir o mesmo valor no gráfico e na tabela.
- Atualizar testes de composição para os cards movidos ou substituídos, equipe e setores com zero e carregamento, erro e ausência de dados.

### Backend

- Testar consulta sem limites, com apenas um limite, com os dois limites, datas inválidas e invertidas. Preservar testes de permissão e isolamento municipal e verificar o recorte de reservas e seus agrupamentos.

### Conferência manual

- Conferir as sete abas em largura de desktop, painel intermediário e celular, com séries vazias e preenchidas. Observar os três cards da Visão geral, o par calendário e resumo, os rótulos, as legendas, a ordenação e a rolagem localizada.
- Conferir que um período só futuro mostra as agendas e reservas cadastradas e que séries de resultados não exibem realizações futuras. Verificar que calendários longos continuam navegáveis e que séries extensas mantêm a leitura.

## Comandos de validação

```bash
npm run typecheck
npm test
node --test backend/test/*.test.js
npm run build
```

## Riscos e pontos de atenção

- O período aberto pode aumentar o volume de agregações e renderização. Preservar consultas agregadas e limitar o domínio gráfico às datas relevantes. Considerar agrupamento das séries e apresentação do calendário por blocos navegáveis conforme a duração.
- Uma data de agendamento pode ser posterior à de criação da solicitação. Aplicar cada filtro pela data usada na métrica para evitar perder uma reserva futura de uma solicitação antiga.
- A contagem de animais distintos depende de vínculo confiável no histórico. A regra de legado conserva o animal informado na solicitação; a leitura deve ser consistente entre gráfico e tabela.
- As mudanças de largura precisam preservar os rótulos de bairro, horário, setor e pessoa, inclusive com a navegação lateral aberta.

## Perguntas em aberto

Nenhuma pergunta em aberto identificada.

## Critérios de aceite

- O dashboard abre com os dois campos vazios e inclui o histórico disponível e as agendas futuras cadastradas. Preencher ou limpar cada campo aplica as quatro combinações previstas.
- Agenda e Visão geral contam corretamente as vagas do intervalo. O calendário, as vagas livres e o próximo dia disponível respeitam o recorte. Os resultados realizados permanecem históricos e os indicadores de hoje são identificados.
- A consulta preserva os dados de adoção, as reservas e o isolamento por município com limites opcionais.
- As sete abas seguem a distribuição proposta, usam o espaço disponível e empilham onde necessário. A Visão geral mostra os três cards na mesma linha em largura suficiente e mantém o BusCão em laranja.
- Bairros mostra animais atendidos em colunas verticais e mantém o detalhe abaixo. Equipe inclui pessoas e setores com zero.
- As montagens e regras de layout substituídas foram removidas e as validações do projeto foram executadas.

## Observações para a skill `implementar`

- Usar este plano como fonte principal e seguir `AGENT.md`.
- Manter as mudanças restritas aos fluxos e componentes do dashboard e ao contrato da consulta descrita.
- Remover os itens substituídos na origem e atualizar suas coberturas.

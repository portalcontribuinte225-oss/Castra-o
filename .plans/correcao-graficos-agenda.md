# Correção dos gráficos da Agenda

## Origem

- Conversa sobre a apresentação dos gráficos de Agenda no Dashboard e captura de **Ocupação por horário**.
- Data: 2026-12-05.
- Classificação: frontend.

## Resumo

Usar um eixo diário comum nos gráficos de ocupação e faltas. Mostrar a capacidade junto ao percentual no gráfico por unidade para facilitar a interpretação.

## Escopo

1. **Ocupação por horário** usa colunas verticais de 00h a 23h. Cada faixa reúne uma hora inteira. Somar vagas ocupadas e ofertadas antes de calcular o percentual. Uma faixa sem oferta aparece como **Sem agenda**. Oferta com nenhuma vaga ocupada aparece como **0%**. O detalhe e a tabela acessível informam os totais.
2. **Faltas por horário** usa o mesmo eixo e mostra a quantidade de faltas pela hora agendada. Uma solicitação encerrada por não comparecimento conta uma vez. No detalhe, mostrar o número de faltas, o total de agendamentos com resultado na faixa (realizados e não comparecimentos) e a taxa quando houver denominador. Faltas sem horário ficam em **Sem horário**, fora do eixo de 24 horas.
3. **Ocupação por unidade de atendimento** usa barras horizontais ordenadas pelo percentual de vagas ocupadas, em ordem decrescente. Exibir o percentual e a proporção, como **80% · 8 de 10 vagas**. Reaproveitar a identificação das unidades na agenda e o critério atual de exibição quando houver dois ou mais locais no recorte.

O escopo abrange a aba **Agenda** do Dashboard. Os três gráficos usam os filtros existentes de período e município. Para ocupação, conservar o recorte até hoje e a contagem de vagas reservadas conforme a regra vigente, inclusive faltas. Para faltas, conservar a unidade por solicitação do painel e excluir cancelamentos por outros motivos.

## Leitura de contexto e arquivos prováveis

- `AGENT.md`
- `src/features/dashboard/schedule-metrics.ts`
- `src/features/dashboard/tabs/schedule-tab.tsx`
- `src/features/dashboard/charts/category-bar-chart.tsx`
- `src/features/dashboard/dashboard-data.ts` e componentes de detalhe e tabela dos gráficos, conforme necessário
- `src/features/dashboard/schedule-metrics.test.ts` e testes da aba Agenda

## Estratégia

1. Substituir as agregações por horário exato nessas duas métricas por 24 faixas ordenadas. Criar o eixo a partir das horas do dia e encaixar as observações nas faixas correspondentes.
2. Reaproveitar a alocação de agenda e a identificação de resultados existentes. Preservar os totais brutos para calcular percentuais ponderados e gerar os detalhes. Separar os registros sem horário dos valores de 00h.
3. Usar a opção de colunas verticais do componente existente. Tratar de forma localizada os conjuntos com todos os valores iguais a zero e a ausência de oferta. No celular, espaçar os rótulos conforme o espaço disponível e manter as 24 faixas no gráfico e na tabela acessível.
4. Ajustar o título, a ordenação e os rótulos do gráfico por unidade. Desempatar taxas iguais pelo nome da unidade para manter a ordem estável.

## O que será removido

- O agrupamento por horário exato de **Ocupação por horário** e **Faltas por horário**.
- As barras horizontais de **Ocupação por horário**.
- A escala percentual como valor principal de **Faltas por horário**.
- O título **Ocupação por local** e a ordenação desse gráfico por total de vagas ofertadas.

## Impacto e riscos

- A agregação e a exibição usam os dados já disponíveis no Dashboard. Banco, API e infraestrutura dispensam mudanças.
- Uma média simples dos percentuais por horário ou dia daria o mesmo peso a capacidades diferentes. Calcular o percentual a partir das somas.
- Horas sem oferta precisam ficar distintas das horas com ocupação zero. Registros sem horário precisam ficar distintos da meia-noite.
- Aplicar as novas opções do componente de gráfico somente aos painéis que precisam delas, pois o componente é compartilhado.
- Migrations não devem ser executadas sem confirmação explícita. O ambiente pode estar apontando para produção.

## Validação e critérios de aceite

- Os dois gráficos por horário apresentam 24 posições de 00h a 23h e agrupam 08:00 e 08:45 na mesma faixa.
- Um período sem oferta mantém a indicação **Sem agenda**. Uma faixa com oferta e zero reservas mostra **0%**.
- Faltas apresentam quantidade no eixo vertical. O detalhe informa agendamentos com resultado e taxa. Registros sem horário aparecem em separado.
- O gráfico por unidade ordena pelo percentual e exibe vagas ocupadas e ofertadas. Testar unidades com capacidades diferentes e empate de taxas.
- Conferir os três gráficos com os registros fictícios de Içara.
- Executar `npm run typecheck`, `npm test`, `node --test backend/test/*.test.js` e `npm run build`, conforme `AGENT.md`.

## Perguntas em aberto

O plano aprovado define o agrupamento de uma hora e a contagem de faltas por solicitação.

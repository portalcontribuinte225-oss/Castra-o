# Readequação da agenda do Buscão

## Origem e escopo

Prompt de readequação da Agenda enviado no chat em 07/12/2026. Implementação fullstack nas regras e reservas da agenda, jornada pública e operação interna. O fluxo usa as regras, ocorrências, faixas e reservas existentes. O endereço da parada pertence à agenda. O bairro cadastrado continua sendo apenas o nome.

## Estratégia

1. Jornada pública. Exibir o itinerário futuro com vagas reais, agrupamento e busca. Levar parada e bairro ao formulário. Separar Buscão e unidade fixa e manter a faixa escolhida até o envio. Gravar tipo e horário final com a reserva e reutilizá-los no resumo, e-mail, acompanhamento e painel interno.
2. Equipe. Filter por tipo de agenda e parada no painel de Solicitações. Identificar a parada e a faixa na lista, no detalhe e na recepção. Conferir a triagem de documentos obrigatórios. Usar a Agenda interna para selecionar o dia do Buscão, visualizar as faixas, confirmar e marcar presença em lote com as ações existentes, e salvar a lista de presença em PDF.
3. Cadastro. Reutilizar a recorrência para gerar as paradas e as faixas compartilhadas, permitir exceções, importar itinerário e validar bairro e endereço. Exibir o nome público configurado. Preservar IDs e reservas das ocorrências existentes ao editar.
4. Formulários. Reaproveitar o bairro informado, corrigir os textos e padronizar celular. Validar CEP pela referência oficial do município, considerando o nome de apresentação quando for fictício.

## Remoções

- Banner limitado à primeira parada e escolha automática da faixa do Buscão.
- Calendário público que mistura Buscão e unidade fixa.
- Repetição obrigatória das faixas em cada data no editor do Buscão.

## Validações

- Validar vagas por faixa dentro da proteção existente da reserva municipal. Rejeitar seleções vencidas, alheias ao município ou sem capacidade.
- Cobrir jornadas de primeira solicitação e animal registrado, confirmação da data, filtros e impressão. Conferir mobile e desktop. Rodar typecheck, testes do frontend e backend, build e diff check antes da publicação.
- Preservar endereço e horário gravados quando houver reserva, além dos dados de solicitações anteriores. Migrations não devem ser executadas sem confirmação explícita.

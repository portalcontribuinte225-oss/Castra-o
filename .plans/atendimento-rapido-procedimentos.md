# Atendimento rápido de procedimentos

Origem: cinco áudios de 04/12/2026, protótipo atendimento-rapido-v2.1.html e escopo autorizado na conversa.

## Escopo

- Alternar entre a lista atual de Solicitações e a grade de Procedimentos, com os mesmos filtros.
- Exibir uma linha por animal com procedimentos agendados. Selecionar procedimentos existentes, aferir peso, registrar microchip quando aplicável e registrar medicamentos do catálogo.
- Sugerir dose por regra aprovada e compatível. Preservar o valor manual e exigir revisão quando o peso mudar. Oferecer preenchimento manual quando faltar uma regra inequívoca ou um resultado exato na precisão adotada.
- Em Medicamentos, vincular o item aos procedimentos que devem sugeri-lo e escolher por regra um método proporcional ao peso ou fixo. Alterar método ou vínculo exige revisar a aprovação. Regras antigas continuam proporcionais.
- Confirmar linhas selecionadas em lote, em transações independentes por solicitação. Atualizar procedimentos e gravar a visita no prontuário na mesma transação. Encerrar apenas solicitações com todos os procedimentos classificados.
- O pré-preenchimento usa os vínculos individuais do cadastro. A receita domiciliar e suas regras por faixa de peso ficam em etapa própria.

## Implementação

1. Reutilizar filtros, ações versionadas de procedimento, controles de acesso clínico, serviços de microchip e persistência de visitas.
2. Expor opções municipais de medicação para a equipe com registro clínico e CRMV, com apenas regras aprovadas. Compartilhar cálculo e seleção de regra entre frontend e backend e conferir revisão do medicamento antes da confirmação.
3. Adicionar a grade responsiva, seleção por animal e confirmação de lote com resultado por solicitação.
4. Validar autorização, concorrência, rollback, persistência e sugestão. Rodar typecheck, testes e build antes do commit local.

## Banco e infraestrutura

Reutiliza solicitações, configurações e registros clínicos existentes. Nenhuma remoção ou migration prevista. Migrations não devem ser executadas sem confirmação explícita.

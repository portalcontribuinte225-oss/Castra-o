# Plano de implementação — Seletores em Procedimento e regras de Medicamentos

## Origem

- Pedido de 05/12/2026 e imagem do campo **Qual procedimento solicitar?** como referência visual.
- Classificação fullstack. Planejamento, implementação, verificação visual e commit local autorizados na conversa.

## Escopo

- Remover **Raça** do cadastro, validação e seleção das regras de Medicamentos. Usar espécie e sexo como critérios. Manter a classificação racial nas demais áreas.
- Tratar regras antigas restritas por raça como rascunhos até que sejam salvas no novo formato e recebam nova aprovação. Excluir essas regras das sugestões automáticas antes da conversão. Preservar a aprovação das demais regras quando os parâmetros forem idênticos. Validar sobreposições no novo escopo.
- Reutilizar o seletor do sistema com painel flutuante em Medicamentos e na grade **Procedimento**. Abrir abaixo ou acima do campo conforme o espaço e manter altura, largura e posição dos outros campos. Preservar a operação por teclado e o fechamento com Escape e clique externo.
- Padronizar altura, borda e espaçamento de campos na grade **Procedimento** pelo formulário apresentado. Ajustar larguras das colunas com espaço proporcional para o conteúdo e manter a rolagem da grade em telas estreitas.

## O que será removido

- Campo, tipos de catálogo e utilitários de seleção de raça próprios de Medicamentos.
- Consulta de raças e predicados raciais para resolver dosagens. Manter apenas a leitura necessária para identificar regras antigas e evitar ampliar suas aprovações.
- Variante em linha nos seletores alterados, grade de seis campos das regras e medidas de campo de Procedimento substituídas pelo padrão do sistema.

## Estratégia e validação

1. Atualizar o contrato e o catálogo de medicamentos, a validação e o resolvedor compartilhado. Usar a configuração existente, sem migrations.
2. Atualizar formulários e grade, reaproveitando o seletor e os estilos de campo do sistema.
3. Cobrir regra legada, salvamento e reaprovação, regra geral versus específica por sexo e preservação das regras aprovadas sem raça.
4. Verificar visualmente o modal e a grade em desktop e largura estreita, com menus abaixo e acima, alinhamento e dimensões estáveis. Executar typecheck, testes frontend/backend e build.
5. Criar commit local na `main` com os arquivos da entrega.

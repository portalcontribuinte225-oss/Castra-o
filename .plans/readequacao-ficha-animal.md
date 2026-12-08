# Readequação da ficha do animal nas solicitações

## Origem

- Escopo aprovado na conversa sobre a ficha do animal no balcão e no portal em 08/12/2026.
- Contexto de fluxo em `.plans/readequacao-agendamento-publico.md`.
- Classificação `frontend-only`. O trabalho altera a apresentação e a navegação da etapa de animais usando os contratos de solicitação atuais.

## Resumo

Compactar a ficha compartilhada por balcão e portal. Colocar o microchip ao lado dos procedimentos, reunir as características do animal sob o título **Identifique o animal** e aproximar as ações de adicionar e repetir dados das fichas. O botão no rodapé deve indicar para qual etapa a pessoa seguirá.

## Escopo

### Dentro do escopo

- Etapa **Animais** do formulário de solicitação usado pela equipe no balcão e pelo cidadão no portal.
- Seletor de múltipla escolha de procedimentos e campo de microchip lado a lado no desktop. Em telas estreitas, exibir o microchip abaixo do seletor.
- Opções compactas de espécie, sexo e raça definida no padrão de **Saúde e cuidados**.
- Título **Identifique o animal**, campo de pelagem retirado do preenchimento e reorganização de nome, idade, raça e bairro.
- Ações de adicionar e repetir dados junto às fichas. Navegação do rodapé com o rótulo da próxima etapa.

### Fora do escopo

- Alterações na ordem geral das etapas, nas regras da agenda e nas opções de procedimentos do município.
- Mudanças no editor de adoção ou na ficha resumida de um animal já cadastrado e selecionado pelo tutor.
- Limpeza de dados históricos de pelagem ou mudanças no contrato da solicitação.

## Leitura de contexto

- `AGENT.md` e os acordos de interface registrados na conversa.
- `src/features/procedure-request/procedure-request-form.tsx` e `use-procedure-request-draft.ts`.
- `src/features/request-procedures/animal-fields.tsx`, `request-procedure-list.tsx`, `request-microchip-field.tsx` e `request-procedures.ts`.
- `src/features/request-steps/request-form-layout.tsx`, `request-steps.ts` e `request-text-field.tsx`.
- `src/components/option-card-group.tsx`, `src/components/multi-select-dropdown.tsx` e `src/styles.css`.
- Pontos compartilhados com `src/features/adoption/adoption-animal-editor.tsx` e `src/features/registered-animals/registered-request-selection.tsx`.

## Impacto por área

- **Frontend.** Composição da ficha do animal, organização responsiva, botão de avanço e testes de componentes.
- **Backend, banco e deploy.** Os contratos, o esquema e a configuração atuais atendem ao escopo. A edição da ficha não requer migration, endpoint ou dependência.

> Migrations não devem ser executadas sem confirmação explícita — o ambiente pode estar apontando para produção.

## Arquivos provavelmente afetados

- `src/features/request-procedures/animal-fields.tsx` e `request-microchip-field.tsx`.
- `src/features/procedure-request/procedure-request-form.tsx` e `src/features/request-steps/request-form-layout.tsx`.
- `src/styles.css`, nas regras da ficha do animal e de suas linhas responsivas.
- `src/features/request-procedures/request-procedure-components.test.tsx` e `src/features/request-steps/request-steps.test.ts`, nos testes de formulário e navegação.
- A implementação parte do ajuste local já validado para manter o número de microchip visível e desabilitado nos formulários de solicitação. Esse ajuste já envolve `request-text-field.tsx`.

## O que será removido

- O título **Como ele é?** e o campo visível **Cor da pelagem** na ficha da solicitação.
- A apresentação empilhada e os estilos exclusivos dos botões altos de espécie, sexo e raça definida nessa ficha. Preservar usos compartilhados de opções empilhadas em outras telas.
- A composição que põe bairro e microchip na mesma linha. Remover os estilos exclusivos dela que ficarem sem uso.
- A renderização de **Adicionar outro animal** e **Repetir os dados do anterior** no rodapé. Se o encaixe de ações do `RequestFormLayout` ficar sem consumidores, remover sua propriedade, estilos e testes do arranjo antigo.

## Estratégia de implementação

1. Reorganizar o topo da ficha em duas colunas no desktop. Usar `RequestProcedureList` com o `MultiSelectDropdown` atual na coluna principal e o campo de microchip na outra. Alinhar os controles abaixo dos rótulos, inclusive quando o seletor mostrar procedimentos marcados ou uma mensagem de validação. Na largura de celular, colocar o microchip depois dos procedimentos.
2. Usar **Já tem microchip** como único rótulo visível do controle na ficha de solicitação. Manter **Número do microchip** como nome acessível do campo e reaproveitar a validação e normalização atuais. Mostrar o campo vazio e desabilitado até marcar o checkbox. Ao desmarcar, limpar o número digitado como no comportamento atual.
3. Trocar o título para **Identifique o animal**. Usar grupos compactos de opções para **Espécie**, **Sexo** e **Tem raça definida?**, reaproveitando `OptionCardGroup` e limitando o ajuste a esta ficha. No celular, os grupos ficam em linhas separadas com as opções lado a lado, respeitando o espaço para os rótulos configurados.
4. Renderizar **Nome** e **Idade aproximada** na mesma linha em telas largas. Quando a raça for definida, renderizar **Raça** nessa mesma linha depois da idade, com o seletor ou campo de texto que o catálogo já determina. A linha seguinte recebe o bairro, com o rótulo e a ajuda adequados ao fluxo. Em telas estreitas, deixar os campos empilharem na ordem de leitura.
5. Mover as ações de animais para depois das fichas. **Adicionar outro animal** fica como ação principal entre os controles de fichas, e **Repetir os dados do anterior** como secundária. Reusar as ações existentes, incluindo as regras de copiar espécie, raça, bairro e procedimentos. O rodapé mantém **Voltar** e destaca **Continuar para a agenda** na etapa de animais do balcão e **Continuar para dados do tutor** na etapa de animais do portal.

## Regras de negócio e compatibilidade

- A escolha de procedimentos é por animal. A lista, as tarifas e a seleção múltipla vêm da configuração municipal existente.
- O checkbox registra um microchip já existente. **Microchipagem** pode ser escolhida no seletor de procedimentos conforme a oferta municipal e a decisão de quem preenche.
- No balcão, o bairro do animal é obrigatório. No portal, a regra atual permite aproveitar o bairro do tutor quando aplicável e exige correção antes do envio quando o animal ainda precisa de um bairro.
- A remoção de pelagem é apenas do campo de preenchimento da solicitação. Preservar payloads, histórico e os campos de outros fluxos que usam esse dado.
- O balcão segue **Tutor → Animais → Agenda → Documentos**. O portal segue **Agenda → Animais → Tutor → conferência e envio**, com documentos quando exigidos.
- O agrupamento visual deve respeitar validações existentes, dados do rascunho e o estado expandido das fichas. Não adicionar campos de peso nem preencher respostas de saúde automaticamente.

## Validações e testes

- Confirmar que os dois pontos de entrada renderizam a mesma ficha compartilhada e que os rótulos de avanço apontam para as próximas etapas corretas.
- Testar o microchip desmarcado, marcado sem número, marcado com número válido e desmarcado novamente. Conferir que o campo tem nome acessível e que o erro aparece junto dele.
- Testar a opção **Não** com dois campos de identificação na linha e a opção **Sim** com raça ao lado da idade. Cobrir catálogo de raças, texto livre quando aplicável e raça existente fora do catálogo.
- Verificar que o seletor ainda permite escolher vários procedimentos por animal e que as ações de adicionar, repetir e remover continuam operando em fichas distintas.
- Verificar que a pelagem não aparece na ficha e que o payload permanece compatível com dados existentes.
- Conferir em desktop e celular a posição do microchip, o alinhamento dos campos, a leitura das opções compactas e a separação entre ações das fichas e navegação do rodapé.

```bash
npm run typecheck
npm test
node --test backend/test/*.test.js
npm run build
```

## Riscos e pontos de atenção

- Adoção e solicitações de animais já cadastrados compartilham parte dos componentes. Aplicar as mudanças de composição à ficha nova do balcão e do portal.
- Nomes compridos, taxas, procedimentos selecionados e mensagens de erro podem aumentar o seletor. O layout deve comportar essa variação sem deslocar o checkbox para dentro do seletor.
- A remoção de pelagem do formulário não deve apagar o valor já registrado ou modificar outros formulários.

## Perguntas em aberto

Nenhuma para o escopo aprovado.

## Critérios de aceite

- Na ficha nova de ambos os fluxos, o seletor de procedimentos atual aparece junto do microchip, com posição responsiva e ativação pelo checkbox **Já tem microchip**.
- O título é **Identifique o animal**, as opções ficam lado a lado no padrão de saúde, a pelagem sai do formulário e a raça aparece ao lado da idade quando pertinente.
- As ações de fichas aparecem abaixo da lista de animais. O rodapé indica a próxima etapa específica de cada fluxo.
- O comportamento de agenda, procedimentos, documentos, dados históricos e validações do bairro continua compatível com as entradas atuais.

## Observações para a skill `implementar`

- Seguir `AGENT.md`, reaproveitar os componentes atuais e incorporar o ajuste de microchip que está local.
- Remover as composições e os estilos exclusivos substituídos. Atualizar os testes dos componentes e da navegação.

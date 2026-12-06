# Medicamentos e dosagem

Referência do projeto baseada nos áudios de **04/12/2026** e nas bulas e fichas de composição consultadas em **06/12/2026**. Os áudios descrevem o fluxo do atendimento. As fontes dos fabricantes identificam apresentações e concentrações. Para preencher o catálogo em uso, o responsável veterinário confirma o produto do estoque, a apresentação, a concentração, as unidades e a regra que será aplicada.

## O que foi levantado nos áudios

Os horários identificam os arquivos `WhatsApp Ptt 2026-12-04`. O arquivo de 17h34min35s com sufixo `(1)` é uma cópia idêntica.

| Áudio | Trecho | Informação recuperada |
| --- | --- | --- |
| 16h02min13s | 00:06–00:28 | O cálculo do volume foi enunciado como dose em **mg/kg**, multiplicada pelo peso do animal em **kg** e dividida pela concentração disponível para chegar ao volume em **mL**. |
| 17h33min46s | 00:00–00:24 | O profissional quer os medicamentos configurados carregados automaticamente na castração e um botão para incluí-los com um clique em outros atendimentos. |
| 17h34min35s | 00:00–00:23 e 00:26–00:45 | O botão de Sedação ou Anestesia reutiliza o conjunto configurado para outros procedimentos. Foram mencionados xilazina, cetamina e midazolam. Também aparecem dipirona, Maxicam, penicilina e enrofloxacina, com a ideia de atalhos para os medicamentos usados com frequência. |
| 17h48min43s | 00:07–00:42 e 00:42–01:05 | A equipe descreve os anestésicos da castração com variação por espécie, a inclusão automática na castração e o botão para outros atendimentos. Fala também de penicilina, enrofloxacina, Maxicam e dipirona no contexto pós-procedimento e da receita, com separação por sexo no protocolo descrito. |
| 17h50min03s | 00:00–00:30 e 00:30–01:11 | A forma injetável usada no atendimento e a apresentação comercial usada na receita exigem regras próprias. O áudio diferencia o volume líquido que varia com o peso da quantidade de comprimidos definida por faixa. As regras de receita e a posologia ficaram para definição posterior. |
| 17h58min24s | 00:00–00:06 | O áudio registra uma verificação pendente. O trecho é curto e o objeto da verificação fica indeterminado. |

**Fentanila** aparece na lista escrita que acompanhou os áudios. A lista escrita serve para identificar os medicamentos mencionados. As proporções daquela anotação foram descartadas como base de parametrização na conversa posterior.

## Fórmulas e unidades

| Método | Campos da regra | Cálculo |
| --- | --- | --- |
| **Proporcional ao peso em mg** | Dose em mg/kg, concentração em mg/mL e faixa em kg | Volume em mL = dose × peso aferido ÷ concentração |
| **Proporcional ao peso em UI** | Dose em UI/kg, concentração em UI/mL e faixa em kg | Volume em mL = dose × peso aferido ÷ concentração |
| **Proporcional direto em volume** | Dose em mL/kg e faixa em kg | Volume em mL = dose × peso aferido |
| **Volume fixo por faixa** | Volume total em mL e faixa em kg | O peso identifica a regra e o sistema usa o volume cadastrado. |

A primeira linha é a fórmula enunciada no áudio. As duas seguintes aplicam a mesma análise de unidades aos casos em que o fabricante declara atividade em UI ou a regra já vem em mL/kg. O campo da tela pode se chamar **Dose (mg/kg)**, **Dose (UI/kg)** ou **Dose (mL/kg)**, conforme a unidade empregada.

**Exemplo fictício de teste.** Para 9 kg, uma regra de 2 mg/kg e concentração de 20 mg/mL dá `(2 × 9) ÷ 20 = 0,9 mL`. Nas regras de comprimidos, a quantidade e a posologia precisam vir do protocolo da apresentação usada para receita.

## Apresentações conferidas em fontes dos fabricantes

As concentrações abaixo pertencem aos produtos identificados na mesma linha. O nome do princípio ativo, sozinho, deixa a apresentação em aberto. A tabela é referência de composição para o cadastro.

| Medicamento mencionado | Apresentação consultada | Concentração na fonte | Fonte |
| --- | --- | --- | --- |
| Xilazina | Sedanew 2%, Vetnil | **20 mg/mL de xilazina base**, equivalente a **23,3 mg/mL de cloridrato de xilazina**. | [Composição da Vetnil](https://vetnil.com.br/produto/sedanew-r-2/) |
| Cetamina | Ketamina Agener 10%, solução injetável | **100 mg/mL**, na apresentação a 10%. | [Ficha da Agener](https://agener.com.br/products/pets/pain/ketamine-agener-10/) |
| Fentanila | Fentanest, solução injetável da Cristália | **0,05 mg/mL de fentanila** (50 µg/mL), equivalentes a **0,0785 mg/mL de citrato de fentanila**. É uma apresentação humana usada aqui como referência de composição. | [Composição da Cristália](https://cristalia.com.br/produto/solucao-injetavel-005-mgml) |
| Midazolam | Dormire, solução injetável da Cristália | Existem apresentações de **1 mg/mL** e **5 mg/mL**, expressas em midazolam. São apresentações humanas registradas aqui para distinguir as concentrações. | [Composição da Cristália](https://cristalia.com.br/produto/solucao-injetavel-1-mgml-e-5-mgml-2) |
| Penicilinas | Pentabiótico Veterinário Pequeno Porte, Zoetis | **240.000 UI/mL das penicilinas** após o preparo. A bula descreve uma associação com outros antibióticos. | [Bula da Zoetis](https://www.zoetis.com.br/global-assets/private/7.-pentabiotico-pequeno-porte_1.pdf) |
| Penicilina G procaína | Pro-Pen-G PPU, Bimeda | **300.000 UI/mL de benzilpenicilina procaína**, em outra apresentação. | [Bula da Bimeda](https://www.bimeda.com.br/media/k2/attachments/Pro-Pen_G-PPU-Bula-atualizada.pdf) |
| Dipirona | Algivet Pet, Vetnil | **500 mg/mL de dipirona sódica**, equivalentes aos **0,5 g/mL** informados pelo fabricante. | [Composição da Vetnil](https://vetnil.com.br/produto/algivet-r-pet/) |
| Maxicam, citado como “Maxican” na anotação | Maxicam 0,2% solução injetável, Ourofino | **2 mg/mL de meloxicam**, equivalentes aos **0,20 g/100 mL** da bula. A apresentação usada pela equipe ainda precisa ser identificada. | [Bula da Ourofino](https://ourofino.com/wp-content/uploads/2024/07/MAXICAM-02_BULA.pdf) |
| Enrofloxacina | Baytril injetável para cães, página da Elanco nos EUA | **22,7 mg/mL** nessa apresentação. Confirmar o produto disponível no estoque local. | [Ficha da Elanco](https://my.elanco.com/us/baytril-inject) |

Na bula do Pentabiótico da Zoetis, **24.000 UI/kg** está na seção de posologia e **240.000 UI/mL** é a concentração após o preparo. Cada número pertence a um campo diferente. O primeiro tem como denominador o peso do animal e o segundo tem como denominador o volume da suspensão. [Bula da Zoetis](https://www.zoetis.com.br/global-assets/private/7.-pentabiotico-pequeno-porte_1.pdf)

## Como o sistema funciona

- **Vínculos.** Em **Procedimento**, os medicamentos vinculados aos tipos selecionados aparecem uma vez por animal. **Adicionar medicamento** permite cadastrar o que foi aplicado fora dos vínculos configurados. [Fluxo de atendimento rápido](atendimento-rapido.md)
- **Unidades.** O modal aceita **mg/kg** com **mg/mL**, **UI/kg** com **UI/mL**, **mL/kg** direto e **mL** para volume fixo. **Simular** usa os dados da ficha aberta, a espécie, o sexo e o peso digitado. Procedimento usa o mesmo cálculo com o peso aferido na recepção.
- **Faixas.** Os limites são **A partir de** e **Abaixo de**. Ao ler uma faixa anteriormente inclusiva, o sistema desloca seu limite superior em 0,001 kg para conservar os pesos aceitos na regra original. O peso na recepção aceita até três casas decimais.
- **Precisão.** O cálculo mantém a fração exata. Quando a representação do volume exceder a precisão da tela, a equipe vê uma aproximação e registra a dose aplicada de forma manual.
- **Receita.** A definição por apresentação comercial continua pendente. O registro de um volume injetável no procedimento e a orientação de uso da receita partem de regras próprias.

## Catálogo e permissões

O catálogo pertence ao município selecionado pela administração global ou ao município da sessão para contas municipais. A tela **Medicamentos** dá acesso à consulta, e a ação **Configurar dosagens** permite salvar. O salvamento registra a versão e os parâmetros em auditoria.

| Rota autenticada | Uso |
| --- | --- |
| `GET /api/medication-settings` | Consulta o catálogo, as espécies, os procedimentos ativos e a permissão de edição. |
| `PUT /api/medication-settings/:id` | Salva a ficha com `version: null` na criação ou a versão atual na edição. HTTP 409 indica que a ficha foi alterada em outra sessão. |

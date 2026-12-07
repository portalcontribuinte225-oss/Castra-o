# Cadastro inicial do município Padrão

Na primeira inicialização de um banco vazio, o sistema cria o município **Padrão** com os dados abaixo. Use este documento como referência para conferir ou personalizar o cadastro pela tela com a conta Master.

## Município e gestor

| Campo | Valor |
| --- | --- |
| Município | Padrão |
| UF | SC |
| Situação | Ativo |
| CEP do endereço municipal | `88820-001` |
| Rua | Rua Paulino Búrigo |
| Bairro do endereço municipal | Centro |
| Órgão ou secretaria | FUNDAI |
| Número, complemento e contatos institucionais | Em branco |
| Brasão | [Imagem de referência](backend/src/data/default-municipality/crest.jpg) |
| Logo do órgão | [Imagem de referência](backend/src/data/default-municipality/department-logo.png) |
| Nome do gestor | Administrador Padrão |
| E-mail de login do gestor | `rodrigo@portalcontribuinte.com` |
| Setor do gestor | Gestão Municipal |
| Perfil do gestor | Administrador municipal |
| Grupo de permissões do gestor | Administração municipal |

O gestor é criado com o e-mail combinado. Os grupos de referência são **Administração municipal** e **Operação**.

## Bairros

Os bairros abaixo aparecem em **Configurações → Município → Bairros**. A lista também pode ser colada no formulário para cadastro em lote.

```text
Alto Alegre
Aurora
Barracão
Boa Vista
Campo Mãe Luzia
Centro
Coqueiros
Cristo Rei
Demboski
Esplanada
Esperança
Espigão
Jaqueline
Jardim Elizabete
Jardim Silvana
Jussara
Linha Anta
Linha Pasqualini
Linha Zilli
Liri
Lombas
Marili
Morro Bonito
Nossa Senhora de Fátima
Novo Caravaggio
Poço Oito
Poço Três
Ponto do Mato
Presidente Vargas
Primeiro de Maio
Raichaski
Rio Acima
Rio dos Anjos
Ronco D’água
Sanga Funda
Santa Cruz
São Rafael
Tereza Cristina
Vila Alvorada
Vila Nova
Vila São José
Vila São Pedro
```

## Espécies, raças e medicamentos

| Espécie | Raças |
| --- | --- |
| Canino | Shih Tzu, Pastor Alemão, Golden Retriever, Labrador Retriever, Poodle |
| Felino | Siamês, Persa, Maine Coon, Ragdoll, Angorá |

Os medicamentos são cadastrados pelo nome. Concentração, dosagens e vínculos com procedimentos ficam em branco.

- Xilazina
- Cetamina
- Fentanil
- Midazolam
- Penicilina
- Dipirona
- Maxican
- Enrofloxacina

## Documentos e tipos de solicitação

**Documento de identificação pessoal com foto** e **Comprovante de residência** ficam vinculados como opcionais a cada tipo gratuito abaixo.

- Castração
- Vacinação antirrábica
- Remoção de tumor
- Esterilização de animal de rua

As raças cadastradas ficam vinculadas aos quatro tipos. O número do microchip é preenchido em **Procedimento**.

## Agendas de 2027

### Agenda padrão

A Agenda padrão cobre **01/01/2027 a 31/12/2027**, com recorrência semanal de **segunda a quinta**, às **08h**, e **10 vagas por dia**.

### Buscão

O **Buscão** é cadastrado como mutirão. Cada data usa o bairro indicado como **Local de atendimento** e **`88820-001` como CEP do local da agenda**. Esse CEP é uma referência para apresentação e pode se repetir. As sextas ficam reservadas ao Buscão.

| Começa | Termina | Vagas |
| --- | --- | ---: |
| 08h | 10h | 10 |
| 10h | 12h | 10 |
| 12h | 14h | 10 |
| 14h | 16h | 10 |
| 16h | 18h | 10 |

Cada uma das 53 sextas-feiras tem **50 vagas**.

| Data | Bairro |
| --- | --- |
| 01/01/2027 | Centro |
| 08/01/2027 | Demboski |
| 15/01/2027 | Morro Bonito |
| 22/01/2027 | Aurora |
| 29/01/2027 | Aurora |
| 05/02/2027 | Novo Caravaggio |
| 12/02/2027 | Primeiro de Maio |
| 19/02/2027 | Novo Caravaggio |
| 26/02/2027 | Barracão |
| 05/03/2027 | Presidente Vargas |
| 12/03/2027 | Linha Anta |
| 19/03/2027 | Vila Nova |
| 26/03/2027 | Vila Nova |
| 02/04/2027 | Vila São Pedro |
| 09/04/2027 | Tereza Cristina |
| 16/04/2027 | Linha Zilli |
| 23/04/2027 | Jussara |
| 30/04/2027 | Linha Pasqualini |
| 07/05/2027 | Vila Nova |
| 14/05/2027 | Vila São Pedro |
| 21/05/2027 | Vila Nova |
| 28/05/2027 | Rio Acima |
| 04/06/2027 | Centro |
| 11/06/2027 | Boa Vista |
| 18/06/2027 | Jaqueline |
| 25/06/2027 | Novo Caravaggio |
| 02/07/2027 | Vila Alvorada |
| 09/07/2027 | Marili |
| 16/07/2027 | Jussara |
| 23/07/2027 | Jardim Silvana |
| 30/07/2027 | Vila Nova |
| 06/08/2027 | Lombas |
| 13/08/2027 | Vila Alvorada |
| 20/08/2027 | Linha Anta |
| 27/08/2027 | Aurora |
| 03/09/2027 | Vila São Pedro |
| 10/09/2027 | Coqueiros |
| 17/09/2027 | Nossa Senhora de Fátima |
| 24/09/2027 | Linha Zilli |
| 01/10/2027 | Linha Pasqualini |
| 08/10/2027 | Linha Anta |
| 15/10/2027 | Ronco D’água |
| 22/10/2027 | Ponto do Mato |
| 29/10/2027 | Cristo Rei |
| 05/11/2027 | Primeiro de Maio |
| 12/11/2027 | Espigão |
| 19/11/2027 | Poço Três |
| 26/11/2027 | Presidente Vargas |
| 03/12/2027 | Jaqueline |
| 10/12/2027 | Vila São José |
| 17/12/2027 | Ronco D’água |
| 24/12/2027 | Vila São José |
| 31/12/2027 | Morro Bonito |

# Configuração de medicamentos

A seção **Configurações → Medicamentos** usa um catálogo por município. Habilite o menu **Configurações** e a tela **Medicamentos** no grupo para permitir a consulta e a edição. Para aprovar regras salvas, habilite a ação **Aprovar dosagens** nessa tela. A aprovação registra o usuário da sessão e inclui o CRMV quando cadastrado.

| Rota autenticada | Uso |
| --- | --- |
| `GET /api/medication-settings` | Traz o catálogo, as espécies e raças ativas e a disponibilidade de aprovação na sessão. |
| `PUT /api/medication-settings/:id` | Salva uma ficha e suas regras. Usa `version: null` ao criar e a versão retornada pela API ao editar. |
| `POST /api/medication-settings/:id/approval` | Aprova regras em rascunho já salvas. Recebe `version` e `ruleIds`. |

A administração global seleciona o município pelo parâmetro `municipalityId`. As contas municipais operam no município da sessão. Edições concorrentes da mesma ficha são rejeitadas com HTTP 409.

Cada regra aplica uma **dose fixa** ou uma **dose proporcional ao peso**. O campo **Sugerir nos procedimentos** vincula o medicamento aos procedimentos ativos do município. A grade sugere o item uma vez por animal quando os vínculos e as regras aprovadas se aplicam. A equipe pode remover a sugestão ou informar um valor manual.

Alterar o método ou os parâmetros da regra a devolve para **Rascunho**. Alterar concentração, limites ou vínculos reabre as regras aprovadas do medicamento. A aprovação usa a autoria e o CRMV da sessão e é registrada em auditoria.

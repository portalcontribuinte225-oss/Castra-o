# Credenciamento e primeiro acesso

A confirmação do formulário público mostra o protocolo do credenciamento. A análise ocorre no painel interno e a decisão é definitiva. O indeferimento registra o parecer. Outro envio recebe um protocolo novo.

O deferimento cria a conta com os vínculos de município, setor e grupo **Credenciado**. O cadastro pode ser consultado em **Configurações → Usuários**. O titular seleciona o município no portal, abre **Entrar → Primeiro acesso**, informa o e-mail do credenciamento, recebe o código e define a senha. A área autenticada oferece **Meus dados** e a criação e consulta das próprias solicitações.

O código usa a finalidade existente **Primeiro acesso** em **Configurações → Integrações → E-mail**. O município precisa ter esse uso ativo e cota disponível. Os endpoints públicos de autenticação são `POST /api/auth/accredited-first-access` e `POST /api/auth/accredited-first-access/confirm`.

## Atualização dos bancos existentes

A [migração de credenciamento](../backend/src/db/sql/2026-12-06-accreditation-access.sql) prepara o protocolo, os vínculos e a finalidade de autenticação. Ela preserva a numeração emitida e interrompe a aplicação caso encontre credenciamentos sem município ou identificadores pendentes que conflitem entre si. A aplicação e a publicação devem ser coordenadas porque a versão anterior ainda permite registrar credenciamentos sem protocolo.

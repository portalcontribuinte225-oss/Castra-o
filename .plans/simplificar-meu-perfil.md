# Plano de implementação — Simplificar Meu perfil

## Origem

- Esboço do modal **Meu perfil** e proposta aprovados na conversa em 28/11/2026.
- Classificação `fullstack`. O modal terá uma única edição e o salvamento do perfil aceitará contatos e senha opcional.

## Resumo

**Meu perfil** reaproveita o formulário de dados do tutor. **Editar dados** libera os campos de cadastro e de senha. O CPF permanece disponível para leitura. **Salvar alterações** envia o cadastro e, se preenchida, a nova senha usando a sessão do tutor.

## Escopo

### Dentro do escopo

- Modal **Meu perfil**, formulário de edição e operação autenticada `PATCH /auth/tutor/profile`.
- Edição de nome completo, e-mail, telefone, CEP, UF, endereço completo, bairro e cidade.
- Troca opcional de senha no mesmo formulário, com renovação da sessão.

### Fora do escopo

- Primeiro acesso, recuperação de senha, troca obrigatória e alteração de senha da equipe.
- Configurações e templates de notificações, rotas de confirmação de contato para clientes existentes e navegação pública.

## Leitura de contexto

- `AGENT.md` define o isolamento municipal, as validações e o fluxo de publicação.
- `src/features/tutor-access/tutor-profile.tsx` contém o modal, os controles de contato e a troca de senha em um formulário separado.
- `src/features/tutor-data/tutor-fields.tsx` reúne os campos padronizados e as máscaras.
- `backend/src/services/auth/profile-handlers.js` já salva nome e endereço usando o titular autenticado e a versão do perfil.
- `backend/src/services/auth/session-handlers.js`, `auth-session.js` e `backend/src/repositories/auth-users.js` contêm a validação, o armazenamento de senha e a renovação da sessão.

## Impacto por área

### Frontend

- Mostrar os campos do cadastro e os dois campos de senha no modal de perfil. Exibir **Editar dados** ao abrir. Ao entrar em edição, exibir **Salvar alterações** e **Cancelar**.
- Usar o mesmo formulário para salvar os campos editados e a senha opcional. Exibir erros no modal e manter o rascunho disponível. Após sucesso, atualizar os dados exibidos e limpar os campos de senha.
- Reaproveitar os mecanismos do cliente de API para aceitar a sessão renovada e descartar respostas de uma sessão substituída.

### Backend

- Ampliar `PATCH /auth/tutor/profile` para receber também `email`, `phone` e `password` opcional. Usar a autorização do tutor, o escopo municipal e a versão do cadastro já verificados pela operação.
- Validar os dados, salvar o cadastro e a senha em uma transação e auditar os campos alterados. Reaproveitar o fluxo de armazenamento da senha e emissão da sessão. Quando a senha mudar, devolver a sessão renovada junto ao perfil atualizado.
- Ao substituir e-mail ou telefone, vincular o contato atualizado ao cadastro e retirar a confirmação do valor anterior. Atualizar destinos de avisos nas solicitações em andamento vinculadas ao tutor que já autorizaram avisos. Preservar os dados gravados nos requerimentos aceitos.

### Banco de dados

O esquema atual de `users` e `tutor_profiles` atende aos campos e à renovação da sessão.

> **Migrations não devem ser executadas sem confirmação explícita — o ambiente pode estar apontando para produção.**

### Infraestrutura e publicação

Usar o fluxo de build e entrega existente.

## Arquivos provavelmente afetados

- `src/features/tutor-access/tutor-profile.tsx`, `use-tutor-profile.ts`, `tutor-area.tsx`, `auth-types.ts`, `password-change-form.tsx` e `tutor-profile.test.tsx`.
- `src/features/tutor-data/tutor-fields.tsx`, `tutor-data.ts`, `src/api.ts` e `src/styles.css`.
- `backend/src/services/auth/profile-handlers.js`, `tutor-input.js`, `backend/src/repositories/tutor-profiles.js` e testes do perfil.
- `docs/tutor-access.md` para o comportamento do modal e o contrato de salvamento.

## O que será removido

- Botões e selos de confirmação de e-mail e telefone no perfil.
- Componente `tutor-contact-form.tsx`, estado de desafio e chamadas do frontend para envio, reenvio e confirmação de código pelo modal.
- Botão que abre a seção **Alterar senha**, formulário de senha separado do cadastro nesse modal e estado usado para alternar entre as seções.
- Props, tipos e estilos usados exclusivamente pelos controles removidos, após conferir seus consumidores.

## Estratégia de implementação

1. Reutilizar `TutorFields` no modal e concentrar o cadastro e os dois campos opcionais de senha em um único formulário.
2. Estender o salvamento existente com validação compartilhada, atualização transacional e suporte à sessão renovada.
3. Remover os controles substituídos e atualizar os testes e a documentação do perfil.

## Regras de negócio identificadas

- **Editar dados** libera nome, e-mail, telefone, endereço e os campos de nova senha. O CPF fica em leitura.
- Senha em branco preserva a senha atual. Para trocar a senha, **Nova senha** e **Confirmar nova senha** precisam coincidir. A sessão autenticada autoriza a troca no mesmo salvamento.
- **Salvar alterações** grava o cadastro, a nova senha ou ambos. **Cancelar** descarta a edição.

## Regras multi-tenant e segurança

- Resolver papel, tutor e município pela sessão autenticada. Recusar alterações de CPF e identificadores do titular, do município ou do vínculo no payload.
- Revalidar a sessão e a versão do cadastro ao salvar. Aplicar a política de senha já usada no projeto. Ao gravar nova senha, renovar a sessão atual e encerrar as anteriores.
- Registrar em auditoria os nomes dos campos alterados e a troca de senha. Excluir os valores cadastrais e credenciais da auditoria.

## Validações necessárias

- Normalizar e validar os contatos informados e reaproveitar as validações de nome e endereço.
- Conferir no formulário o preenchimento dos dois campos de senha e a correspondência entre eles quando houver intenção de troca. Validar a senha recebida no servidor.
- Tratar versão desatualizada com mensagem de recarregamento. Rejeitar todo o salvamento se a validação ou a transação falhar.

## Testes necessários

### Frontend

- Conferir a ação **Editar dados**, os campos de senha no mesmo modal, o CPF em leitura e o envio pelo único botão **Salvar alterações**.
- Exercitar salvar cadastro, cancelar edição e falha de validação da senha.

### Backend

- Testar cadastro sem troca de senha, troca apenas de senha e gravação dos dois em conjunto.
- Verificar rejeição de CPF editado, sessão inválida, tentativa de outro município e versão desatualizada.
- Conferir falha sem gravação parcial, auditoria e renovação da sessão após troca de senha.

### Conferência manual

- Abrir **Meu perfil**, editar e-mail e telefone, salvar e reabrir o modal. Repetir com os campos de senha preenchidos e confirmar que a sessão atual continua aberta.

## Comandos de validação sugeridos

```bash
npm run typecheck
npm test
node --test backend/test/*.test.js
npm run build
```

## Riscos e pontos de atenção

- A sessão aberta autoriza mudanças nos contatos de recuperação e na senha. A gravação deve revalidar o titular, o município e a sessão.
- Uma alteração concorrente pode tornar o rascunho desatualizado. Usar o controle de versão existente e tratar o conflito no modal.

## Perguntas em aberto

Nenhuma. O esboço do modal aprovado é a referência.

## Critérios de aceite

- Uma ação **Editar dados** habilita os campos editáveis. O CPF fica em leitura na tela e protegido na API.
- E-mail e telefone são gravados na edição do perfil. Os campos de nova senha ficam visíveis no mesmo modal.
- Um único **Salvar alterações** conclui a edição. Uma senha em branco permite salvar somente os dados. Se a senha mudar, o tutor continua na sessão renovada.

## Observações para a skill `implementar`

- Seguir `AGENT.md` e reutilizar os componentes, as validações e os mecanismos de sessão existentes.
- Deletar os controles substituídos e suas dependências exclusivas conforme a seção **O que será removido**.

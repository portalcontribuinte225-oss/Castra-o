# Escopo de Credenciamento, acesso e solicitações próprias

## Fluxo esperado

1. A pessoa escolhe o município, envia o formulário público como ONG ou protetor de animais e recebe o protocolo na confirmação.
2. A equipe abre o credenciamento no painel interno, confere os dados e registra uma decisão.
3. Se deferir, o sistema cria e vincula a conta. A pessoa pode iniciar **Entrar → Primeiro acesso**, confirmar o e-mail cadastrado e definir a senha. A conta permite criar e acompanhar as próprias solicitações de atendimento.
4. Se indeferir, o sistema registra o parecer e encerra o pedido. A pessoa pode enviar um novo credenciamento pelo formulário público e receber um novo protocolo.

## Formulário público e protocolo

- Validar e-mail obrigatório e CPF ou CNPJ quando preenchido, no formulário e no servidor. Apresentar erros de validação junto aos campos. Quando a falha for interna, apresentar uma mensagem simples e registrar um identificador de correlação no servidor.
- Bloquear, inclusive em envios simultâneos, outro credenciamento pendente com o mesmo e-mail, CPF ou CNPJ no mesmo município. Informar que já existe um pedido em análise. Os dados do pedido anterior ficam no painel interno.
- Preencher cidade e UF na consulta do CEP geral do município, inclusive quando a consulta retornar o endereço sem logradouro.
- Usar a sequência de protocolos já compartilhada com as solicitações de atendimento, por município e ano, no formato `#NNNNNN/AAAA`. Exibir o protocolo na confirmação pública, na grade e no modal.

## Análise interna

- Usar a grade de Solicitações como referência. Linha inteira clicável, cabeçalho fixo, rolagem interna e primeira coluna **Protocolo**. O endereço fica no modal.
- Usar filtros laterais de **Status**, **Tipo** e **Setor**, com contagens e atalho **Pendentes**. Paginar no servidor a partir de 30 registros, com opções de 50 e 100.
- Permitir deferir ou indeferir somente enquanto o pedido estiver **Pendente**. Exigir parecer no indeferimento. Se duas pessoas decidirem ao mesmo tempo, apenas uma decisão pode concluir. A outra recebe `409` com a mensagem **Credenciamento já analisado**.
- Abrir pedidos decididos em modo de consulta, mostrando decisão, parecer, responsável pela análise, data e hora e, quando deferido, a identificação da conta criada com acesso à ficha em **Configurações → Usuários**.

## Conta e acesso do credenciado

- Na aprovação, gravar na mesma transação a decisão, a conta e seus vínculos com o município, o credenciamento, o grupo **Credenciado** e o setor cadastrado para ONG ou protetor. Os vínculos devem aparecer em **Configurações → Usuários**, com indicação da origem da conta.
- Em caso de e-mail já cadastrado, informar o conflito e manter o pedido pendente para análise. A conta existente fica preservada.
- Iniciar a definição de senha pelo fluxo de primeiro acesso, solicitado pela própria pessoa e com verificação de identidade pelo canal existente. A senha é definida pelo titular.
- Limitar o acesso a **Meus dados** e às **próprias solicitações**, com verificação no backend da titularidade e do município.

## Dados existentes e limites da entrega

- Atualizar os bancos existentes, preservando os registros e as configurações. Se houver credenciamentos sem protocolo, atribuir números em ordem de criação usando a sequência compartilhada e preservando a numeração emitida.
- A análise do credenciamento fica no painel interno. A comunicação pública se limita à confirmação no formulário e à verificação iniciada pelo titular no primeiro acesso. Notificações, acompanhamento público de credenciamento, reabertura, Dashboard e Adoção ficam fora deste escopo.
- Usar dados fictícios e ambientes de teste para validar o fluxo. O caso da ONG Miau e Au pode ser reproduzido com dados novos para comprovar o bloqueio de uma segunda decisão.

## Critérios de aceite

- A confirmação pública mostra o mesmo protocolo exibido na grade e no modal interno.
- Envios inválidos mostram o campo a corrigir. Envios duplicados pendentes são bloqueados. Um novo envio após indeferimento gera outro protocolo.
- A aprovação cria a conta, grava os vínculos e aparece na lista de Usuários. Se a criação falhar, a decisão permanece pendente.
- Uma segunda decisão retorna `409`. O pedido decidido abre em modo de consulta.
- Uma conta aprovada consegue fazer o primeiro acesso, criar e consultar suas solicitações. As consultas a registros de outras pessoas ou municípios são bloqueadas.
- A grade mantém filtros, contagens e paginação coerentes quando o município ou o filtro muda.

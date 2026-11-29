# Padrão de mensagens e acesso à solicitação

Padronizar os avisos no SMS, e-mail e WhatsApp e consultar a solicitação pelo CPF. Os canais compartilham 12 finalidades. O e-mail e o WhatsApp também oferecem **Dados do tutor alterados**.

## 1. Catálogo de mensagens

| # | Título | Template na Meta |
|---|---|---|
| 1 | Solicitação registrada | `castracao_solicitacao_registrada` |
| 2 | Análise de documentos | `castracao_documentos_analisados` |
| 3 | Agendamento confirmado | `castracao_agendamento_confirmado` |
| 4 | Lembrete de procedimento | `lembrete_agendamento_procedimento` |
| 5 | Agendamento alterado | `castracao_agendamento_alterado` |
| 6 | Não comparecimento | `castracao_nao_comparecimento` |
| 7 | Atendimento concluído | `castracao_atendimento_concluido` |
| 8 | Solicitação indeferida | `castracao_solicitacao_indeferida` |
| 9 | Recuperação de senha | `castracao_codigo_recuperacao_senha` |
| 10 | Confirmação de contato | `castracao_codigo_confirmacao_contato` |
| 11 | Primeiro acesso | `castracao_codigo_acesso_solicitacao` |
| 12 | Contato alterado | `castracao_contato_alterado` |
| 13 | Dados do tutor alterados | `castracao_dados_tutor_alterados` |

- **Análise de documentos** usa um único template para os resultados da conferência.
- **Dados do tutor alterados** é o aviso de atualização do cadastro pela equipe. O template da Meta usa `{{1}}` para o nome do tutor.
- Os três códigos usam templates de autenticação da Meta, cada um com finalidade e ativação próprias. Na engrenagem, escolha a finalidade e associe as variáveis dos avisos ao texto aprovado na Meta.

## 2. Tela "Acompanhar solicitação"

- Pede **só o CPF**, sem protocolo.
- A pessoa escolhe receber o código de **Primeiro acesso** pelos canais habilitados para essa finalidade no município.
- O código vai só pelo canal escolhido, sem troca automática de WhatsApp para SMS.
- O código vai para o contato que está nas solicitações daquele CPF. Se elas tiverem contatos diferentes, o plano define qual recebe o código.
- Depois do código, aparecem só as solicitações com o contato que recebeu o código. A pessoa pode criar a senha, como hoje.
- Os limites de envio continuam valendo, agora contados por CPF. A resposta continua igual exista o CPF ou não.

## 3. O que sai

- **A tela "Acompanhar solicitação"** (protocolo + contato), com as rotas, o serviço e os testes dela. Ela só servia para quem escolheu receber avisos, e esses avisos já mantêm a pessoa informada.
- **O protocolo** como campo de consulta da solicitação.
- **A troca automática de WhatsApp para SMS** nessa tela.
- **O aviso separado de agendamento cancelado.** Use **Não comparecimento** para a ausência e **Solicitação indeferida** para o indeferimento do pedido.
- **O texto da opção "Não precisa"** na pergunta "Quer acompanhar esta solicitação?". Hoje ele diz "é só guardar o protocolo e consultar sua solicitação quando quiser". Passa a dizer que a pessoa consulta com o CPF.
- **Documentação e testes** que citem o que saiu.

## 4. Cadastro interno: conferir os avisos

Uma solicitação foi cadastrada pela equipe no painel (cadastro interno), e o e-mail de "Solicitação registrada" não chegou. Verificar se o cadastro interno dispara os avisos como o formulário público, em todos os canais e em todos os eventos. Corrigir o que bloquear o envio.

Pontos para conferir:
- O cadastro interno chama o disparo de avisos depois de salvar a solicitação.
- Ele pergunta e grava se a pessoa quer acompanhar a solicitação, com o contato escolhido.
- A mensagem está ativa no município e o template do e-mail está preenchido.
- O histórico de envio registra a tentativa e o motivo quando não envia.

## 5. Fora do sistema (fica com o administrador)

- **Meta** — sincronize os modelos, confira o vínculo e a ordem das variáveis e ative os templates aprovados para as finalidades da tabela. Use a engrenagem para vincular um modelo com nome ou ordem de variáveis diferente.
- **EmailJS** — informe o ID do modelo de cada aviso. Use um modelo para **Análise de documentos** e outro para **Dados do tutor alterados**.

## 6. Critérios de aceite

- As telas mostram as 12 finalidades comuns na mesma ordem. E-mail e WhatsApp também listam **Dados do tutor alterados**.
- O WhatsApp identifica a finalidade pelo nome da tabela ou pelo vínculo configurado.
- No WhatsApp, os três códigos são ligados e desligados separadamente.
- "Acompanhar solicitação" pede só o CPF, mostra os canais habilitados para **Primeiro acesso** e envia o código pelo canal escolhido.
- Uma solicitação do cadastro interno, com acompanhamento aceito e mensagem ativa, gera "Solicitação registrada" nos canais em que o envio é possível, como no formulário público.

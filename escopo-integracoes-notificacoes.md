# Escopo reutilizável de integrações e notificações

Implementar notificações por **WhatsApp Cloud API, SMSMais e EmailJS**, seguindo o método do Castração. Cada unidade administra quais avisos usa e tem um contrato de mensagens por canal. No outro sistema, substitua **município** pela unidade que isola os dados, como empresa, filial ou cliente.

## 1. Configuração e permissões

| Configuração | Escopo | O que guardar |
|---|---|---|
| Credenciais do WhatsApp | Por unidade | WABA ID, Phone Number ID, nome da variável do token e ativação do canal. O token fica nas variáveis do servidor, uma por conta da Meta |
| Credenciais do SMS | Plataforma | Token SMSMais nas variáveis do servidor; no banco, só a ativação geral |
| Conta do e-mail | Plataforma | Service ID, Public Key, Private Key (obrigatória) e endereço público do sistema, todos nas variáveis do servidor |
| Templates e avisos | Conforme o canal | IDs do EmailJS globais, vínculo do WhatsApp por unidade e textos de SMS definidos no código |
| Ativação por aviso | Por unidade e canal | Quais eventos podem enviar mensagens |
| Contrato de mensagens | Por unidade e canal | Limite mensal, início, fim, período de consumo e quantidade utilizada |

O **administrador da plataforma** administra credenciais, templates, testes e contratos. A equipe da unidade, com permissão para o canal, acompanha a cota e liga ou desliga os avisos da própria unidade. A API aplica essas permissões e o isolamento entre unidades.

Guardar os segredos das integrações nas variáveis de ambiente do servidor, nunca no banco nem em tela. Assim, quem entrar na conta do administrador não consegue trocar uma conta por outra e passar a receber os códigos enviados. O banco persistente guarda só o que não é segredo: ativações, IDs, vínculos, cotas e o nome da variável do token de cada unidade. A tela mostra apenas a prévia mascarada dos segredos e qual variável falta ou está inválida. No Castração, as variáveis são `SMS_TOKEN`, `EMAILJS_SERVICE_ID`, `EMAILJS_PUBLIC_KEY`, `EMAILJS_PRIVATE_KEY`, `APP_PUBLIC_URL` e uma `WHATSAPP_TOKEN_<NOME>` por conta da Meta. A tela só escolhe entre nomes com esse prefixo, e o servidor nunca lê outra variável por esse caminho.

## 2. Como configurar cada canal

### WhatsApp Cloud API

1. Na Meta, configure a conta WhatsApp Business e o número remetente. Crie no servidor uma variável `WHATSAPP_TOKEN_<NOME>` com o token permanente de usuário do sistema dessa conta; unidades da mesma conta usam a mesma variável. Na integração da unidade, informe **WABA ID** e **Phone Number ID** e escolha a variável do token.
2. Crie os templates na Meta, defina idioma e categoria e aguarde a aprovação. Use templates de autenticação para códigos. [Templates da Meta](https://developers.facebook.com/docs/graph-api/reference/whats-app-business-account/message_templates/)
3. Use **Sincronizar** no sistema para importar nome, idioma, status, texto e estrutura dos templates. O catálogo usa WABA ID. O envio usa Phone Number ID. [WhatsApp Business Platform](https://developers.facebook.com/documentation/business-messaging/whatsapp/overview)
4. Vincule o template a um aviso e mapeie `{{1}}`, `{{2}}` e demais posições conforme o texto aprovado. No Castração, `castracao_documentos_analisados` atende aos resultados da conferência. O template `castracao_dados_tutor_alterados` usa `{{1}}` para o nome do tutor. O nome reconhecido sugere o vínculo, e a configuração manual permite ajustar o mapeamento e ver a prévia.
5. Ative o template aprovado para aquele aviso. Ao ativar outro template para o mesmo aviso e unidade, substitua a seleção anterior. O teste administrativo do Castração usa o template ativo de **Agendamento confirmado** com dados fictícios e o número informado pelo administrador.

### SMSMais

1. Gere o token no painel do SMSMais e cadastre-o na variável `SMS_TOKEN` do servidor. O backend envia o token no cabeçalho `Authorization: Bearer`.
2. Use **Testar conexão / Consultar saldo** para validar o token do servidor com `GET /saldo`, sem ativar o canal. A ativação geral exige um token de produção aceito pelo SMSMais.
3. Defina um texto curto por aviso no código e mostre a prévia na tela. O Castração usa texto sem acentos, com até **160 caracteres**, e preenche valores como protocolo, data, local e código conforme o aviso.
4. Envie pelo `POST /send`, com telefone normalizado, texto e referência externa. Confira se o aceite devolvido corresponde ao destino, à referência e ao texto enviados. [API do SMSMais](https://smsmais.com/api-sms)

### E-mail com EmailJS

1. Conecte o serviço de e-mail no EmailJS e cadastre **Service ID**, **Public Key** e **Private Key** nas variáveis do servidor (`EMAILJS_SERVICE_ID`, `EMAILJS_PUBLIC_KEY` e `EMAILJS_PRIVATE_KEY`). A Private Key é obrigatória: sem ela, quem souber o Service ID e a Public Key consegue enviar pela conta. Nas configurações de segurança do EmailJS, habilite o acesso à API para aplicações de servidor e "Use Private Key".
2. Crie um template por aviso e configure o destinatário com `{{to_email}}`. Escreva o assunto e o texto fixo no EmailJS. Use apenas os campos daquele aviso no HTML. Por exemplo, **Solicitação registrada** pode usar `{{to_name}}` na saudação e `{{protocol}}` para exibir o protocolo. Consulte a lista de variáveis em cada aviso da integração. [Variáveis do EmailJS](https://www.emailjs.com/docs/user-guide/dynamic-variables-templates/)
3. Cole o **Template ID** no aviso correspondente. No Castração, esse ID é global, e cada unidade decide se ativa o aviso.
4. Envie pelo backend com `service_id`, `template_id`, `user_id` e `template_params`. Inclua `accessToken` quando usar a Private Key. Respeite o limite de uma requisição por segundo documentado pelo EmailJS. [API de envio do EmailJS](https://www.emailjs.com/docs/rest-api/send/)

## 3. Contratos e cotas

- Crie um contrato independente para cada combinação de **unidade e canal**. O limite mensal é um inteiro positivo. As datas de início e fim são opcionais e inclusivas.
- Mostre o consumo, o saldo e a vigência na tela. Use um fuso definido para fechar o mês. O Castração usa `America/Sao_Paulo`.
- Reserve **uma unidade por tentativa admitida**, antes da chamada ao fornecedor. Faça a checagem e o débito na mesma transação, com bloqueio por unidade e canal. Assim, duas tentativas simultâneas disputando a última unidade só permitem um débito.
- Um contrato ausente, fora da vigência, desativado ou com a cota esgotada bloqueia aquele canal. O saldo do fornecedor é verificado separadamente.
- Separe as ações de **alterar vigência**, **desativar o serviço** e **zerar o consumo do mês**. Para bloqueio imediato, use a desativação. Uma data final igual a hoje mantém a vigência até o fim do dia.
- No Castração, os testes administrativos de WhatsApp e SMS ficam fora da cota municipal e podem gerar envios reais no fornecedor. Consultas de configuração, disponibilidade e saldo também ficam fora da cota.

## 4. Disparo e histórico

O backend dispara o aviso depois de salvar a operação. Cada canal avalia em paralelo o consentimento, o contato disponível, a integração, o aviso ativo, o template aplicável e a cota. **Nenhum canal aguarda o resultado do e-mail para tentar enviar.**

O catálogo do Castração inclui solicitação registrada, confirmação e alteração de agenda, lembrete de procedimento, não comparecimento, atendimento concluído e solicitação indeferida. A **Análise de documentos** usa uma configuração para os resultados da conferência. **Dados do tutor alterados** está disponível por WhatsApp e e-mail.

Trate **códigos de segurança** separadamente dos avisos. Vincule cada código à finalidade, ao destino e à validade. Na recuperação de senha, envie pelo canal selecionado pela pessoa. Quando um fluxo de código por celular oferecer WhatsApp e SMS, mantenha a tentativa no mesmo número.

Registre evento, canal, data, resultado e motivo seguro no histórico. Use **Aceito pelo provedor** para `sent`. Reserve **Entregue** para uma confirmação de entrega. O Castração dispara após a gravação e registra o resultado, com proteção contra repetir avisos pela mesma transição de estado. Fila persistente e retentativas duráveis são decisões adicionais para o outro sistema.

## 5. Critérios de aceite

- Credenciais, vínculos, ativações e cotas sobrevivem a um deploy: as credenciais nas variáveis do servidor, o resto no banco.
- Nenhum segredo é gravado no banco nem editável em tela; a tela mostra só a prévia e qual variável corrigir.
- Cada unidade acessa somente suas configurações, contratos e histórico.
- Um aviso com três canais elegíveis tenta os três. Uma demora ou falha do e-mail permite que SMS e WhatsApp avancem.
- Um template do WhatsApp só pode ser ativado quando está aprovado, vinculado e compatível com as variáveis.
- Sem consentimento ou contato elegível, o aviso operacional fica bloqueado. Sem cota, o bloqueio se aplica ao canal correspondente.
- Dois envios simultâneos com uma unidade restante resultam em apenas uma tentativa admitida.
- O aviso **Análise de documentos** informa os resultados da conferência pelo mesmo template.

[Consultar a documentação do Castração](docs/tutor-access.md)

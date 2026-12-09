# Configurações

O menu segue a ordem de preparação do município. Em **Equipe e acessos**, cadastre os setores e grupos de permissão antes de vincular os usuários. Em **Solicitações**, cadastre os tipos de documentos antes de definir os documentos exigidos por tipo de solicitação.

Master e gestor têm acesso às operações municipais. A gestão de credenciais de integração e de contratos de mensagens é exclusiva do Master. A equipe operacional continua seguindo o grupo de permissões vinculado. Solicitações, Credenciamentos, Adoção e Registro de animais exigem um município ativo, definido pelo seletor para usuários globais e pela sessão para usuários municipais.

| Permissão | Telas que ela libera |
| --- | --- |
| Bairros | Município → Bairros |
| Classificação animal | Espécies e Raças |
| Configuração de solicitações | Tipos de documentos e Tipos de solicitação |
| Regras de agenda | Configuração de horários, vagas, locais e recorrência |

Esses acessos exigem o menu **Configurações** e um papel administrativo. Os grupos que já têm **Ambiente** recebem os quatro acessos equivalentes. Ao salvar o grupo, o sistema grava a seleção de cada acesso. A permissão do menu **Agenda** governa o uso do calendário operacional.

Tipos de solicitação, tipos de documentos e espécies são gravados ao confirmar **Salvar** no editor. Ao editar um tipo de documento, o mesmo salvamento atualiza os procedimentos que usam aquele documento.

A análise documental usa o provedor, o modelo e os critérios cadastrados para o município. Quando a IA municipal ou a análise daquele tipo de documento estiver desativada, o arquivo segue para conferência manual.

Em **Regras de agenda**, informe o CEP de oito dígitos no local de atendimento quando disponível. Nos mutirões, cada data tem seu próprio CEP. Em **Município → Bairros**, cadastre os nomes dos bairros.

## Cadastro fictício Padrão

Na primeira inicialização de um banco vazio, o servidor cadastra o Master quando configurado e prepara o Padrão com o gestor, os bairros, os catálogos, as imagens e as agendas. O serviço inicia depois que essa carga é concluída. Em bancos com dados operacionais, a inicialização preserva os cadastros existentes. Reinícios também preservam as alterações feitas pela tela.

Configure `DEFAULT_MUNICIPALITY_ADMIN_PASSWORD` para escolher a senha inicial do gestor. Se a variável estiver vazia, a senha é gerada sem ser exibida e o Master pode definir outra em **Equipe e acessos → Usuários**. O gestor troca a senha no primeiro acesso.

Em 2027, a Agenda padrão opera de segunda a quinta às 08h, com 10 vagas por dia. O Buscão opera às sextas com cinco faixas entre 08h e 18h e 10 vagas em cada faixa. Cada data do Buscão recebe um bairro sorteado e o CEP de referência `88820-001` no local da agenda. Documento de identificação pessoal com foto e comprovante de residência são opcionais nos quatro tipos de solicitação do cadastro inicial.

# Configurações

O menu segue a ordem de preparação do município. Em **Equipe e acessos**, cadastre os setores e grupos de permissão antes de vincular os usuários. Em **Solicitações**, cadastre os tipos de documentos antes de definir os documentos exigidos por tipo de solicitação.

O administrador padrão recebe todas as permissões municipais. O Master continua responsável pela edição dos contratos de mensagens. Para revisar os municípios existentes, `node backend/scripts/complete-municipal-admin-permissions.js` informa quais contas padrão precisam de ajuste. A execução com `--apply` exige autorização para o banco de destino. A atualização mantém o grupo original dos outros membros quando o administrador padrão compartilhava esse grupo.

| Permissão | Telas que ela libera |
| --- | --- |
| Bairros | Município → Bairros |
| Classificação animal | Espécies, Raças e Portes |
| Configuração de solicitações | Tipos de documentos e Tipos de solicitação |
| Regras de agenda | Configuração de horários, vagas, locais e recorrência |

Esses acessos exigem o menu **Configurações** e um papel administrativo. Os grupos que já têm **Ambiente** recebem os quatro acessos equivalentes. Ao salvar o grupo, o sistema grava a seleção de cada acesso. A permissão do menu **Agenda** governa o uso do calendário operacional.

Em **Integrações**, configure o canal do WhatsApp. Em **Menu da Central**, organize as opções que aparecem para o cidadão e os setores que as recebem.

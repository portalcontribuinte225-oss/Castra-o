# Contrato do endpoint — WhatsApp Flow "Solicitação de procedimentos – Proteção Animal"

- **Flow ID:** o do Flow publicado na Meta, informado no cartão "START e formulário" de cada município · **Flow JSON:** 7.3 · **data_api_version:** 3.0
- **Fonte da verdade:** `flow/flow_final.json`, colado sem mudanças no Flow da Meta. Os dados de exemplo (`__example__`) só aparecem na pré-visualização da Meta e repetem o que o servidor envia a um contato novo.
- **Quem envia:** só o START do WhatsApp, quando o cidadão escolhe "Solicitar procedimentos". Não há envio, sessão ou conclusão de teste: toda conclusão gera protocolo de verdade.
- **Princípio:** o Flow só coleta e mostra. Toda regra é decidida aqui, reaproveitando as funções do `POST /api/requests`.

---

## 0. Antes do Flow: o START

O START fica fora do Flow: o menu é uma mensagem de lista do WhatsApp, e o Flow só abre em "Solicitar procedimentos". Nada do START é criado na Meta. O ID do Flow é opcional no cartão "START e formulário": sem um Flow publicado, o START funciona do mesmo jeito e "Solicitar procedimentos" manda o link do portal.

```
Cidadão escreve para o número do município
  ├─ município inativo ──► "No momento este serviço de WhatsApp está indisponível..." (no máximo 1x a cada 24 h), sem atendimento
  ├─ atendimento aberto ──► a mensagem entra no atendimento (central)
  ├─ START desligado ─────► atendimento na Triagem
  └─ START ligado ────────► menu "Olá! Aqui é a Proteção Animal de <município>. Como podemos ajudar? ..."
        │  escreveu em vez de tocar numa opção ──► o menu chega de novo (só o mais novo vale)
        ├─ Solicitar procedimentos ──► mensagem com o botão "Iniciar solicitação" ──► Flow ──► protocolo
        │     ├─ sem Flow publicado ──► link do portal ("selecione <município> e escolha 'Solicitar procedimento'")
        │     ├─ escreve de novo sem concluir ──► menu de novo (pedir outra vez substitui o formulário antigo)
        │     └─ a Meta recusa o Flow ──► aviso + Triagem
        ├─ Acompanhar solicitação / Consultar microchip / Animais para adoção ──► link do portal
        └─ Falar com atendente ──► Triagem + "Pronto! Encaminhamos sua conversa para a nossa equipe, que vai responder por aqui."
```

As respostas do START saem só dentro da janela de 24 horas da última mensagem do cidadão: não gastam cota nem pedem modelo aprovado.

---

## 1. Regras gerais

### 1.1 Transporte e segurança (Data API 3.0)
| Item | Regra |
|---|---|
| Requisição | Corpo com `encrypted_flow_data`, `encrypted_aes_key`, `initial_vector`. Decifrar a chave AES com a chave privada RSA (OAEP, SHA-256); decifrar o payload com AES-GCM (tag de 16 bytes no fim). |
| Resposta | Cifrar o JSON com AES-GCM usando a mesma chave e o IV **invertido** (cada byte XOR `0xFF`), anexar a tag, codificar em Base64 e devolver como texto puro, HTTP 200. |
| Falha ao decifrar | HTTP **421** (o cliente baixa a chave pública de novo e repete). |
| `flow_token` inválido/expirado | HTTP **427**. O cliente mostra erro genérico e desativa o botão; o cidadão escreve de novo e escolhe "Solicitar procedimentos" no menu. |
| Assinatura inválida | HTTP **432**. |
| Tempo limite | **10 segundos** por requisição (erro `timeout_error` na Meta). Meta interna sugerida: responder em até 8 s. |
| Assinatura do token | `flow_token_signature` só existe com `data_api_version` ≥ 4.0. Este Flow usa 3.0, portanto ela **não** é enviada. |

### 1.2 `flow_token`
- Gerado pelo START **a cada envio** do Flow: 32 bytes aleatórios; o banco (`whatsapp_flow_sessions`) guarda só o hash SHA-256. Pedir o formulário de novo substitui o que não foi concluído: só o token mais novo abre.
- O registro do token guarda: `municipio_id` (resolvido pelo Phone Number ID que enviou a mensagem), **celular do destinatário** (a Meta não envia o telefone na requisição do Flow), rascunho/progresso, `criado_em` e `expira_em`.
- O celular da conversa vem com o DDI 55. O endpoint remove o 55 antes de validar, porque o sistema espera 11 dígitos com DDD e o 9.
- **Validade:** **72 h** (a Meta recomenda 2 a 3 dias). Depois disso, responder 427.
- Toda recusa (assinatura, chave, token desconhecido ou vencido) e toda resposta acima de 8 s ficam no log do servidor só com o motivo, nunca com dados da pessoa.
- Se a Meta recusar o envio do Flow (Flow bloqueado, despublicado ou indisponível), o cidadão recebe um aviso e a conversa vai para a Triagem da central de atendimento.
- O município precisa estar ativo. Se não estiver, o INIT devolve INDISPONIVEL.

### 1.3 Formato das respostas
```json
{ "screen": "<ID_DA_TELA>", "data": { ...todos os campos declarados no data da tela... } }
```
- Envie **todos** os campos declarados no `data` da tela de destino, com o tipo certo. O editor exige isso nas navegações (`navigate`); vale como regra de segurança também nas respostas.
- `data.error_message` (string) → a Meta mostra como aviso flutuante (snackbar). Usar junto com `aviso`.
- **Campos padrão de toda tela não terminal:**
  - `aviso` (string): faixa em negrito no topo. Nunca envie vazio; quando oculta, envie `"-"`, porque a Meta rejeita texto em branco.
  - `aviso_visivel` (boolean)
  - `botao` (string): rótulo do botão principal. Normal: "Continuar", "Salvar este animal", "Confirmar", "Enviar solicitação", "Concordo e enviar". **Em falha recuperável: "Tentar novamente".**
- Listas (`data-source`) precisam de **pelo menos 1 item**, mesmo quando o componente está oculto. Se não houver, envie `[{"id":"_","title":"-","description":""}]`.
- `error-message` de campo (TextInput/TextArea): **no máximo 30 caracteres** (limite da Meta). A mensagem completa vai em `aviso`.
- Datas sempre no formato `"YYYY-MM-DD"`.

### 1.4 Padrão "o cidadão nunca fica travado"
| Situação | Resposta do endpoint |
|---|---|
| Dependência interna lenta ou fora do ar | Mesma tela, campos digitados ecoados nos `init_*`, `aviso` = "Não conseguimos carregar agora. Toque em Tentar novamente.", `aviso_visivel` = true, `botao` = "Tentar novamente". O botão repete a mesma ação. |
| Pendência de validação | Mesma tela, dados ecoados, `err_<campo>` curto + `aviso` com a mensagem do site. |
| Timeout ou 5xx do lado da Meta | A Meta mostra o próprio erro e o cidadão toca no botão de novo. Não dá para personalizar. **Evitar:** nada demorado no caminho síncrono. |

Mensagens do site, para usar em `aviso`:
- "Informe um CPF válido."
- "Informe o celular completo, com DDD e o 9: (00) 00000-0000."
- "Escolha ao menos um procedimento do animal N."
- "Escolha uma data com vagas suficientes para todos os animais."

### 1.5 Mapeamento de valores (Flow → `POST /api/requests`)
| Campo do Flow | Valor recebido | Gravar como |
|---|---|---|
| `tutorship` | `animal_com_tutor` / `animal_sem_tutor` | igual |
| `sex` | `Macho` / `Fêmea` | igual |
| `breedType` | `Definida` / `Indefinida` | igual |
| `breedDescription` / `breedDescription_texto` | id da lista / texto livre | `breedDescription` (só com `Definida`) |
| `neighborhood` / `neighborhood_texto` | id da lista / texto (até 120) | `neighborhood` |
| `food` | `sim` / `nao` | `Ração` / `Diversos` |
| `dewormed`, `vaccinated`, `illnessHistory` | `sim` / `nao` / vazio | `sim` → `"Sim"`, `nao` → `"Não"`, vazio → `""` (texto, como no site) |
| `requestTypeIds` | array de strings (ids) | igual |
| `schedule` | `"YYYY-MM-DD"` | igual |
| `cpf` | 11 dígitos (o JSON exige `^[0-9]{11}$`) | validar os dígitos verificadores |
| Procedimento cobrado | — | o valor continua em `fee`, como no site. No Flow aparece só "Gratuito" ou "Com taxa municipal". |

### 1.6 Mídia (PhotoPicker / DocumentPicker)
Cada arquivo chega como item de array:
```json
{ "media_id": "…", "cdn_url": "https://…", "file_name": "comprovante.pdf",
  "encryption_metadata": { "encrypted_hash": "…", "iv": "…", "encryption_key": "…", "hmac_key": "…", "plaintext_hash": "…" } }
```
Para decifrar:
1. Baixar `cdn_url` (o arquivo é o ciphertext com os 10 primeiros bytes do HMAC-SHA256 no fim).
2. Conferir que o SHA-256 do arquivo baixado é igual a `encrypted_hash`.
3. Calcular o HMAC-SHA256 de (iv + ciphertext) com `hmac_key` e comparar os 10 primeiros bytes.
4. Decifrar com AES-256-CBC usando `iv` e remover o padding PKCS#7.
5. Conferir que o SHA-256 do resultado é igual a `plaintext_hash`.

Observações:
- O arquivo fica no CDN da Meta por **até 20 dias**. Baixar logo e guardar no storage do sistema.
- A Meta não garante que o arquivo seja seguro: validar o tipo real e passar antivírus.
- O PhotoPicker **não** restringe tipo de arquivo. Validar png/jpeg/gif/webp aqui.

---

### 1.7 Seta voltar (BACK) — regra da Meta
- O `refresh_on_back` vale para a tela que a pessoa **deixa**. Neste Flow ele está em ANIMAL, AGENDA, DOCUMENTO e DOC_REVISAO.
- O pedido chega com `action: "BACK"` e `screen` = a tela deixada. O `screen` (e o `data`) podem vir vazios: nesse caso vale a última tela respondida pelo endpoint.
- A resposta é a **tela anterior**, uma rota do `routing_model` percorrida ao contrário, com os dados atualizados: ANIMAL → AVISOS; AGENDA → ANIMAL (lista); DOCUMENTO → FOTO; DOC_REVISAO → DOCUMENTO.
- Fonte: [Flow JSON — refresh_on_back](https://developers.facebook.com/docs/whatsapp/flows/reference/flowjson) e [Implementing Endpoint](https://developers.facebook.com/docs/whatsapp/flows/guides/implementingyourflowendpoint).
- A documentação não diz se recarregar a mesma tela (↺) empilha uma nova entrada no histórico do voltar. Conferir no teste real.

## 2. Ações por tela

Legenda: **→** tela devolvida em caso de sucesso; **↺** mesma tela recarregada.

### 2.0 `ping` (saúde)
- Recebe: `{ "action": "ping" }`
- Devolve: `{ "data": { "status": "active" } }`

### 2.0b Notificação de erro da Meta
- Recebe: `action` (`INIT` ou `data_exchange`), `screen`, `flow_token`, `data.error`, `data.error_message`. A Meta envia isso quando a nossa resposta anterior foi inválida.
- Devolve: `{ "data": { "acknowledged": true } }`, e registrar em log para correção.

### 2.1 `INIT` (abertura e retomada)
- **Recebe:** `action: "INIT"`, `flow_token`.
- **Lógica:**
  1. Token inválido ou expirado → HTTP 427.
  2. Município inativo ou sem procedimentos ativos (sem denúncia) → **INDISPONIVEL**.
  3. Há progresso salvo → devolver **a última tela** com todos os `init_*` preenchidos. *Retomar numa tela que não é a de entrada ainda não foi testado. Se a Meta recusar, devolver INICIO com `aviso` "Continuando de onde você parou."*
  4. Senão → **INICIO**.
- **INICIO.data:** `intro` (string, com o nome do município), `init_tutorship` (string), `aviso`, `aviso_visivel`, `botao` = "Continuar".
- **INDISPONIVEL.data:** `mensagem` (string), `contato_texto` (string, com o contato do município).

### 2.2 INICIO · `data_exchange` `acao: "inicio_continuar"`
| Recebe | Tipo |
|---|---|
| `tutorship` | string |

- `animal_com_tutor` → **TUTOR**. O `init_phone` vem com o celular da conversa, editável.
- `animal_sem_tutor` → **AVISOS** com `sem_tutor` = true.
- Se a resposta sobre o tutor mudou em relação ao progresso salvo: zerar a resposta dos avisos. Na prática, enviar `init_notify` sem seleção (*pendência de teste: string vazia em `init-value` de rádio; se a Meta recusar, usar o id oposto e avisar em `aviso`*) e `quer_avisos` = false.
- Sem tutor: descartar nome, CPF e endereço do progresso.

**TUTOR.data:** `aviso`, `aviso_visivel`, `botao`, `init_tutor`, `init_cpf`, `init_phone`, `init_email`, `init_cep`, `init_address`, `init_neighborhood`, `init_neighborhood_texto`, `init_city`, `init_state` (todos string), `bairros` (array de {id,title,description}), `bairro_lista_visivel` (bool), `bairro_texto_visivel` (bool), `err_tutor`, `err_cpf`, `err_phone`, `err_email`, `err_cep` (string, até 30 caracteres; `""` quando não há erro).

### 2.3 TUTOR · `acao: "tutor_buscar_cep"` ↺ e `acao: "tutor_continuar"`
| Recebe | Tipo |
|---|---|
| `tutor`, `cpf`, `phone`, `email`, `cep`, `address`, `neighborhood`, `neighborhood_texto`, `city`, `state` | string (as opcionais podem vir vazias) |

- **`tutor_buscar_cep`** ↺ TUTOR: consultar o CEP e devolver `init_address`, `init_neighborhood` ou `init_neighborhood_texto`, `init_city`, `init_state`, ecoando o resto. CEP não encontrado → `err_cep` = "CEP não encontrado" e mantém os campos.
- **`tutor_continuar`**:
  - Pendências (nome de 2 a 160 caracteres, CPF válido, celular com 9, e-mail válido se informado, UF com 2 letras, bairro da lista se o município tiver bairros) ↺ TUTOR com os `err_*` e o `aviso`.
  - OK → **AVISOS** com `sem_tutor` = false.

**AVISOS.data:** `aviso`, `aviso_visivel`, `botao`, `sem_tutor` (bool), `quer_avisos` (bool), `init_notify`, `init_contato_phone`, `init_contato_email`, `err_contato_phone`, `err_contato_email` (string).

### 2.4 AVISOS · `acao: "avisos_continuar"`
| Recebe | Tipo |
|---|---|
| `notify` | `avisos_sim` / `avisos_nao` |
| `phone`, `email` | string. Só são preenchidos quando não há tutor. |

- `avisos_nao` → os contatos **não** são enviados ao pedido.
- `avisos_sim` + sem tutor → exige ao menos um contato válido. Se faltar ↺ AVISOS com `err_*` e o `aviso` "Informe ao menos um contato válido."
- `avisos_sim` + com tutor → usa o celular e o e-mail da tela TUTOR.
- OK → **ANIMAL** em modo formulário: Animal 1, com os catálogos.

**ANIMAL.data:**
| Campo | Tipo | Observação |
|---|---|---|
| `aviso`, `aviso_visivel`, `botao` | string/bool/string | `botao`: "Salvar este animal" (formulário) ou "Confirmar" (lista) |
| `modo_form` | bool | true = formulário de um animal; false = lista + ações |
| `titulo_animal` | string | "Animal 2", "Editando animal 1"… |
| `procedimentos` | array {id,title,description} | só os ativos do município, sem denúncia. `description` = "Gratuito" ou "Com taxa municipal". Até 20 itens (limite da Meta). |
| `especies`, `racas`, `portes`, `bairros` | array {id,title,description} | `portes.description` = faixa de peso. Raças: ligadas aos procedimentos escolhidos e filtradas pela espécie; sem ligação, vale o catálogo da espécie. |
| `raca_visivel` | bool | true quando `breedType` = Definida. O próprio Flow alterna isso no clique (update_data). |
| `raca_lista_visivel` / `raca_texto_visivel` | bool | lista ou texto livre de raça |
| `bairro_lista_visivel` | bool | true = Dropdown obrigatório; false = texto obrigatório (até 120) |
| `init_requestTypeIds` | array de string | |
| `init_species`, `init_sex`, `init_breedType`, `init_breedDescription`, `init_breedDescription_texto`, `init_size`, `init_neighborhood`, `init_neighborhood_texto`, `init_name`, `init_coat`, `init_age`, `init_dewormed`, `init_vaccinated`, `init_illnessHistory`, `init_food` | string | |
| `lista_texto` | string (markdown) | "1. **Pipoca** · Cão · Castração" |
| `acoes` | array {id,title,description} | ver 2.6 |
| `animais` | array {id,title,description} | para "Qual animal?" (editar/remover) |

**Limites:**
- Até **20 procedimentos** (limite do CheckboxGroup).
- O Dropdown de bairros aceita até 200 itens. **Acima de 200 bairros**, usar o texto livre (`bairro_lista_visivel` = false); o servidor confere o texto contra a lista cadastrada. A mesma regra vale para o bairro da tela TUTOR (`bairro_lista_visivel` / `bairro_texto_visivel`).

### 2.5 ANIMAL (formulário) · `animal_procedimentos` ↺, `animal_especie` ↺, `animal_salvar`
Recebe o animal inteiro: `requestTypeIds` (array), `species`, `sex`, `breedType`, `breedDescription`, `breedDescription_texto`, `size`, `neighborhood`, `neighborhood_texto`, `name`, `coat`, `age`, `dewormed`, `vaccinated`, `illnessHistory`, `food`.

- **`animal_procedimentos`** (disparado a cada marcar/desmarcar) ↺ ANIMAL com `racas` recalculadas. Se a raça escolhida saiu da lista, limpar `init_breedDescription`. Se o pedido já tinha documentos ou declaração (o cidadão voltou com a seta), **descartar os anexos e o aceite** e avisar: "Os procedimentos mudaram. Os documentos e a declaração precisarão ser refeitos."
- **`animal_especie`** ↺ ANIMAL com `racas` da nova espécie e **raça limpa**.
- **`animal_salvar`**:
  - Pendências (1 a 10 procedimentos, espécie, sexo, tipo de raça, porte, bairro) ↺ formulário com `aviso` (ex.: "Escolha ao menos um procedimento do animal 2.").
  - OK → grava o animal no progresso e ↺ ANIMAL em **modo lista**.
- **Limites:** até 20 procedimentos no CheckboxGroup. Com mais de 200 bairros, o campo vira texto livre e o servidor confere o texto contra a lista cadastrada. Um bairro que não confere ↺ formulário com `aviso`.

### 2.6 ANIMAL (lista) · `acao: "animal_lista"`
| Recebe | Tipo |
|---|---|
| `escolha` | id da ação |
| `animal` | id do animal (só para editar/remover) |

Ações que o endpoint oferece em `acoes`:
| id | Mostrar quando | Efeito |
|---|---|---|
| `adicionar` | menos de 25 animais | ↺ formulário em branco |
| `repetir` | menos de 25 animais | ↺ formulário com espécie, porte, raça, bairro e procedimentos do último animal |
| `aplicar_todos` | 2 ou mais animais | copia os procedimentos do Animal 1 para todos; ↺ lista com `aviso`. Descarta documentos e declaração, se houver. |
| `editar` | sempre | exige `animal`; ↺ formulário com os dados dele |
| `remover` | sempre | exige `animal`; ↺ lista |
| `continuar` | sempre | ≥ 1 animal válido → **AGENDA** |

- `editar` ou `remover` sem `animal` ↺ lista com o `aviso` "Escolha qual animal."
- **BACK saindo da ANIMAL** (seta na tela ANIMAL): devolver **AVISOS** (a tela anterior). Ver 1.7.

**AGENDA.data / REAGENDAR.data:**
| Campo | Tipo |
|---|---|
| `aviso`, `aviso_visivel`, `botao` | string/bool/string |
| `meses` | array {id:"YYYY-MM", title, description} |
| `init_mes` | string |
| `calendario_visivel` | bool. Também torna a data obrigatória. |
| `min_date`, `max_date` | `"YYYY-MM-DD"`: mês escolhido + 2 meses, sem dias passados |
| `datas_indisponiveis` | array de `"YYYY-MM-DD"`: todos os dias sem vaga para TODOS os animais |
| `init_schedule` | string |
| `mutiroes_texto`, `mutiroes_visivel` | string/bool. O CalendarPicker não tem marcação por dia; os mutirões aparecem num texto acima do calendário. |
| `locais` | array {id: scheduleOccurrenceKey, title: local, description: "08:00 · 12 vagas"} |
| `locais_visivel` | bool. Só quando a data tem mais de um local; também torna o local obrigatório. |
| `sem_vagas_visivel`, `sem_vagas_texto`, `contato_texto` | bool/string/string |

### 2.7 AGENDA · `agenda_mes` ↺, `agenda_data` ↺, `agenda_continuar`
| Recebe | Tipo |
|---|---|
| `mes` | "YYYY-MM" |
| `schedule` | "YYYY-MM-DD" |
| `scheduleOccurrenceKey` | string, pode vir vazio |

- **`agenda_mes`** ↺ com a janela recalculada.
- **`agenda_data`** ↺. Se a data tiver mais de um local: `locais_visivel` = true. Se tiver um só: o local fica implícito.
- **Sem vagas na janela:** `calendario_visivel` = false, `sem_vagas_visivel` = true, `sem_vagas_texto` = "No momento não há datas com vagas para todos os animais.", e `aviso` = "Escolha outro mês acima ou, para diminuir os animais, toque na seta ← e remova algum na lista."
- **Município sem nenhuma data:** igual ao caso anterior, com `contato_texto`. `agenda_continuar` → **INDISPONIVEL** com o contato.
- **`agenda_continuar`**: data sem vagas suficientes ↺ com o `aviso` "Escolha uma data com vagas suficientes para todos os animais." OK → **FOTO**. O horário é o primeiro com vagas e é atribuído pelo sistema.
- **BACK saindo da AGENDA**: devolver **ANIMAL em modo lista** atualizado (sem animais, o formulário). Ver 1.7.

**FOTO.data:** `aviso`, `aviso_visivel`, `botao`.

### 2.8 FOTO · `acao: "foto_continuar"`
| Recebe | Tipo |
|---|---|
| `animal_photo` | array de mídia (0 ou 1 item) |

- Foto inválida (tipo ou mais de 5 MB) ↺ com `aviso`. Sem foto é permitido.
- Há documentos exigidos pelos procedimentos → **DOCUMENTO** (primeiro documento). Nenhum → **DECLARACAO**.

**DOCUMENTO.data:** `aviso`, `aviso_visivel`, `botao`, `doc_id` (string), `doc_titulo` (string, até 80 caracteres: "Documento 2 de 4: <nome>"), `doc_descricao` (string, até 300: "Obrigatório. PDF, JPG ou PNG, até 5 MB."), `doc_erro` (string), `pode_pular` (bool: true só para documento opcional).

**Formatos aceitos dos documentos:** PDF, JPEG e PNG (os mesmos que o servidor aceita). O `doc_descricao` deve citar só esses formatos, ou um subconjunto deles quando o documento exigir menos.

> Os seletores (DOCUMENTO `documento` e DOC_REVISAO `novo_documento`) estão fixos em mínimo 1 (revisão: 0), máximo 1 e 12 MB, com tipos **PDF/JPEG/PNG** (`application/pdf`, `image/jpeg`, `image/png`). A Meta **não aceita** mínimo dinâmico. Formato e tamanho por documento são validados aqui. Aparelhos antigos podem deixar escolher outro tipo, então rejeitar qualquer coisa fora de PDF/JPEG/PNG.

### 2.9 DOCUMENTO · `doc_continuar` e `doc_pular`
| Recebe | Tipo |
|---|---|
| `documentId` | string |
| `documento` | array de mídia (1 item) |

- **Análise dentro do tempo** (orçamento sugerido: 5 s):
  - confirmado → próximo documento;
  - recusado ou "Não parece ser este documento" ↺ mesma tela com `doc_erro` + `aviso` com o motivo, para anexar outro.
- **Análise lenta ou indisponível:** marcar "para conferência da equipe", seguir para o próximo e terminar a análise de forma assíncrona.
- Formato fora de PDF/JPEG/PNG, ou fora do exigido para aquele documento, ou tamanho acima do limite ↺ com o motivo.
- **`doc_pular`** (só documento opcional) → próximo.
- Ao acabar a lista → **DOC_REVISAO**.
- Limites do servidor: no máximo 20 anexos e 16 MB no total. Estouro ↺ com `aviso`.
- **BACK saindo do DOCUMENTO**: devolver **FOTO**. Ver 1.7.

**DOC_REVISAO.data:** `aviso`, `aviso_visivel`, `botao`, `enviados_texto` (markdown, "1. **Nome** · confirmado / para conferência da equipe / opcional não enviado"), `documentos` (array {id,title,description}), `novo_doc_descricao` (string), `novo_doc_erro` (string).

### 2.10 DOC_REVISAO · `acao: "doc_revisao_continuar"`
| Recebe | Tipo |
|---|---|
| `trocar_documento` | id ou vazio |
| `novo_documento` | array de mídia (0 ou 1 item) |

- Sem troca → **DECLARACAO**.
- Troca + arquivo → analisa (mesmas regras de 2.9) ↺ lista atualizada.
- Troca sem arquivo ↺ com o `aviso` "Anexe o novo arquivo para trocar."
- **BACK saindo da DOC_REVISAO**: devolver **DOCUMENTO** com o documento pendente (ou o último, se todos foram respondidos). Ver 1.7.
- Ao reabrir a DOC_REVISAO, se um documento novo passou a ser exigido, ele aparece em `documentos` com a descrição "falta enviar".

**DECLARACAO.data:** `aviso`, `aviso_visivel`, `botao` = "Enviar solicitação", `resumo` (markdown: tutor, animais, data/local, documentos), `declaracao_texto` (string até 4096, com o nome do município).
**DECLARACAO_TEXTO.data:** `aviso`, `aviso_visivel`, `botao`, `texto`. Na abertura, vêm pela navegação local (OptIn de DECLARACAO), sem chamar o endpoint, com `aviso` = "-" e `aviso_visivel` = false. Quando o endpoint recarrega a tela, ele envia os quatro campos.

### 2.11 Envio final · `acao: "enviar"` (DECLARACAO ou DECLARACAO_TEXTO)
| Recebe | Tipo |
|---|---|
| `declarationAccepted` | boolean |

- Monta o payload do `POST /api/requests` a partir do progresso e chama a mesma função do site. O pedido é gravado com a origem `WHATSAPP`.
- **Sucesso** → **CONCLUIDO** com `protocolo` ("000001/AAAA") e `protocolo_texto` ("Protocolo oficial: 000001/AAAA"). Encerrar o progresso do token.
- **Vagas esgotadas ou ocorrência alterada** → **REAGENDAR** com a agenda atualizada e o `aviso` explicando. O resto do pedido é mantido.
- **Outra pendência** (procedimento ou documento desativado no meio do caminho) ↺ **a tela de onde o envio saiu** (DECLARACAO, DECLARACAO_TEXTO ou REAGENDAR; identificar pelo `screen` da requisição), com o `aviso` dizendo **qual tela corrigir** e "toque na seta ← até lá". Nunca devolver uma tela anterior à de origem: a Meta recusa a transição (`invalid-screen-transition`). Ao voltar, a tela ANIMAL (saindo da AGENDA) e a DOCUMENTO (saindo da DOC_REVISAO) chegam atualizadas pelo endpoint; as demais voltam como estavam e são conferidas de novo ao avançar.
- **Falha recuperável** (serviço interno fora do ar) ↺ a tela de origem, com `aviso` = "Não conseguimos carregar agora. Toque em Tentar novamente." e `botao` = "Tentar novamente".
- Enviado por DECLARACAO_TEXTO: ao recarregar essa tela, devolver também `texto` (o texto da declaração) e `botao` = "Concordo e enviar" (ou "Tentar novamente").
- Envio repetido do mesmo token (duplo toque): idempotente. Devolver o mesmo protocolo.

### 2.12 REAGENDAR · `reagendar_mes` ↺, `reagendar_data` ↺, `reagendar_continuar`
- Mesmas regras de 2.7. `reagendar_continuar` grava a nova data e **refaz o envio** (2.11).
- Sem vaga de novo ↺ com datas atualizadas.
- **Outra pendência** no reenvio ↺ **a própria REAGENDAR** com o `aviso` dizendo qual tela corrigir pela seta ←. Nunca voltar para DECLARACAO. Falha recuperável ↺ REAGENDAR com "Tentar novamente".
- Município sem nenhuma data → **INDISPONIVEL** com o contato.

### 2.13 Terminais
- **CONCLUIDO:** o botão "Concluir" executa `complete` com o payload `{ "protocolo": "…" }`. Chega ao **webhook de mensagens** como `nfm_reply.response_json` (inclui `flow_token`). O pedido já foi gravado em 2.11; o webhook só registra o fechamento e pode mandar a mensagem de resumo no chat.
- **INDISPONIVEL** (`success: false`): o botão "Fechar" executa `complete` com `{ "status": "indisponivel" }`.

---

## 3. Mapa de rotas (routing_model salvo)
```
INICIO → TUTOR | AVISOS | INDISPONIVEL
TUTOR → AVISOS
AVISOS → ANIMAL
ANIMAL → AGENDA
AGENDA → FOTO | INDISPONIVEL
FOTO → DOCUMENTO | DECLARACAO
DOCUMENTO → DOC_REVISAO
DOC_REVISAO → DECLARACAO
DECLARACAO → DECLARACAO_TEXTO | REAGENDAR | CONCLUIDO
DECLARACAO_TEXTO → REAGENDAR | CONCLUIDO
REAGENDAR → CONCLUIDO | INDISPONIVEL
```
Qualquer outra transição devolvida pelo endpoint gera o erro `invalid-screen-transition`. Recarregar a mesma tela (↺) é sempre permitido.

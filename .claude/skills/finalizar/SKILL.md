---
name: finalizar
description: Revisa, valida e cria o commit local em main. Apresenta opções numeradas para publicar no Render ou manter o commit local. Use após implementar ou quando o usuário pedir para finalizar a entrega.
---

# Finalizar localmente

A chamada de `finalizar` autoriza a revisão, as validações e o commit local em `main`. A publicação exige que o usuário escolha a opção **1** depois de ver o commit preparado.

## Revisão técnica e commit

1. **Confira a entrega.** Use `git status --short --branch` e confirme que a branch é `main`. Identifique a tarefa, seus arquivos e o plano relacionado. Confira alterações locais, conteúdo no índice e commits pendentes.
2. **Revise tecnicamente.** Compare as mudanças com o plano e o `AGENT.md`. Procure regressões, código morto, duplicação, imports sem uso, logs de depuração, TODOs temporários e alterações fora do escopo. Confira lockfiles, dependências, configurações, permissões e migrations quando afetados. Mantenha segredos, chaves, certificados e `.env` fora do commit. Siga a autorização específica do `AGENT.md` para migrations.
3. **Valide a versão que será publicada.** Para alterações de código, siga a seção [Qualidade e validação](../../../AGENT.md#qualidade-e-validação) do `AGENT.md`. Para uma entrega somente de documentação, confira o diff com `git diff --check`. Em caso de falha, informe qual validação falhou e preserve o trabalho local.
4. **Crie o commit local após a aprovação das validações.** Use `git add -- <arquivos da entrega>` e confira o índice com `git diff --cached`, `git diff --cached --check` e `git diff --cached --name-only`. Limite o commit aos arquivos revisados e preserve alterações de outras tarefas. Use Conventional Commits em inglês e cite o plano no corpo, quando houver.

Se o commit da entrega já existir, revise os commits a enviar usando `git log --oneline origin/main..HEAD` e o diff correspondente. Confirme que a entrega foi validada antes de apresentar as opções. Se a entrega estiver sincronizada, informe o estado.

## Escolha de publicação

Informe o hash local e o resultado das validações. Se houver outros commits pendentes no mesmo push, liste-os na mesma resposta. Apresente as opções e aguarde a escolha.

> Commit `abc1234` criado na `main` local. Validações aprovadas.
>
> 1. **Enviar para produção** — faz o push e aciona o Render.
> 2. **Manter apenas local** — encerra com o commit salvo.

- **Opção 1.** Confirme que a ponta da `main` e os commits pendentes são os apresentados ao usuário. Se o conjunto mudou, revise e valide a nova entrega e reapresente as opções. Com a entrega confirmada, execute `git push origin main` e informe o hash enviado ao Render. Verifique o deploy apenas se o usuário pedir.
- **Opção 2.** Encerre com o hash salvo localmente.

Em caso de conflito ou push recusado, informe o motivo e preserve o trabalho local. Reserve `[skip render]` para pedidos explícitos de envio somente ao GitHub.

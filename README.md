# ZoomWeek

Kanban pessoal e visão semanal (hoje + 5 dias) com backlog Keep.

## Publicação
1. Crie o repositório público `zoomweek/zoomweek.github.io`. Envie `index.html` e `sync.js` à raiz da branch main.
2. Ative GitHub Pages em Settings → Pages → Deploy from a branch → main / (root).
3. No Firebase (taskly-d8533), ative Authentication → Google e adicione `zoomweek.github.io` em Authentication → Settings → Authorized domains.
4. Em Realtime Database → Rules, aplique apenas as regras de `database.rules.json` se esse banco for dedicado ao ZoomWeek; se já houver outros dados/regras, integre o caminho users/$uid/board sem apagar regras existentes.
5. Abra o site em HTTPS e entre com o Google.

## Dados e sincronização
Cada conta tem um quadro em `users/{uid}/board`. O quadro inclui listas, cards, configurações e Keep. A revisão é incrementada em transações condicionais; o listener atualiza as outras sessões. Conflitos mantêm as alterações locais na sessão; exporte um backup antes de carregar a versão do servidor. Alterações não confirmadas ficam apenas nesta aba: aguarde a indicação de sincronização antes de fechar.

Para migrar um quadro antigo, exporte o JSON do Prisma Kanban e importe no ZoomWeek após login. Não publique o JSON com tarefas pessoais no GitHub.

O Keep é um backlog sem prazo obrigatório. Planejar transforma o lembrete em card, permite indicar lista e prazo e o remove do Keep. O card aparece na semana se corresponder ao intervalo atual.

Confetes na mudança de status para Concluído, animação de movimento e entrada de cards; respeitam a preferência do sistema por redução de movimento.

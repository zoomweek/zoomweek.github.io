# ZoomWeek — Orientações + Agenda

Pacote de atualização do GitHub Pages (não é um novo site). A base é a versão atual do repositório zoomweek/zoomweek.github.io. Os arquivos de dados pessoais não foram acessados ou alterados.

## Antes de publicar

1. Faça um backup do código e das regras **efetivamente publicadas** no Realtime Database, que podem ser diferentes do arquivo do repositório. Preserve a regra existente de `users/$uid/board` e quaisquer outros caminhos. Integre somente o novo bloco `users/$uid/mentoring` e o bloco `mentorships` do arquivo database.rules.json. **Não substitua regras de outros aplicativos.**
2. No projeto Firebase taskly-d8533 vinculado ao Google Cloud, habilite Google Calendar API e Gmail API. Configure a tela de consentimento OAuth do projeto e os escopos:
   - https://www.googleapis.com/auth/calendar.readonly
   - https://www.googleapis.com/auth/calendar.events
   - https://www.googleapis.com/auth/gmail.send
   Adicione seu usuário de teste se o aplicativo estiver em modo Testing. A organização Google Workspace pode exigir aprovação administrativa. O login simples dos estudantes não pede esses escopos.
3. Mantenha zoomweek.github.io autorizado no Firebase Authentication. Os alunos precisam usar a conta Google cujo e-mail verificado corresponde **exatamente** ao e-mail registrado pelo orientador. O endereço de convite não deve ser público.
4. Antes de usar dados reais, teste as permissões com Firebase Emulator Suite ou dois usuários de teste: orientador e estudante A; depois um estudante B não convidado. Confirme que o aluno A pode ler sua orientação, alterar status, criar/editar suas próprias tarefas e anotações, mas não pode ler /users/UID_DO_ORIENTADOR/mentoring, /users/UID_DO_ORIENTADOR/board, nem a orientação B, nem mudar o e-mail de convite ou dados do orientador. Teste também troca do endereço e revogação de acesso.
5. Publique os seis arquivos de frontend juntos na raiz do branch main: index.html, sync.js, academic.js, academic.css, ocp.png e desert.png. Versione também database.rules.json como referência. A alteração é incompatível com a ausência dos novos JS/CSS; não publique somente index.html.
6. Teste o login, a criação de uma orientação fictícia e convite por Google Agenda e Gmail com uma conta de teste. O envio real só ocorre após clicar e permitir o acesso Google. O link do painel vai na descrição do evento e no e-mail opcional.
7. Confirme no Google Agenda/Gmail o envio. A integração usa token OAuth apenas em memória, sem guardar tokens no Firebase. Quando expirar, autorize novamente. Se o Google Meet for criado de forma assíncrona, abra o evento pelo link do Google Agenda para verificar a conferência.

## Organização dos dados
- `users/{uid}/board`: quadro pessoal antigo, inalterado.
- `users/{uid}/mentoring`: anotações privadas, questões de pesquisa e problemas; somente o orientador.
- `mentorships/{ownerUid}/{studentId}`: perfil de pesquisa compartilhado, marcos, eventos, status, tarefas, links e anotações do aluno. Permissão baseada na identidade verificada da conta Google. Aluno não lê a lista de orientandos.
- O aluno recebe o link `?mentor=...&student=...`. O link é um identificador, não um segredo nem uma credencial: a autenticação e regras são obrigatórias. Se o e-mail mudar, o acesso antigo é revogado. Arquivar não revoga acesso; mude o e-mail autorizado se necessário.
- O Kanban do aluno representa apenas a orientação compartilhada, não o Kanban pessoal de qualquer conta.
- As anotações do aluno são compartilhadas com o orientador. Não há compartilhamento automático das anotações privadas do orientador. Links do Drive/Overleaf conservam as permissões originais, que precisam ser dadas separadamente.
- Agenda: hoje, semana, mês; agenda principal, calendário específico ou agendas selecionadas. A criação de evento usa a agenda principal. Ao finalizar reunião no ZoomWeek, não se altera o evento no Google. Alterações posteriores no Google não são sincronizadas de volta para a linha do tempo automaticamente. A conversão Agenda → Kanban é cópia vinculada pelo ID, não sincronização bidirecional de edições.
- O envio da pauta aos convidados inclui apenas campos compartilhados. Convites são solicitados com sendUpdates=all. O envio de mensagem independente usa Gmail API mediante consentimento separado.
- Em operações que criam eventos, a checagem de conflito consulta a agenda principal. Não há garantia de ausência de conflitos nas demais agendas. Não publique notas reais sem validar o controle de acesso.

## Validação
O código foi validado por node --check, inspeção estática e verificação dos arquivos. Os testes completos de autenticação, regras reais e APIs externas dependem de projeto configurado e contas de teste; não houve acesso às agendas ou envio de convites reais durante a construção. O navegador local de teste não estava executável neste ambiente.

## Atualização: ciclo de vida das orientações
- Situações: em andamento, suspensa, concluída, desistência, cancelada e arquivada. Registros antigos sem situação mantêm a semântica de `archived`. Alterar a situação registra um evento na linha do tempo, sem apagar trabalhos ou tarefas.
- A conclusão registra data efetiva, título final, produções, repositório e considerações finais compartilhadas. Reabertura preserva o último registro de conclusão como histórico; uma nova conclusão cria novo evento.
- O estudante conserva a leitura em situações não ativas; somente o orientador pode editar. Aplique as novas restrições ao servidor antes de liberar a interface. Preserve todas as demais regras publicadas.
- Trajetória: quantidades, médias de dias por modalidade para registros com datas válidas, e artigos publicados cadastrados (eventos, não deduplicados). 
- Validação local: sintaxe JS e testes simulados de renderização e bloqueio de ações do egresso; ainda é necessário testar as regras no simulador Firebase e o fluxo real com contas de teste.

## Múltiplos vínculos e professores convidados (2026-12-26)

- Publique as regras atualizadas do Realtime Database **antes** de liberar os convites. As regras mantêm os caminhos antigos; não há migração destrutiva.
- `mentorships/{owner}/{id}`: cada vínculo acadêmico tem ID próprio, independentemente do e-mail do aluno. Modalidade inclui Extensão. Os vínculos históricos continuam separados e o estudante alterna entre os Kanbans.
- `advisorRole`, `ownerName`, `partnerEmail`, `partnerName`: indicam o responsável que cadastrou o vínculo e o outro professor. Somente quem cadastrou pode alterar a composição da orientação. O outro professor tem acesso acadêmico ao registro compartilhado, inclusive ao Kanban, mas não a outros vínculos ou dados privados.
- `facultyInvites`: administrador autoriza o e-mail exato, antes ou depois do primeiro login. `facultyClaims`: conta Google verificada comprova o convite; o banco verifica se ele continua ativo em cada operação. Revogar convite não retira eventual concessão manual de professor; para retirar ambos, use o papel Usuário na Administração.
- `facultyLinks`: índice de vínculos compartilhados, consultável apenas pelo próprio destinatário. A regra do registro acadêmico é a autoridade de acesso, não o índice. O vínculo deve estar atribuído ao professor convidado.
- Cada professor conserva seu quadro pessoal, agenda e anotações privadas. Os alunos não ganham um quadro privado adicional. A revogação não apaga registros.
- Testes de regressão de lógica e estrutura: `node --test tests/access.test.mjs`. Eles verificam expressões da regra com snapshots locais simulados, não substituem o simulador oficial ou o teste com contas distintas no Firebase.

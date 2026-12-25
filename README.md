# Arquiver

**[Abrir e instalar o Arquiver](https://danyeltestes.github.io/arquiver/)**

No Chrome para Android, toque em ⋮ → Adicionar à tela inicial → Instalar. Entre com Google e crie uma senha mestra exclusiva de pelo menos 12 caracteres. Guarde uma cópia segura. Não há recuperação da senha mestra. Para acessar o mesmo cofre em outro aparelho, use a mesma conta Google e a mesma senha mestra. O app não precisa de acesso ao Gmail.

Use **+** para cadastrar um e-mail. Ajuste a data de início, escolha uma meta em dias ou deixe em branco. Toque no endereço para editar ou marcar como usado. Em Ajustes, ative os avisos neste aparelho. O app verifica metas ao desbloquear e enquanto está aberto. Precisa de internet para sincronizar. O login Google permanece salvo. Se marcar **Salvar neste dispositivo** ao abrir o cofre, ele abrirá automaticamente e ficará sem bloqueio por inatividade. Use apenas em aparelhos de confiança. **Bloquear cofre** remove o acesso rápido e mantém a sessão Google. **Sair da conta** encerra também a sessão Google. Sem acesso rápido, o cofre se bloqueia após cinco minutos sem uso.

## Implementação

GitHub Pages publica a raiz de main. Firebase Authentication e Realtime Database no plano Spark. O navegador cifra o cofre com AES-GCM de 256 bits, IV aleatório por gravação e chave derivada com PBKDF2-SHA256 (600 mil iterações, salt aleatório de 16 bytes). O servidor recebe o conteúdo cifrado, salt, IV e revisão. A revisão é conferida em transação antes de salvar. O cofre tem limite de 2 milhões de caracteres em base64. A criptografia não protege contra um aparelho comprometido ou alguém que tenha a sessão desbloqueada. Ao copiar uma senha, ela fica na área de transferência do sistema.

Manrope sob SIL OFL. SDK Firebase JS 13.5.1 distribuído em firebase.js, compilado com esbuild 0.28.2, licença Apache 2.0. Mantenha o código hospedado nesta origem sob controle de pessoas de confiança.

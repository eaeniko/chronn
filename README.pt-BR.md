# Chronn

![Cópias na versão atual](https://img.shields.io/github/downloads/eaeniko/chronn/latest/contagem?label=c%C3%B3pias%20na%20vers%C3%A3o%20atual)

[English](README.md) · **Português**

Timers para o seu tempo de trabalho, no Windows. Você dá play à mão, ou o Chronn conta sozinho
enquanto um app conectado trabalha numa pasta ligada ao timer (hoje: Claude Code e o Chat do app
do Claude).

> **Alpha.** O Chronn está no começo: espere arestas e faça backup dos dados antes de atualizar.
> Sugestões e problemas são bem-vindos em [Issues](../../issues).

- **Local:** tudo roda no seu computador. O Chronn não usa IA e não coleta nada sobre você nem
  sobre o seu trabalho. Ele só vai à rede para perguntar ao GitHub se há versão nova e, uma vez por
  semana e a cada versão nova, para baixar do GitHub um arquivo vazio: o número de downloads desse
  arquivo diz quantas cópias estão em uso. Nada identifica você nem a sua cópia. Dá para desligar a
  contagem, ou a busca inteira, em Ajustes → Sobre.
- **Você decide:** quais apps conectar, quais pastas contam e em qual timer.
- **Para o seu controle pessoal**, não para controle empresarial.

## O que ele faz

- Grupos de timers, com ▶ / ⏸ / ■ e atividades (Trabalho, Reunião, Estudo...).
- Um dock pequeno, sempre à vista, com o que está rodando.
- Pausa sozinho quando você fica longe do computador.
- Com o Claude Code conectado (hooks), a conversa conta no timer da pasta dela; conversa nova
  pergunta em qual timer contar, com o nome, de onde veio e a pasta. O trabalho que o Claude
  continua fazendo em segundo plano (subagentes, testes, builds) conta até terminar; servidores
  de desenvolvimento não contam.
- As conversas do Chat no app do Claude também contam, depois de ligadas a um timer: o Chronn vê a
  conversa aberta (lendo e escrevendo) e quando o Claude está respondendo. Ele guarda só o código
  da conversa, nunca o título nem as mensagens.
- Programas e sites também contam, depois de ligados a um timer: ele roda enquanto o programa ou o
  site está em foco e você está usando o computador. Por enquanto, o Chronn lê o site só no
  Microsoft Edge; qualquer outro navegador conta inteiro, como um programa. As janelas InPrivate
  do Edge nunca contam. O Chronn guarda só o programa ou o site que você escolhe e o nome dos
  programas sobre os quais já perguntou, nunca o título nem o endereço da página.
- O Claude Code no terminal também conta: Windows Terminal, VS Code e WSL. No WSL, ligue cada
  distro nos Ajustes ("Claude Code no WSL"): um hook pequeno para Linux grava os eventos dentro da
  distro, e o Chronn os lê pelo Windows, então funciona com o interop desligado. O Chronn nunca
  liga sozinho uma distro parada.
- Se outro programa tirar os hooks do Chronn das configurações do Claude Code, no Windows ou numa
  distro, o dock avisa e oferece religá-los. Com "Religar os hooks sozinho" ligada (Ajustes →
  Claude Code), o Chronn os põe de volta sozinho, mantém os hooks do outro programa e só avisa.
- Contas do Claude: com dois ou mais espaços, o Chronn pergunta uma vez de qual espaço é cada
  conta, mostrando o nome, o e-mail mascarado e o plano. Ele guarda só um resumo do id da conta.
- Zerar sem apagar: o histórico do dia fica.
- Tour de 1 minuto, ajuda por tela e dicas na primeira vez.
- Português (Brasil) e inglês, seguindo o Windows ou escolhido nos Ajustes.
- Atualiza por dentro do app: um ícone aparece quando sai versão nova, e um clique baixa, confere
  a assinatura, instala e reabre.

## Instalar

Baixe o `Chronn_<versão>_x64-setup.exe` em [Releases](../../releases/latest). O instalador ainda não
tem assinatura digital: o Windows mostra "O Windows protegeu o computador"; clique em
**Mais informações → Executar assim mesmo**.

Os dados ficam em `%USERPROFILE%\.worktimer\`. Desinstalar tira os hooks do Claude Code (com uma
cópia do `settings.json` antes) e mantém os dados.

## Compilar

Requer Rust (stable), Node.js e o Tauri 2 CLI.

    powershell -ExecutionPolicy Bypass -File scripts/preparar-sidecar.ps1
    cargo test --workspace
    cd ui && npm test
    powershell -File scripts/build.ps1

O `build.ps1` assina o instalador para o atualizador e espera uma chave privada em
`%USERPROFILE%\.chronn-assinatura\chronn.key`. Para a sua própria build, crie um par de chaves com
`cargo tauri signer generate`, guarde a privada nesse lugar e ponha a sua chave pública em
`plugins.updater.pubkey` (`src-tauri/tauri.conf.json`).

## Licença

[CC BY-NC-SA 4.0](LICENSE), com permissão para doações e patrocínios. Use, estude e adapte para
fins não comerciais, sempre com o crédito ao autor e sob a mesma licença. Uso comercial: fale
com o autor.

Criado por [@eaeniko](https://eaeniko.okin.club) (Nikolai Cinotti).

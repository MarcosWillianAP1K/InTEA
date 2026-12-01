# Fase 3 — Roteiro de testes (jogo + InTEA)

> O que testar depois das mudanças de 01/12/2026 e o que deve acontecer em cada passo.
> Contexto: [Fase-3-progresso.md](Fase-3-progresso.md). Marque cada caixa você mesmo ao conferir.

Ordem sugerida: **0 → 1 → 2 → 3 → 4 → 5 → 6**. As seções 7 e 8 são opcionais.

---

## 0. Preparação (uma vez)

1. **Banco:** no SQL Editor do Supabase, rode `Database/migrations/028_agregacao_metricas_manifesto.sql` e depois `029_manifesto_gatilhos_objetivos.sql`. As duas podem rodar mais de uma vez sem estragar nada.
2. **Subir o InTEA** (na raiz do repositório; o `--build` é obrigatório para pegar o código novo):
   ```powershell
   docker compose up --build -d
   ```
   Backend em `http://localhost:3000`, painel em `http://localhost:5173`.
3. **Só para o celular:**
   - descubra o IP do PC na rede Wi-Fi (linha "Endereço IPv4"): `ipconfig`;
   - libere a porta 3000 no Firewall do Windows, só na rede privada (PowerShell **como administrador**):
     ```powershell
     New-NetFirewallRule -DisplayName "InTEA backend 3000" -Direction Inbound -Protocol TCP -LocalPort 3000 -Profile Private -Action Allow
     ```
   - copie `Toque no Alvo-InTEA/Builds/Android/ToqueNoAlvo.apk` para o celular e instale (permita "fontes desconhecidas"). Celular e PC na **mesma rede Wi-Fi**.

Lembrete: **cada PIN de sessão pareia uma vez só**. Para repetir um teste de sessão, crie uma sessão nova no painel.

---

## 1. Testes automáticos

| # | Comando | Esperado | OK |
|---|---|---|---|
| 1.1 | `cd Backend; npx tsc --noEmit; npx vitest run` | sem erros de tipo; 1112 testes passando | [ ] |
| 1.2 | `cd Frontend; npx tsc --noEmit -p tsconfig.app.json; npx vitest run` | sem erros de tipo; 568 testes passando | [ ] |
| 1.3 | Unity: *Window → General → Test Runner → EditMode → Run All* | 49 testes verdes | [ ] |

---

## 2. Banco depois da migration 029

No SQL Editor:

```sql
SELECT nome, status_jogo,
       manifesto_json->'objetivos_clinicos'  AS objetivos,
       manifesto_json->'gatilhos_suportados' AS gatilhos
FROM public.jogo
ORDER BY nome;
```

| # | Esperado | OK |
|---|---|---|
| 2.1 | Toque no Alvo: `ativo`, objetivos `["foco_atencional", "coordenacao_motora"]`, gatilhos `["som_alto", "luz_piscante"]` | [ ] |
| 2.2 | Todos os outros jogos: `em_breve`, objetivos com o objetivo antigo de cada um, gatilhos `[]` | [ ] |

---

## 3. Painel: pré-sessão filtrada pelo jogo

Painel → paciente → iniciar sessão (modal de pré-sessão).

| # | Ação | Esperado | OK |
|---|---|---|---|
| 3.1 | Abrir o seletor de jogo | Só aparece **Toque no Alvo** | [ ] |
| 3.2 | Olhar "Gatilhos a evitar" | Só **Som Alto** e **Luz Intensa**; abaixo do título, a nota *"Gatilhos e objetivos declarados pelo jogo Toque no Alvo. Mudam conforme o jogo escolhido."* | [ ] |
| 3.3 | Abrir "Objetivo clínico" | Só **Foco atencional** e **Coordenação motora** | [ ] |
| 3.4 | Marcar os 2 gatilhos | Contador mostra "2 selecionado(s)" | [ ] |
| 3.5 | Recarregar o modal com a rede lenta (DevTools → Network → Slow 3G) | Skeleton no lugar dos chips enquanto carrega, sem spinner solto | [ ] |
| 3.6 | Gerar o código e iniciar a sessão | Sessão criada; anote o **PIN** | [ ] |

---

## 4. Jogo no PC (Editor ou `.exe`), sessão com terapeuta

Abra o jogo: Unity → `SampleScene` → Play, ou `Builds/Windows/ToqueNoAlvo.exe`.

| # | Ação | Esperado | OK |
|---|---|---|---|
| 4.1 | Abrir o jogo | Tela inicial com **"Toque no Alvo"**, **"Sessão com terapeuta"** e **"Área dos pais"** (não começa a partida sozinho) | [ ] |
| 4.2 | "Sessão com terapeuta" | Tela de pareamento com campo do servidor e teclado numérico | [ ] |
| 4.3 | Servidor `http://localhost:3000`, digitar um PIN que **não existe** e Conectar | *PIN não encontrado* | [ ] |
| 4.4 | Desligar o backend (`docker compose stop backend`) e tentar conectar; depois `docker compose start backend` | *Servidor fora do ar ou endereço errado* | [ ] |
| 4.5 | Digitar o PIN da seção 3 e Conectar | *Conectando…* (botão desabilitado) → *Aparelho conectado. Aguardando o terapeuta iniciar a sessão.* | [ ] |
| 4.6 | No painel, ver o Cockpit | Dispositivo aparece conectado | [ ] |
| 4.7 | Iniciar a sessão no painel | No jogo: aviso **Sessão iniciada** e os alvos começam | [ ] |
| 4.8 | Tocar em alvos e fora deles por ~20 s | Cockpit mostra acertos, % de acerto e tempo médio subindo em ~1 s | [ ] |
| 4.9 | Cockpit: mudar o nível para 1 e depois 5 | O ritmo e o tamanho dos alvos mudam suavemente em ~1 s | [ ] |
| 4.10 | Cockpit: pausar | Jogo congela, tela escurece, aviso **Pausado pelo terapeuta** | [ ] |
| 4.11 | Cockpit: retomar | Jogo volta, aviso **Retomada** | [ ] |
| 4.12 | Cockpit: finalizar | Jogo mostra **Sessão finalizada. Obrigado!** e o botão "Voltar ao início" | [ ] |
| 4.13 | Tentar parear de novo com o **mesmo** PIN | *Sessão encerrada* ou *Esta sessão já foi pareada* | [ ] |
| 4.14 | No painel, abrir o relatório/histórico da sessão | Acerto como %, tempo de resposta como média, toques fora e tempo ocioso como **total** | [ ] |

---

## 5. Jogo no celular (Android)

Mesmos passos da seção 4, com estas diferenças:

| # | Ação | Esperado | OK |
|---|---|---|---|
| 5.1 | Abrir o app | Abre em **paisagem**, nome "Toque no Alvo" | [ ] |
| 5.2 | Servidor `http://IP_DO_PC:3000` (do `ipconfig`) + PIN de uma sessão nova | Chega em *Aguardando o terapeuta* | [ ] |
| 5.3 | Fechar e abrir o app de novo | O endereço do servidor continua preenchido | [ ] |
| 5.4 | Repetir 4.7 a 4.12 tocando com o dedo | Mesmo comportamento do PC; alvos fáceis de tocar | [ ] |
| 5.5 | **Queda de rede:** com a partida rodando, desligar o Wi-Fi do celular por ~10 s, tocar alguns alvos e religar | Aviso **Conexão perdida, reconectando…** → some sozinho; os toques feitos sem rede aparecem no Cockpit, **sem duplicar** | [ ] |

Se der *Servidor fora do ar*: confira o IP, a regra do firewall e se o celular está no mesmo Wi-Fi. No navegador do celular, `http://IP_DO_PC:3000/api/jogos` deve responder (mesmo que seja 401).

---

## 6. Gatilhos e feedback de acerto/erro

| # | Ação | Esperado | OK |
|---|---|---|---|
| 6.1 | Sessão **sem** gatilhos marcados: tocar num alvo | Alvo cresce um pouco e some, com som curto | [ ] |
| 6.2 | Mesma sessão: tocar fora do alvo | Marca cinza suave no ponto, que esmaece, com som grave | [ ] |
| 6.3 | Nova sessão com **Som Alto** marcado | Os sons de acerto e erro ficam **bem mais baixos e graves** | [ ] |
| 6.4 | Nova sessão com **Luz Intensa** marcada | O acerto só aumenta o alvo; nenhum brilho ou mudança de cor | [ ] |

---

## 7. Área dos pais (sem rede)

Pode testar com o backend desligado: este modo não usa rede.

| # | Ação | Esperado | OK |
|---|---|---|---|
| 7.1 | 1º toque em "Área dos pais" | Pede para **criar** um PIN de 4 dígitos | [ ] |
| 7.2 | Digitar 1234 e confirmar com 1235 | *Os PINs não conferem* | [ ] |
| 7.3 | Criar 1234 e confirmar 1234 | Entra na área dos pais | [ ] |
| 7.4 | Voltar e tocar "Área dos pais" de novo | Agora **pede o PIN** (não pede para criar) | [ ] |
| 7.5 | Digitar um PIN errado | *PIN incorreto* (vermelho) | [ ] |
| 7.6 | Errar 5 vezes seguidas | Bloqueia por 30 s | [ ] |
| 7.7 | Digitar o PIN certo | *PIN correto* (verde) e entra | [ ] |
| 7.8 | Escolher 5 min e "Jogar" | Partida começa com um timer circular discreto no canto, esvaziando | [ ] |
| 7.9 | Esperar o tempo acabar | Tela *"O tempo acabou. Peça para um adulto."* com teclado de PIN; o jogo não volta sem o PIN | [ ] |
| 7.10 | Digitar o PIN | Volta para a área dos pais | [ ] |
| 7.11 | "Trocar PIN" | Cria um PIN novo; o antigo deixa de funcionar | [ ] |
| 7.12 | No Cockpit/banco | **Nada** desta partida aparece (RN01) | [ ] |

Dica: para 7.9 sem esperar 5 min, teste primeiro no Editor e acompanhe o timer; se quiser um tempo menor só para teste, peça para adicionar a opção.

---

## 8. API: recusa de contexto incompatível (opcional)

O painel já não deixa marcar o que o jogo não suporta, então esta verificação é direto na API. Pegue o token: no painel, DevTools → Network → qualquer requisição para `/api` → header `Authorization`.

```powershell
$token = "COLE_AQUI_SEM_O_Bearer"
$body = @{
  jogo_id = "UUID_DO_TOQUE_NO_ALVO"
  paciente_id = "UUID_DO_PACIENTE"
  codigo_pareamento = "123-456"
  modo_sessao = "sessao_clinica"
  nivel_estresse_inicial = 3
  gatilhos_sensoriais_evitar = @("vibracao")
  objetivo_clinico = "foco_atencional"
} | ConvertTo-Json
Invoke-RestMethod -Method Post -Uri "http://localhost:3000/api/sessao/iniciar" -Headers @{ Authorization = "Bearer $token" } -ContentType "application/json" -Body $body
```

| # | Variação | Esperado | OK |
|---|---|---|---|
| 8.1 | Como acima (`vibracao`) | **422**, *"O jogo não suporta o gatilho: vibracao…"* | [ ] |
| 8.2 | Gatilhos `@("som_alto")` e objetivo `"regulacao_emocional"` | **422**, *"O jogo não atende o objetivo…"* | [ ] |
| 8.3 | Gatilhos `@("som_alto")` e objetivo `"Foco Atencional"` (rótulo antigo) | Sessão criada (201); objetivo gravado como `foco_atencional` | [ ] |

---

## 9. Limpeza das sessões de teste (quando quiser)

1. Abra `~/.agents/handoff/InTEA/limpar-sessoes-teste.sql` no SQL Editor do Supabase e rode. **É irreversível.**
2. Esperado: a contagem "depois" fica toda em 0, e o último `SELECT` mostra os triggers com `tgenabled = O` (religados).
3. Pacientes, terapeutas e jogos continuam lá.

---

## Problemas comuns

| Sintoma | Causa provável | O que fazer |
|---|---|---|
| Jogo fica em *Aguardando* mesmo depois de iniciar | Imagem Docker antiga, sem o evento `status_sessao_atualizado` | `docker compose up --build -d` |
| Painel mostra todos os jogos ou os 6 gatilhos | Migration 029 não aplicada | Rodar a 029 (seção 0) |
| *Esta sessão já foi pareada* | PIN reaproveitado | Criar sessão nova |
| Celular: *Servidor fora do ar* | IP errado, firewall ou outra rede | Ver seção 5 |
| Unity não recompila / testes travam | Janela da Unity sem foco ou em Play | Clicar na janela; sair do Play |

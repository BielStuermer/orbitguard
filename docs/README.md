# OrbitGuard — Monitor de Risco de Incêndio Ambiental

> Projeto acadêmico — Global Solution 2026 · FIAP · Engenharia de Software
> Sistema de monitoramento ambiental inspirado nas tecnologias de observação da Terra usadas na indústria espacial.

## Equipe

| Nome | RM |
|---|---|
| Luis Gabriel Pinheiro Stuermer | 572183 |
| Arthur Veiga Demétrio | 570056 |
| Matheus Marques de Souza | 573203 |

---

## Índice

1. [Visão Geral do Projeto](#1-visão-geral-do-projeto)
2. [Arquitetura do Sistema](#2-arquitetura-do-sistema)
3. [Regras de Negócio Compartilhadas](#3-regras-de-negócio-compartilhadas)
4. [Estrutura de Arquivos](#4-estrutura-de-arquivos)
5. [Configuração do Frontend](#5-configuração-do-frontend)
6. [Justificativas de Design Visual](#6-justificativas-de-design-visual)
7. [Manual de Interatividade](#7-manual-de-interatividade)
8. [Configuração do Backend](#8-configuração-do-backend)
9. [Configuração do Arduino](#9-configuração-do-arduino)
10. [Comunicação entre Componentes](#10-comunicação-entre-componentes)

---

## 1. Visão Geral do Projeto

O OrbitGuard é um sistema multiplataforma de monitoramento ambiental que detecta risco de incêndio analisando dados de temperatura e umidade.

O sistema roda em três plataformas independentes — navegador, interpretador Python e microcontrolador Arduino — todas compartilhando a mesma lógica de avaliação de risco e as mesmas definições de nível de risco. Uma alteração nas regras de negócio deve ser aplicada às três plataformas simultaneamente para manter a consistência do sistema.

**Pergunta central que o sistema responde:**
Dada uma temperatura atual (°C) e uma umidade relativa (%), qual é o nível de risco de incêndio?

**Conexão com a Indústria Espacial:**
O OrbitGuard é inspirado nos sistemas de observação terrestre operados por satélites da NASA, ESA e INPE, que monitoram temperatura de superfície e umidade atmosférica em tempo real para prevenção de desastres ambientais. O sistema simula em escala reduzida a mesma lógica de sensoriamento remoto aplicada no monitoramento orbital de queimadas.

**ODS Relacionados:** ODS 13 (Ação Climática) · ODS 11 (Cidades Sustentáveis) · ODS 9 (Inovação e Infraestrutura)

---

## 2. Arquitetura do Sistema

```
┌─────────────────────────────────────────────────────────────┐
│                    SISTEMA ORBITGUARD                         │
│                                                              │
│   ┌─────────────┐    ┌─────────────┐    ┌─────────────┐    │
│   │   FRONTEND  │    │   BACKEND   │    │   ARDUINO   │    │
│   │ (Navegador) │    │   (Python)  │    │  (Hardware) │    │
│   │             │    │             │    │             │    │
│   │ index.html  │    │  main.py    │    │ orbitguard  │    │
│   │ style.css   │    │  risk_      │    │    .ino     │    │
│   │ script.js   │    │  engine.py  │    │             │    │
│   └──────┬──────┘    └──────┬──────┘    └──────┬──────┘   │
│          │                  │                  │            │
│          └──────────────────┴──────────────────┘            │
│                      PROTOCOLO COMPARTILHADO                 │
│          Mesmos limiares · Mesmos níveis · Mesmos rótulos    │
└─────────────────────────────────────────────────────────────┘
```

As três plataformas não se comunicam em tempo de execução. Elas compartilham um **protocolo**: limiares idênticos, nomes de níveis e rótulos de saída. Isso significa que uma leitura de T=46°C, U=28% produz `RISCO CRÍTICO` no dashboard do navegador, no console Python e no LCD do Arduino — porque as três implementam a mesma função.

---

## 3. Regras de Negócio Compartilhadas

Estas regras são o invariante do sistema. Aparecem literalmente em `script.js`, `risk_engine.py` e `orbitguard.ino`.

### 3.1 Limiares

| Constante            | Valor | Unidade |
|----------------------|-------|---------|
| `LIMIAR_TEMP_ALTO`   | 45,0  | °C      |
| `LIMIAR_TEMP_MEDIO`  | 35,0  | °C      |
| `LIMIAR_UMID_ALTO`   | 30,0  | % UR    |
| `LIMIAR_UMID_MEDIO`  | 50,0  | % UR    |

### 3.2 Lógica de Avaliação de Risco

As condições são avaliadas em ordem de prioridade. ALTO é sempre verificado primeiro.

```
SE   temperatura > 45,0  E   umidade < 30,0   →  ALTO
SENÃO SE temperatura > 35,0  OU  umidade < 50,0   →  MÉDIO
SENÃO                                          →  BAIXO
```

### 3.3 Tabela de Referência de Níveis de Risco

| Nível | Rótulo          | Cor       | Alerta | Descrição                                                          |
|-------|-----------------|-----------|--------|--------------------------------------------------------------------|
| BAIXO | Risco Baixo     | `#00FF88` | Não    | Condições dentro dos parâmetros normais. Nenhuma ameaça detectada. |
| MÉDIO | Risco Moderado  | `#FFB800` | Não*   | Temperatura elevada ou umidade reduzida. Monitorar de perto.       |
| ALTO  | Risco Crítico   | `#FF3333` | Sim    | Combinação perigosa. Ação imediata necessária.                     |

\* MÉDIO dispara alerta apenas na transição a partir de BAIXO (alerta de mudança de estado).

---

## 4. Estrutura de Arquivos

```
orbitguard/
│
├── frontend/
│   ├── index.html      Camada de estrutura — esqueleto do dashboard, sem valores
│   ├── style.css       Camada visual — sistema de design, classes de estado de risco
│   └── script.js       Camada de comportamento — simulador, motor de risco, DOM, alertas
│
├── backend/
│   ├── risk_engine.py  Lógica de domínio — funções puras, sem I/O
│   └── main.py         Shell da aplicação — interface de console, geração de relatórios
│
├── arduino/
│   └── orbitguard.ino  Aplicação embarcada — leitura de sensor, LCD, LEDs, buzzer, EEPROM
│
└── docs/
    └── README.md       Este arquivo
```

---

## 5. Configuração do Frontend

**Requisitos:** Qualquer navegador moderno. Sem servidor, sem ferramentas de build, sem conexão com a internet.

**Passos:**

1. Abra a pasta `frontend/`.
2. Clique duas vezes em `index.html` para abrir no navegador.
3. O dashboard inicia automaticamente. Os dados dos sensores se atualizam a cada 3 segundos.

**O que você verá:**

- Cards de temperatura e umidade com leituras ao vivo e indicadores de tendência.
- Card de risco que muda de cor e rótulo conforme a avaliação atual.
- Barra de estatísticas com total de leituras, tempo ativo da sessão, valores de pico e contagem de alertas críticos.
- Painel de histórico de alertas que registra eventos MÉDIO (na transição) e todos os eventos ALTO.
- Painel de análise manual para inserir valores personalizados e obter a avaliação instantânea.

**Nenhuma configuração é necessária.** O simulador inicia com valores de T=28,0°C e U=65,0% e deriva a partir daí.

---

## 6. Justificativas de Design Visual

*(Seção exigida pela disciplina Front-End Design — FED)*

### 6.1 Paleta de Cores

| Token                   | Valor     | Justificativa                                                                 |
|-------------------------|-----------|-------------------------------------------------------------------------------|
| `--color-bg-deep`       | `#080604` | Preto quente, remete ao fundo do espaço sem o tom azulado de outros temas     |
| `--color-accent`        | `#FF6B00` | Laranja vibrante — cor oficial do tema Global Solution 2026                   |
| `--color-risk-low`      | `#00FF88` | Verde neon — sinalização universal de segurança, alto contraste no fundo escuro|
| `--color-risk-med`      | `#FFB800` | Âmbar — atenção sem alarme, padrão em sistemas de alerta industrial           |
| `--color-risk-high`     | `#FF3333` | Vermelho — perigo crítico, reconhecível universalmente                        |

A escolha do preto e laranja segue o tema da Global Solution 2026 e também é funcionalmente adequada: o alto contraste entre fundo escuro e elementos laranjas garante legibilidade em ambientes com pouca luz, simulando condições de uma sala de controle de missão.

### 6.2 Tipografia

| Família                 | Aplicação                  | Justificativa                                                          |
|-------------------------|----------------------------|------------------------------------------------------------------------|
| `Courier New` (monospace)| Valores de sensor e estatísticas | Remete a terminais de controle de missão; largura fixa facilita leitura de números que mudam |
| `Segoe UI` (sans-serif)  | Textos de interface e rótulos | Moderna, legível em tamanhos pequenos, sem serifas que poluem o layout |

### 6.3 Layout e Hierarquia Visual

O dashboard usa **CSS Grid** com colunas adaptativas:

```
[ Temperatura ] [ Umidade ]         ← 2 colunas iguais
[ Análise Manual (largura total) ]  ← entrada de dados
[ Card de Risco (largura total) ]   ← resultado principal, maior destaque
[ Stat ] [ Stat ] [ Stat ] [ Stat ] [ Stat ]  ← 5 colunas de estatísticas
[ Histórico de Alertas (largura total) ]
```

A hierarquia segue a ordem de leitura: dados brutos → avaliação → histórico. O card de risco ocupa largura total porque é a informação mais crítica do sistema. Os valores de sensor usam fonte `3rem` para serem lidos à distância, como em painéis de controle reais.

### 6.4 Efeitos Visuais

Três efeitos implementados sem bibliotecas externas:

1. **Brilho que segue o cursor** — radial gradient laranja atualizado via variáveis CSS (`--mx`, `--my`) a cada `mousemove`. Dá profundidade sem distrair.
2. **Aurora flutuante** — dois `div`s com `filter: blur(80px)` e animações CSS independentes simulam o brilho difuso de nebulosas espaciais.
3. **Nome com gradiente animado** — `background-clip: text` com gradiente deslizante em laranja/âmbar cria um efeito de luz passando pelo título sem JavaScript.

---

## 7. Manual de Interatividade

*(Seção exigida pela disciplina Web Development — WD)*

Este manual descreve cada ponto de interação do dashboard, o que acionar e o que esperar.

---

### 7.1 Simulação Automática de Sensores

**O que acontece sem nenhuma ação do usuário:**
- A cada **3 segundos**, o `setInterval` do `ControladorDashboard` dispara automaticamente.
- Os valores de temperatura e umidade nos cards atualizam com um efeito de flash laranja.
- Os indicadores de tendência (▲ Subindo / ▼ Descendo / ● Estável) refletem a variação desde a leitura anterior.
- O card de risco muda de cor e rótulo conforme o nível avaliado.
- O contador de Leituras e o Tempo Ativo na barra de estatísticas incrementam a cada tick.

---

### 7.2 Análise Manual de Risco

**Onde:** Painel "Análise Manual" (segunda linha do dashboard).

| Ação | O que esperar |
|------|---------------|
| Preencher o campo Temperatura e clicar **Analisar Risco** | O dashboard atualiza imediatamente com os valores inseridos; o card de risco reflete o novo nível |
| Preencher o campo Umidade e pressionar **Enter** | Mesma ação que clicar no botão |
| Inserir valor fora do intervalo (ex: temperatura 200°C) | Campo fica com borda vermelha; mensagem de erro aparece abaixo do formulário |
| Deixar campos vazios e clicar **Analisar Risco** | Mensagem de erro indicando quais campos faltam |
| Analisar risco ALTO manualmente | Dashboard vira vermelho + **`window.alert()`** do navegador é exibido com mensagem de emergência |
| Esperar 3 segundos após análise manual | Badge "Manual" no cabeçalho do painel reverte para "Auto" automaticamente |

---

### 7.3 Alerta Nativo do Navegador (BOM)

**Quando:** Na primeira vez que o risco transita para ALTO (seja por simulação ou análise manual).

**O que acontece:**
- Uma caixa de diálogo nativa do navegador (`window.alert()`) é exibida com a mensagem:
  ```
  ⚠ ORBITGUARD — RISCO CRÍTICO DETECTADO

  Combinação perigosa de temperatura elevada e umidade baixa.
  Risco de incêndio em nível crítico. Ação imediata necessária.
  ```
- O alerta não se repete enquanto o risco permanecer ALTO.
- Se o risco baixar e subir novamente, o alerta é exibido novamente.

**Como testar rapidamente:** No painel Manual, inserir Temperatura = **46** e Umidade = **25**, depois clicar em Analisar Risco.

---

### 7.4 Botão "Limpar" no Painel de Alertas

**Onde:** Canto superior direito do painel "Histórico de Alertas".

| Ação | O que esperar |
|------|---------------|
| Clicar em **Limpar** | Todos os alertas são removidos; aparece a mensagem "Nenhum alerta registrado nesta sessão." |
| Contador "Alertas Críticos" na barra de estatísticas | Reseta para 0 |

---

### 7.5 Resumo de Tecnologias BOM/DOM Utilizadas

| Recurso | Onde | Finalidade |
|---------|------|------------|
| `setInterval` | `ControladorDashboard` | Tick automático de 3 segundos para leituras do simulador |
| `window.alert()` | `GerenciadorDeAlertas` | Alerta de emergência ao detectar risco ALTO |
| `MutationObserver` | Ponto de entrada | Detecta quando o ticker automático atualiza o DOM para resetar o badge Manual→Auto |
| `addEventListener("click")` | Botões "Analisar Risco" e "Limpar" | Captura de eventos de usuário |
| `addEventListener("keydown")` | Campos de input | Permite confirmar análise com Enter |
| `classList.add/remove` | Múltiplos elementos | Troca classes CSS para repintar cards de risco e tendências |
| `document.createElement` | `GerenciadorDeAlertas` | Injeta itens de alerta dinamicamente na lista |
| `document.body.style.setProperty` | `EfeitosVisuais` | Atualiza variáveis CSS `--mx` e `--my` para o brilho do cursor |

---

## 8. Configuração do Backend

**Requisitos:** Python 3.8 ou superior. Sem pacotes externos.

**Passos:**

1. Abra um terminal e navegue até a pasta `backend/`:

```
cd orbitguard/backend
```

2. Execute a aplicação:

```
python main.py
```

3. Siga as instruções:
   - Insira um valor de temperatura em °C (intervalo válido: −40 a 85).
   - Insira um valor de umidade em % UR (intervalo válido: 0 a 100).
   - O card de risco é exibido imediatamente.
   - Escolha adicionar outra leitura ou encerrar a sessão.
   - Ao encerrar, escolha salvar ou não o relatório em `orbitguard_relatorio.txt`.

**Exemplo de sessão:**

```
====================================================
         ◉  ORBITGUARD  ◉
   Monitor de Risco de Incêndio Ambiental
         Global Solution — 2026
====================================================

  — Leitura #1

  Temperatura (°C) [-40 a 85]: 46
  Umidade    (%)  [0 a 100] : 27

  --------------------------------------------------
  Temperatura :  46.0 °C
  Umidade     :  27.0 %
  --------------------------------------------------
  Nível de Risco  :  RISCO CRÍTICO
  Status          :  Combinação perigosa de temperatura alta e umidade baixa.

  ⚠  ALERTA: Condições críticas detectadas!
  --------------------------------------------------
```

**Saída do relatório (`orbitguard_relatorio.txt`):**

```
ORBITGUARD — RELATÓRIO DA SESSÃO
====================================================
Gerado em            : 01/06/2026 14:03:22
Total de leituras    : 3

Distribuição de Risco
  BAIXO  : 1
  MÉDIO  : 1
  ALTO   : 1

Pico de temperatura  : 46.0 °C
Mínimo de umidade    : 27.0 %
Pico de risco        : Risco Crítico

Resumo
ALERTA: 1 de 3 leituras atingiram nível CRÍTICO (33,3%). Revisão imediata necessária.
====================================================
```

---

## 9. Configuração do Arduino

### 9.1 Bibliotecas Necessárias

Instale as três bibliotecas via **Arduino IDE → Sketch → Incluir Biblioteca → Gerenciar Bibliotecas**:

| Biblioteca           | Autor               | Finalidade                                  |
|----------------------|---------------------|---------------------------------------------|
| DHT sensor library   | Adafruit            | Leitura de temperatura e umidade do DHT22   |
| LiquidCrystal I2C    | Frank de Brabander  | Controle do display LCD 16×2 via I2C        |
| EEPROM               | Arduino (built-in)  | Armazenamento persistente do contador de erros |

### 9.2 Esquema de Ligação

```
Arduino Uno
───────────────────────────────────────────────────────
Componente       Pino Arduino    Observações
───────────────────────────────────────────────────────
DHT22 VCC        5V
DHT22 GND        GND
DHT22 DATA       Pino 2          Resistor pull-up 10kΩ para 5V

LED Verde (+)    Pino 9          Resistor 220Ω para GND — Risco BAIXO
LED Amarelo (+)  Pino 10         Resistor 220Ω para GND — Risco MÉDIO
LED Vermelho (+) Pino 11         Resistor 220Ω para GND — Risco ALTO

Buzzer (+)       Pino 12         — Risco ALTO (não-bloqueante)
Buzzer (−)       GND

LCD SDA          A4              Dados I2C
LCD SCL          A5              Clock I2C
LCD VCC          5V
LCD GND          GND
───────────────────────────────────────────────────────
```

> **Endereço I2C do LCD:** O sketch usa `0x27`. Se o display não exibir caracteres, altere `LCD_ENDERECO` para `0x3F` em `orbitguard.ino`.

### 9.3 Passos para Upload

1. Abra `arduino/orbitguard.ino` no Arduino IDE.
2. Instale as bibliotecas necessárias (ver 9.1).
3. Selecione a placa: **Ferramentas → Placa → Arduino Uno**.
4. Selecione a porta correta: **Ferramentas → Porta**.
5. Clique em **Carregar**.

### 9.4 Comportamento Esperado

| Nível de Risco | LED Verde | LED Amarelo | LED Vermelho | Buzzer        |
|----------------|-----------|-------------|--------------|---------------|
| BAIXO          | LIGADO    | DESLIGADO   | DESLIGADO    | Silencioso    |
| MÉDIO          | DESLIGADO | LIGADO      | DESLIGADO    | Silencioso    |
| ALTO           | DESLIGADO | DESLIGADO   | LIGADO       | Toque de 500ms|

**Exemplo de exibição no LCD (risco ALTO):**

```
┌────────────────┐
│T:46.0C U:27.0% │
│>> RISCO CRITICO│
└────────────────┘
```

**Saída do monitor serial (9600 baud):**

```
[OrbitGuard] Sistema inicializado. Monitoramento ativo.
[OrbitGuard] Erros de sensor registrados (sessoes anteriores): 0
[OrbitGuard] T=46.0 U=27.0 RISCO=Risco Critico
```

### 9.5 Diagnóstico Pós-Retorno (EEPROM)

O sistema mantém um contador de falhas de leitura do sensor DHT em memória não-volátil (EEPROM). Cada leitura inválida (retorno `NaN`) incrementa o contador. Na próxima inicialização, o valor é lido e exibido no monitor serial:

```
[OrbitGuard] Erros de sensor registrados (sessoes anteriores): 3
```

Isso permite diagnóstico remoto sem acesso físico ao dispositivo — simulando o log de diagnóstico de um sistema aeroespacial embarcado.

---

## 10. Comunicação entre Componentes

As três plataformas se comunicam por um **contrato compartilhado**, não por uma conexão de rede.

| De | Para | Mecanismo |
|----|------|-----------|
| `index.html` | `style.css` | Nomes de classes declarados no HTML; CSS define a aparência deles |
| `index.html` | `script.js` | Atributos `id` no HTML; JS escreve valores neles |
| `script.js` (MotorDeRisco) | `risk_engine.py` | Paridade conceitual — mesmo algoritmo, mesmos limiares, implementações independentes |
| `main.py` | `risk_engine.py` | `import` Python — `main.py` chama `calcular_risco()` diretamente |
| `risk_engine.py` | `orbitguard.ino` | Paridade conceitual — `avaliarRisco()` espelha `calcular_risco()` exatamente |
| `orbitguard.ino` | Monitor serial | Saída de texto estruturado no formato `[OrbitGuard] T=x U=x RISCO=y` |

**A regra:** se você alterar um limiar em um arquivo, deve alterá-lo nos três. A correção do sistema depende dessa consistência.

---

*OrbitGuard · Global Solution 2026 · FIAP — Engenharia de Software · 1º Ano*

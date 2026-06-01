/**
 * OrbitGuard — Controlador do Dashboard
 *
 * Seis seções independentes:
 *   1. SimuladorSensor       — geração sintética de dados de sensor
 *   2. MotorDeRisco          — avaliação de risco (espelha risk_engine.py)
 *   3. GerenciadorDeAlertas  — histórico de alertas e alerta nativo do navegador
 *   4. ControladorDashboard  — atualizações do DOM e loop principal
 *   5. EntradaManual         — validação e análise de valores inseridos pelo usuário
 *   6. EfeitosVisuais        — brilho do cursor, aurora flutuante, cabeçalho com scroll
 */

"use strict";

/* ==========================================================================
   SEÇÃO 1 — SIMULADOR DE SENSOR
   Gera leituras sintéticas de temperatura e umidade que derivam
   gradualmente ao longo do tempo, simulando variação ambiental real.
   ========================================================================== */

const SimuladorSensor = (() => {

  // Valores iniciais de referência
  let temperatura = 28.0;
  let umidade     = 65.0;

  // Valores anteriores — usados pelo ControladorDashboard para calcular tendências
  let tempAnterior = temperatura;
  let umidAnterior = umidade;

  // Limites — faixas fisicamente realistas para o sensor
  const TEMP_MIN = 10.0;
  const TEMP_MAX = 60.0;
  const UMID_MIN = 10.0;
  const UMID_MAX = 95.0;

  // Variação máxima por tick — mantém a deriva gradual e realista
  const DELTA_TEMP = 1.5;
  const DELTA_UMID = 2.0;

  // Retorna um float aleatório entre -max e +max, arredondado a uma casa decimal
  function deltAleatorio(max) {
    return Math.round((Math.random() * max * 2 - max) * 10) / 10;
  }

  // Limita um valor dentro de [min, max]
  function limitar(valor, min, max) {
    return Math.min(Math.max(valor, min), max);
  }

  // Avança a simulação um tick. Armazena os valores anteriores antes de atualizar.
  function tick() {
    tempAnterior = temperatura;
    umidAnterior = umidade;

    temperatura = limitar(temperatura + deltAleatorio(DELTA_TEMP), TEMP_MIN, TEMP_MAX);
    umidade     = limitar(umidade     + deltAleatorio(DELTA_UMID), UMID_MIN, UMID_MAX);
  }

  // Retorna o snapshot atual da leitura
  function obterLeitura() {
    return {
      temperatura:  Math.round(temperatura * 10) / 10,
      umidade:      Math.round(umidade     * 10) / 10,
      tempAnterior: Math.round(tempAnterior * 10) / 10,
      umidAnterior: Math.round(umidAnterior * 10) / 10,
    };
  }

  return { tick, obterLeitura };

})();


/* ==========================================================================
   SEÇÃO 2 — MOTOR DE RISCO
   Função pura de avaliação. As regras de negócio são idênticas a risk_engine.py
   e orbitguard.ino. Qualquer alteração aqui deve ser refletida nos dois arquivos.
   ========================================================================== */

const MotorDeRisco = (() => {

  // -------------------------------------------------------------------------
  // Limiares compartilhados — valores idênticos em risk_engine.py e orbitguard.ino
  // -------------------------------------------------------------------------
  const LIMIAR_TEMP_ALTO  = 45.0;
  const LIMIAR_TEMP_MEDIO = 35.0;
  const LIMIAR_UMID_ALTO  = 30.0;
  const LIMIAR_UMID_MEDIO = 50.0;

  // Definições dos níveis de risco — rótulos e cores espelham os tokens do style.css
  const NIVEIS_RISCO = {
    BAIXO: {
      nivel:           "BAIXO",
      rotulo:          "Risco Baixo",
      classeCSS:       "risk--low",
      classeAlerta:    "alert--low",
      descricao:       "Condições dentro dos parâmetros normais. Nenhuma ameaça de incêndio detectada.",
      alertaNecessario: false,
    },
    MEDIO: {
      nivel:           "MÉDIO",
      rotulo:          "Risco Moderado",
      classeCSS:       "risk--medium",
      classeAlerta:    "alert--medium",
      descricao:       "Temperatura elevada ou umidade reduzida detectada. Vigilância aumentada recomendada.",
      alertaNecessario: false,
    },
    ALTO: {
      nivel:           "ALTO",
      rotulo:          "Risco Crítico",
      classeCSS:       "risk--high",
      classeAlerta:    "alert--high",
      descricao:       "Combinação perigosa de temperatura alta e umidade baixa. Risco de incêndio crítico.",
      alertaNecessario: true,
    },
  };

  /**
   * Avalia o risco de incêndio a partir de uma única leitura.
   * Ordem de prioridade espelha risk_engine.py: ALTO avaliado primeiro.
   *
   * @param {number} temperatura - graus Celsius
   * @param {number} umidade     - porcentagem de umidade relativa
   * @returns {object} objeto de definição do NivelRisco
   */
  function avaliar(temperatura, umidade) {
    if (temperatura > LIMIAR_TEMP_ALTO && umidade < LIMIAR_UMID_ALTO) {
      return NIVEIS_RISCO.ALTO;
    }
    if (temperatura > LIMIAR_TEMP_MEDIO || umidade < LIMIAR_UMID_MEDIO) {
      return NIVEIS_RISCO.MEDIO;
    }
    return NIVEIS_RISCO.BAIXO;
  }

  return { avaliar, NIVEIS_RISCO };

})();


/* ==========================================================================
   SEÇÃO 3 — GERENCIADOR DE ALERTAS
   Rastreia o histórico de alertas e decide quando um novo deve ser registrado.
   Também dispara o alerta nativo do navegador (BOM) na primeira transição
   para risco ALTO, conforme requisito da disciplina Web Development.
   ========================================================================== */

const GerenciadorDeAlertas = (() => {

  const MAX_ALERTAS = 10;

  let ultimoNivelRisco    = null;  // rastreia o nível anterior para detectar transições
  let contagemAltoRisco   = 0;
  let alertaAltoExibido   = false; // garante que window.alert() apareça apenas uma vez por ciclo ALTO

  /**
   * Determina se um novo alerta deve ser registrado dado o risco atual.
   * Regras:
   *   ALTO  → sempre registra um alerta
   *   MÉDIO → registra apenas na transição a partir de BAIXO
   *   BAIXO → nunca registra alerta
   *
   * Alerta nativo do navegador (window.alert):
   *   Exibido na primeira vez que o risco entra em estado ALTO.
   *   Resetado quando o risco sai de ALTO para permitir re-exibição.
   */
  function avaliar(nivelRisco) {
    const transicaoParaAlto = nivelRisco.nivel === "ALTO" && ultimoNivelRisco !== "ALTO";

    // Alerta nativo do navegador — requisito BOM da disciplina Web Development
    if (transicaoParaAlto && !alertaAltoExibido) {
      alertaAltoExibido = true;
      // setTimeout garante que o DOM seja atualizado antes de bloquear com o alerta
      setTimeout(() => {
        window.alert(
          "⚠ ORBITGUARD — RISCO CRÍTICO DETECTADO\n\n" +
          "Combinação perigosa de temperatura elevada e umidade baixa.\n" +
          "Risco de incêndio em nível crítico. Ação imediata necessária."
        );
      }, 100);
    }

    // Reseta o flag quando o risco sai do nível ALTO
    if (nivelRisco.nivel !== "ALTO") {
      alertaAltoExibido = false;
    }

    const deveAlertar =
      nivelRisco.nivel === "ALTO" ||
      (nivelRisco.nivel === "MÉDIO" && ultimoNivelRisco === "BAIXO");

    ultimoNivelRisco = nivelRisco.nivel;

    if (deveAlertar) {
      if (nivelRisco.nivel === "ALTO") contagemAltoRisco++;
      adicionarAlerta(nivelRisco);
    }

    return contagemAltoRisco;
  }

  /**
   * Adiciona um novo item de alerta ao topo da lista #alerts-list.
   * Remove o placeholder de "nenhum alerta" na primeira chamada.
   * Limita a lista a MAX_ALERTAS entradas.
   */
  function adicionarAlerta(nivelRisco) {
    const lista = document.getElementById("alerts-list");
    const vazio = document.getElementById("alerts-empty");

    if (vazio) vazio.remove();

    // Remove a entrada mais antiga se estiver na capacidade máxima
    while (lista.children.length >= MAX_ALERTAS) {
      lista.removeChild(lista.lastChild);
    }

    const agora = new Date();
    const hora  = agora.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit", second: "2-digit" });

    const li = document.createElement("li");
    li.className = `alert-item ${nivelRisco.classeAlerta}`;
    li.innerHTML = `
      <span class="alert-timestamp">${hora}</span>
      <span class="alert-message">⚠ ${nivelRisco.rotulo} detectado — ${nivelRisco.descricao}</span>
    `;

    // Alertas mais recentes aparecem no topo
    lista.insertBefore(li, lista.firstChild);
  }

  // Limpa todos os alertas e restaura o placeholder de estado vazio
  function limpar() {
    const lista = document.getElementById("alerts-list");
    lista.innerHTML = `<li class="alerts-empty" id="alerts-empty">Nenhum alerta registrado nesta sessão.</li>`;
    contagemAltoRisco = 0;
    ultimoNivelRisco  = null;
    alertaAltoExibido = false;
  }

  return { avaliar, limpar };

})();


/* ==========================================================================
   SEÇÃO 4 — CONTROLADOR DO DASHBOARD
   Orquestra o ciclo de atualização e controla todas as escritas no DOM.
   Expõe analisarManual() para que EntradaManual possa acionar uma renderização.
   ========================================================================== */

const ControladorDashboard = (() => {

  const INTERVALO_TICK = 3000;  // milissegundos entre atualizações automáticas

  // Estatísticas da sessão
  let contagemLeituras = 0;
  let inicioSessao     = null;
  let picoTemp         = null;
  let minimoUmid       = null;

  // Classe CSS de risco atual — rastreada para evitar trocas redundantes no DOM
  let classeRiscoAtual = "";

  // -------------------------------------------------------------------------
  // Cache do DOM — resolvido uma vez na inicialização, nunca consultado no loop
  // -------------------------------------------------------------------------
  const dom = {};

  function cachearDOM() {
    dom.statusDot          = document.getElementById("status-dot");
    dom.statusLabel        = document.getElementById("status-label");
    dom.temperaturaValor   = document.getElementById("temperature-value");
    dom.temperaturaTendencia = document.getElementById("temperature-trend");
    dom.umidadeValor       = document.getElementById("humidity-value");
    dom.umidadeTendencia   = document.getElementById("humidity-trend");
    dom.cardRisco          = document.getElementById("risk-card");
    dom.rotuloNivelRisco   = document.getElementById("risk-level-label");
    dom.descricaoRisco     = document.getElementById("risk-description");
    dom.codigoNivelRisco   = document.getElementById("risk-level-code");
    dom.indicadorInterior  = document.getElementById("risk-indicator-inner");
    dom.statLeituras       = document.getElementById("stat-readings");
    dom.statUptime         = document.getElementById("stat-uptime");
    dom.statPicoTemp       = document.getElementById("stat-peak-temp");
    dom.statMinUmid        = document.getElementById("stat-min-hum");
    dom.statContagemAlto   = document.getElementById("stat-high-count");
    dom.ultimaAtualizacao  = document.getElementById("last-update");
    dom.btnLimparAlertas   = document.getElementById("alerts-clear-btn");
  }

  // -------------------------------------------------------------------------
  // Auxiliares de tendência e DOM
  // -------------------------------------------------------------------------

  // Calcula a direção da tendência comparando valor atual com o anterior
  function calcularTendencia(atual, anterior, limiar = 0.2) {
    const delta = atual - anterior;
    if (delta > limiar)  return { direcao: "rising",  rotulo: "▲ Subindo" };
    if (delta < -limiar) return { direcao: "falling", rotulo: "▼ Descendo" };
    return { direcao: "stable", rotulo: "● Estável" };
  }

  // Escreve um valor e pisca o elemento para sinalizar atualização ao vivo
  function escreverComFlash(elemento, valor) {
    elemento.textContent = valor;
    elemento.classList.remove("flash");
    void elemento.offsetWidth;  // força reflow para reiniciar a animação CSS
    elemento.classList.add("flash");
  }

  // Troca a classe modificadora de risco no card de risco, evitando escritas desnecessárias
  function aplicarClasseRisco(classeCSS) {
    if (classeCSS === classeRiscoAtual) return;
    if (classeRiscoAtual) dom.cardRisco.classList.remove(classeRiscoAtual);
    dom.cardRisco.classList.add(classeCSS);
    classeRiscoAtual = classeCSS;
  }

  // Formata string mm:ss de tempo ativo a partir de milissegundos decorridos
  function formatarUptime(ms) {
    const totalSegundos = Math.floor(ms / 1000);
    const minutos = Math.floor(totalSegundos / 60).toString().padStart(2, "0");
    const segundos = (totalSegundos % 60).toString().padStart(2, "0");
    return `${minutos}:${segundos}`;
  }

  // -------------------------------------------------------------------------
  // renderizarDados — pipeline de renderização compartilhado por auto e manual
  // -------------------------------------------------------------------------

  function renderizarDados(leitura, risco) {
    const tendTemp = calcularTendencia(leitura.temperatura, leitura.tempAnterior);
    const tendUmid = calcularTendencia(leitura.umidade,     leitura.umidAnterior);

    escreverComFlash(dom.temperaturaValor, leitura.temperatura.toFixed(1));
    dom.temperaturaTendencia.textContent = tendTemp.rotulo;
    dom.temperaturaTendencia.className   = `trend-value ${tendTemp.direcao}`;

    escreverComFlash(dom.umidadeValor, leitura.umidade.toFixed(1));
    dom.umidadeTendencia.textContent = tendUmid.rotulo;
    dom.umidadeTendencia.className   = `trend-value ${tendUmid.direcao}`;

    aplicarClasseRisco(risco.classeCSS);
    dom.rotuloNivelRisco.textContent = risco.rotulo.toUpperCase();
    dom.descricaoRisco.textContent   = risco.descricao;
    dom.codigoNivelRisco.textContent = risco.nivel;

    const contagemAlto = GerenciadorDeAlertas.avaliar(risco);

    dom.statLeituras.textContent     = contagemLeituras;
    dom.statUptime.textContent       = formatarUptime(Date.now() - inicioSessao);
    dom.statPicoTemp.textContent     = `${picoTemp.toFixed(1)}°C`;
    dom.statMinUmid.textContent      = `${minimoUmid.toFixed(1)}%`;
    dom.statContagemAlto.textContent = contagemAlto;

    const agora = new Date();
    dom.ultimaAtualizacao.textContent = agora.toLocaleTimeString("pt-BR", {
      hour: "2-digit", minute: "2-digit", second: "2-digit"
    });
  }

  // -------------------------------------------------------------------------
  // Atualização automática — acionada pelo temporizador de simulação
  // -------------------------------------------------------------------------

  function atualizar() {
    SimuladorSensor.tick();
    const leitura = SimuladorSensor.obterLeitura();
    const risco   = MotorDeRisco.avaliar(leitura.temperatura, leitura.umidade);

    contagemLeituras++;
    if (picoTemp  === null || leitura.temperatura > picoTemp)  picoTemp  = leitura.temperatura;
    if (minimoUmid === null || leitura.umidade    < minimoUmid) minimoUmid = leitura.umidade;

    renderizarDados(leitura, risco);
  }

  // -------------------------------------------------------------------------
  // Análise manual — chamada por EntradaManual com valores fornecidos pelo usuário
  // -------------------------------------------------------------------------

  function analisarManual(temperatura, umidade) {
    const risco = MotorDeRisco.avaliar(temperatura, umidade);

    contagemLeituras++;
    if (picoTemp  === null || temperatura > picoTemp)  picoTemp  = temperatura;
    if (minimoUmid === null || umidade    < minimoUmid) minimoUmid = umidade;

    // tempAnterior === temperatura → tendência exibida como Estável (sem contexto temporal)
    renderizarDados(
      { temperatura, umidade, tempAnterior: temperatura, umidAnterior: umidade },
      risco
    );

    return risco;
  }

  // -------------------------------------------------------------------------
  // Inicialização
  // -------------------------------------------------------------------------

  function inicializar() {
    cachearDOM();

    dom.statusDot.classList.add("online");
    dom.statusLabel.textContent = "Sistema Online";

    inicioSessao = Date.now();

    dom.btnLimparAlertas.addEventListener("click", () => {
      GerenciadorDeAlertas.limpar();
    });

    atualizar();
    setInterval(atualizar, INTERVALO_TICK);
  }

  return { inicializar, analisarManual };

})();


/* ==========================================================================
   SEÇÃO 5 — ENTRADA MANUAL
   Valida os valores inseridos pelo usuário e delega ao ControladorDashboard.
   Não contém lógica de risco — toda avaliação é feita via MotorDeRisco.
   ========================================================================== */

const EntradaManual = (() => {

  const dom = {};

  // Mensagens exibidas abaixo do formulário
  const DICAS = {
    padrao:  "Insira os valores e clique em Analisar Risco. A simulação continua em segundo plano.",
    sucesso: (rotulo) => `Análise concluída — ${rotulo} detectado.`,
    erro:    (msg)    => `⚠ ${msg}`,
  };

  function cachearDOM() {
    dom.inputTemp  = document.getElementById("input-temperature");
    dom.inputUmid  = document.getElementById("input-humidity");
    dom.btnAnalisar = document.getElementById("analyze-btn");
    dom.dica        = document.getElementById("manual-hint");
    dom.badge       = document.getElementById("manual-badge");
  }

  function definirDica(texto, tipo = "padrao") {
    dom.dica.textContent = texto;
    dom.dica.className   = `manual-hint${tipo !== "padrao" ? ` hint-${tipo}` : ""}`;
  }

  function limparErroInput() {
    dom.inputTemp.classList.remove("input-error");
    dom.inputUmid.classList.remove("input-error");
  }

  /**
   * Valida os dois campos de entrada.
   * Retorna { valido: true, temperatura, umidade } ou { valido: false, mensagem, campo }.
   */
  function validar() {
    const rawTemp = dom.inputTemp.value.trim();
    const rawUmid = dom.inputUmid.value.trim();

    if (rawTemp === "" && rawUmid === "") {
      return { valido: false, mensagem: "Ambos os campos estão vazios. Insira temperatura e umidade.", campo: "ambos" };
    }
    if (rawTemp === "") {
      return { valido: false, mensagem: "Temperatura é obrigatória.", campo: "temp" };
    }
    if (rawUmid === "") {
      return { valido: false, mensagem: "Umidade é obrigatória.", campo: "umid" };
    }

    const temperatura = parseFloat(rawTemp);
    const umidade     = parseFloat(rawUmid);

    if (isNaN(temperatura)) {
      return { valido: false, mensagem: "Temperatura deve ser um número.", campo: "temp" };
    }
    if (isNaN(umidade)) {
      return { valido: false, mensagem: "Umidade deve ser um número.", campo: "umid" };
    }
    if (temperatura < -40 || temperatura > 85) {
      return { valido: false, mensagem: "Temperatura deve estar entre −40 e 85 °C.", campo: "temp" };
    }
    if (umidade < 0 || umidade > 100) {
      return { valido: false, mensagem: "Umidade deve estar entre 0 e 100 %.", campo: "umid" };
    }

    return { valido: true, temperatura, umidade };
  }

  function aoAnalisar() {
    limparErroInput();
    const resultado = validar();

    if (!resultado.valido) {
      if (resultado.campo === "temp" || resultado.campo === "ambos") dom.inputTemp.classList.add("input-error");
      if (resultado.campo === "umid" || resultado.campo === "ambos") dom.inputUmid.classList.add("input-error");
      definirDica(DICAS.erro(resultado.mensagem), "erro");
      return;
    }

    const risco = ControladorDashboard.analisarManual(resultado.temperatura, resultado.umidade);

    // Atualiza badge e dica para refletir o modo manual
    dom.badge.textContent = "Manual";
    dom.badge.classList.add("active");

    const tipoHint = risco.nivel === "ALTO" ? "erro" : risco.nivel === "MÉDIO" ? "aviso" : "sucesso";
    definirDica(DICAS.sucesso(risco.rotulo), tipoHint);
  }

  // Reverte o badge para "Auto" após a próxima atualização automática
  function resetarBadge() {
    dom.badge.textContent = "Auto";
    dom.badge.classList.remove("active");
    definirDica(DICAS.padrao);
  }

  function inicializar() {
    cachearDOM();
    dom.btnAnalisar.addEventListener("click", aoAnalisar);

    // Permite acionar a análise pressionando Enter nos campos de input
    [dom.inputTemp, dom.inputUmid].forEach((input) => {
      input.addEventListener("keydown", (e) => {
        if (e.key === "Enter") aoAnalisar();
      });
      // Remove o estilo de erro assim que o usuário começa a digitar novamente
      input.addEventListener("input", () => {
        input.classList.remove("input-error");
        definirDica(DICAS.padrao);
        resetarBadge();
      });
    });
  }

  return { inicializar, resetarBadge };

})();


/* ==========================================================================
   SEÇÃO 6 — EFEITOS VISUAIS
   Controla os três efeitos ambientais baseados em CSS:
     1. Brilho do cursor  — atualiza --mx / --my no <body>
     2. Orbs de aurora    — injeta dois elementos flutuantes de fundo
     3. Cabeçalho com scroll — adiciona classe .scrolled ao header ao rolar
   Operações puras de DOM/estilo — sem lógica de risco.
   ========================================================================== */

const EfeitosVisuais = (() => {

  // Atualiza as variáveis CSS do cursor a cada movimento do mouse
  function inicializarBrilhoCursor() {
    document.addEventListener("mousemove", (e) => {
      document.body.style.setProperty("--mx", e.clientX + "px");
      document.body.style.setProperty("--my", e.clientY + "px");
    });
  }

  // Injeta os dois orbs de aurora no fundo da página
  function inicializarOrbsAurora() {
    const orb1 = document.createElement("div");
    orb1.className = "aurora-orb aurora-orb-1";

    const orb2 = document.createElement("div");
    orb2.className = "aurora-orb aurora-orb-2";

    document.body.appendChild(orb1);
    document.body.appendChild(orb2);
  }

  // Aplica classe .scrolled ao cabeçalho quando a página é rolada
  function inicializarScrollHeader() {
    const header = document.querySelector(".site-header");
    window.addEventListener("scroll", () => {
      header.classList.toggle("scrolled", window.scrollY > 10);
    }, { passive: true });
  }

  function inicializar() {
    inicializarBrilhoCursor();
    inicializarOrbsAurora();
    inicializarScrollHeader();
  }

  return { inicializar };

})();


/* ==========================================================================
   PONTO DE ENTRADA
   DOM garantidamente pronto pois este script é carregado no final do <body>.
   ========================================================================== */

EfeitosVisuais.inicializar();
EntradaManual.inicializar();
ControladorDashboard.inicializar();

// Reverte o badge do modo manual para "Auto" após a próxima atualização automática.
// Usa MutationObserver no #last-update: cada vez que o ticker escreve nele,
// verifica se uma análise manual foi executada e reseta o badge.
(() => {
  let analiseManualPendente = false;

  const originalAnalisar = ControladorDashboard.analisarManual;

  // Intercepta analisarManual para registrar que uma análise manual ocorreu
  ControladorDashboard.analisarManual = function(temp, umid) {
    analiseManualPendente = true;
    return originalAnalisar(temp, umid);
  };

  // Observa o elemento de timestamp — atualizado a cada tick automático
  const elUltimaAtualizacao = document.getElementById("last-update");
  if (elUltimaAtualizacao) {
    new MutationObserver(() => {
      if (analiseManualPendente) {
        analiseManualPendente = false;
        EntradaManual.resetarBadge();
      }
    }).observe(elUltimaAtualizacao, { childList: true });
  }
})();

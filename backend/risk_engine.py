"""
OrbitGuard - Motor de Risco
============================
Lógica de domínio pura para avaliação de risco de incêndio.

As regras de negócio são definidas aqui e espelhadas em script.js e orbitguard.ino.
Qualquer alteração nos limiares ou níveis de risco deve ser refletida nos três arquivos.

Níveis de risco:
  BAIXO    - Condições normais. Nenhuma ameaça imediata detectada.
  MÉDIO    - Condições elevadas. Monitoramento recomendado.
  ALTO     - Condições críticas. Ação imediata necessária.
"""

from dataclasses import dataclass, field
from datetime import datetime


# ---------------------------------------------------------------------------
# Limiares compartilhados — valores idênticos em script.js e orbitguard.ino
# ---------------------------------------------------------------------------

LIMIAR_TEMP_ALTO  = 45.0   # °C — acima disso, risco ALTO é possível
LIMIAR_TEMP_MEDIO = 35.0   # °C — acima disso, risco MÉDIO é possível
LIMIAR_UM_ALTO    = 30.0   # %  — abaixo disso, risco ALTO é possível
LIMIAR_UM_MEDIO   = 50.0   # %  — abaixo disso, risco MÉDIO é possível


# ---------------------------------------------------------------------------
# Estruturas de dados
# ---------------------------------------------------------------------------

@dataclass
class NivelRisco:
    nivel: str            # "BAIXO" | "MÉDIO" | "ALTO"
    rotulo: str           # Rótulo legível exibido em todas as plataformas
    descricao: str        # Mensagem contextual para relatórios e console
    alerta_necessario: bool  # True apenas para ALTO — aciona buzzer/painel de alertas


@dataclass
class Leitura:
    temperatura: float
    umidade: float
    timestamp: datetime = field(default_factory=datetime.now)


@dataclass
class Relatorio:
    gerado_em: datetime
    total_leituras: int
    distribuicao_risco: dict        # {"BAIXO": n, "MÉDIO": n, "ALTO": n}
    pico_temperatura: float
    minimo_umidade: float
    pico_risco: NivelRisco
    resumo: str


# ---------------------------------------------------------------------------
# Definições dos níveis de risco — fonte única para rótulos e descrições
# ---------------------------------------------------------------------------

NIVEIS_RISCO = {
    "BAIXO": NivelRisco(
        nivel="BAIXO",
        rotulo="Risco Baixo",
        descricao="Condições dentro dos parâmetros normais. Nenhuma ameaça de incêndio detectada.",
        alerta_necessario=False,
    ),
    "MÉDIO": NivelRisco(
        nivel="MÉDIO",
        rotulo="Risco Moderado",
        descricao="Temperatura elevada ou umidade reduzida detectada. Vigilância aumentada recomendada.",
        alerta_necessario=False,
    ),
    "ALTO": NivelRisco(
        nivel="ALTO",
        rotulo="Risco Crítico",
        descricao="Combinação perigosa de temperatura alta e umidade baixa. Risco de incêndio crítico.",
        alerta_necessario=True,
    ),
}


# ---------------------------------------------------------------------------
# Funções principais
# ---------------------------------------------------------------------------

def calcular_risco(temperatura: float, umidade: float) -> NivelRisco:
    """
    Avalia o risco de incêndio a partir de uma única leitura de sensor.

    Ordem de prioridade: ALTO é avaliado primeiro para nunca ser mascarado por MÉDIO.

    Args:
        temperatura: Temperatura atual em graus Celsius.
        umidade:     Umidade relativa atual em porcentagem (0–100).

    Returns:
        Um dataclass NivelRisco descrevendo o risco avaliado.
    """
    if temperatura > LIMIAR_TEMP_ALTO and umidade < LIMIAR_UM_ALTO:
        return NIVEIS_RISCO["ALTO"]

    if temperatura > LIMIAR_TEMP_MEDIO or umidade < LIMIAR_UM_MEDIO:
        return NIVEIS_RISCO["MÉDIO"]

    return NIVEIS_RISCO["BAIXO"]


def gerar_relatorio(leituras: list) -> Relatorio:
    """
    Agrega uma lista de objetos Leitura em um relatório estruturado.

    Args:
        leituras: Lista de instâncias do dataclass Leitura.

    Returns:
        Um dataclass Relatorio com distribuição, picos e resumo em texto.

    Raises:
        ValueError: Se a lista de leituras estiver vazia.
    """
    if not leituras:
        raise ValueError("Não é possível gerar um relatório a partir de uma lista vazia.")

    distribuicao = {"BAIXO": 0, "MÉDIO": 0, "ALTO": 0}
    pico_temperatura = leituras[0].temperatura
    minimo_umidade   = leituras[0].umidade
    pico_risco       = NIVEIS_RISCO["BAIXO"]

    prioridade_risco = {"BAIXO": 0, "MÉDIO": 1, "ALTO": 2}

    for leitura in leituras:
        risco = calcular_risco(leitura.temperatura, leitura.umidade)
        distribuicao[risco.nivel] += 1

        if leitura.temperatura > pico_temperatura:
            pico_temperatura = leitura.temperatura

        if leitura.umidade < minimo_umidade:
            minimo_umidade = leitura.umidade

        if prioridade_risco[risco.nivel] > prioridade_risco[pico_risco.nivel]:
            pico_risco = risco

    total     = len(leituras)
    pct_alto  = (distribuicao["ALTO"] / total) * 100

    if distribuicao["ALTO"] > 0:
        resumo = (
            f"ALERTA: {distribuicao['ALTO']} de {total} leituras atingiram nível CRÍTICO "
            f"({pct_alto:.1f}%). Revisão imediata necessária."
        )
    elif distribuicao["MÉDIO"] > 0:
        resumo = (
            f"ATENÇÃO: {distribuicao['MÉDIO']} de {total} leituras atingiram nível MODERADO. "
            f"As condições requerem monitoramento."
        )
    else:
        resumo = f"Todas as {total} leituras permaneceram dentro dos parâmetros de risco BAIXO."

    return Relatorio(
        gerado_em=datetime.now(),
        total_leituras=total,
        distribuicao_risco=distribuicao,
        pico_temperatura=pico_temperatura,
        minimo_umidade=minimo_umidade,
        pico_risco=pico_risco,
        resumo=resumo,
    )

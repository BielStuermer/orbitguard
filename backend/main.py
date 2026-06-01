"""
OrbitGuard - Aplicação Principal
==================================
Ponto de entrada do runtime Python do OrbitGuard.

Este módulo é responsável por toda a entrada e saída no console.
Não contém nenhuma lógica de risco — todos os cálculos são delegados a risk_engine.py.

Uso:
    python main.py
"""

import os
from datetime import datetime
from risk_engine import Leitura, calcular_risco, gerar_relatorio


# ---------------------------------------------------------------------------
# Constantes de exibição
# ---------------------------------------------------------------------------

ARQUIVO_RELATORIO = "orbitguard_relatorio.txt"

# Larguras dos separadores visuais
LINHA_LARGA    = "=" * 52
LINHA_ESTREITA = "-" * 52

# Códigos de cor ANSI para saída no terminal
COR = {
    "BAIXO":  "\033[92m",   # Verde
    "MÉDIO":  "\033[93m",   # Amarelo
    "ALTO":   "\033[91m",   # Vermelho
    "RESET":  "\033[0m",
    "NEGRITO":"\033[1m",
    "TÊNUE":  "\033[2m",
    "CIANO":  "\033[96m",
}


# ---------------------------------------------------------------------------
# Funções auxiliares de formatação
# ---------------------------------------------------------------------------

def colorir(texto: str, chave_cor: str) -> str:
    return f"{COR[chave_cor]}{texto}{COR['RESET']}"


def imprimir_cabecalho():
    os.system("cls" if os.name == "nt" else "clear")
    print(colorir(LINHA_LARGA, "CIANO"))
    print(colorir("         ◉  ORBITGUARD  ◉", "NEGRITO"))
    print(colorir("   Monitor de Risco de Incêndio Ambiental", "TÊNUE"))
    print(colorir("         Global Solution — 2026", "TÊNUE"))
    print(colorir(LINHA_LARGA, "CIANO"))
    print()


def imprimir_card_risco(temperatura: float, umidade: float, risco):
    """Exibe o card de risco no console — espelha o widget risk-card do frontend."""
    chave_cor = risco.nivel  # "BAIXO", "MÉDIO" ou "ALTO"

    print(LINHA_ESTREITA)
    print(f"  Temperatura :  {colorir(f'{temperatura:.1f} °C', chave_cor)}")
    print(f"  Umidade     :  {colorir(f'{umidade:.1f} %', chave_cor)}")
    print(LINHA_ESTREITA)
    print(f"  Nível de Risco  :  {colorir(risco.rotulo.upper(), chave_cor)}")
    print(f"  Status          :  {risco.descricao}")

    if risco.alerta_necessario:
        print()
        print(colorir("  ⚠  ALERTA: Condições críticas detectadas!", "ALTO"))

    print(LINHA_ESTREITA)


def imprimir_resumo_relatorio(relatorio):
    """Exibe o resumo do relatório da sessão no console."""
    print()
    print(colorir(LINHA_LARGA, "CIANO"))
    print(colorir("           RELATÓRIO DA SESSÃO", "NEGRITO"))
    print(colorir(LINHA_LARGA, "CIANO"))
    print(f"  Gerado em          : {relatorio.gerado_em.strftime('%d/%m/%Y %H:%M:%S')}")
    print(f"  Total de leituras  : {relatorio.total_leituras}")
    print()
    print(f"  Distribuição de Risco:")
    print(f"    {colorir('BAIXO  ', 'BAIXO')}  : {relatorio.distribuicao_risco['BAIXO']:>3} leitura(s)")
    print(f"    {colorir('MÉDIO  ', 'MÉDIO')}  : {relatorio.distribuicao_risco['MÉDIO']:>3} leitura(s)")
    print(f"    {colorir('ALTO   ', 'ALTO')}   : {relatorio.distribuicao_risco['ALTO']:>3} leitura(s)")
    print()
    print(f"  Pico de temperatura : {relatorio.pico_temperatura:.1f} °C")
    print(f"  Mínimo de umidade   : {relatorio.minimo_umidade:.1f} %")
    print(f"  Pico de risco       : {colorir(relatorio.pico_risco.rotulo, relatorio.pico_risco.nivel)}")
    print()
    print(f"  Resumo : {relatorio.resumo}")
    print(colorir(LINHA_LARGA, "CIANO"))


# ---------------------------------------------------------------------------
# Funções auxiliares de entrada
# ---------------------------------------------------------------------------

def ler_float(prompt: str, min_val: float, max_val: float) -> float:
    """Lê e valida um valor float dentro de um intervalo definido."""
    while True:
        try:
            raw   = input(prompt).strip()
            valor = float(raw)
            if not (min_val <= valor <= max_val):
                print(colorir(
                    f"  Valor deve estar entre {min_val} e {max_val}. Tente novamente.",
                    "MÉDIO"
                ))
                continue
            return valor
        except ValueError:
            print(colorir("  Entrada inválida. Digite um valor numérico.", "MÉDIO"))


def perguntar_sim_nao(prompt: str) -> bool:
    """Faz uma pergunta sim/não. Retorna True para 's', False para 'n'."""
    while True:
        resposta = input(prompt).strip().lower()
        if resposta in ("s", "sim"):
            return True
        if resposta in ("n", "nao", "não"):
            return False
        print(colorir("  Por favor, digite 's' ou 'n'.", "MÉDIO"))


# ---------------------------------------------------------------------------
# Gravação do relatório em arquivo
# ---------------------------------------------------------------------------

def salvar_relatorio(relatorio) -> str:
    """Grava o relatório da sessão em um arquivo de texto. Retorna o caminho do arquivo."""
    linhas = [
        "ORBITGUARD — RELATÓRIO DA SESSÃO",
        LINHA_LARGA,
        f"Gerado em            : {relatorio.gerado_em.strftime('%d/%m/%Y %H:%M:%S')}",
        f"Total de leituras    : {relatorio.total_leituras}",
        "",
        "Distribuição de Risco",
        f"  BAIXO  : {relatorio.distribuicao_risco['BAIXO']}",
        f"  MÉDIO  : {relatorio.distribuicao_risco['MÉDIO']}",
        f"  ALTO   : {relatorio.distribuicao_risco['ALTO']}",
        "",
        f"Pico de temperatura  : {relatorio.pico_temperatura:.1f} °C",
        f"Mínimo de umidade    : {relatorio.minimo_umidade:.1f} %",
        f"Pico de risco        : {relatorio.pico_risco.rotulo}",
        "",
        "Resumo",
        relatorio.resumo,
        LINHA_LARGA,
    ]

    with open(ARQUIVO_RELATORIO, "w", encoding="utf-8") as f:
        f.write("\n".join(linhas))

    return os.path.abspath(ARQUIVO_RELATORIO)


# ---------------------------------------------------------------------------
# Loop principal da sessão
# ---------------------------------------------------------------------------

def executar_sessao():
    """
    Sessão interativa. Coleta leituras de sensor uma a uma,
    exibe um card de risco para cada, e gera um relatório final.
    """
    imprimir_cabecalho()
    print("  Bem-vindo ao OrbitGuard.")
    print("  Insira as leituras dos sensores para avaliar o risco de incêndio.")
    print()

    leituras = []

    while True:
        print(f"  {colorir('— Leitura #' + str(len(leituras) + 1), 'CIANO')}")
        print()

        temperatura = ler_float(
            "  Temperatura (°C) [-40 a 85]: ",
            min_val=-40.0,
            max_val=85.0,
        )
        umidade = ler_float(
            "  Umidade    (%)  [0 a 100] : ",
            min_val=0.0,
            max_val=100.0,
        )

        risco   = calcular_risco(temperatura, umidade)
        leitura = Leitura(temperatura=temperatura, umidade=umidade)
        leituras.append(leitura)

        print()
        imprimir_card_risco(temperatura, umidade, risco)
        print()

        continuar = perguntar_sim_nao("  Adicionar outra leitura? (s/n): ")
        print()

        if not continuar:
            break

    # Gerar e exibir o relatório da sessão
    relatorio = gerar_relatorio(leituras)
    imprimir_resumo_relatorio(relatorio)

    # Persistir relatório em arquivo
    salvar = perguntar_sim_nao("\n  Salvar relatório em arquivo? (s/n): ")
    if salvar:
        caminho = salvar_relatorio(relatorio)
        print(colorir(f"\n  Relatório salvo em: {caminho}", "CIANO"))

    print()
    print(colorir("  Sessão OrbitGuard encerrada.", "TÊNUE"))
    print()


# ---------------------------------------------------------------------------
# Ponto de entrada
# ---------------------------------------------------------------------------

if __name__ == "__main__":
    executar_sessao()

#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
Lê um arquivo M3U (lista.txt) e extrai apenas "Nome (Ano)" de cada filme.
Gera o arquivo listanomeano.txt no mesmo diretório.
"""

import os
import re

# Caminhos
PASTA = "/home/serrabr/Área de trabalho/Py"
ARQUIVO_ENTRADA = os.path.join(PASTA, "lista.txt")
ARQUIVO_SAIDA = os.path.join(PASTA, "listanomeano.txt")

# Regex para capturar o nome e o ano no final da linha.
# Ex.: ...,#UberXTáxis (2017) [493610]
#      ...,100 Yards (Legendado) (2019) [2000586661]
#      ...,A Arte de Ser Heumann [1050981]   -> sem ano
PADRAO = re.compile(r',(?P<nome>.+?)\s*\((?P<ano>\d{4})\)\s*\[\d+\]\s*$')


def extrair(linha: str):
    """Retorna (nome, ano) ou None se não casar o padrão."""
    m = PADRAO.search(linha.strip())
    if not m:
        return None
    nome = m.group("nome").strip()
    ano = m.group("ano")
    return nome, ano


def main():
    if not os.path.isfile(ARQUIVO_ENTRADA):
        print(f"[ERRO] Arquivo não encontrado: {ARQUIVO_ENTRADA}")
        return

    resultados = []
    total_linhas = 0

    with open(ARQUIVO_ENTRADA, "r", encoding="utf-8", errors="replace") as f:
        for linha in f:
            if not linha.startswith("#EXTINF"):
                continue
            total_linhas += 1
            item = extrair(linha)
            if item:
                nome, ano = item
                resultados.append(f"{nome} ({ano})")
            else:
                # Fallback: pega tudo depois da última vírgula, sem o [id]
                m = re.search(r',(.+?)\s*\[\d+\]\s*$', linha)
                if m:
                    resultados.append(m.group(1).strip())

    with open(ARQUIVO_SAIDA, "w", encoding="utf-8") as f:
        f.write("\n".join(resultados) + "\n")

    print(f"[OK] Linhas #EXTINF lidas: {total_linhas}")
    print(f"[OK] Filmes extraídos: {len(resultados)}")
    print(f"[OK] Arquivo gerado: {ARQUIVO_SAIDA}")


if __name__ == "__main__":
    main()

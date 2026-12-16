#!/usr/bin/env python3
# -*- coding: utf-8 -*-
import os
import re
import time
import requests

PASTA = "/home/serrabr/Área de trabalho/Py"
ENTRADA = os.path.join(PASTA, "listanomeano.txt")
SAIDA = os.path.join(PASTA, "listanomeano_imdb.txt")

OMDB_KEY = "df7d08a8"
OMDB_URL = "http://www.omdbapi.com/"

PADRAO_ENTRADA = re.compile(r"^(?P<nome>.+?)\s*\((?P<ano>\d{4})\)\s*$")


def limpar_nome(nome: str) -> str:
    """Remove sufixos que atrapalham a busca no OMDb."""
    nome = re.sub(r"\s*\((?:Legendado|Dublado|Nacional|HD|SD|4K)\)\s*$",
                  "", nome, flags=re.IGNORECASE)
    nome = nome.lstrip("#")
    nome = re.sub(r"\s+", " ", nome).strip()
    return nome


def buscar_nota_omdb(nome: str, ano: str):
    tentativas = [nome]
    limpo = limpar_nome(nome)
    if limpo != nome:
        tentativas.append(limpo)

    for titulo in tentativas:
        params = {"t": titulo, "apikey": OMDB_KEY}
        if ano:
            params["y"] = ano
        try:
            r = requests.get(OMDB_URL, params=params, timeout=10)
            if r.status_code == 401:
                print("\n[FATAL] Chave OMDb inválida ou não ativada. Edite OMDB_KEY e ative a chave no e-mail.")
                raise SystemExit(1)
            r.raise_for_status()
            data = r.json()
            if data.get("Response") == "True":
                nota = data.get("imdbRating")
                if nota and nota != "N/A":
                    return str(nota).replace(".", ",")
        except SystemExit:
            raise
        except Exception as e:
            print(f"  [ERRO] {e}")
    return None


def main():
    if not os.path.isfile(ENTRADA):
        print(f"[ERRO] Arquivo não encontrado: {ENTRADA}")
        return

    resultados = []
    total = 0
    encontrados = 0

    with open(ENTRADA, "r", encoding="utf-8") as f:
        for linha in f:
            linha = linha.strip()
            if not linha:
                continue
            total += 1
            m = PADRAO_ENTRADA.match(linha)
            nome, ano = (m.group("nome"), m.group("ano")) if m else (linha, "")

            print(f"[{total}] {nome} ({ano})...", end=" ")
            nota = buscar_nota_omdb(nome, ano)
            if nota:
                print(f"IMDb {nota}/10")
                resultados.append(f"{linha} IMDb {nota}/10")
                encontrados += 1
            else:
                print("N/A")
                resultados.append(f"{linha} IMDb N/A")
            time.sleep(0.3)

    with open(SAIDA, "w", encoding="utf-8") as f:
        f.write("\n".join(resultados) + "\n")

    print(f"\n[OK] Arquivo gerado: {SAIDA}")
    print(f"[OK] Total: {total} | Com nota: {encontrados}")


if __name__ == "__main__":
    main()

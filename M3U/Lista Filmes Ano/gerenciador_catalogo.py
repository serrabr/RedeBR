#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Gerenciador unificado de catálogos TMDB + IMDb.

- Coleta filmes e séries do TMDB em PT-BR e EN-US.
- Armazena os dados e checkpoints em SQLite.
- Importa os JSON legados dos scripts tmdb.py/imdb.py.
- Consulta IMDb com filtro de tipo correto e validação de título/ano.
- Retoma após interrupções e permite repetir erros/não encontrados.
- Exporta os TXT legados e versões combinadas TMDB + IMDb.

Requisitos: Python 3.10+, requests, imdbinfo.
"""
from __future__ import annotations

import sys
sys.dont_write_bytecode = True

import difflib
import getpass
import json
import os
import re
import shutil
import sqlite3
import sys
import time
import unicodedata
from datetime import datetime
from pathlib import Path
from typing import Any, Iterable

try:
    import requests
    from requests.adapters import HTTPAdapter
    from urllib3.util.retry import Retry
except ImportError as exc:  # pragma: no cover - orientação ao usuário
    raise SystemExit("Dependência ausente. Instale com: python -m pip install requests imdbinfo") from exc

try:
    from imdbinfo import search_title, TitleType
except ImportError:
    search_title = None
    TitleType = None


# ---------------------------------------------------------------------------
# CONFIGURAÇÃO — ajuste aqui se necessário
# ---------------------------------------------------------------------------
ANO_INICIO_PADRAO = 2015
ANO_FIM_PADRAO = 2026
IDIOMAS_TMDB = (("pt-BR", "pt"), ("en-US", "en"))
IDIOMAS_EXCLUIDOS_SERIES = {"ja", "zh", "cn", "ko", "th"}
PAUSA_IMDB = 1.5                 # intervalo entre consultas ao IMDb
PAUSA_TMDB = 0.25                # intervalo entre páginas do TMDB
IMDB_LIMIAR_CORRESPONDENCIA = 0.93
MAX_PAGINAS_TMDB = 500
TMDB_BASE_URL = "https://api.themoviedb.org/3"

BASE_DIR = Path(__file__).resolve().parent
DIR_DADOS = BASE_DIR / "DADOS"
DIR_BANCO = DIR_DADOS / "BANCO"
DIR_JSON = DIR_DADOS / "JSON_COMPATIBILIDADE"
DIR_CONFIG = BASE_DIR / "CONFIG"
# CONSULTA agora acompanha o programa: fica dentro da pasta onde o script está.
# A variável de ambiente continua disponível para quem quiser personalizar o destino.
DIR_SAIDA = Path(os.environ.get(
    "CATALOGO_DIR_SAIDA",
    str(BASE_DIR / "CONSULTA")
)).expanduser()
DIR_BACKUPS = DIR_SAIDA / "BACKUPS"
DB_PATH = Path(os.environ.get("CATALOGO_DB", str(DIR_BANCO / "catalogo_tmdb_imdb.sqlite3"))).expanduser()
ARQ_IDGE = DIR_CONFIG / "idge.txt"
ARQ_IDGE_LEGADO = BASE_DIR / "idge.txt"
ARQ_API = BASE_DIR / "API.TXT"
URL_API_TMDB = "https://www.themoviedb.org/settings/api"

TIPOS = {
    "movie": {
        "nome": "Filmes", "plural": "filmes", "endpoint": "discover/movie",
        "param_ano": "primary_release_year", "campo_titulo": "title",
        "campo_original": "original_title", "generos_endpoint": "genre/movie/list",
        "imdb_type": "Movies",
    },
    "tv": {
        "nome": "Séries", "plural": "series", "endpoint": "discover/tv",
        "param_ano": "first_air_date_year", "campo_titulo": "name",
        "campo_original": "original_name", "generos_endpoint": "genre/tv/list",
        "imdb_type": "Series",
    },
}

FAIXAS_EXCLUIDAS_UNICODE = [
    (0x0600, 0x06FF), (0x0750, 0x077F), (0x08A0, 0x08FF),
    (0xFB50, 0xFDFF), (0xFE70, 0xFEFF), (0x4E00, 0x9FFF),
    (0x3400, 0x4DBF), (0x3040, 0x309F), (0x30A0, 0x30FF),
    (0xAC00, 0xD7AF), (0x0E00, 0x0E7F), (0x0E80, 0x0EFF),
    (0x1000, 0x109F), (0x1780, 0x17FF), (0x0590, 0x05FF),
    (0x0700, 0x074F), (0x1200, 0x137F),
]


# ---------------------------------------------------------------------------
# UTILITÁRIOS
# ---------------------------------------------------------------------------
def agora() -> str:
    return datetime.now().isoformat(timespec="seconds")


def garantir_pastas() -> None:
    """Cria somente as pastas próprias de dados/configuração/saída."""
    DIR_DADOS.mkdir(parents=True, exist_ok=True)
    DIR_BANCO.mkdir(parents=True, exist_ok=True)
    DIR_JSON.mkdir(parents=True, exist_ok=True)
    DIR_CONFIG.mkdir(parents=True, exist_ok=True)
    DIR_SAIDA.mkdir(parents=True, exist_ok=True)
    DB_PATH.parent.mkdir(parents=True, exist_ok=True)


def caminho_saida(nome: str) -> Path:
    garantir_pastas()
    return DIR_SAIDA / nome


def criar_backup(caminho: Path) -> None:
    """Guarda versões anteriores na pasta única CONSULTA/BACKUPS."""
    if caminho.exists() and caminho.is_file():
        DIR_BACKUPS.mkdir(parents=True, exist_ok=True)
        marca = datetime.now().strftime("%Y%m%d_%H%M%S_%f")
        backup = DIR_BACKUPS / f"{caminho.name}.{marca}.bak"
        try:
            shutil.copy2(caminho, backup)
        except OSError as exc:
            raise OSError(f"Não foi possível criar backup de {caminho}: {exc}") from exc


def salvar_texto_atomico(caminho: Path, conteudo: str) -> None:
    caminho.parent.mkdir(parents=True, exist_ok=True)
    criar_backup(caminho)
    temporario = caminho.with_suffix(caminho.suffix + ".tmp")
    temporario.write_text(conteudo, encoding="utf-8")
    os.replace(temporario, caminho)


def salvar_json_atomico(caminho: Path, dados: Any) -> None:
    caminho.parent.mkdir(parents=True, exist_ok=True)
    criar_backup(caminho)
    temporario = caminho.with_suffix(caminho.suffix + ".tmp")
    with temporario.open("w", encoding="utf-8") as arquivo:
        json.dump(dados, arquivo, ensure_ascii=False, indent=2)
    os.replace(temporario, caminho)


def carregar_json(caminho: Path, padrao: Any) -> Any:
    if not caminho.exists():
        return padrao
    try:
        with caminho.open("r", encoding="utf-8") as arquivo:
            return json.load(arquivo)
    except (OSError, json.JSONDecodeError) as exc:
        print(f"Aviso: não foi possível ler {caminho.name}: {exc}")
        return padrao


def pedir_inteiro(texto: str, padrao: int, minimo: int, maximo: int) -> int:
    valor = input(f"{texto} [{padrao}]: ").strip()
    if not valor:
        return padrao
    if not valor.isdigit() or not minimo <= int(valor) <= maximo:
        print(f"Valor inválido. Use um número entre {minimo} e {maximo}.")
        return padrao
    return int(valor)


def normalizar_titulo(texto: str | None) -> str:
    texto = texto or ""
    texto = unicodedata.normalize("NFKD", texto)
    texto = "".join(ch for ch in texto if not unicodedata.combining(ch))
    return re.sub(r"[^a-z0-9]", "", texto.casefold())


def titulo_tem_caractere_excluido(titulo: str) -> bool:
    return any(inicio <= ord(ch) <= fim
               for ch in titulo
               for inicio, fim in FAIXAS_EXCLUIDAS_UNICODE)


def texto_attr(obj: Any, *nomes: str, padrao: Any = None) -> Any:
    for nome in nomes:
        try:
            valor = getattr(obj, nome)
        except Exception:
            valor = None
        if valor is not None:
            return valor
    return padrao


def numero_ou_none(valor: Any) -> float | None:
    if valor in (None, "", "N/A"):
        return None
    try:
        return float(valor)
    except (TypeError, ValueError):
        return None


def carregar_idge() -> dict[str, str]:
    tabela: dict[str, str] = {}
    # O arquivo antigo na raiz é aceito somente como fonte de leitura.
    caminho = ARQ_IDGE if ARQ_IDGE.exists() else ARQ_IDGE_LEGADO
    if not caminho.exists():
        return tabela
    try:
        for linha in caminho.read_text(encoding="utf-8").splitlines():
            linha = linha.strip()
            if linha and not linha.startswith("#") and "=" in linha:
                chave, nome = linha.split("=", 1)
                tabela[chave.strip()] = nome.strip()
    except OSError as exc:
        print(f"Aviso ao ler idge.txt: {exc}")
    return tabela


# ---------------------------------------------------------------------------
# BANCO SQLITE
# ---------------------------------------------------------------------------
def conectar_db() -> sqlite3.Connection:
    garantir_pastas()
    con = sqlite3.connect(DB_PATH, timeout=30)
    con.row_factory = sqlite3.Row
    con.execute("PRAGMA journal_mode=WAL")
    con.execute("PRAGMA synchronous=NORMAL")
    con.execute("PRAGMA foreign_keys=ON")
    criar_schema(con)
    return con


def criar_schema(con: sqlite3.Connection) -> None:
    con.executescript("""
        CREATE TABLE IF NOT EXISTS titulos (
            tipo TEXT NOT NULL CHECK(tipo IN ('movie','tv')),
            tmdb_id TEXT NOT NULL,
            ano INTEGER NOT NULL,
            titulo_pt TEXT,
            titulo_en TEXT,
            nota_tmdb REAL NOT NULL DEFAULT 0,
            votos_tmdb INTEGER NOT NULL DEFAULT 0,
            generos_ids TEXT NOT NULL DEFAULT '[]',
            idioma_original TEXT,
            imdb_id TEXT,
            nota_imdb REAL,
            votos_imdb INTEGER,
            status_imdb TEXT,
            erro_imdb TEXT,
            atualizado_em TEXT,
            PRIMARY KEY(tipo, tmdb_id)
        );
        CREATE INDEX IF NOT EXISTS idx_titulos_ano_tipo ON titulos(tipo, ano);
        CREATE INDEX IF NOT EXISTS idx_titulos_imdb_status ON titulos(tipo, status_imdb);

        CREATE TABLE IF NOT EXISTS generos (
            tipo TEXT NOT NULL,
            genero_id TEXT NOT NULL,
            nome TEXT NOT NULL,
            idioma TEXT NOT NULL DEFAULT 'pt-BR',
            PRIMARY KEY(tipo, genero_id, idioma)
        );

        CREATE TABLE IF NOT EXISTS progresso_tmdb (
            tipo TEXT NOT NULL,
            idioma TEXT NOT NULL,
            ano INTEGER NOT NULL,
            proxima_pagina INTEGER NOT NULL DEFAULT 1,
            concluido INTEGER NOT NULL DEFAULT 0,
            atualizado_em TEXT,
            PRIMARY KEY(tipo, idioma, ano)
        );

        CREATE TABLE IF NOT EXISTS configuracoes (
            chave TEXT PRIMARY KEY,
            valor TEXT NOT NULL
        );
    """)
    con.commit()


def definir_config(con: sqlite3.Connection, chave: str, valor: str) -> None:
    con.execute("""INSERT INTO configuracoes(chave,valor) VALUES(?,?)
                   ON CONFLICT(chave) DO UPDATE SET valor=excluded.valor""", (chave, valor))


def obter_config(con: sqlite3.Connection, chave: str, padrao: str) -> str:
    linha = con.execute("SELECT valor FROM configuracoes WHERE chave=?", (chave,)).fetchone()
    return str(linha["valor"]) if linha else padrao


def importar_json_legado(con: sqlite3.Connection, forcar: bool = False) -> int:
    """Importa os quatro JSON produzidos pelo tmdb.py sem apagar dados do SQLite."""
    total = 0
    arquivos = [
        ("movie", "pt", "filmes_pt.json"),
        ("movie", "en", "filmes_en.json"),
        ("tv", "pt", "series_pt.json"),
        ("tv", "en", "series_en.json"),
    ]
    for tipo, idioma, nome_arquivo in arquivos:
        caminho_atual = DIR_JSON / nome_arquivo
        caminho_legado = BASE_DIR / nome_arquivo
        caminho = caminho_atual if caminho_atual.exists() else caminho_legado
        chave = f"importado_{caminho.name}"
        if not caminho.exists() or (obter_config(con, chave, "0") == "1" and not forcar):
            continue
        dados = carregar_json(caminho, {})
        if not isinstance(dados, dict):
            continue
        qtd = 0
        with con:
            for ano_txt, itens in dados.items():
                if not str(ano_txt).isdigit() or not isinstance(itens, dict):
                    continue
                ano = int(ano_txt)
                for tmdb_id, info in itens.items():
                    if not isinstance(info, dict):
                        continue
                    titulo = info.get("titulo") or ""
                    try:
                        nota = float(info.get("nota", 0) or 0)
                        votos = int(info.get("votos", 0) or 0)
                    except (TypeError, ValueError):
                        nota, votos = 0.0, 0
                    generos = json.dumps(info.get("generos_ids", []), ensure_ascii=False)
                    if idioma == "pt":
                        con.execute("""INSERT INTO titulos
                            (tipo,tmdb_id,ano,titulo_pt,nota_tmdb,votos_tmdb,generos_ids,atualizado_em)
                            VALUES(?,?,?,?,?,?,?,?)
                            ON CONFLICT(tipo,tmdb_id) DO UPDATE SET
                            ano=excluded.ano,
                            titulo_pt=COALESCE(NULLIF(excluded.titulo_pt,''),titulos.titulo_pt),
                            nota_tmdb=excluded.nota_tmdb,votos_tmdb=excluded.votos_tmdb,
                            generos_ids=excluded.generos_ids,atualizado_em=excluded.atualizado_em""",
                            (tipo, str(tmdb_id), ano, titulo, nota, votos, generos, agora()))
                    else:
                        con.execute("""INSERT INTO titulos
                            (tipo,tmdb_id,ano,titulo_en,atualizado_em) VALUES(?,?,?,?,?)
                            ON CONFLICT(tipo,tmdb_id) DO UPDATE SET
                            titulo_en=COALESCE(NULLIF(excluded.titulo_en,''),titulos.titulo_en),
                            atualizado_em=excluded.atualizado_em""",
                            (tipo, str(tmdb_id), ano, titulo, agora()))
                    qtd += 1
        definir_config(con, chave, "1")
        con.commit()
        total += qtd
        print(f"Importado {caminho.name}: {qtd:,} registros.")
    return total


# ---------------------------------------------------------------------------
# TMDB — REDE E COLETA
# ---------------------------------------------------------------------------
def criar_sessao_http() -> requests.Session:
    sessao = requests.Session()
    retry = Retry(
        total=5, connect=5, read=5, status=5,
        backoff_factor=1.2,
        status_forcelist=(429, 500, 502, 503, 504),
        allowed_methods=frozenset(("GET",)),
        respect_retry_after_header=True,
    )
    adaptador = HTTPAdapter(max_retries=retry, pool_connections=8, pool_maxsize=8)
    sessao.mount("https://", adaptador)
    sessao.mount("http://", adaptador)
    return sessao


SESSAO_HTTP = criar_sessao_http()


class ErroTMDB(RuntimeError):
    pass


def ler_api_arquivo() -> str:
    """Lê a chave TMDB do arquivo API.TXT na raiz do programa."""
    if not ARQ_API.is_file():
        return ""
    try:
        conteudo = ARQ_API.read_text(encoding="utf-8").strip()
    except OSError as exc:
        raise ErroTMDB(f"Não foi possível ler {ARQ_API}: {exc}") from exc
    # Aceita tanto a chave pura quanto uma linha TMDB_API_KEY=CHAVE.
    for linha in conteudo.splitlines():
        linha = linha.strip()
        if linha and not linha.startswith("#"):
            if "=" in linha:
                nome, valor = linha.split("=", 1)
                if nome.strip().upper() in {"TMDB_API_KEY", "API_KEY", "API"}:
                    return valor.strip().strip('"').strip("'")
            else:
                return linha.strip().strip('"').strip("'")
    return ""


def salvar_api_arquivo(chave: str) -> None:
    """Grava a chave informada manualmente em API.TXT, sem exibi-la."""
    chave = chave.strip()
    if not chave:
        raise ErroTMDB("Chave TMDB vazia.")
    ARQ_API.write_text(chave + "\n", encoding="utf-8")
    try:
        ARQ_API.chmod(0o600)
    except OSError:
        pass


def obter_chave_tmdb() -> str:
    # API.TXT é a fonte principal; variável de ambiente fica como alternativa.
    chave = ler_api_arquivo()
    if chave:
        return chave
    chave = os.environ.get("TMDB_API_KEY", "").strip()
    if chave:
        return chave

    print("\nARQUIVO API.TXT NÃO ENCONTRADO OU SEM CHAVE VÁLIDA.")
    print("Obtenha/consulte sua chave TMDB neste endereço:")
    print(URL_API_TMDB)
    print(f"\nDepois, salve somente a chave (API Key v3) em: {ARQ_API}")
    print("Ou escolha inserir manualmente agora; ela será salva em API.TXT.")
    escolha = input("\n1 - Inserir chave manualmente\n2 - Sair e baixar/consultar a chave\nEscolha: ").strip()
    if escolha != "1":
        raise ErroTMDB("Configure a chave em API.TXT e execute novamente.")
    chave = getpass.getpass("Cole sua chave TMDB (API Key v3): ").strip()
    if not chave:
        raise ErroTMDB("Nenhuma chave foi informada. A coleta foi cancelada.")
    salvar_api_arquivo(chave)
    print(f"Chave salva com segurança em: {ARQ_API}")
    return chave


def tmdb_get(endpoint: str, params: dict[str, Any], chave: str) -> dict[str, Any]:
    url = f"{TMDB_BASE_URL}/{endpoint.lstrip('/')}"
    # Releitura permite que uma chave renovada em API.TXT seja usada nas
    # próximas requisições da mesma execução, sem reiniciar o programa.
    chave_atual = ler_api_arquivo() or os.environ.get("TMDB_API_KEY", "").strip() or chave
    for tentativa in range(2):
        dados = dict(params)
        dados["api_key"] = chave_atual
        try:
            resposta = SESSAO_HTTP.get(url, params=dados, timeout=(10, 45))
        except requests.RequestException as exc:
            raise ErroTMDB(f"Falha de conexão com TMDB: {exc}") from exc
        if resposta.status_code == 401:
            if tentativa == 0:
                print("\nA API KEY TMDB foi recusada (HTTP 401): pode estar inválida, revogada ou vencida.")
                print("Acesse o painel oficial para conferir/renovar sua chave:")
                print(URL_API_TMDB)
                print(f"\nA chave atual está em: {ARQ_API}")
                print("Você pode atualizar API.TXT manualmente ou inserir uma nova chave agora.")
                escolha = input("1 - Inserir nova chave agora\n2 - Cancelar esta operação\nEscolha: ").strip()
                if escolha == "1":
                    nova = getpass.getpass("Nova chave TMDB (API Key v3): ").strip()
                    if nova:
                        salvar_api_arquivo(nova)
                        chave_atual = nova
                        continue
                raise ErroTMDB(f"Chave TMDB recusada. Renove/ confira em {URL_API_TMDB} e atualize {ARQ_API}.")
            raise ErroTMDB(f"A nova chave TMDB também foi recusada. Confira/renove em {URL_API_TMDB}.")
        if resposta.status_code == 403:
            raise ErroTMDB("TMDB bloqueou a requisição (HTTP 403). Confira permissões/limites da chave.")
        if not resposta.ok:
            trecho = resposta.text[:250].replace("\n", " ")
            raise ErroTMDB(f"TMDB respondeu HTTP {resposta.status_code}: {trecho}")
        try:
            return resposta.json()
        except ValueError as exc:
            raise ErroTMDB("TMDB retornou uma resposta que não é JSON válido.") from exc
    raise ErroTMDB("Não foi possível autenticar no TMDB.")


def baixar_generos(con: sqlite3.Connection, tipo: str, chave: str) -> bool:
    endpoint = TIPOS[tipo]["generos_endpoint"]
    try:
        resposta = tmdb_get(endpoint, {"language": "pt-BR"}, chave)
    except ErroTMDB as exc:
        print(f"Não foi possível baixar gêneros de {TIPOS[tipo]['nome']}: {exc}")
        return False
    generos = resposta.get("genres", [])
    with con:
        for genero in generos:
            con.execute("""INSERT INTO generos(tipo,genero_id,nome,idioma)
                VALUES(?,?,?,'pt-BR') ON CONFLICT(tipo,genero_id,idioma)
                DO UPDATE SET nome=excluded.nome""",
                (tipo, str(genero["id"]), str(genero["name"])))
    print(f"Gêneros de {TIPOS[tipo]['nome']}: {len(generos)} atualizados.")
    return True


def salvar_pagina_tmdb(con: sqlite3.Connection, tipo: str, idioma: str,
                        ano: int, resultados: Iterable[dict[str, Any]]) -> int:
    cfg = TIPOS[tipo]
    quantidade = 0
    with con:
        for item in resultados:
            if tipo == "tv" and item.get("original_language") in IDIOMAS_EXCLUIDOS_SERIES:
                continue
            tmdb_id = item.get("id")
            if tmdb_id is None:
                continue
            titulo = item.get(cfg["campo_titulo"]) or item.get(cfg["campo_original"]) or ""
            idioma_original = item.get("original_language")
            if idioma == "pt":
                con.execute("""INSERT INTO titulos
                    (tipo,tmdb_id,ano,titulo_pt,nota_tmdb,votos_tmdb,generos_ids,idioma_original,atualizado_em)
                    VALUES(?,?,?,?,?,?,?,?,?)
                    ON CONFLICT(tipo,tmdb_id) DO UPDATE SET
                    ano=excluded.ano,
                    titulo_pt=COALESCE(NULLIF(excluded.titulo_pt,''),titulos.titulo_pt),
                    nota_tmdb=excluded.nota_tmdb,votos_tmdb=excluded.votos_tmdb,
                    generos_ids=excluded.generos_ids,
                    idioma_original=COALESCE(excluded.idioma_original,titulos.idioma_original),
                    atualizado_em=excluded.atualizado_em""",
                    (tipo, str(tmdb_id), ano, titulo,
                     round(float(item.get("vote_average") or 0), 1),
                     int(item.get("vote_count") or 0),
                     json.dumps(item.get("genre_ids", []), ensure_ascii=False),
                     idioma_original, agora()))
            else:
                con.execute("""INSERT INTO titulos
                    (tipo,tmdb_id,ano,titulo_en,atualizado_em) VALUES(?,?,?,?,?)
                    ON CONFLICT(tipo,tmdb_id) DO UPDATE SET
                    titulo_en=COALESCE(NULLIF(excluded.titulo_en,''),titulos.titulo_en),
                    atualizado_em=excluded.atualizado_em""",
                    (tipo, str(tmdb_id), ano, titulo, agora()))
            quantidade += 1
    return quantidade


def coletar_tmdb_tipo_idioma(con: sqlite3.Connection, tipo: str, idioma_api: str,
                             idioma_db: str, ano_inicio: int, ano_fim: int,
                             chave: str) -> bool:
    cfg = TIPOS[tipo]
    for ano in range(ano_inicio, ano_fim + 1):
        estado = con.execute("""SELECT proxima_pagina,concluido FROM progresso_tmdb
            WHERE tipo=? AND idioma=? AND ano=?""", (tipo, idioma_db, ano)).fetchone()
        if estado and estado["concluido"]:
            print(f"[{cfg['nome']} {idioma_api}] {ano}: já concluído; pulando.")
            continue
        pagina = int(estado["proxima_pagina"]) if estado else 1
        print(f"\n[{cfg['nome']} {idioma_api}] Ano {ano}, retomando na página {pagina}.")
        while True:
            params = {
                "language": idioma_api,
                cfg["param_ano"]: ano,
                "sort_by": "primary_release_date.asc" if tipo == "movie" else "first_air_date.asc",
                "page": pagina,
                "include_adult": "false",
            }
            try:
                resposta = tmdb_get(cfg["endpoint"], params, chave)
            except ErroTMDB as exc:
                print(f"Falha em {ano}, página {pagina}: {exc}")
                print("Checkpoint preservado. Execute a coleta novamente para continuar.")
                return False

            total_paginas = min(int(resposta.get("total_pages") or 1), MAX_PAGINAS_TMDB)
            total_itens = salvar_pagina_tmdb(con, tipo, idioma_db, ano, resposta.get("results", []))
            proxima = pagina + 1
            concluido = pagina >= total_paginas
            with con:
                con.execute("""INSERT INTO progresso_tmdb
                    (tipo,idioma,ano,proxima_pagina,concluido,atualizado_em)
                    VALUES(?,?,?,?,?,?) ON CONFLICT(tipo,idioma,ano) DO UPDATE SET
                    proxima_pagina=excluded.proxima_pagina,
                    concluido=excluded.concluido,atualizado_em=excluded.atualizado_em""",
                    (tipo, idioma_db, ano, 1 if concluido else proxima,
                     1 if concluido else 0, agora()))
            print(f"  Página {pagina}/{total_paginas} — {total_itens} registros recebidos.")
            if concluido:
                print(f"  Ano {ano} concluído.")
                exportar_json_legado(con, tipo, idioma_db)
                break
            pagina = proxima
            time.sleep(PAUSA_TMDB)
    return True


def coletar_tmdb(con: sqlite3.Connection, tipos: list[str], idiomas: list[tuple[str, str]],
                 ano_inicio: int, ano_fim: int) -> bool:
    chave = obter_chave_tmdb()
    for tipo in tipos:
        baixar_generos(con, tipo, chave)
        for idioma_api, idioma_db in idiomas:
            ok = coletar_tmdb_tipo_idioma(
                con, tipo, idioma_api, idioma_db, ano_inicio, ano_fim, chave)
            if not ok:
                return False
    print("\nColeta TMDB finalizada.")
    return True


# ---------------------------------------------------------------------------
# EXPORTAÇÃO DOS JSON ANTIGOS (COMPATIBILIDADE)
# ---------------------------------------------------------------------------
def exportar_json_legado(con: sqlite3.Connection, tipo: str, idioma: str) -> Path:
    campo = "titulo_pt" if idioma == "pt" else "titulo_en"
    linhas = con.execute(f"""SELECT ano,tmdb_id,{campo},nota_tmdb,votos_tmdb,generos_ids
        FROM titulos WHERE tipo=? AND {campo} IS NOT NULL AND {campo}!=''
        ORDER BY ano,tmdb_id""", (tipo,)).fetchall()
    dados: dict[str, dict[str, Any]] = {}
    for row in linhas:
        try:
            generos = json.loads(row["generos_ids"] or "[]")
        except json.JSONDecodeError:
            generos = []
        dados.setdefault(str(row["ano"]), {})[str(row["tmdb_id"])] = {
            "titulo": row[campo] or "",
            "nota": row["nota_tmdb"] or 0,
            "votos": row["votos_tmdb"] or 0,
            "generos_ids": generos,
        }
    nome = f"{TIPOS[tipo]['plural']}_{idioma}.json"
    destino = DIR_JSON / nome
    salvar_json_atomico(destino, dados)
    return destino


def exportar_todos_json(con: sqlite3.Connection) -> None:
    for tipo in TIPOS:
        for idioma in ("pt", "en"):
            exportar_json_legado(con, tipo, idioma)
    print(f"JSON de compatibilidade atualizados em: {DIR_JSON}")


# ---------------------------------------------------------------------------
# IMDb — BUSCA E CORRESPONDÊNCIA CONSERVADORA
# ---------------------------------------------------------------------------
def obter_tipo_imdb(tipo: str) -> Any:
    if TitleType is None:
        raise RuntimeError("A biblioteca imdbinfo não está instalada. Rode: python -m pip install imdbinfo")
    nome = TIPOS[tipo]["imdb_type"]
    valor = getattr(TitleType, nome, None)
    if valor is None:
        raise RuntimeError(f"A versão instalada do imdbinfo não oferece TitleType.{nome}.")
    return valor


def pontuar_candidato(candidato: Any, consultas: list[str]) -> float:
    nomes = [
        texto_attr(candidato, "title", padrao=""),
        texto_attr(candidato, "title_localized", padrao=""),
    ]
    nomes_norm = [normalizar_titulo(str(n)) for n in nomes if n]
    consultas_norm = [normalizar_titulo(q) for q in consultas if q]
    melhor = 0.0
    for nome in nomes_norm:
        for consulta in consultas_norm:
            if nome and consulta:
                melhor = max(melhor, difflib.SequenceMatcher(None, nome, consulta).ratio())
                if nome == consulta:
                    return 1.0
    return melhor


def encontrar_correspondencia_imdb(tipo: str, titulos_consulta: list[str], ano: int) -> tuple[Any | None, str | None]:
    """Consulta cada título disponível; só aceita mesmo ano e alta similaridade."""
    filtro_tipo = obter_tipo_imdb(tipo)
    vistos: set[str] = set()
    candidatos: list[tuple[float, Any]] = []
    erros: list[str] = []

    for consulta in titulos_consulta:
        consulta = (consulta or "").strip()
        chave = normalizar_titulo(consulta)
        if not chave or chave in vistos:
            continue
        vistos.add(chave)
        try:
            resultado = search_title(consulta, year=ano, title_type=filtro_tipo)
            for candidato in getattr(resultado, "titles", []) or []:
                ano_candidato = texto_attr(candidato, "year")
                try:
                    ano_candidato = int(ano_candidato)
                except (TypeError, ValueError):
                    continue
                if ano_candidato != ano:
                    continue
                nota = pontuar_candidato(candidato, titulos_consulta)
                if nota >= IMDB_LIMIAR_CORRESPONDENCIA:
                    candidatos.append((nota, candidato))
        except Exception as exc:
            erros.append(f"{consulta}: {type(exc).__name__}: {exc}")
        # Uma busca com correspondência exata já é suficiente.
        if any(p == 1.0 for p, _ in candidatos):
            break

    if candidatos:
        # Remove duplicatas do mesmo IMDb ID antes de avaliar ambiguidades.
        unicos: dict[str, tuple[float, Any]] = {}
        for pontuacao, candidato in candidatos:
            iid = texto_attr(candidato, "imdbId", "imdb_id", "id", padrao=None)
            chave_id = str(iid) if iid else f"sem-id-{id(candidato)}"
            anterior = unicos.get(chave_id)
            if anterior is None or pontuacao > anterior[0]:
                unicos[chave_id] = (pontuacao, candidato)
        candidatos = list(unicos.values())
        candidatos.sort(
            key=lambda item: (item[0], numero_ou_none(texto_attr(item[1], "votes", "vote_count", padrao=0)) or 0),
            reverse=True,
        )
        melhor_pontuacao, melhor = candidatos[0]
        # Não escolhe por quantidade de votos quando há dois títulos igualmente plausíveis.
        if len(candidatos) > 1 and (melhor_pontuacao - candidatos[1][0]) < 0.015:
            return None, "Correspondência ambígua; precisa de revisão manual."
        return melhor, None

    if erros:
        # Se alguma busca falhou e nenhuma correspondência segura foi obtida,
        # não classifica como "não encontrado": deixa como erro para nova tentativa.
        return None, " | ".join(erros)[:900]
    return None, None


def consultar_imdb_item(tipo: str, titulo_pt: str, titulo_en: str, ano: int) -> dict[str, Any]:
    titulos = [t for t in (titulo_pt, titulo_en) if t]
    if not titulos:
        return {"status": "not_found", "erro": "Registro sem título PT/EN."}
    try:
        candidato, erro = encontrar_correspondencia_imdb(tipo, titulos, ano)
        if candidato is None:
            if erro:
                # Ambiguidade não deve ser tratada como erro transitório.
                status = "review" if "ambígua" in erro.casefold() else "error"
                return {"status": status, "erro": erro}
            return {"status": "not_found", "erro": None}
        imdb_id = texto_attr(candidato, "imdbId", "imdb_id", "id", padrao=None)
        nota = numero_ou_none(texto_attr(candidato, "rating", padrao=None))
        votos_raw = texto_attr(candidato, "votes", "vote_count", padrao=None)
        try:
            votos = int(votos_raw) if votos_raw is not None else None
        except (TypeError, ValueError):
            votos = None
        return {
            "status": "found", "imdb_id": str(imdb_id) if imdb_id else None,
            "nota_imdb": nota, "votos_imdb": votos,
            "titulo_imdb": texto_attr(candidato, "title", padrao=""), "erro": None,
        }
    except Exception as exc:
        return {"status": "error", "erro": f"{type(exc).__name__}: {exc}"[:900]}


def processar_imdb(con: sqlite3.Connection, tipos: list[str], ano_inicio: int,
                   ano_fim: int, somente_status: set[str] | None = None) -> None:
    if search_title is None or TitleType is None:
        print("\nBiblioteca IMDb ausente. Instale com:")
        print("  python -m pip install imdbinfo")
        return

    total_geral = 0
    for tipo in tipos:
        condicao = "(status_imdb IS NULL OR status_imdb='error')"
        parametros: list[Any] = [tipo, ano_inicio, ano_fim]
        if somente_status is not None:
            placeholders = ",".join("?" for _ in somente_status)
            condicao = f"status_imdb IN ({placeholders})"
            parametros = [tipo, ano_inicio, ano_fim, *sorted(somente_status)]
        linhas = con.execute(f"""SELECT * FROM titulos
            WHERE tipo=? AND ano BETWEEN ? AND ? AND {condicao}
            ORDER BY votos_tmdb DESC, ano DESC""", parametros).fetchall()
        if not linhas:
            print(f"\n{TIPOS[tipo]['nome']}: nenhum item pendente nesse intervalo.")
            continue
        print(f"\n{TIPOS[tipo]['nome']}: {len(linhas):,} consultas na fila.")
        contadores = {"found": 0, "not_found": 0, "error": 0, "review": 0}
        for indice, row in enumerate(linhas, 1):
            titulo_pt = row["titulo_pt"] or ""
            titulo_en = row["titulo_en"] or ""
            titulo_exibicao = titulo_pt or titulo_en or f"TMDB {row['tmdb_id']}"
            resultado = consultar_imdb_item(tipo, titulo_pt, titulo_en, int(row["ano"]))
            status = resultado["status"]
            contadores[status] = contadores.get(status, 0) + 1
            with con:
                con.execute("""UPDATE titulos SET imdb_id=?,nota_imdb=?,votos_imdb=?,
                    status_imdb=?,erro_imdb=?,atualizado_em=? WHERE tipo=? AND tmdb_id=?""",
                    (resultado.get("imdb_id"), resultado.get("nota_imdb"),
                     resultado.get("votos_imdb"), status, resultado.get("erro"),
                     agora(), tipo, row["tmdb_id"]))
            nota_txt = resultado.get("nota_imdb")
            detalhe = f"IMDb {nota_txt:.1f}" if nota_txt is not None else "sem nota IMDb"
            if status == "found":
                print(f"[{indice:>5}/{len(linhas)}] OK   {titulo_exibicao} ({row['ano']}) — {detalhe}")
            elif status == "review":
                print(f"[{indice:>5}/{len(linhas)}] REV  {titulo_exibicao} ({row['ano']}) — {resultado.get('erro')}")
            elif status == "error":
                print(f"[{indice:>5}/{len(linhas)}] ERRO {titulo_exibicao} ({row['ano']}) — {resultado.get('erro')}")
            else:
                print(f"[{indice:>5}/{len(linhas)}] TMDB {titulo_exibicao} ({row['ano']}) — sem correspondência segura")
            total_geral += 1
            time.sleep(PAUSA_IMDB)
        print("Resumo: " + ", ".join(f"{k}={v}" for k, v in contadores.items()))
    print(f"\nConsultas IMDb executadas nesta rodada: {total_geral:,}.")


# ---------------------------------------------------------------------------
# EXPORTAÇÃO TXT
# ---------------------------------------------------------------------------
def nomes_generos(con: sqlite3.Connection, tipo: str, ids_json: str,
                  fallback_idge: dict[str, str]) -> str:
    try:
        ids = json.loads(ids_json or "[]")
    except json.JSONDecodeError:
        ids = []
    nomes: list[str] = []
    for genero_id in ids:
        chave = str(genero_id)
        row = con.execute("SELECT nome FROM generos WHERE tipo=? AND genero_id=? AND idioma='pt-BR'",
                          (tipo, chave)).fetchone()
        nome = row["nome"] if row else fallback_idge.get(chave, f"ID:{chave}")
        if nome and nome not in nomes:
            nomes.append(nome)
    return ", ".join(nomes)


def consultar_registros(con: sqlite3.Connection, tipo: str, ano_inicio: int,
                        ano_fim: int) -> list[sqlite3.Row]:
    return con.execute("""SELECT * FROM titulos WHERE tipo=? AND ano BETWEEN ? AND ?
        ORDER BY ano ASC, votos_tmdb DESC, tmdb_id""", (tipo, ano_inicio, ano_fim)).fetchall()


def exportar_txt(con: sqlite3.Connection, ano_inicio: int, ano_fim: int) -> None:
    fallback_idge = carregar_idge()
    for tipo, cfg in TIPOS.items():
        registros = consultar_registros(con, tipo, ano_inicio, ano_fim)
        linhas_legado: list[str] = []
        linhas_combinadas: list[str] = []
        linhas_imdb_por_ano: dict[int, list[str]] = {}
        for row in registros:
            titulo_pt = (row["titulo_pt"] or "").strip()
            titulo_en = (row["titulo_en"] or "").strip()
            titulo_base = titulo_pt or titulo_en or "Sem título"
            if titulo_tem_caractere_excluido(titulo_base):
                continue
            nota_tmdb = float(row["nota_tmdb"] or 0)
            generos = nomes_generos(con, tipo, row["generos_ids"], fallback_idge)
            partes = [titulo_pt or titulo_en or "Sem título"]
            if titulo_pt and titulo_en:
                # Mantém a estrutura do TXT de avaliação gerado pelo script antigo.
                partes.append(titulo_en)
            partes.extend([f"({row['ano']})", f"★ {nota_tmdb:g}"])
            if generos:
                partes.append(generos)
            linhas_legado.append(" - ".join(partes))

            partes_mix = [titulo_base]
            if titulo_pt and titulo_en and normalizar_titulo(titulo_pt) != normalizar_titulo(titulo_en):
                partes_mix.append(titulo_en)
            partes_mix.append(f"({row['ano']})")
            partes_mix.append(f"★ TMDB: {nota_tmdb:g}")
            if row["nota_imdb"] is not None:
                partes_mix.append(f"IMDb: {float(row['nota_imdb']):.1f}")
            if generos:
                partes_mix.append(generos)
            linhas_combinadas.append(" - ".join(partes_mix))

            linha_imdb = f"{titulo_base} - ({row['ano']}) - ★ "
            if row["status_imdb"] == "found":
                imdb_nota = f"IMDb: {float(row['nota_imdb']):.1f}" if row["nota_imdb"] is not None else "IMDb: N/A"
                linha_imdb += f"{imdb_nota} - TMDB: {nota_tmdb:g}"
            elif row["status_imdb"] == "error":
                linha_imdb += f"TMDB: {nota_tmdb:g} [ERRO IMDb]"
            elif row["status_imdb"] == "review":
                linha_imdb += f"TMDB: {nota_tmdb:g} [REVISAR IMDb]"
            else:
                linha_imdb += f"TMDB: {nota_tmdb:g}"
            linhas_imdb_por_ano.setdefault(int(row["ano"]), []).append(linha_imdb)

        nome = cfg["plural"]
        legado = caminho_saida(f"{nome}_{ano_inicio}_{ano_fim}_avaliacao.txt")
        combinado = caminho_saida(f"{nome}_{ano_inicio}_{ano_fim}_tmdb_imdb.txt")
        salvar_texto_atomico(legado, "\n".join(linhas_legado) + ("\n" if linhas_legado else ""))
        salvar_texto_atomico(combinado, "\n".join(linhas_combinadas) + ("\n" if linhas_combinadas else ""))
        print(f"\n{cfg['nome']}: {len(linhas_legado):,} linhas exportadas.")
        print(f"  Compatível: {legado}")
        print(f"  TMDB + IMDb: {combinado}")

        tipo_antigo = "movie" if tipo == "movie" else "tv"
        for ano, linhas in linhas_imdb_por_ano.items():
            destino = caminho_saida(f"teste_imdb_{tipo_antigo}_{ano}.txt")
            salvar_texto_atomico(destino, "\n".join(linhas) + "\n")
        todos = [linha for ano in sorted(linhas_imdb_por_ano)
                 for linha in linhas_imdb_por_ano[ano]]
        if todos:
            destino_todos = caminho_saida(f"teste_imdb_{tipo_antigo}_TODOS.txt")
            salvar_texto_atomico(destino_todos, "\n".join(todos) + "\n")
    print(f"\nExportação concluída em: {DIR_SAIDA}")


# ---------------------------------------------------------------------------
# RELATÓRIO E RECUPERAÇÃO
# ---------------------------------------------------------------------------
def mostrar_relatorio(con: sqlite3.Connection) -> None:
    print("\n" + "=" * 68)
    print("RELATÓRIO DO CATÁLOGO")
    print(f"Banco: {DB_PATH}")
    print(f"Saída: {DIR_SAIDA}")
    print("=" * 68)
    for tipo, cfg in TIPOS.items():
        total = con.execute("SELECT COUNT(*) n FROM titulos WHERE tipo=?", (tipo,)).fetchone()["n"]
        por_status = con.execute("""SELECT COALESCE(status_imdb,'pendente') status,COUNT(*) n
            FROM titulos WHERE tipo=? GROUP BY status_imdb""", (tipo,)).fetchall()
        pt = con.execute("SELECT COUNT(*) n FROM titulos WHERE tipo=? AND titulo_pt IS NOT NULL AND titulo_pt!=''", (tipo,)).fetchone()["n"]
        en = con.execute("SELECT COUNT(*) n FROM titulos WHERE tipo=? AND titulo_en IS NOT NULL AND titulo_en!=''", (tipo,)).fetchone()["n"]
        print(f"\n{cfg['nome']}: {total:,} registros | PT: {pt:,} | EN: {en:,}")
        if por_status:
            print("  IMDb: " + " | ".join(f"{r['status']}: {r['n']:,}" for r in por_status))
        progresso = con.execute("""SELECT idioma,COUNT(*) total,
            SUM(concluido) concluidos FROM progresso_tmdb WHERE tipo=? GROUP BY idioma""",
            (tipo,)).fetchall()
        if progresso:
            for p in progresso:
                print(f"  TMDB {p['idioma'].upper()}: {p['concluidos'] or 0}/{p['total']} anos concluídos")
    print("\nLegenda IMDb: found=localizado | not_found=sem correspondência segura | error=falha | review=ambíguo.")


def reabrir_status_imdb(con: sqlite3.Connection, tipos: list[str], status: set[str],
                        ano_inicio: int, ano_fim: int) -> int:
    placeholders = ",".join("?" for _ in status)
    total = 0
    with con:
        for tipo in tipos:
            cur = con.execute(f"""UPDATE titulos SET status_imdb=NULL,erro_imdb=NULL
                WHERE tipo=? AND ano BETWEEN ? AND ? AND status_imdb IN ({placeholders})""",
                [tipo, ano_inicio, ano_fim, *sorted(status)])
            total += cur.rowcount
    return total


def escolher_tipos() -> list[str]:
    print("\n1 - Filmes e séries\n2 - Somente filmes\n3 - Somente séries")
    opcao = input("Escolha: ").strip()
    return {"1": ["movie", "tv"], "2": ["movie"], "3": ["tv"]}.get(opcao, ["movie", "tv"])


def escolher_periodo(ano_inicio: int, ano_fim: int) -> tuple[int, int]:
    print(f"Intervalo atual: {ano_inicio}–{ano_fim}")
    inicio = pedir_inteiro("Ano inicial", ano_inicio, 1900, 2100)
    fim = pedir_inteiro("Ano final", ano_fim, inicio, 2100)
    return inicio, fim


def apagar_arquivos_gerados() -> int:
    """Apaga os artefatos do gerenciador, preservando fontes e arquivos do programa."""
    bases = [DB_PATH]
    candidatos: set[Path] = set()
    for base in bases:
        candidatos.update((base, Path(str(base) + "-wal"), Path(str(base) + "-shm"),
                           Path(str(base) + "-journal")))

    # JSON que o próprio gerenciador exporta (nunca os JSON legados da raiz).
    for nome in ("filmes_pt.json", "filmes_en.json", "series_pt.json", "series_en.json"):
        base = DIR_JSON / nome
        candidatos.update((base, Path(str(base) + ".tmp"), Path(str(base) + ".bak")))

    # Saídas TXT conhecidas e seus temporários. Os backups ficam em pasta dedicada.
    if DIR_SAIDA.exists():
        padroes = (
            "filmes_*_avaliacao.txt", "series_*_avaliacao.txt",
            "filmes_*_tmdb_imdb.txt", "series_*_tmdb_imdb.txt",
            "teste_imdb_movie_*.txt", "teste_imdb_tv_*.txt",
        )
        for padrao in padroes:
            for arquivo in DIR_SAIDA.glob(padrao):
                candidatos.add(arquivo)
                candidatos.add(Path(str(arquivo) + ".tmp"))
                candidatos.add(Path(str(arquivo) + ".bak"))
        if DIR_BACKUPS.exists():
            for arquivo in DIR_BACKUPS.iterdir():
                if arquivo.is_file() and arquivo.name.startswith((
                    "filmes_", "series_", "teste_imdb_"
                )) and arquivo.name.endswith(".bak"):
                    candidatos.add(arquivo)

    removidos = 0
    erros: list[str] = []
    for caminho in sorted(candidatos, key=lambda item: len(item.parts), reverse=True):
        try:
            if caminho.is_file() or caminho.is_symlink():
                caminho.unlink()
                removidos += 1
        except OSError as exc:
            erros.append(f"{caminho}: {exc}")

    # Apaga somente diretórios dedicados que ficaram vazios; não remove arquivos desconhecidos.
    for pasta in (DIR_JSON, DIR_BANCO, DIR_DADOS, DIR_BACKUPS):
        try:
            pasta.rmdir()
        except OSError:
            pass

    print(f"\nArquivos gerados removidos: {removidos}.")
    if erros:
        print("Alguns arquivos não puderam ser removidos:")
        for erro in erros:
            print(f" - {erro}")
    print("Foram preservados: código, manual, requirements.txt, CONFIG/idge.txt e JSON antigos na raiz.")
    return removidos


# ---------------------------------------------------------------------------
# MENU
# ---------------------------------------------------------------------------
def menu() -> None:
    garantir_pastas()
    con = conectar_db()
    try:
        importados = importar_json_legado(con)
        if importados:
            print(f"\nImportação inicial concluída: {importados:,} registros dos JSON antigos.")
        ano_inicio = int(obter_config(con, "ano_inicio", str(ANO_INICIO_PADRAO)))
        ano_fim = int(obter_config(con, "ano_fim", str(ANO_FIM_PADRAO)))

        while True:
            print("\n" + "=" * 62)
            print("       GERENCIADOR DE CATÁLOGO — TMDB + IMDb")
            print("=" * 62)
            print(f"Período: {ano_inicio}–{ano_fim}")
            print(f"Banco SQLite: {DB_PATH}")
            print(f"JSON compatibilidade: {DIR_JSON}")
            print(f"Configurações: {DIR_CONFIG}")
            print(f"Pasta de saída (CONSULTA): {DIR_SAIDA}")
            print(f"Backups: {DIR_BACKUPS}")
            print("\n1 - Coletar/atualizar TMDB (PT-BR + EN-US)")
            print("2 - Consultar avaliações IMDb pendentes")
            print("3 - EXECUTAR TUDO (TMDB → IMDb → TXT)")
            print("4 - Exportar arquivos TXT e JSON")
            print("5 - Reprocessar erros do IMDb")
            print("6 - Reconsultar títulos não encontrados")
            print("7 - Ver relatório do catálogo")
            print("8 - Alterar intervalo de anos")
            print("9 - Reimportar JSON antigos")
            print("10 - APAGAR TODOS OS ARQUIVOS GERADOS")
            print("0 - Sair")
            opcao = input("\nEscolha: ").strip()

            try:
                if opcao == "1":
                    tipos = escolher_tipos()
                    coletar_tmdb(con, tipos, list(IDIOMAS_TMDB), ano_inicio, ano_fim)
                elif opcao == "2":
                    tipos = escolher_tipos()
                    processar_imdb(con, tipos, ano_inicio, ano_fim)
                elif opcao == "3":
                    tipos = escolher_tipos()
                    if coletar_tmdb(con, tipos, list(IDIOMAS_TMDB), ano_inicio, ano_fim):
                        processar_imdb(con, tipos, ano_inicio, ano_fim)
                        exportar_txt(con, ano_inicio, ano_fim)
                    else:
                        print("Etapa IMDb não iniciada porque a coleta TMDB ficou incompleta.")
                elif opcao == "4":
                    exportar_todos_json(con)
                    exportar_txt(con, ano_inicio, ano_fim)
                elif opcao == "5":
                    tipos = escolher_tipos()
                    qtd = reabrir_status_imdb(con, tipos, {"error"}, ano_inicio, ano_fim)
                    print(f"{qtd:,} erros liberados para nova tentativa.")
                    processar_imdb(con, tipos, ano_inicio, ano_fim)
                elif opcao == "6":
                    tipos = escolher_tipos()
                    qtd = reabrir_status_imdb(con, tipos, {"not_found", "review"}, ano_inicio, ano_fim)
                    print(f"{qtd:,} registros liberados para nova busca.")
                    processar_imdb(con, tipos, ano_inicio, ano_fim)
                elif opcao == "7":
                    mostrar_relatorio(con)
                elif opcao == "8":
                    ano_inicio, ano_fim = escolher_periodo(ano_inicio, ano_fim)
                    with con:
                        definir_config(con, "ano_inicio", str(ano_inicio))
                        definir_config(con, "ano_fim", str(ano_fim))
                    print(f"Novo intervalo salvo: {ano_inicio}–{ano_fim}.")
                elif opcao == "9":
                    qtd = importar_json_legado(con, forcar=True)
                    print(f"Reimportação concluída: {qtd:,} registros lidos.")
                elif opcao == "10":
                    print("\nATENÇÃO: esta ação é destrutiva e não pode ser desfeita.")
                    print("Serão apagados o banco/checkpoints SQLite, JSON exportados,")
                    print("TXT gerados, backups e arquivos temporários do programa.")
                    print("Serão preservados código, manual, requirements.txt, CONFIG/idge.txt")
                    print("e JSON antigos que estejam na raiz (fontes de importação).")
                    print("Atenção: os JSON antigos preservados poderão ser importados novamente")
                    print("na próxima inicialização, caso ainda estejam na raiz.")
                    confirmar = input('Tem certeza? Digite SIM para confirmar: ').strip()
                    if confirmar == "SIM":
                        con.close()
                        apagados = apagar_arquivos_gerados()
                        print(f"Limpeza concluída. {apagados} arquivo(s) removido(s).")
                        con = conectar_db()
                        print("Banco vazio recriado; os dados anteriores foram apagados.")
                    else:
                        print("Cancelado. Nenhum arquivo foi apagado.")
                elif opcao == "0":
                    print("Encerrado. Dados e checkpoints preservados.")
                    return
                else:
                    print("Opção inválida.")
            except KeyboardInterrupt:
                print("\n\nOperação interrompida. O progresso já confirmado no SQLite foi preservado.")
            except (ErroTMDB, RuntimeError, OSError, sqlite3.Error) as exc:
                print(f"\nERRO: {exc}")
            input("\nPressione ENTER para voltar ao menu...")
    finally:
        con.close()


def main() -> None:
    try:
        menu()
    except KeyboardInterrupt:
        print("\nEncerrado pelo usuário.")


if __name__ == "__main__":
    main()

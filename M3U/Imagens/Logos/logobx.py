import requests
import os
import re
import json
import unicodedata
import time
from pathlib import Path

# ============================================================
# CAMINHOS (tudo relativo à pasta do script)
# ============================================================

BASE_DIR        = Path(__file__).resolve().parent
ARQUIVO_LISTA   = BASE_DIR / "Lista plataformas.txt"
PASTA_DESTINO   = BASE_DIR / "logos_streaming"
RELATORIO_JSON  = BASE_DIR / "relatorio_logos.json"


# ============================================================
# UTIL
# ============================================================

def slugify(texto):
    texto = unicodedata.normalize("NFKD", texto)
    texto = texto.encode("ASCII", "ignore").decode("ASCII")
    texto = texto.lower()
    texto = re.sub(r"[^a-z0-9]+", "_", texto)
    return texto.strip("_")


PALAVRAS_NOTA = re.compile(
    r"\b(antigo|antiga|inclui|incluindo|internacional|integrado|integrada|"
    r"encerrado|encerrada|migrado|migrada|gratuito|gratuita|fast|"
    r"pay[\s-]?per[\s-]?view|aberta|fechada|novelas|clássicos|"
    r"h2|hd|opcional|alternativo|ppv)\b",
    re.IGNORECASE,
)


def _separar_por_barra(texto):
    texto = re.sub(r"\s*/\s*", " / ", texto)
    return [p.strip() for p in texto.split(" / ") if p.strip()]


def _expandir_parenteses_lista(item):
    m = re.match(r"^([^(]+)\(([^)]+)\)\s*$", item)
    if not m:
        return [item]

    base = m.group(1).strip()
    dentro = m.group(2).strip()

    if "," in dentro:
        variacoes = [v.strip() for v in dentro.split(",") if v.strip()]
        variacoes = [v for v in variacoes if not PALAVRAS_NOTA.search(v)]
        if variacoes:
            resultado = [base] if base else []
            for v in variacoes:
                if slugify(v) != slugify(base):
                    resultado.append(v)
            return resultado

    if PALAVRAS_NOTA.search(dentro):
        return [base] if base else [item]

    return [base] if base else [item]


def extrair_variacoes(item_bruto):
    item_bruto = item_bruto.strip()
    partes = _separar_por_barra(item_bruto)

    expandido = []
    for p in partes:
        expandido.extend(_expandir_parenteses_lista(p))

    vistos = set()
    final = []
    for nome in expandido:
        nome = nome.strip()
        if not nome:
            continue
        s = slugify(nome)
        if s and s not in vistos:
            vistos.add(s)
            final.append(nome)

    return final


# ============================================================
# PARSER DO ARQUIVO
# ============================================================

def ler_lista(caminho):
    with open(caminho, "r", encoding="utf-8") as f:
        linhas = f.readlines()

    categorias = []
    categoria_atual = None

    for linha in linhas:
        linha = linha.rstrip("\n").strip()
        if not linha:
            continue

        if not linha.startswith("•") and any(ord(c) > 0x2600 for c in linha[:3]):
            categoria_atual = {"categoria": linha, "itens": []}
            categorias.append(categoria_atual)
            continue

        if linha.startswith("•") and categoria_atual is not None:
            item = linha.lstrip("•").strip()
            if item:
                categoria_atual["itens"].append(item)

    return categorias


def construir_mapa(categorias):
    vistos = set()
    mapa = []

    for cat in categorias:
        for item_bruto in cat["itens"]:
            for nome in extrair_variacoes(item_bruto):
                slug = slugify(nome)
                if not slug or slug in vistos:
                    continue
                vistos.add(slug)
                mapa.append({
                    "slug": slug,
                    "termo": nome,
                    "categoria": cat["categoria"],
                })

    return mapa


# ============================================================
# DOWNLOAD
# ============================================================

def buscar_icone(termo, country="br"):
    try:
        r = requests.get(
            "https://itunes.apple.com/search",
            params={"term": termo, "country": country,
                    "entity": "software", "limit": 1},
            timeout=10,
        )
        r.raise_for_status()
        resultados = r.json().get("results", [])
        if resultados:
            return resultados[0].get("artworkUrl512")
    except Exception:
        pass
    return None


def baixar_imagem(url, caminho):
    try:
        r = requests.get(url, stream=True, timeout=15)
        r.raise_for_status()
        with open(caminho, "wb") as f:
            for chunk in r.iter_content(1024):
                f.write(chunk)
        return True
    except Exception:
        return False


def processar_item(slug, termo):
    destino = PASTA_DESTINO / f"{slug}.png"
    if destino.exists():
        return {"slug": slug, "termo": termo, "status": "ok", "msg": "já existia"}

    for country in ("br", "us"):
        url = buscar_icone(termo, country=country)
        if url and baixar_imagem(url, destino):
            return {"slug": slug, "termo": termo,
                    "status": "ok", "msg": f"via '{termo}' ({country})"}
        time.sleep(0.2)

    return {"slug": slug, "termo": termo,
            "status": "nao_encontrado", "msg": f"'{termo}'"}


def normalizar_arquivos_existentes(slugs_esperados):
    if not PASTA_DESTINO.is_dir():
        return []
    renomeados = []
    for arq in os.listdir(PASTA_DESTINO):
        caminho_antigo = PASTA_DESTINO / arq
        if not caminho_antigo.is_file():
            continue
        base, ext = os.path.splitext(arq)
        if ext.lower() not in (".png", ".jpg", ".jpeg", ".webp", ".svg"):
            continue
        novo_slug = slugify(base)
        if novo_slug == base:
            continue
        caminho_novo = PASTA_DESTINO / f"{novo_slug}{ext.lower()}"
        if novo_slug in slugs_esperados and not caminho_novo.exists():
            try:
                caminho_antigo.rename(caminho_novo)
                renomeados.append((arq, caminho_novo.name))
            except OSError as e:
                print(f"   ⚠️  Falha ao renomear {arq}: {e}")
    return renomeados


# ============================================================
# MAIN
# ============================================================

def main():
    BASE_DIR.mkdir(parents=True, exist_ok=True)
    PASTA_DESTINO.mkdir(parents=True, exist_ok=True)

    if not ARQUIVO_LISTA.exists():
        print(f"❌ Arquivo não encontrado: {ARQUIVO_LISTA}")
        print(f"   Coloque 'Lista plataformas.txt' na pasta: {BASE_DIR}")
        return

    print(f"📄 Lendo lista: {ARQUIVO_LISTA}")
    categorias = ler_lista(ARQUIVO_LISTA)
    mapa = construir_mapa(categorias)
    slugs_esperados = {m["slug"] for m in mapa}

    print("\n🔍 EXPANSÃO DAS LINHAS (verificação):\n")
    for cat in categorias:
        print(f"📂 {cat['categoria']}")
        for item_bruto in cat["itens"]:
            nomes = extrair_variacoes(item_bruto)
            if len(nomes) == 1:
                print(f"   • {item_bruto}")
                print(f"       → {nomes[0]}")
            else:
                print(f"   • {item_bruto}")
                for n in nomes:
                    print(f"       → {n}")
        print()

    print(f"\n📦 Total de itens únicos a processar: {len(mapa)}\n")
    print("=" * 70)

    print("🔁 Normalizando nomes de arquivos já existentes...")
    renomeados = normalizar_arquivos_existentes(slugs_esperados)
    for antigo, novo in renomeados:
        print(f"   {antigo}  →  {novo}")
    if not renomeados:
        print("   (nada a renomear)")
    print("=" * 70)

    print("\n⬇️  Baixando logos faltantes...\n")
    relatorio = []
    total = len(mapa)
    for i, item in enumerate(mapa, start=1):
        r = processar_item(item["slug"], item["termo"])
        icone = {"ok": "✅", "nao_encontrado": "⚠️ "}[r["status"]]
        print(f"[{i:03d}/{total}] {icone} {item['slug']:<40} → {r['msg']}")
        relatorio.append(r)
        time.sleep(0.15)

    ok = [r for r in relatorio if r["status"] == "ok"]
    faltando = [r for r in relatorio if r["status"] == "nao_encontrado"]
    print("\n" + "=" * 70)
    print("📊 RESUMO")
    print("=" * 70)
    print(f"✅ OK / já existentes : {len(ok)}")
    print(f"⚠️  Não encontradas    : {len(faltando)}")
    if faltando:
        print("\n🔎 NÃO ENCONTRADAS:")
        for r in faltando:
            print(f"   - {r['slug']:<40} (termo: {r['termo']})")

    with open(RELATORIO_JSON, "w", encoding="utf-8") as f:
        json.dump({"mapa": mapa, "relatorio": relatorio}, f,
                  ensure_ascii=False, indent=2)
    print(f"\n💾 Relatório salvo em: {RELATORIO_JSON}")


if __name__ == "__main__":
    main()

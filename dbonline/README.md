# DBONLINE · Catálogo REDEBR

Aplicação estática hospedada em GitHub Pages em `/dbonline/`.

## Fonte dos dados

Os M3U e índices originais permanecem no repositório `serrabr/CatalogoBR`, em `dbonline/FILMES` e `dbonline/SERIES`. A aplicação consulta primeiro os índices JSON e baixa as partes na ordem informada. Não duplica nem altera as listas originais.

- Filmes: `filmes_index.json`
- Séries: `series_index.json`
- Novelas: `seriesNovela_index.json`

## Recursos

- Catálogo de filmes com pôsteres, busca, categoria e ordenação.
- Séries e novelas agrupadas por título, temporada e episódio.
- Paginação para manter a interface leve.
- Carregamento sob demanda por seção, com indicador de progresso.
- Reprodução HTML5 e opção de abrir o endereço em outra aba.
- Layout responsivo para desktop e celular.

## Endereço

`https://serrabr.github.io/RedeBR/dbonline/`

Os dados são lidos diretamente de `https://raw.githubusercontent.com/serrabr/CatalogoBR/main/dbonline/`. Atualizar os índices e partes em CatalogoBR atualiza a origem do catálogo sem precisar copiar os arquivos para RedeBR.

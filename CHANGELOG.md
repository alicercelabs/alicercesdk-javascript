# Changelog

Versões seguem [semver](https://semver.org/lang/pt-BR/). Enquanto for 0.x, versão menor pode quebrar compatibilidade, e quando quebrar fica escrito aqui. A tag de cada versão é `vX.Y.Z`, e é ela que vai no `npm install github:alicercelabs/alicercesdk-javascript#vX.Y.Z`.

## Não lançado

- `cnpj.get()` aceita CNPJ alfanumérico (IN RFB 2.229/2024). Só `.`, `/`, `-` e espaço saem antes da chamada, as letras vão pra API validar.
- `categoria` nos feriados (`feriado`, `ponto_facultativo` ou `data_comemorativa`), e a doc de `feriados.list()` diz que cada feriado só aparece a partir do ano da lei.
- `diasuteis.count(..., { facultativos: false })` conta Carnaval e Corpus Christi como dia útil.
- `motivos` no resultado do Registro BR, quando o domínio está livre mas não pode ser registrado. A doc avisa que só `.br` é aceito.

## 0.2.0

Quebra compatibilidade:

- `cron.create()`/`cron.update()`: o job roda uma função WASM publicada pela mesma conta. `image_type` só aceita `"function"`, que é o padrão do SDK. Job com imagem Docker a API não aceita mais. `CronJobInput` e `CronJob` passaram a ser tipados.

Novo:

- APIs: CNPJ, CPF, Feriados, Dias Úteis, ISBN, IBGE, Bancos, NCM, OMS, Câmbio, Taxas, Registro BR e PIX. `qrcode.pix()`, `ip.batch()`, `ip.selfIP()`, `ncm.list()` e `oms.list()`.
- Erros tipados: `ForbiddenError` (403), `StorageQuotaError` (413), `ConnectionError` e `TimeoutError`, além do `retryAfter` também no 503. O timeout cobre a leitura do corpo.
- Retry com backoff em GET/PUT/DELETE (502/503/504 e erro de rede) e em 429, respeitando `Retry-After` até `maxRetryDelayMs`.
- `truncated` no resultado do EdgeDB e `limit` em `uptime.checks()`.
- `cron.list()` e `uptime.list()` aceitam `limit`/`offset` (a API devolve 50 por padrão), e `iterate()` percorre todas as páginas.
- O construtor aceita a API key como string. A chave fica em campo privado, e no Node sai `User-Agent` com a versão do SDK.
- Pacote com `dist/esm` e `dist/cjs` e `exports`, instalável por `import` e por `require`. CI em Node 18, 20, 22 e 24.

Corrigido:

- Parâmetro de path vai com `encodeURIComponent`, e vazio, `.`, `..` ou `/` são recusados antes da chamada.
- `auth.login()` não depende mais de `Buffer`.
- Campos `risk`, `anycast`, `carrier` e `company` saíram do resultado de IP: nunca tiveram fonte de dado.

## 0.1.0

Primeira versão: as 16 APIs de produto da época, auth e conta (API keys, uso).

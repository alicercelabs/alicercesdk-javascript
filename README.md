# alicercelabs (JavaScript/TypeScript)

[![CI](https://github.com/alicercelabs/alicercesdk-javascript/actions/workflows/ci.yml/badge.svg)](https://github.com/alicercelabs/alicercesdk-javascript/actions/workflows/ci.yml)
[![Coverage](https://img.shields.io/endpoint?url=https://raw.githubusercontent.com/alicercelabs/alicercesdk-javascript/main/.github/badges/coverage.json)](https://github.com/alicercelabs/alicercesdk-javascript/actions/workflows/ci.yml)

SDK oficial em TypeScript para a [AlicerceLabs](https://alicercelabs.com.br): IP, CEP, DNS, email, filas, banco de dados edge, execução de WASM e o resto das 29 APIs, todas atrás do mesmo formato de resposta. As de consulta pura (IP, CEP, DNS, email, SSL, confiabilidade, mapas, QR code, imagem, fatura) respondem sem nenhuma credencial: `new AlicerceLabs()` sem `apiKey` já funciona, numa cota menor. Pra cota maior nessas, ou pra usar as que guardam dado seu (chave-valor, fila, banco edge, funções, cron, uptime, que sempre exigem credencial), crie uma API key no [painel](https://app.alicercelabs.com.br).

Zero dependências de runtime. Usa o `fetch` nativo do Node 18+ (ou do navegador). O pacote sai em ESM e CommonJS, com tipos pros dois.

## Instalação

O pacote ainda não está no registry do npm. Instala direto do GitHub, o `prepare` compila o `dist/` na hora:

```bash
npm install github:alicercelabs/alicercesdk-javascript
```

O npm 12 vem com dependência git desligada por padrão. Nele o comando precisa liberar o git só pra essa instalação:

```bash
npm install --allow-git=root github:alicercelabs/alicercesdk-javascript
```

O npm 12 também avisa que bloqueou o `prepare` do `alicercelabs` dentro do `node_modules`. Pode ignorar: o `dist/` já vem compilado, e se você aprovar o script ele não faz nada.

Também dá pra gerar o tarball localmente e instalar a partir dele:

```bash
git clone https://github.com/alicercelabs/alicercesdk-javascript
cd alicercesdk-javascript && npm install && npm pack
cd ../seu-projeto && npm install ../alicercesdk-javascript/alicercelabs-0.1.0.tgz
```

## Início rápido

```ts
import { AlicerceLabs } from "alicercelabs";

const client = new AlicerceLabs({ apiKey: "alk_..." }); // ou só new AlicerceLabs("alk_...")

const endereco = await client.cep.get("01310100");
console.log(endereco.logradouro); // "Avenida Paulista"
```

Em CommonJS é a mesma coisa com `require`:

```js
const { AlicerceLabs } = require("alicercelabs");
```

Sem chave ainda? Nas APIs de consulta pura, `new AlicerceLabs()` sem `apiKey` já funciona, numa cota menor por IP (100/dia em vez de 1.000/dia). Pro resto, o caminho recomendado é criar uma API key no [painel](https://app.alicercelabs.com.br): ela não expira.

`auth.register`/`auth.login` continuam aí como alternativa. Eles guardam no client um token JWT, que funciona igual mas expira:

```ts
const client = new AlicerceLabs();
await client.auth.register("voce", "voce@exemplo.com", "alguma-coisa-forte");
await client.cep.get("01310100"); // já autenticado
```

## O que tem aqui

Uma propriedade por API, todas no mesmo client:

| Propriedade | API |
|---|---|
| `client.ip` | IP Intelligence: geo, ASN, cloud, VPN/Tor (`lookup`/`self`/`selfIP`/`batch`) |
| `client.cep` | Endereço a partir do CEP |
| `client.cnpj` | Consulta de CNPJ (fonte local + fallback BrasilAPI) |
| `client.cpf` | Validação de CPF e região fiscal |
| `client.feriados` | Feriados nacionais por ano |
| `client.diasUteis` | Contagem de dias úteis num intervalo |
| `client.isbn` | Metadados de livro por ISBN |
| `client.ibge` | Regiões, estados, municípios e classes CNAE |
| `client.bancos` | Lista de bancos (participantes do STR) |
| `client.ncm` | Nomenclatura Comum do Mercosul (`get`/`list`) |
| `client.oms` | CID-10 (`cid10`/`list`) |
| `client.cambio` | Cotação de câmbio (PTAX) |
| `client.taxas` | Taxas e índices oficiais (Selic, CDI, IPCA, IGP-M) |
| `client.registroBR` | Disponibilidade de domínio .br |
| `client.pix` | Participantes do PIX |
| `client.dns` | Consulta DNS |
| `client.email` | Verificação de email |
| `client.ssl` | Checagem de certificado |
| `client.maps` | Geocodificação e rotas. O `reverse` é o equivalente do Geolocation da BrasilAPI |
| `client.trust` | Score de confiabilidade |
| `client.kv` | Armazenamento chave-valor |
| `client.queue` | Filas FIFO |
| `client.edgedb` | Banco de dados edge (SQLite por cliente) |
| `client.cron` | Jobs agendados que rodam uma função WASM sua |
| `client.uptime` | Monitoramento de uptime |
| `client.qrcode` | Gerador de QR Code |
| `client.imagem` | Transformação de imagem |
| `client.templating` | Geração de fatura em PDF |
| `client.functions` | Execução de WASM |
| `client.auth` | Registro, login, perfil |
| `client.account` | Suas próprias API keys e analytics de uso |

Cada parâmetro e cada campo de resposta está documentado em [alicercelabs.com.br](https://alicercelabs.com.br).

## Exemplos

**Ver seus próprios dados de conta e uso:**

```ts
const me = await client.auth.me();
console.log(me.username, me.email);

const uso = await client.account.usage(7); // últimos 7 dias
for (const linha of uso) {
  console.log(linha.api, linha.operation, linha.request_count);
}
```

**Gerenciar API keys:**

```ts
const nova = await client.account.apiKeys.create("ci-pipeline");
console.log(nova.key); // só aparece aqui, salve agora

const keys = await client.account.apiKeys.list();
keys.forEach((k) => console.log(k.name, k.active));
```

**KV, Queue, Edge DB:**

```ts
await client.kv.put("tema", "escuro", 3600);
await client.kv.get("tema"); // "escuro"

await client.queue.push("pedidos", "pedido-123");
await client.queue.pull("pedidos", 3); // long-poll de até 3s

await client.edgedb.query("meubanco", "CREATE TABLE t (id INTEGER PRIMARY KEY, nome TEXT)");
await client.edgedb.query("meubanco", "INSERT INTO t (nome) VALUES (?)", ["Fulano"]);
const resultado = await client.edgedb.query("meubanco", "SELECT * FROM t");
console.log(resultado.rows);
if (resultado.truncated) {
  // passou de 1000 linhas ou 4 MB: rows tem só o que coube, pagina com LIMIT/OFFSET
}
```

O KV tem cota de 32 MB por conta (chave + valor somados) e a Queue de 64 MB somando todas as filas, com no máximo 100 filas. Estourou, a chamada lança `StorageQuotaError` (413). A chave `__keys__` é reservada no KV e dá `ValidationError`.

No EdgeDB o sandbox recusa com `ValidationError`: `ATTACH`, `VACUUM`, qualquer coisa no schema `temp` e a maioria dos `PRAGMA` (passam só `table_info`, `table_xinfo`, `table_list`, `index_list`, `index_info`, `index_xinfo` e `foreign_key_list`).

**Endpoints que devolvem arquivo** (QRCode, Imagem, Templating, Functions `invoke`) devolvem um `BinaryResponse`, não o envelope JSON de sempre:

```ts
const qr = await client.qrcode.generate("https://alicercelabs.com.br", 512);
await qr.save("qrcode.png"); // Node.js

const pix = await client.qrcode.pix({ chave: "11999999999", nome: "Fulano de Tal", cidade: "Sao Paulo", valor: 10.5 });
await pix.save("pix.png");
console.log(pix.headers.get("x-pix-copia-cola")); // o mesmo payload em texto, pro "copia e cola"

const fatura = await client.templating.invoice({
  issuer: { name: "Minha Empresa" },
  recipient: { name: "Cliente Exemplo" },
  items: [{ description: "Consultoria", quantity: 2, unit_price: 500 }],
});
await fatura.save("fatura.pdf");
```

**Functions** (WASM, qualquer linguagem que compile pra WASI, incluindo Go puro):

```ts
import { readFile } from "node:fs/promises";

const wasm = await readFile("minha_funcao.wasm");
await client.functions.deploy("minha", wasm);

const resposta = await client.functions.invoke("minha", "algum corpo");
console.log(resposta.text());
```

Função que escreve mais de 1 MB no stdout é abortada e o `invoke` lança `ServerError` (500). No Imagem, imagem acima de 40 megapixels dá `ValidationError` antes de ser decodificada.

**Cron**: o job não roda mais contêiner Docker. Ele roda uma função que você já publicou com `functions.deploy`, então publica primeiro e agenda depois:

```ts
await client.functions.deploy("relatorio-diario", await readFile("relatorio.wasm"));

const job = await client.cron.create({
  name: "relatório diário",
  schedule: "0 9 * * 1-5",
  image_source: "relatorio-diario", // nome da função
  command: "--formato csv",         // vira os argumentos da função
  env_vars: { TOKEN: "..." },
  memory_limit: "64m",              // teto 256m
  timeout_sec: 120,                 // teto 900
});

for await (const j of client.cron.iterate()) {
  console.log(j.name, j.next_run_at);
}
```

`image_type` só aceita `"function"`, e o SDK já manda esse valor quando você não passa. `"image"` e `"git"` voltam 400. `cpu_limit` é aceito e ignorado, e cada conta tem no máximo 20 jobs ativos. Dentro do job a função lê `{"job_id","job_name","scheduled_at"}` no stdin e pode fazer HTTP(S) pela função de host `alicerce.http_request`; a ABI está na [documentação do Cron](https://alicercelabs.com.br/apis/cron).

`cron.list()` e `uptime.list()` devolvem uma página (50 por padrão, até 200 com `{ limit, offset }`). `iterate()` percorre todas.

## Erros

Toda chamada com falha lança uma exceção tipada. Todas herdam de `AlicerceLabsError`, inclusive falha de rede e timeout:

```ts
import { AlicerceLabsError, RateLimitError, StorageQuotaError } from "alicercelabs";

try {
  await client.kv.put("tema", "escuro");
} catch (err) {
  if (err instanceof StorageQuotaError) {
    console.log("cota do KV cheia, apaga alguma chave");
  } else if (err instanceof RateLimitError) {
    console.log(`espera ${err.retryAfter}s`);
  } else if (err instanceof AlicerceLabsError) {
    console.log(`erro ${err.statusCode}: ${err.message} (request ${err.requestId})`);
  }
}
```

| Exceção | Quando |
|---|---|
| `ValidationError` | 400. Também sai sem `statusCode`, antes de mandar a requisição, se um parâmetro de path for vazio, `.`, `..` ou tiver `/` |
| `AuthenticationError` | 401 |
| `ForbiddenError` | 403, por exemplo `workerStart`/`workerStop` sem ser admin |
| `NotFoundError` | 404 |
| `StorageQuotaError` | 413, cota de armazenamento do KV ou da Queue, ou limite de filas |
| `RateLimitError` | 429, com `.retryAfter` em segundos |
| `ServiceUnavailableError` | 503. Nas rotas caras (Imagem, Functions, EdgeDB query, Cron create/update/trigger e mais algumas) sai com `.retryAfter` quando o Redis do rate limit está fora |
| `ServerError` | qualquer outro 5xx |
| `ConnectionError` | não houve resposta HTTP: DNS, conexão recusada, TLS. O erro original fica em `.cause` |
| `TimeoutError` | passou de `timeoutMs`, contando o corpo da resposta e não só os headers |

## Retry

O SDK repete sozinho o que é seguro repetir, até `maxRetries` vezes (padrão 2):

- erro de conexão e 502/503/504 em GET, HEAD, PUT e DELETE, com backoff exponencial e jitter;
- 429 em qualquer método, porque o servidor recusou antes de fazer qualquer coisa.

Quando a resposta traz `Retry-After`, o SDK espera esse tempo. Se ele passar de `maxRetryDelayMs` (padrão 5 s), não espera: lança o erro na hora com `retryAfter` preenchido e a decisão fica com você. Isso pega o 429 da cota horária e o 503 com `Retry-After: 30` das rotas caras. POST nunca é repetido em 5xx, nem timeout em método nenhum. `maxRetries: 0` desliga.

## Configuração avançada

```ts
const client = new AlicerceLabs({
  apiKey: "alk_...",
  apiBase: "https://api.alicercelabs.com.br",      // padrão
  accountBase: "https://app.alicercelabs.com.br",  // padrão, usado só por client.account.*
  timeoutMs: 30000,       // por tentativa, incluindo a leitura do corpo
  maxRetries: 2,
  maxRetryDelayMs: 5000,
  appInfo: "minha-app/1.2", // vai no fim do User-Agent (só no Node)
});
```

`accountBase` existe separado de `apiBase` porque API keys e analytics de uso vivem no backend do painel, não no host das APIs de produto. Você não precisa pensar nisso no dia a dia, o SDK já manda cada chamada pro host certo.

No Node, o SDK manda `User-Agent: alicercelabs-js/<versão> (node <versão>; <plataforma>)`. A API key fica num campo privado, então `console.log(client)` não mostra a chave.

## No navegador

Funciona, mas qualquer chave que vai pro bundle do frontend fica visível pra quem abrir o DevTools. No navegador, use o SDK sem `apiKey`, só nas APIs de consulta pura. KV, Queue, EdgeDB, Functions, Cron e UpTime ficam no backend.

## Versões e compatibilidade

| | |
|---|---|
| SDK | 0.2.0, o que mudou em cada versão está no [CHANGELOG](CHANGELOG.md) |
| Node | 18 ou mais novo (o CI roda 18, 20, 22 e 24), ESM e CommonJS |
| API | `/api/v1` |

Enquanto o SDK estiver em 0.x, versão menor pode quebrar compatibilidade, e o que quebra fica escrito no CHANGELOG. Cada versão é uma tag `vX.Y.Z`; pra fixar uma, `npm install github:alicercelabs/alicercesdk-javascript#vX.Y.Z`.

## Desenvolvimento

```bash
npm install              # o prepare já compila o dist/
npm run build            # compila src/ -> dist/cjs (require) e dist/esm (import), cada um com .d.ts
npm run typecheck        # tsc strict em src/ e test/
npm test                 # roda os testes com o test runner nativo do Node
npm run test:coverage    # idem, com relatório de cobertura
npm run test:pack        # npm pack, instala o tarball num projeto vazio e importa via ESM, CJS e TypeScript
```

Os testes sobem um servidor HTTP real (`node:http`, não um mock de `fetch`) e batem nele, um teste por método de API. É o mesmo servidor de teste que a suíte usa pra validar autenticação, encoding de query params e mapeamento de erro.

### Testes de integração

`test/integration/full.test.ts` bate numa instância real da AlicerceLabs (produção por padrão), usando a mesma API pública que qualquer chamador usaria. Ele registra uma conta descartável de verdade, cria e apaga recursos de verdade (chaves KV, uma fila, um Edge DB, um job de cron e a função que ele roda, um monitor de uptime, uma função, uma API key) e no fim apaga a própria conta. Por isso é opt-in:

```bash
ALICERCELABS_INTEGRATION=1 npm run test:integration
```

A função do teste de cron é `test/fixtures/cron-function/cron-function.wasm`, já compilada e versionada. O fonte está do lado (`main.go`), com o comando pra recompilar. O teste de Functions compila o próprio WASM na hora e precisa de `go` no PATH; sem ele, só esse subteste é pulado.

`ALICERCELABS_API_BASE`/`ALICERCELABS_ACCOUNT_BASE` apontam pra uma instância self-hosted em vez de produção, se for o caso. No CI, esse workflow (`integration.yml`) só roda manualmente (`workflow_dispatch`), nunca em todo push.

Não testado de propósito: `cron.workerStart`/`workerStop` e `uptime.workerStart`/`workerStop`. Esses controlam um daemon compartilhado por toda a instância, não algo isolado à conta de teste, então pará-lo aqui afetaria usuários de verdade. `workerStatus` (só leitura) é testado no lugar deles.

## Licença

MIT

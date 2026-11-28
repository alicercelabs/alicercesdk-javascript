/**
 * One test per API method — every endpoint the SDK exposes gets a route
 * and a real request through a real HTTP server. client.test.ts covers the
 * request/error machinery itself (auth header, query encoding, error
 * mapping) — this file is just breadth: one check per method that the
 * right verb hits the right path and unwraps the right field.
 */

import { test } from "node:test";
import assert from "node:assert/strict";

import { AlicerceLabs } from "../src/index";
import { ValidationError, StorageQuotaError } from "../src/errors";
import { TestServer, envelope, errorEnvelope } from "./helpers";

function clientFor(srv: TestServer): AlicerceLabs {
  return new AlicerceLabs({ apiKey: "tok", apiBase: srv.url, accountBase: srv.url });
}

// ---- ip ----

test("ip.lookup", async () => {
  const srv = await TestServer.start();
  srv.route(
    "GET /api/v1/ip/8.8.8.8",
    envelope({
      ip: "8.8.8.8",
      version: 4,
      scope: "public",
      routable: true,
      location: { country: { code: "US", name: "United States", is_eu: false } },
    }),
  );

  const result = await clientFor(srv).ip.lookup("8.8.8.8");
  assert.equal(result.location?.country?.code, "US");
  await srv.close();
});

test("ip.selfIP returns the bare address", async () => {
  const srv = await TestServer.start();
  srv.route("GET /api/v1/ip/self/ip", { status: 200, body: "203.0.113.9\n", contentType: "text/plain; charset=utf-8" });

  assert.equal(await clientFor(srv).ip.selfIP(), "203.0.113.9");
  await srv.close();
});

test("ip.self", async () => {
  const srv = await TestServer.start();
  srv.route("GET /api/v1/ip/self", envelope({ ip: "203.0.113.9", version: 4, scope: "public", routable: true }));

  const result = await clientFor(srv).ip.self();
  assert.equal(result.ip, "203.0.113.9");
  await srv.close();
});

test("ip.batch", async () => {
  const srv = await TestServer.start();
  srv.route(
    "POST /api/v1/ip/batch",
    envelope({
      results: [
        { ip: "8.8.8.8", success: true, data: { ip: "8.8.8.8", version: 4, scope: "public", routable: true } },
        { ip: "not-an-ip", success: false, error: { code: "INVALID_IP", message: "invalid IP address format" } },
      ],
    }),
  );

  const result = await clientFor(srv).ip.batch(["8.8.8.8", "not-an-ip"]);
  assert.equal(result.length, 2);
  assert.equal(result[0].success, true);
  assert.equal(result[1].success, false);
  await srv.close();
});

// ---- cnpj ----

test("cnpj.get", async () => {
  const srv = await TestServer.start();
  srv.route(
    "GET /api/v1/cnpj/33683111000280",
    envelope({ cnpj: "33683111000280", razao_social: "SERVICO FEDERAL DE PROCESSAMENTO DE DADOS (SERPRO)" }),
  );

  const result = await clientFor(srv).cnpj.get("33683111000280");
  assert.equal(result.razao_social, "SERVICO FEDERAL DE PROCESSAMENTO DE DADOS (SERPRO)");
  await srv.close();
});

test("cnpj.get strips punctuation and keeps letters", async () => {
  const srv = await TestServer.start();
  srv.route("GET /api/v1/cnpj/33683111000280", envelope({ cnpj: "33683111000280" }));
  srv.route("GET /api/v1/cnpj/12ABC34501DE35", envelope({ cnpj: "12ABC34501DE35" }));

  const formatted = await clientFor(srv).cnpj.get("33.683.111/0002-80");
  assert.equal(formatted.cnpj, "33683111000280");
  const alfanumerico = await clientFor(srv).cnpj.get("12.ABC.345/01DE-35");
  assert.equal(alfanumerico.cnpj, "12ABC34501DE35");
  await srv.close();
});

// ---- cpf ----

test("cpf.get", async () => {
  const srv = await TestServer.start();
  srv.route(
    "GET /api/v1/cpf/10723555079",
    envelope({ cpf: "10723555079", valido: true, regiao_fiscal: 0, estados: ["RS"] }),
  );

  const result = await clientFor(srv).cpf.get("10723555079");
  assert.equal(result.valido, true);
  assert.deepEqual(result.estados, ["RS"]);
  await srv.close();
});

// ---- feriados ----

test("feriados.list", async () => {
  const srv = await TestServer.start();
  srv.route(
    "GET /api/v1/feriados/2026",
    envelope([{ data: "2026-01-01", nome: "Confraternização Universal", tipo: "fixo" }]),
  );

  const result = await clientFor(srv).feriados.list(2026);
  assert.equal(result[0].data, "2026-01-01");
  await srv.close();
});

// ---- dias uteis ----

test("diasUteis.count", async () => {
  const srv = await TestServer.start();
  srv.route("GET /api/v1/diasuteis", envelope({ dias_uteis: ["2026-01-02", "2026-01-05"], total: 2 }));

  const result = await clientFor(srv).diasUteis.count("2026-01-01", "2026-01-05");
  assert.equal(result.total, 2);
  await srv.close();
});

test("diasUteis.count facultativos=false", async () => {
  const srv = await TestServer.start();
  srv.route("GET /api/v1/diasuteis", envelope({ dias_uteis: [], total: 0 }));

  await clientFor(srv).diasUteis.count("2026-02-16", "2026-02-20");
  assert.ok(!srv.lastRequest?.path.includes("facultativos"));
  await clientFor(srv).diasUteis.count("2026-02-16", "2026-02-20", { facultativos: false });
  assert.ok(srv.lastRequest?.path.includes("facultativos=false"));
  await srv.close();
});

// ---- isbn ----

test("isbn.get", async () => {
  const srv = await TestServer.start();
  srv.route(
    "GET /api/v1/isbn/9788545702870",
    envelope({ isbn: "9788545702870", titulo: "Akira vol. 1", meta: { fonte: "open-library" } }),
  );

  const result = await clientFor(srv).isbn.get("9788545702870");
  assert.equal(result.titulo, "Akira vol. 1");
  await srv.close();
});

// ---- ibge ----

test("ibge.estado", async () => {
  const srv = await TestServer.start();
  srv.route(
    "GET /api/v1/ibge/uf/SP",
    envelope({ id: 35, sigla: "SP", nome: "São Paulo", regiao: { id: 3, sigla: "SE", nome: "Sudeste" } }),
  );

  const result = await clientFor(srv).ibge.estado("SP");
  assert.equal(result.nome, "São Paulo");
  await srv.close();
});

test("ibge.municipios", async () => {
  const srv = await TestServer.start();
  srv.route("GET /api/v1/ibge/municipios/SP", envelope([{ codigo_ibge: 3550308, nome: "São Paulo", uf: "SP" }]));

  const result = await clientFor(srv).ibge.municipios("SP");
  assert.equal(result[0].nome, "São Paulo");
  await srv.close();
});

// ---- bancos ----

test("bancos.get", async () => {
  const srv = await TestServer.start();
  srv.route("GET /api/v1/bancos/1", envelope({ ispb: "00000000", codigo: "1", nome: "BCO DO BRASIL S.A.", participa_compe: true }));

  const result = await clientFor(srv).bancos.get("1");
  assert.equal(result.nome, "BCO DO BRASIL S.A.");
  await srv.close();
});

// ---- ncm ----

test("ncm.get", async () => {
  const srv = await TestServer.start();
  srv.route("GET /api/v1/ncm/33051000", envelope({ codigo: "3305.10.00", descricao: "- Xampus" }));

  const result = await clientFor(srv).ncm.get("33051000");
  assert.equal(result.descricao, "- Xampus");
  await srv.close();
});

test("ncm.list", async () => {
  const srv = await TestServer.start();
  srv.route("GET /api/v1/ncm", envelope([{ codigo: "3305.10.00", descricao: "- Xampus" }]));

  const result = await clientFor(srv).ncm.list();
  assert.equal(result[0]?.codigo, "3305.10.00");
  await srv.close();
});

// ---- oms ----

test("oms.cid10", async () => {
  const srv = await TestServer.start();
  srv.route("GET /api/v1/oms/cid10/A00.0", envelope({ codigo: "A00.0", nome: "Cólera devida a Vibrio cholerae 01, biótipo cholerae" }));

  const result = await clientFor(srv).oms.cid10("A00.0");
  assert.equal(result.codigo, "A00.0");
  await srv.close();
});

test("oms.list", async () => {
  const srv = await TestServer.start();
  srv.route("GET /api/v1/oms/cid10", envelope([{ codigo: "A00", nome: "Cólera" }]));

  const result = await clientFor(srv).oms.list();
  assert.equal(result[0]?.nome, "Cólera");
  await srv.close();
});

// ---- cambio ----

test("cambio.get", async () => {
  const srv = await TestServer.start();
  srv.route("GET /api/v1/cambio/USD/2026-08-25", envelope({ moeda: "USD", data: "2026-08-25", cotacoes: [], meta: { fonte: "bcb" } }));

  const result = await clientFor(srv).cambio.get("USD", "2026-08-25");
  assert.equal(result.meta.fonte, "bcb");
  await srv.close();
});

test("cambio.moedas", async () => {
  const srv = await TestServer.start();
  srv.route("GET /api/v1/cambio/moedas", envelope([{ simbolo: "USD", nome: "Dólar dos Estados Unidos", tipo_moeda: "A" }]));

  const result = await clientFor(srv).cambio.moedas();
  assert.equal(result[0].simbolo, "USD");
  await srv.close();
});

// ---- taxas ----

test("taxas.get", async () => {
  const srv = await TestServer.start();
  srv.route("GET /api/v1/taxas/selic", envelope({ nome: "selic", valor: 14.25, data: "2026-08-26" }));

  const result = await clientFor(srv).taxas.get("selic");
  assert.equal(result.valor, 14.25);
  await srv.close();
});

test("taxas.serie", async () => {
  const srv = await TestServer.start();
  srv.route("GET /api/v1/taxas/igpm/serie", envelope([{ data: "2026-05-01", valor: 0.84 }]));

  const result = await clientFor(srv).taxas.serie("igpm", "2026-05-01", "2026-06-01");
  assert.equal(result[0].valor, 0.84);
  await srv.close();
});

// ---- registrobr ----

test("registroBR.get", async () => {
  const srv = await TestServer.start();
  srv.route("GET /api/v1/registrobr/brasilapi.com.br", envelope({ dominio: "brasilapi.com.br", disponivel: false, meta: { fonte: "registro.br" } }));

  const result = await clientFor(srv).registroBR.get("brasilapi.com.br");
  assert.equal(result.disponivel, false);
  await srv.close();
});

// ---- pix ----

test("pix.participantes", async () => {
  const srv = await TestServer.start();
  srv.route("GET /api/v1/pix/participantes", envelope([{ ispb: "00360305", nome: "CAIXA ECONOMICA FEDERAL" }]));

  const result = await clientFor(srv).pix.participantes();
  assert.equal(result[0].nome, "CAIXA ECONOMICA FEDERAL");
  await srv.close();
});

// ---- cep ----

test("cep.get", async () => {
  const srv = await TestServer.start();
  srv.route("GET /api/v1/cep/01310100", envelope({ cep: "01310100", logradouro: "Avenida Paulista" }));

  const result = await clientFor(srv).cep.get("01310100");
  assert.equal(result.logradouro, "Avenida Paulista");
  await srv.close();
});

test("cep.search", async () => {
  const srv = await TestServer.start();
  srv.route("GET /api/v1/cep/busca", envelope([{ cep: "01310100", logradouro: "Avenida Paulista" }]));

  const result = await clientFor(srv).cep.search("SP", "São Paulo", "Avenida Paulista");
  assert.equal(result[0]?.cep, "01310100");
  await srv.close();
});

test("cep.cities", async () => {
  const srv = await TestServer.start();
  srv.route("GET /api/v1/cep/cidades", envelope(["São Paulo", "Campinas"]));

  const result = await clientFor(srv).cep.cities("SP");
  assert.deepEqual(result, ["São Paulo", "Campinas"]);
  await srv.close();
});

test("cep.neighborhoods", async () => {
  const srv = await TestServer.start();
  srv.route("GET /api/v1/cep/bairros", envelope(["Bela Vista", "Jardins"]));

  const result = await clientFor(srv).cep.neighborhoods("SP", "São Paulo");
  assert.deepEqual(result, ["Bela Vista", "Jardins"]);
  await srv.close();
});

test("cep.distance", async () => {
  const srv = await TestServer.start();
  srv.route("GET /api/v1/cep/distance/01310100/13083010", envelope({ distance_km: 96.4 }));

  const result = await clientFor(srv).cep.distance("01310100", "13083010");
  assert.equal(result.distance_km, 96.4);
  await srv.close();
});

test("cep.bulk", async () => {
  const srv = await TestServer.start();
  srv.route(
    "POST /api/v1/cep/lote",
    envelope([{ cep: "01310100", endereco: { logradouro: "Avenida Paulista" } }])
  );

  const result = await clientFor(srv).cep.bulk(["01310100"]);
  assert.ok(srv.lastRequest?.body.includes("01310100"));
  assert.equal(result[0]?.endereco?.logradouro, "Avenida Paulista");
  await srv.close();
});

// ---- dns ----

test("dns.lookup", async () => {
  const srv = await TestServer.start();
  srv.route("GET /api/v1/dns/exemplo.com", envelope({ domain: "exemplo.com" }));

  const result = await clientFor(srv).dns.lookup("exemplo.com");
  assert.equal(result.domain, "exemplo.com");
  await srv.close();
});

// ---- email ----

test("email.verify", async () => {
  const srv = await TestServer.start();
  srv.route("GET /api/v1/email/verify", envelope({ email: "gente@exemplo.com", valid: true }));

  const result = await clientFor(srv).email.verify("gente@exemplo.com");
  assert.equal(result.valid, true);
  await srv.close();
});

// ---- ssl ----

test("ssl.check", async () => {
  const srv = await TestServer.start();
  srv.route("GET /api/v1/ssl/exemplo.com", envelope({ domain: "exemplo.com", is_valid: true }));

  const result = await clientFor(srv).ssl.check("exemplo.com");
  assert.equal(result.is_valid, true);
  await srv.close();
});

// ---- maps ----

test("maps.geocode", async () => {
  const srv = await TestServer.start();
  srv.route("GET /api/v1/maps/geocode", envelope({ address: "Avenida Paulista, 1000", lat: -23.56, lon: -46.65 }));

  const result = await clientFor(srv).maps.geocode("Avenida Paulista, 1000");
  assert.equal(result.lat, -23.56);
  await srv.close();
});

test("maps.reverse", async () => {
  const srv = await TestServer.start();
  srv.route("GET /api/v1/maps/reverse", envelope({ address: "Avenida Paulista, 1000", lat: -23.56, lon: -46.65 }));

  const result = await clientFor(srv).maps.reverse(-23.56, -46.65);
  assert.equal(result.address, "Avenida Paulista, 1000");
  await srv.close();
});

test("maps.route", async () => {
  const srv = await TestServer.start();
  srv.route("GET /api/v1/maps/route", envelope({ distance_km: 12.3, duration_min: 25 }));

  const result = await clientFor(srv).maps.route("-23.56,-46.65", "-23.5,-46.6");
  assert.equal(result.duration_min, 25);
  await srv.close();
});

// ---- trust ----

test("trust.check passes cnpj query param", async () => {
  const srv = await TestServer.start();
  srv.route("GET /api/v1/trust/exemplo.com", envelope({ score: 90 }));

  await clientFor(srv).trust.check("exemplo.com", { cnpj: "00000000000000" });
  assert.ok(srv.lastRequest?.path.includes("cnpj=00000000000000"));
  await srv.close();
});

// ---- kv ----

test("kv.list", async () => {
  const srv = await TestServer.start();
  srv.route("GET /api/v1/kv", envelope({ keys: ["tema"], next_cursor: 0, total: 1 }));

  const result = await clientFor(srv).kv.list();
  assert.deepEqual(result.keys, ["tema"]);
  await srv.close();
});

test("kv.get", async () => {
  const srv = await TestServer.start();
  srv.route("GET /api/v1/kv/tema", envelope({ key: "tema", value: "escuro" }));

  const result = await clientFor(srv).kv.get("tema");
  assert.equal(result, "escuro");
  await srv.close();
});

test("kv.put", async () => {
  const srv = await TestServer.start();
  srv.route("PUT /api/v1/kv/tema", envelope({ message: "gravado" }));

  await clientFor(srv).kv.put("tema", "escuro", 3600);
  assert.ok(srv.lastRequest?.body.includes("3600"));
  await srv.close();
});

test("kv.delete", async () => {
  const srv = await TestServer.start();
  srv.route("DELETE /api/v1/kv/tema", envelope({}));

  await clientFor(srv).kv.delete("tema");
  assert.equal(srv.lastRequest?.method, "DELETE");
  await srv.close();
});

test("kv keys are encoded as one path segment", async () => {
  const srv = await TestServer.start();
  srv.route("GET /api/v1/kv/a%3Fb%23c%25%20%C3%A9", envelope({ key: "a?b#c% é", value: "ok" }));

  assert.equal(await clientFor(srv).kv.get("a?b#c% é"), "ok");
  assert.equal(srv.lastRequest?.path, "/api/v1/kv/a%3Fb%23c%25%20%C3%A9");
  await srv.close();
});

test("path parameters that would change the route are refused before sending", async () => {
  const srv = await TestServer.start();
  const client = clientFor(srv);
  for (const key of ["", ".", "..", "../edgedb/x", "a/b"]) {
    await assert.rejects(() => client.kv.delete(key), (err: unknown) => {
      assert.ok(err instanceof ValidationError);
      assert.equal(err.statusCode, undefined);
      return true;
    });
  }
  assert.equal(srv.lastRequest, null);
  await srv.close();
});

test("kv.put over the storage quota throws StorageQuotaError", async () => {
  const srv = await TestServer.start();
  srv.route("PUT /api/v1/kv/tema", errorEnvelope(413, "cota de armazenamento esgotada"));

  await assert.rejects(() => clientFor(srv).kv.put("tema", "x"), (err: unknown) => {
    assert.ok(err instanceof StorageQuotaError);
    assert.equal(err.statusCode, 413);
    return true;
  });
  // A 413 is not retried: it won't pass until the account frees space.
  assert.equal(srv.hits.get("PUT /api/v1/kv/tema"), 1);
  await srv.close();
});

test("queue.push over the queue limit throws StorageQuotaError", async () => {
  const srv = await TestServer.start();
  srv.route("POST /api/v1/queue/nova/push", errorEnvelope(413, "limite de 100 filas atingido"));

  await assert.rejects(() => clientFor(srv).queue.push("nova", "m"), StorageQuotaError);
  await srv.close();
});

// ---- queue ----

test("queue.push", async () => {
  const srv = await TestServer.start();
  srv.route("POST /api/v1/queue/fila/push", envelope({}));

  await clientFor(srv).queue.push("fila", "pedido-123");
  assert.ok(srv.lastRequest?.body.includes("pedido-123"));
  await srv.close();
});

test("queue.pull returns null on empty", async () => {
  const srv = await TestServer.start();
  srv.route("POST /api/v1/queue/fila/pull", errorEnvelope(404, "fila vazia"));

  const result = await clientFor(srv).queue.pull("fila");
  assert.equal(result, null);
  await srv.close();
});

test("queue.stats", async () => {
  const srv = await TestServer.start();
  srv.route("GET /api/v1/queue/fila/stats", envelope({ name: "fila", depth: 3 }));

  const result = await clientFor(srv).queue.stats("fila");
  assert.equal(result.depth, 3);
  await srv.close();
});

test("queue.delete", async () => {
  const srv = await TestServer.start();
  srv.route("DELETE /api/v1/queue/fila", envelope({}));

  await clientFor(srv).queue.delete("fila");
  assert.equal(srv.lastRequest?.method, "DELETE");
  await srv.close();
});

// ---- edgedb ----

test("edgedb.list", async () => {
  const srv = await TestServer.start();
  srv.route("GET /api/v1/edgedb", envelope({ databases: [{ name: "meubanco", size_bytes: 4096 }] }));

  const result = await clientFor(srv).edgedb.list();
  assert.equal(result[0]?.name, "meubanco");
  await srv.close();
});

test("edgedb.query", async () => {
  const srv = await TestServer.start();
  srv.route("POST /api/v1/edgedb/meubanco/query", envelope({ columns: ["id", "nome"], rows: [[1, "Fulano"]] }));

  const result = await clientFor(srv).edgedb.query("meubanco", "SELECT * FROM t");
  assert.equal(result.columns?.length, 2);
  assert.equal(result.rows?.length, 1);
  assert.equal(result.truncated, undefined);
  await srv.close();
});

test("edgedb.query exposes truncated", async () => {
  const srv = await TestServer.start();
  srv.route("POST /api/v1/edgedb/meubanco/query", envelope({ columns: ["id"], rows: [[1]], truncated: true }));

  const result = await clientFor(srv).edgedb.query("meubanco", "SELECT id FROM big");
  assert.equal(result.truncated, true);
  await srv.close();
});

test("edgedb.query surfaces a blocked PRAGMA as ValidationError", async () => {
  const srv = await TestServer.start();
  srv.route("POST /api/v1/edgedb/meubanco/query", errorEnvelope(400, "operação não permitida"));

  await assert.rejects(() => clientFor(srv).edgedb.query("meubanco", "PRAGMA journal_mode"), ValidationError);
  await srv.close();
});

test("edgedb.delete", async () => {
  const srv = await TestServer.start();
  srv.route("DELETE /api/v1/edgedb/meubanco", envelope({}));

  await clientFor(srv).edgedb.delete("meubanco");
  assert.equal(srv.lastRequest?.method, "DELETE");
  await srv.close();
});

// ---- cron ----

test("cron.create defaults image_type to function", async () => {
  const srv = await TestServer.start();
  srv.route("POST /api/v1/cron/jobs", envelope({ id: "1", name: "job", image_type: "function" }));

  const result = await clientFor(srv).cron.create({ name: "job", schedule: "@daily", image_source: "relatorio" });
  assert.equal(result.id, "1");
  const sent = JSON.parse(srv.lastRequest?.body ?? "{}");
  assert.equal(sent.image_type, "function");
  assert.equal(sent.image_source, "relatorio");
  await srv.close();
});

test("cron.list", async () => {
  const srv = await TestServer.start();
  srv.route("GET /api/v1/cron/jobs", envelope([{ id: "1", name: "job" }]));

  const jobs = await clientFor(srv).cron.list();
  assert.equal(jobs[0]?.name, "job");
  assert.equal(srv.lastRequest?.path, "/api/v1/cron/jobs");
  await srv.close();
});

test("cron.list passes limit and offset", async () => {
  const srv = await TestServer.start();
  srv.route("GET /api/v1/cron/jobs", envelope([]));

  await clientFor(srv).cron.list({ limit: 10, offset: 20 });
  assert.equal(srv.lastRequest?.path, "/api/v1/cron/jobs?limit=10&offset=20");
  await srv.close();
});

test("cron.iterate walks every page until a short one", async () => {
  const srv = await TestServer.start();
  srv.route("GET /api/v1/cron/jobs", [
    envelope([{ id: "1" }, { id: "2" }]),
    envelope([{ id: "3" }, { id: "4" }]),
    envelope([{ id: "5" }]),
  ]);

  const ids: string[] = [];
  for await (const job of clientFor(srv).cron.iterate(2)) ids.push(job.id);
  assert.deepEqual(ids, ["1", "2", "3", "4", "5"]);
  assert.equal(srv.hits.get("GET /api/v1/cron/jobs"), 3);
  assert.equal(srv.lastRequest?.path, "/api/v1/cron/jobs?limit=2&offset=4");
  await srv.close();
});

test("cron.get", async () => {
  const srv = await TestServer.start();
  srv.route("GET /api/v1/cron/jobs/1", envelope({ id: "1", name: "job" }));

  const result = await clientFor(srv).cron.get("1");
  assert.equal(result.id, "1");
  await srv.close();
});

test("cron.update", async () => {
  const srv = await TestServer.start();
  srv.route("PUT /api/v1/cron/jobs/1", envelope({ id: "1", name: "job-renomeado" }));

  const result = await clientFor(srv).cron.update("1", { name: "job-renomeado", schedule: "@daily", image_source: "relatorio" });
  assert.equal(result.name, "job-renomeado");
  assert.equal(JSON.parse(srv.lastRequest?.body ?? "{}").image_type, "function");
  await srv.close();
});

test("cron.delete", async () => {
  const srv = await TestServer.start();
  srv.route("DELETE /api/v1/cron/jobs/1", envelope({}));

  await clientFor(srv).cron.delete("1");
  assert.equal(srv.lastRequest?.method, "DELETE");
  await srv.close();
});

test("cron.trigger", async () => {
  const srv = await TestServer.start();
  srv.route("POST /api/v1/cron/jobs/1/trigger", envelope({}));

  await clientFor(srv).cron.trigger("1");
  assert.equal(srv.lastRequest?.path, "/api/v1/cron/jobs/1/trigger");
  await srv.close();
});

test("cron.workerStatus", async () => {
  const srv = await TestServer.start();
  srv.route("GET /api/v1/cron/worker/status", envelope({ running: true }));

  const result = await clientFor(srv).cron.workerStatus();
  assert.equal(result.running, true);
  await srv.close();
});

test("cron.workerStart", async () => {
  const srv = await TestServer.start();
  srv.route("POST /api/v1/cron/worker/start", envelope({}));

  await clientFor(srv).cron.workerStart();
  assert.equal(srv.lastRequest?.path, "/api/v1/cron/worker/start");
  await srv.close();
});

test("cron.workerStop", async () => {
  const srv = await TestServer.start();
  srv.route("POST /api/v1/cron/worker/stop", envelope({}));

  await clientFor(srv).cron.workerStop();
  assert.equal(srv.lastRequest?.path, "/api/v1/cron/worker/stop");
  await srv.close();
});

// ---- uptime ----

test("uptime.create", async () => {
  const srv = await TestServer.start();
  srv.route("POST /api/v1/uptime/monitors", envelope({ id: "1", url: "https://exemplo.com" }));

  const result = await clientFor(srv).uptime.create("https://exemplo.com");
  assert.equal(result.id, "1");
  await srv.close();
});

test("uptime.list", async () => {
  const srv = await TestServer.start();
  srv.route("GET /api/v1/uptime/monitors", envelope([{ id: "1", url: "https://exemplo.com" }]));

  const result = await clientFor(srv).uptime.list();
  assert.equal(result[0]?.id, "1");
  await srv.close();
});

test("uptime.get", async () => {
  const srv = await TestServer.start();
  srv.route("GET /api/v1/uptime/monitors/1", envelope({ id: "1", url: "https://exemplo.com" }));

  const result = await clientFor(srv).uptime.get("1");
  assert.equal(result.url, "https://exemplo.com");
  await srv.close();
});

test("uptime.update", async () => {
  const srv = await TestServer.start();
  srv.route("PUT /api/v1/uptime/monitors/1", envelope({ id: "1", interval_sec: 60 }));

  const result = await clientFor(srv).uptime.update("1", { interval_sec: 60 });
  assert.equal(result.interval_sec, 60);
  await srv.close();
});

test("uptime.delete", async () => {
  const srv = await TestServer.start();
  srv.route("DELETE /api/v1/uptime/monitors/1", envelope({}));

  await clientFor(srv).uptime.delete("1");
  assert.equal(srv.lastRequest?.method, "DELETE");
  await srv.close();
});

test("uptime.checks", async () => {
  const srv = await TestServer.start();
  srv.route("GET /api/v1/uptime/monitors/1/checks", envelope([{ status: 200 }]));

  const result = await clientFor(srv).uptime.checks("1");
  assert.equal(result[0]?.status, 200);
  await srv.close();
});

test("uptime.checks passes limit", async () => {
  const srv = await TestServer.start();
  srv.route("GET /api/v1/uptime/monitors/1/checks", envelope([]));

  await clientFor(srv).uptime.checks("1", { limit: 200 });
  assert.equal(srv.lastRequest?.path, "/api/v1/uptime/monitors/1/checks?limit=200");
  await srv.close();
});

test("uptime.iterate walks every page", async () => {
  const srv = await TestServer.start();
  srv.route("GET /api/v1/uptime/monitors", [envelope([{ id: "a" }]), envelope([])]);

  const ids: unknown[] = [];
  for await (const m of clientFor(srv).uptime.iterate(1)) ids.push(m.id);
  assert.deepEqual(ids, ["a"]);
  assert.equal(srv.hits.get("GET /api/v1/uptime/monitors"), 2);
  await srv.close();
});

test("uptime.workerStatus", async () => {
  const srv = await TestServer.start();
  srv.route("GET /api/v1/uptime/worker/status", envelope({ running: true }));

  const result = await clientFor(srv).uptime.workerStatus();
  assert.equal(result.running, true);
  await srv.close();
});

test("uptime.workerStart", async () => {
  const srv = await TestServer.start();
  srv.route("POST /api/v1/uptime/worker/start", envelope({}));

  await clientFor(srv).uptime.workerStart();
  assert.equal(srv.lastRequest?.path, "/api/v1/uptime/worker/start");
  await srv.close();
});

test("uptime.workerStop", async () => {
  const srv = await TestServer.start();
  srv.route("POST /api/v1/uptime/worker/stop", envelope({}));

  await clientFor(srv).uptime.workerStop();
  assert.equal(srv.lastRequest?.path, "/api/v1/uptime/worker/stop");
  await srv.close();
});

// ---- media (binary responses) ----

test("qrcode.generate returns BinaryResponse", async () => {
  const srv = await TestServer.start();
  srv.route("GET /api/v1/qrcode", { status: 200, body: Buffer.from("\x89PNGfakepngbytes"), contentType: "image/png" });

  const result = await clientFor(srv).qrcode.generate("hello");
  assert.equal(Buffer.from(result.content).toString(), "\x89PNGfakepngbytes");
  assert.equal(result.contentType, "image/png");
  await srv.close();
});

test("qrcode.pix returns BinaryResponse with the copia-e-cola header", async () => {
  const srv = await TestServer.start();
  srv.route("GET /api/v1/qrcode/pix", {
    status: 200,
    body: Buffer.from("\x89PNGfakepixbytes"),
    contentType: "image/png",
    headers: { "X-Pix-Copia-Cola": "00020101021126330014br.gov.bcb.pix...6304ABCD" },
  });

  const result = await clientFor(srv).qrcode.pix({ chave: "11999999999", nome: "Fulano", cidade: "Sao Paulo", valor: 10.5 });
  assert.equal(Buffer.from(result.content).toString(), "\x89PNGfakepixbytes");
  assert.equal(result.contentType, "image/png");
  // Headers is case-insensitive by spec, read it back differently-cased on purpose
  assert.equal(result.headers.get("x-pix-copia-cola"), "00020101021126330014br.gov.bcb.pix...6304ABCD");
  assert.ok(srv.lastRequest?.path.includes("chave=11999999999"));
  assert.ok(srv.lastRequest?.path.includes("valor=10.5"));
  await srv.close();
});

test("imagem.transform returns BinaryResponse", async () => {
  const srv = await TestServer.start();
  srv.route("POST /api/v1/imagem/transform", { status: 200, body: Buffer.from("fakejpegbytes"), contentType: "image/jpeg" });

  const result = await clientFor(srv).imagem.transform({ url: "https://exemplo.com/foto.jpg" }, { resize: "800x600" });
  assert.equal(result.contentType, "image/jpeg");
  assert.ok(srv.lastRequest?.path.includes("resize=800x600"));
  await srv.close();
});

test("imagem.analyze", async () => {
  const srv = await TestServer.start();
  srv.route("POST /api/v1/imagem/analyze", envelope({ width: 800, height: 600, format: "jpeg", dominant_color: "#336699", palette: [], blurhash: "abc" }));

  const result = await clientFor(srv).imagem.analyze({ url: "https://exemplo.com/foto.jpg" });
  assert.equal(result.width, 800);
  await srv.close();
});

test("templating.invoice returns BinaryResponse", async () => {
  const srv = await TestServer.start();
  srv.route("POST /api/v1/templating/invoice", { status: 200, body: Buffer.from("%PDF-fake"), contentType: "application/pdf" });

  const result = await clientFor(srv).templating.invoice({
    issuer: { name: "Minha Empresa" },
    recipient: { name: "Cliente Exemplo" },
    items: [{ description: "Consultoria", quantity: 2, unit_price: 500 }],
  });
  assert.equal(result.contentType, "application/pdf");
  await srv.close();
});

// ---- functions (compute) ----

test("functions.list", async () => {
  const srv = await TestServer.start();
  srv.route("GET /api/v1/functions", envelope({ functions: [{ name: "minha", size_bytes: 2048 }] }));

  const result = await clientFor(srv).functions.list();
  assert.equal(result[0]?.name, "minha");
  await srv.close();
});

test("functions.get", async () => {
  const srv = await TestServer.start();
  srv.route("GET /api/v1/functions/minha", envelope({ name: "minha", size_bytes: 2048 }));

  const result = await clientFor(srv).functions.get("minha");
  assert.equal(result.size_bytes, 2048);
  await srv.close();
});

test("functions.deploy", async () => {
  const srv = await TestServer.start();
  srv.route("PUT /api/v1/functions/minha", envelope({ name: "minha", size_bytes: 4096 }));

  const result = await clientFor(srv).functions.deploy("minha", new Uint8Array([0, 97, 115, 109]));
  assert.equal(result.name, "minha");
  await srv.close();
});

test("functions.delete", async () => {
  const srv = await TestServer.start();
  srv.route("DELETE /api/v1/functions/minha", envelope({}));

  await clientFor(srv).functions.delete("minha");
  assert.equal(srv.lastRequest?.method, "DELETE");
  await srv.close();
});

test("functions.invoke returns BinaryResponse", async () => {
  const srv = await TestServer.start();
  srv.route("POST /api/v1/functions/echo/invoke", { status: 200, body: "ola de volta", contentType: "text/plain" });

  const result = await clientFor(srv).functions.invoke("echo", "ola");
  assert.equal(Buffer.from(result.content).toString(), "ola de volta");
  await srv.close();
});

// ---- auth ----

test("auth.register stores token on client", async () => {
  const srv = await TestServer.start();
  srv.route(
    "POST /api/v1/user/register",
    envelope({ user: { id: 1, username: "voce" }, token: "new-token" })
  );

  const client = clientFor(srv);
  await client.auth.register("voce", "voce@exemplo.com", "senha1234");
  assert.equal(client.apiKey, "new-token");
  await srv.close();
});

test("auth.login stores token on client", async () => {
  const srv = await TestServer.start();
  srv.route("POST /api/v1/user/login", envelope({ token: "login-token" }));

  const client = clientFor(srv);
  const token = await client.auth.login("você", "senha1234");
  assert.equal(token, "login-token");
  assert.equal(client.apiKey, "login-token");
  const expected = "Basic " + Buffer.from("você:senha1234", "utf8").toString("base64");
  assert.equal(srv.lastRequest?.headers["authorization"], expected);
  await srv.close();
});

test("auth.me", async () => {
  const srv = await TestServer.start();
  srv.route("GET /api/v1/user/me", envelope({ id: 1, username: "voce", email: "voce@exemplo.com", role: "user" }));

  const result = await clientFor(srv).auth.me();
  assert.equal(result.username, "voce");
  await srv.close();
});

test("auth.deleteAccount", async () => {
  const srv = await TestServer.start();
  srv.route("DELETE /api/v1/user/me", envelope({}));

  await clientFor(srv).auth.deleteAccount();
  assert.equal(srv.lastRequest?.method, "DELETE");
  await srv.close();
});

// ---- account ----

test("account.usage", async () => {
  const srv = await TestServer.start();
  srv.route("GET /api/v1/account/usage", envelope([{ api: "cep", operation: "lookup", request_count: 42 }]));

  const rows = await clientFor(srv).account.usage(7);
  assert.equal(rows[0]?.request_count, 42);
  assert.ok(srv.lastRequest?.path.includes("days=7"));
  await srv.close();
});

test("account.changePassword", async () => {
  const srv = await TestServer.start();
  srv.route("POST /api/v1/account/password", envelope({}));

  await clientFor(srv).account.changePassword("senha-antiga", "senha-nova");
  assert.ok(srv.lastRequest?.body.includes("senha-nova"));
  await srv.close();
});

test("account.apiKeys.list", async () => {
  const srv = await TestServer.start();
  srv.route("GET /api/v1/account/apikeys", envelope([{ id: 1, name: "ci", active: true }]));

  const result = await clientFor(srv).account.apiKeys.list();
  assert.equal(result[0]?.name, "ci");
  await srv.close();
});

test("account.apiKeys.create", async () => {
  const srv = await TestServer.start();
  srv.route(
    "POST /api/v1/account/apikeys",
    envelope({ key: "alk_raw", api_key: { id: 1, name: "ci" } })
  );

  const result = await clientFor(srv).account.apiKeys.create("ci");
  assert.equal(result.key, "alk_raw");
  await srv.close();
});

test("account.apiKeys.revoke", async () => {
  const srv = await TestServer.start();
  srv.route("DELETE /api/v1/account/apikeys/1", envelope({}));

  await clientFor(srv).account.apiKeys.revoke(1);
  assert.equal(srv.lastRequest?.method, "DELETE");
  await srv.close();
});

/**
 * Official JavaScript/TypeScript SDK for AlicerceLabs
 * (https://alicercelabs.com.br).
 *
 *   import { AlicerceLabs } from "alicercelabs";
 *
 *   const client = new AlicerceLabs({ apiKey: "alk_..." });
 *   const endereco = await client.cep.get("01310100");
 *   console.log(endereco.logradouro); // "Avenida Paulista"
 *
 * Every product API is available as a property on the client —
 * `client.ip`, `client.cep`, `client.cnpj`, `client.cpf`,
 * `client.feriados`, `client.diasUteis`, `client.isbn`, `client.ibge`,
 * `client.bancos`, `client.ncm`, `client.oms`, `client.cambio`,
 * `client.taxas`, `client.registroBR`, `client.pix`,
 * `client.dns`, `client.email`, `client.cron`, `client.qrcode`,
 * `client.ssl`, `client.kv`, `client.uptime`, `client.imagem`,
 * `client.maps`, `client.queue`, `client.templating`, `client.edgedb`,
 * `client.functions`, `client.trust` — plus account
 * management under `client.auth` (register/login/profile) and
 * `client.account` (API keys, usage analytics).
 *
 * No key yet? The pure lookup APIs answer without one, on a smaller
 * quota: `new AlicerceLabs()` works as is. For everything else, create an
 * API key in the panel (https://app.alicercelabs.com.br) and pass it as
 * `new AlicerceLabs({ apiKey: "alk_..." })` or just
 * `new AlicerceLabs("alk_...")`.
 */

import { BaseClient } from "./client.js";
import type { ClientOptions } from "./client.js";
import { IPResource, CEPResource, CNPJResource, CPFResource, FeriadosResource, DiasUteisResource, ISBNResource, IBGEResource, BancosResource, NCMResource, OMSResource, CambioResource, TaxasResource, RegistroBRResource, PIXResource, DNSResource, EmailResource, SSLResource, MapsResource, TrustResource } from "./resources/lookups.js";
import { KVResource, QueueResource, EdgeDBResource } from "./resources/storage.js";
import { CronResource, UpTimeResource } from "./resources/jobs.js";
import { QRCodeResource, ImagemResource, TemplatingResource } from "./resources/media.js";
import { FunctionsResource } from "./resources/compute.js";
import { AuthResource, AccountResource } from "./resources/account.js";

export * from "./errors.js";
export { BinaryResponse, DEFAULT_API_BASE, DEFAULT_ACCOUNT_BASE } from "./client.js";
export type { ClientOptions } from "./client.js";
export { VERSION } from "./version.js";
export * from "./resources/lookups.js";
export * from "./resources/storage.js";
export * from "./resources/jobs.js";
export * from "./resources/media.js";
export * from "./resources/compute.js";
export * from "./resources/account.js";

export class AlicerceLabs {
  /** @internal */
  readonly client: BaseClient;

  readonly ip: IPResource;
  readonly cep: CEPResource;
  readonly cnpj: CNPJResource;
  readonly cpf: CPFResource;
  readonly feriados: FeriadosResource;
  readonly diasUteis: DiasUteisResource;
  readonly isbn: ISBNResource;
  readonly ibge: IBGEResource;
  readonly bancos: BancosResource;
  readonly ncm: NCMResource;
  readonly oms: OMSResource;
  readonly cambio: CambioResource;
  readonly taxas: TaxasResource;
  readonly registroBR: RegistroBRResource;
  readonly pix: PIXResource;
  readonly dns: DNSResource;
  readonly email: EmailResource;
  readonly ssl: SSLResource;
  readonly maps: MapsResource;
  readonly trust: TrustResource;

  readonly kv: KVResource;
  readonly queue: QueueResource;
  readonly edgedb: EdgeDBResource;

  readonly cron: CronResource;
  readonly uptime: UpTimeResource;

  readonly qrcode: QRCodeResource;
  readonly imagem: ImagemResource;
  readonly templating: TemplatingResource;

  readonly functions: FunctionsResource;

  readonly auth: AuthResource;
  readonly account: AccountResource;

  /** Takes the options object, or just the API key as a string. */
  constructor(options: ClientOptions | string = {}) {
    this.client = new BaseClient(options);

    this.ip = new IPResource(this.client);
    this.cep = new CEPResource(this.client);
    this.cnpj = new CNPJResource(this.client);
    this.cpf = new CPFResource(this.client);
    this.feriados = new FeriadosResource(this.client);
    this.diasUteis = new DiasUteisResource(this.client);
    this.isbn = new ISBNResource(this.client);
    this.ibge = new IBGEResource(this.client);
    this.bancos = new BancosResource(this.client);
    this.ncm = new NCMResource(this.client);
    this.oms = new OMSResource(this.client);
    this.cambio = new CambioResource(this.client);
    this.taxas = new TaxasResource(this.client);
    this.registroBR = new RegistroBRResource(this.client);
    this.pix = new PIXResource(this.client);
    this.dns = new DNSResource(this.client);
    this.email = new EmailResource(this.client);
    this.ssl = new SSLResource(this.client);
    this.maps = new MapsResource(this.client);
    this.trust = new TrustResource(this.client);

    this.kv = new KVResource(this.client);
    this.queue = new QueueResource(this.client);
    this.edgedb = new EdgeDBResource(this.client);

    this.cron = new CronResource(this.client);
    this.uptime = new UpTimeResource(this.client);

    this.qrcode = new QRCodeResource(this.client);
    this.imagem = new ImagemResource(this.client);
    this.templating = new TemplatingResource(this.client);

    this.functions = new FunctionsResource(this.client);

    this.auth = new AuthResource(this.client);
    this.account = new AccountResource(this.client);
  }

  /** The API key/token currently in use — set this after a manual login,
   * or read it to persist the token from `auth.register()`/`login()`. */
  get apiKey(): string | undefined {
    return this.client.apiKey;
  }

  set apiKey(value: string | undefined) {
    this.client.apiKey = value;
  }
}

export default AlicerceLabs;

import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowLeft,
  Braces,
  Check,
  Database,
  Fingerprint,
  KeyRound,
  LockKeyhole,
  MonitorSmartphone,
  RefreshCw,
  Send,
  ShieldCheck,
  Sparkles,
  TriangleAlert,
  Undo2,
} from 'lucide-react';
import { Brand } from '../../components/Brand';
import { PasswordInput } from '../../components/PasswordInput';
import { randomBytes, toBase64Url } from '../../crypto/encoding';
import { HKDF_INFO, KDF_ITERATIONS } from '../../crypto/kdf';
import { itemAad, type ItemPlain } from '../../crypto/items';
import { vaultKeyAad } from '../../crypto/vault';
import { previewAuthHash, type DemoArgon2 } from '../../services/demo';
import { errorText } from '../../utils/errors';
import { ByteValue, Connector, FlowNode, Fork, KeyPill, toHex } from './FlowParts';
import { useCryptoPipeline } from './useCryptoPipeline';

const DEMO_EMAIL = 'voce@exemplo.com';
const ITEM_FIELDS: { key: keyof ItemPlain; label: string }[] = [
  { key: 'title', label: 'Nome' },
  { key: 'url', label: 'Site' },
  { key: 'username', label: 'Usuário' },
  { key: 'password', label: 'Senha' },
  { key: 'notes', label: 'Notas' },
];
const iterationsText = KDF_ITERATIONS.toLocaleString('pt-BR');

export function CryptoFlow() {
  const [ids] = useState(() => ({ userId: crypto.randomUUID(), itemId: crypto.randomUUID() }));
  const [password, setPassword] = useState('cavalo-correto-bateria-grampo');
  const [salt, setSalt] = useState(() => randomBytes(16));
  const [vaultKeyRaw, setVaultKeyRaw] = useState(() => randomBytes(32));
  const [item, setItem] = useState<ItemPlain>({
    title: 'E-mail pessoal',
    url: 'https://mail.exemplo.com',
    username: 'ana.souza',
    password: 'S3nh@-do-email',
    notes: '',
  });
  const { keys, deriving, deriveError, wrap, blob, roundTrip } = useCryptoPipeline(
    password,
    salt,
    vaultKeyRaw,
    item,
    ids,
  );
  const [argon, setArgon] = useState<(DemoArgon2 & { forAuthKey: string }) | null>(null);
  const [argonBusy, setArgonBusy] = useState(false);
  const [argonError, setArgonError] = useState('');

  const hex = useMemo(
    () => ({
      salt: toHex(salt),
      master: keys ? toHex(keys.masterKeyBytes) : '',
      auth: keys ? toHex(keys.authKey) : '',
      kek: keys ? toHex(keys.kekBytes) : '',
      vault: toHex(vaultKeyRaw),
    }),
    [salt, keys, vaultKeyRaw],
  );
  const json = JSON.stringify(item, null, 2);
  const loginBody = keys
    ? JSON.stringify({ email: DEMO_EMAIL, authKey: toBase64Url(keys.authKey) }, null, 2)
    : '';
  const wrappedB64 = wrap ? toBase64Url(wrap.wrapped) : '';
  const wrappedIvB64 = wrap ? toBase64Url(wrap.iv) : '';
  const itemIvB64 = blob ? toBase64Url(blob.iv) : '';
  const cipherB64 = blob ? toBase64Url(blob.ciphertext) : '';
  const argonStale = !!argon && argon.forAuthKey !== hex.auth;
  const recalculating = deriving || !keys;

  const sendToServer = async () => {
    if (!keys) return;
    setArgonBusy(true);
    setArgonError('');
    try {
      const result = await previewAuthHash(keys.authKey);
      setArgon({ ...result, forAuthKey: toHex(keys.authKey) });
    } catch (cause) {
      setArgonError(errorText(cause));
    } finally {
      setArgonBusy(false);
    }
  };

  return (
    <main className="flow-page">
      <header className="flow-topbar">
        <Brand />
        <Link to="/login" className="button secondary">
          <ArrowLeft size={18} /> Voltar ao login
        </Link>
      </header>

      <section className="flow-hero">
        <span className="eyebrow">SANDBOX ZERO-KNOWLEDGE</span>
        <h1>
          Da senha mestra <em>ao cofre.</em>
        </h1>
        <p>Edite os campos e acompanhe a criptografia. Os destaques mostram o que mudou.</p>
        <div className="intro-note">
          <ShieldCheck size={22} />
          <span>Demonstração: nada é salvo.</span>
        </div>
      </section>

      <p className="flow-reading-guide" id="flow-reading-guide">
        <span>Navegador → HTTPS → banco de dados</span>
        <span className="flow-scroll-hint">Role para o lado se precisar →</span>
      </p>
      <div
        className="flow-diagram-scroll"
        role="region"
        aria-label="Fluxo interativo da criptografia"
        aria-describedby="flow-reading-guide"
        tabIndex={0}
      >
        <div className="flow-diagram">
          {/* ZONA 1 — NAVEGADOR */}
          <section className="flow-zone zone-browser" aria-labelledby="zone-browser-title">
            <header className="zone-head">
              <span className="zone-seal">
                <MonitorSmartphone size={18} />
              </span>
              <div>
                <h2 id="zone-browser-title">Navegador · seu dispositivo</h2>
                <p className="muted">Criptografia local, antes do envio.</p>
              </div>
            </header>

            <div className="flow-grid browser-grid">
              <FlowNode
                area="secret"
                tone="input"
                icon={<KeyRound size={20} />}
                title="Senha mestra + salt"
                caption="Senha local e salt público para individualizar as chaves."
                why="O salt tem 16 bytes aleatórios. Evita chaves iguais para senhas iguais e ataques com tabelas pré-calculadas."
              >
                <label className="flow-field">
                  Senha mestra
                  <PasswordInput value={password} onChange={setPassword} autoComplete="off" />
                </label>
                <div className="flow-field">
                  <span className="flow-field-row">
                    Salt (16 bytes)
                    <button
                      type="button"
                      className="text-button"
                      onClick={() => setSalt(randomBytes(16))}
                    >
                      <RefreshCw size={15} /> Gerar novo salt
                    </button>
                  </span>
                  <ByteValue value={hex.salt} />
                </div>
              </FlowNode>

              <Connector
                area="pbkdf"
                horizontal
                label="PBKDF2-HMAC-SHA256"
                detail={
                  deriving
                    ? `Calculando ${iterationsText} iterações…`
                    : keys
                      ? `${iterationsText} iterações · ${keys.ms} ms`
                      : `${iterationsText} iterações`
                }
              />

              <FlowNode
                area="master"
                tone="secret"
                icon={<Fingerprint size={20} />}
                title="masterKey"
                caption="Chave de 256 bits derivada da senha."
                why="A derivação lenta dificulta tentativas de senha. No app, a masterKey é não exportável; aqui ela aparece para demonstração."
                signature={hex.master}
                busy={recalculating}
              >
                {deriveError && !deriving ? (
                  <p className="flow-hint">{deriveError}</p>
                ) : (
                  <ByteValue value={hex.master} avalanche />
                )}
              </FlowNode>

              <Fork area="hkdf" label="HKDF-SHA256" detail="duas saídas independentes" />

              <FlowNode
                area="auth"
                tone="transit"
                icon={<Send size={20} />}
                title="authKey"
                caption="Autentica sem enviar a senha mestra."
                why={`HKDF com info = "${HKDF_INFO.auth}". Ramo independente da KEK: uma chave não revela a outra.`}
                signature={hex.auth}
                busy={recalculating}
              >
                <ByteValue value={hex.auth} avalanche />
              </FlowNode>

              <Connector
                area="a2s"
                horizontal
                label="Pronta para envio"
                detail="base64url em JSON"
              />

              <FlowNode
                area="send"
                tone="transit"
                icon={<Send size={20} />}
                title="Corpo do login"
                caption="E-mail e authKey enviados ao servidor."
                signature={loginBody}
                busy={recalculating}
              >
                <ByteValue value={loginBody} format="json" />
              </FlowNode>

              <FlowNode
                area="kek"
                tone="secret"
                icon={<LockKeyhole size={20} />}
                title="KEK"
                caption="Protege a vaultKey antes do envio."
                why={`Key Encryption Key, derivada com info = "${HKDF_INFO.enc}". Nunca é enviada: só protege a vaultKey.`}
                signature={hex.kek}
                busy={recalculating}
              >
                <ByteValue value={hex.kek} avalanche />
              </FlowNode>

              <Connector area="k2w" horizontal label="KEK + vaultKey" />

              <FlowNode
                area="wrap"
                tone="secret"
                icon={<LockKeyhole size={20} />}
                title="AES-256-GCM · proteção da vaultKey"
                caption="A KEK cifra a vaultKey."
                why={`IV de 12 bytes novo a cada cifragem. AAD = "${vaultKeyAad(ids.userId)}" vincula o pacote ao usuário.`}
                signature={wrappedB64}
                busy={recalculating}
              >
                <div className="flow-inputs">
                  <KeyPill>KEK</KeyPill>+<KeyPill>vaultKey</KeyPill>
                </div>
                <div className="flow-return" role="status">
                  <Undo2 size={16} />
                  {wrap ? (
                    <span>No login, a KEK recupera a vaultKey.</span>
                  ) : (
                    <span>Aguardando a KEK…</span>
                  )}
                </div>
              </FlowNode>

              <div
                className="flow-item-inputs"
                role="group"
                aria-label="Entradas da criptografia dos itens"
              >
                <FlowNode
                  area="vault"
                  tone="secret"
                  icon={<Sparkles size={20} />}
                  title="vaultKey"
                  caption="Chave aleatória de 256 bits para cifrar os itens."
                  why="Gerada no cadastro e independente da senha: trocar a senha não exige recifrar os itens. No app, é uma CryptoKey não exportável."
                  signature={hex.vault}
                >
                  <ByteValue value={hex.vault} />
                  <button
                    type="button"
                    className="button secondary flow-action"
                    onClick={() => setVaultKeyRaw(randomBytes(32))}
                  >
                    <RefreshCw size={16} /> Gerar nova vaultKey
                  </button>
                </FlowNode>

                <FlowNode
                  area="item"
                  tone="input"
                  icon={<Braces size={20} />}
                  title="Credenciais em JSON"
                  caption="Dados do item antes da cifragem."
                >
                  <div className="flow-item-fields">
                    {ITEM_FIELDS.map(({ key, label }) => (
                      <label key={key} className="flow-field">
                        {label}
                        <input
                          value={item[key]}
                          onChange={(e) => setItem({ ...item, [key]: e.target.value })}
                          autoComplete="off"
                          spellCheck={false}
                        />
                      </label>
                    ))}
                  </div>
                  <ByteValue value={json} format="json" />
                </FlowNode>
              </div>

              <Connector area="rail2" horizontal label="vaultKey + JSON" />

              <FlowNode
                area="enc"
                tone="secret"
                icon={<LockKeyhole size={20} />}
                title="AES-256-GCM · criptografia dos itens"
                caption="Cifra o JSON com a vaultKey e detecta adulterações."
                why={`AAD = "${itemAad(ids.userId, ids.itemId)}". Um blob copiado para outro usuário ou item falha na verificação.`}
                signature={cipherB64}
              >
                <div className="flow-inputs">
                  <KeyPill>vaultKey</KeyPill>+<KeyPill>JSON</KeyPill>
                </div>
                <div className="flow-return" role="status">
                  {roundTrip === 'tampered' ? (
                    <>
                      <TriangleAlert size={16} />
                      <span>Adulterado: a verificação falhou.</span>
                    </>
                  ) : roundTrip ? (
                    <>
                      <Check size={16} />
                      <span>JSON original recuperado com sucesso.</span>
                    </>
                  ) : (
                    <span>Aguardando a vaultKey recuperada…</span>
                  )}
                </div>
              </FlowNode>
            </div>
          </section>

          {/* FRONTEIRA DE CONFIANÇA */}
          <section className="trust-boundary" aria-label="Fronteira de rede">
            <header className="boundary-head">
              <h2>Rede · HTTPS</h2>
              <p>Só authKey e dados cifrados.</p>
            </header>
            <div className="flow-grid boundary-grid">
              <div className="boundary-lane">
                <Connector
                  area="b1"
                  horizontal
                  label="Verificação da authKey"
                  detail="POST /auth/login"
                />
              </div>
              <div className="boundary-lane double">
                <Connector
                  area="b2"
                  horizontal
                  label="Chave protegida + IV"
                  detail="POST /auth/register"
                />
                <Connector
                  area="b2r"
                  horizontal
                  dashed
                  reverse
                  label="Retorno no login"
                  detail="pacote de volta à KEK"
                />
              </div>
              <div className="boundary-lane">
                <Connector
                  area="b3"
                  horizontal
                  label="IV + ciphertext"
                  detail="POST /vault/items"
                />
              </div>
            </div>
          </section>

          {/* ZONA 2 — SERVIDOR */}
          <section className="flow-zone zone-server" aria-labelledby="zone-server-title">
            <header className="zone-head">
              <span className="zone-seal">
                <Database size={18} />
              </span>
              <div>
                <h2 id="zone-server-title">Banco de dados · servidor</h2>
                <p className="muted">Hash de autenticação e dados cifrados.</p>
              </div>
            </header>
            <div className="flow-grid server-grid">
              <FlowNode
                area="argon"
                tone="server"
                icon={<Fingerprint size={20} />}
                title="Hash Argon2id do authKey"
                caption="Guarda o hash no cadastro e verifica a authKey no login."
                why="Demonstração real no servidor, sem gravação. Cada cálculo usa um novo salt."
                signature={argon?.hash}
              >
                {argon && <ByteValue value={argon.hash} format="argon2" />}
                {argon && (
                  <p className="flow-hint">
                    m = {argon.params.memoryKiB.toLocaleString('pt-BR')} KiB · t ={' '}
                    {argon.params.timeCost} · p = {argon.params.parallelism}
                    {argonStale && ' · desatualizado: a authKey mudou, envie de novo.'}
                  </p>
                )}
                {argonError && (
                  <p className="flow-hint error" role="status">
                    {argonError} Representação: <code>$argon2id$v=19$m=19456,t=2,p=1$…</code>
                  </p>
                )}
                <button
                  type="button"
                  className="button primary flow-action"
                  disabled={!keys || argonBusy}
                  onClick={() => void sendToServer()}
                >
                  <Send size={16} />{' '}
                  {argonBusy ? 'Calculando no servidor…' : 'Enviar authKey ao servidor'}
                </button>
              </FlowNode>

              <FlowNode
                area="wrapped"
                tone="server"
                icon={<Database size={20} />}
                title="wrappedVaultKey + wrappedIv"
                caption="VaultKey cifrada, devolvida no login."
                signature={wrappedB64}
                busy={recalculating}
              >
                <span className="flow-label">wrappedVaultKey</span>
                <ByteValue value={wrappedB64} format="base64url" />
                <span className="flow-label">wrappedIv</span>
                <ByteValue value={wrappedIvB64} format="base64url" />
              </FlowNode>

              <FlowNode
                area="cipher"
                tone="server"
                icon={<Database size={20} />}
                title="Credenciais cifradas (IV + ciphertext)"
                caption="O servidor armazena o blob sem ler o conteúdo."
                signature={cipherB64}
              >
                <span className="flow-label">iv</span>
                <ByteValue value={itemIvB64} format="base64url" />
                <span className="flow-label">ciphertext</span>
                <ByteValue value={cipherB64} format="base64url" />
              </FlowNode>
            </div>
          </section>
        </div>
      </div>

      <footer className="flow-footer">
        <Link to="/login" className="button primary">
          <ArrowLeft size={18} /> Voltar ao login
        </Link>
      </footer>
    </main>
  );
}

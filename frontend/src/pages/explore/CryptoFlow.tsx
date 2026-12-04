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
  Server,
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
          Como sua senha mestra
          <br />
          <em>vira um cofre que só você abre.</em>
        </h1>
        <p>
          Altere qualquer campo e veja cada chave ser recalculada na hora, com as mesmas funções
          criptográficas que o Chave Mestra usa de verdade. Os caracteres destacados mostram o
          efeito avalanche: uma letra diferente muda tudo.
        </p>
        <div className="intro-note">
          <ShieldCheck size={22} />
          <span>
            Nada do que você digitar aqui é salvo. Os valores são de demonstração e somem ao sair da
            página.
          </span>
        </div>
      </section>

      {/* ZONA 1 — NAVEGADOR */}
      <section className="flow-zone zone-browser" aria-labelledby="zone-browser-title">
        <header className="zone-head">
          <span className="zone-seal">
            <MonitorSmartphone size={18} />
          </span>
          <div>
            <h2 id="zone-browser-title">Navegador · seu dispositivo</h2>
            <p className="muted">
              Ambiente zero-knowledge: toda a criptografia acontece aqui, antes de qualquer envio.
            </p>
          </div>
        </header>

        <div className="flow-grid browser-grid">
          <FlowNode
            area="secret"
            tone="input"
            icon={<KeyRound size={20} />}
            title="Senha mestra + salt"
            caption="A senha só existe na sua cabeça e na memória desta aba. O salt é público e torna a sua derivação única."
            why="O salt são 16 bytes aleatórios gerados no cadastro. Ele impede que duas pessoas com a mesma senha tenham as mesmas chaves e inutiliza tabelas pré-calculadas."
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

          <FlowNode
            area="item"
            tone="input"
            icon={<Braces size={20} />}
            title="Credenciais em JSON"
            caption="Um item do cofre. Ele é serializado em JSON e só então cifrado."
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

          <Connector
            area="pbkdf"
            label="PBKDF2-HMAC-SHA256"
            detail={
              deriving
                ? `Calculando ${iterationsText} iterações…`
                : keys
                  ? `${iterationsText} iterações · ${keys.ms} ms`
                  : `${iterationsText} iterações`
            }
          />
          <Connector area="rail1" />

          <FlowNode
            area="master"
            tone="secret"
            icon={<Fingerprint size={20} />}
            title="masterKey"
            caption="256 bits derivados da senha. Lenta de propósito: cada tentativa de adivinhação custa caro para um atacante."
            why="No app real, a masterKey nunca é exportável: ela vive dentro da Web Crypto e é apagada logo após gerar as duas chaves abaixo. Aqui ela é exibida apenas para fins didáticos."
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
            caption="Prova ao servidor que você sabe a senha, sem revelá-la."
            why={`Derivada com info = "${HKDF_INFO.auth}". Por vir de um ramo diferente do HKDF, quem conhece a authKey não consegue calcular a KEK.`}
            signature={hex.auth}
            busy={recalculating}
          >
            <ByteValue value={hex.auth} avalanche />
          </FlowNode>

          <FlowNode
            area="kek"
            tone="secret"
            icon={<LockKeyhole size={20} />}
            title="KEK"
            caption="A KEK funciona como o cadeado que tranca a chave principal do seu cofre antes dela sair do seu navegador."
            why={`Key Encryption Key, derivada com info = "${HKDF_INFO.enc}". Nunca é enviada: só protege a vaultKey.`}
            signature={hex.kek}
            busy={recalculating}
          >
            <ByteValue value={hex.kek} avalanche />
          </FlowNode>

          <FlowNode
            area="vault"
            tone="secret"
            icon={<Sparkles size={20} />}
            title="vaultKey"
            caption="Chave aleatória de 256 bits que cifra os itens. Não depende da senha: trocar a senha não exige recifrar o cofre."
            why="Gerada uma única vez no cadastro com o gerador aleatório seguro do navegador. No app real ela fica em memória como CryptoKey não exportável."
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

          <Connector area="a2s" label="Pronta para envio" detail="base64url em JSON" />
          <Connector area="k2w" label="KEK + vaultKey" />
          <Connector area="rail2" label="vaultKey + JSON" />

          <FlowNode
            area="send"
            tone="transit"
            icon={<Send size={20} />}
            title="Corpo do login"
            caption="É isto que sai do navegador para autenticar. Nenhum campo contém a senha mestra."
            signature={loginBody}
            busy={recalculating}
          >
            <ByteValue value={loginBody} format="json" />
          </FlowNode>

          <FlowNode
            area="wrap"
            tone="secret"
            icon={<LockKeyhole size={20} />}
            title="AES-256-GCM · proteção da vaultKey"
            caption="A vaultKey é embrulhada pela KEK. Só quem tem a senha mestra consegue desembrulhar."
            why={`IV de 12 bytes novo a cada cifragem, por isso o resultado muda mesmo sem alterar a entrada. AAD = "${vaultKeyAad(ids.userId)}" amarra o pacote a este usuário.`}
            signature={wrappedB64}
            busy={recalculating}
          >
            <div className="flow-inputs">
              <KeyPill>KEK</KeyPill>+<KeyPill>vaultKey</KeyPill>
            </div>
            <div className="flow-return" role="status">
              <Undo2 size={16} />
              {wrap ? (
                <span>
                  <strong>Retorno no login:</strong> o pacote volta do servidor e a KEK o abre
                  novamente (<code>unwrapVaultKey</code> ✓).
                </span>
              ) : (
                <span>Aguardando a KEK…</span>
              )}
            </div>
          </FlowNode>

          <FlowNode
            area="enc"
            tone="secret"
            icon={<LockKeyhole size={20} />}
            title="AES-256-GCM · criptografia dos itens"
            caption="O JSON é cifrado com a vaultKey. A tag GCM denuncia qualquer adulteração."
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
                  <span>
                    Com a vaultKey recuperada no login, <code>decryptItem</code> devolve o JSON
                    original.
                  </span>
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
        <span className="boundary-label">FRONTEIRA DE CONFIANÇA · REDE (HTTPS)</span>
        <div className="flow-grid boundary-grid">
          <div className="boundary-lane">
            <Connector area="b1" label="Envio para autenticação" detail="POST /auth/login" />
          </div>
          <div className="boundary-lane double">
            <Connector area="b2" label="Armazenamento" detail="POST /auth/register" />
            <Connector area="b2r" dashed up label="Retorno no login" detail="volta à KEK" />
          </div>
          <div className="boundary-lane">
            <Connector area="b3" label="Armazenamento" detail="POST /vault/items" />
          </div>
        </div>
      </section>

      {/* ZONA 2 — SERVIDOR */}
      <section className="flow-zone zone-server" aria-labelledby="zone-server-title">
        <header className="zone-head">
          <span className="zone-seal">
            <Server size={18} />
          </span>
          <div>
            <h2 id="zone-server-title">Servidor · banco de dados</h2>
            <p className="muted">
              Tudo o que o servidor recebe e guarda. Sem a senha mestra, nada disto é legível.
            </p>
          </div>
        </header>
        <div className="flow-grid server-grid">
          <FlowNode
            area="argon"
            tone="server"
            icon={<Fingerprint size={20} />}
            title="Hash Argon2id do authKey"
            caption="Nem a authKey fica salva: o banco guarda só este hash, lento e com salt próprio."
            why="Esta etapa roda no servidor real, numa rota pública sem banco de dados: ele calcula o hash com os mesmos parâmetros do cadastro e o descarta. O hash muda a cada envio porque o Argon2id sorteia um salt interno."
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
            caption="A chave do cofre, trancada. É devolvida no login para que só o seu navegador a abra."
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
            caption="Um blob ilegível. O servidor sabe o tamanho e a data, nunca o conteúdo."
            signature={cipherB64}
          >
            <span className="flow-label">iv</span>
            <ByteValue value={itemIvB64} format="base64url" />
            <span className="flow-label">ciphertext</span>
            <ByteValue value={cipherB64} format="base64url" />
          </FlowNode>
        </div>
      </section>

      <footer className="flow-footer">
        <Link to="/login" className="button primary">
          <ArrowLeft size={18} /> Voltar ao login
        </Link>
      </footer>
    </main>
  );
}

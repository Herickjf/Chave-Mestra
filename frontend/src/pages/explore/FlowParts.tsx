import { useId, useState, type ReactNode } from 'react';
import { Info } from 'lucide-react';

export const toHex = (bytes: Uint8Array) =>
  Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');

/** Guarda o valor anterior durante a renderização (padrão "derived state" do React). */
function usePrevious(value: string) {
  const [state, setState] = useState({ value, previous: value, generation: 0 });
  if (state.value !== value)
    setState({ value, previous: state.value, generation: state.generation + 1 });
  return state;
}

/** Percentual de bits diferentes entre dois valores hex do mesmo tamanho. */
function bitDifference(a: string, b: string) {
  if (!a || a.length !== b.length || !/^[0-9a-f]+$/.test(a + b)) return null;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    let x = parseInt(a[i], 16) ^ parseInt(b[i], 16);
    while (x) {
      diff += x & 1;
      x >>= 1;
    }
  }
  return Math.round((diff / (a.length * 4)) * 100);
}

/** Valor em bytes com os caracteres alterados realçados (efeito avalanche). */
export function ByteValue({
  value,
  format = 'hex',
  avalanche = false,
}: {
  value: string;
  format?: 'hex' | 'base64url' | 'json' | 'argon2';
  avalanche?: boolean;
}) {
  const { previous, generation } = usePrevious(value);
  const changed = generation > 0 && previous !== value;
  const bits = avalanche && changed ? bitDifference(previous, value) : null;
  return (
    <div className="byte-value">
      <code className={`byte-code ${format}`} data-flash={changed ? generation % 2 : undefined}>
        {changed
          ? Array.from(value, (char, i) =>
              previous[i] !== char ? (
                <span key={i} className="byte-diff">
                  {char}
                </span>
              ) : (
                char
              ),
            )
          : value}
      </code>
      <span className="byte-meta">
        <span>{format}</span>
        {bits !== null && (
          <span className="avalanche-meter" role="status">
            {bits}% dos bits mudaram
          </span>
        )}
      </span>
    </div>
  );
}

export type Tone = 'input' | 'secret' | 'transit' | 'server';
const TONE_LABEL: Record<Tone, string> = {
  input: 'Entrada',
  secret: 'Fica no navegador',
  transit: 'Sai pela rede',
  server: 'Visto pelo servidor',
};

export function FlowNode({
  area,
  tone,
  icon,
  title,
  caption,
  why,
  signature,
  busy = false,
  children,
}: {
  area: string;
  tone: Tone;
  icon: ReactNode;
  title: ReactNode;
  caption: string;
  why?: string;
  /** Muda quando o conteúdo é recalculado; dispara a animação de destaque. */
  signature?: string;
  busy?: boolean;
  children?: ReactNode;
}) {
  const { generation } = usePrevious(signature ?? '');
  const tipId = useId();
  const [tipOpen, setTipOpen] = useState(false);
  return (
    <article
      className={`flow-node tone-${tone} ${busy ? 'is-busy' : ''}`}
      data-area={area}
      data-flash={generation > 0 ? generation % 2 : undefined}
      aria-busy={busy}
    >
      <header className="flow-node-head">
        <span className="flow-node-icon">{icon}</span>
        <div>
          <h3>{title}</h3>
          <span className={`tone-badge tone-${tone}`}>{TONE_LABEL[tone]}</span>
        </div>
        {why && (
          <button
            type="button"
            className="icon-button flow-why"
            aria-expanded={tipOpen}
            aria-controls={tipId}
            aria-label={`Por que isso existe? (${typeof title === 'string' ? title : 'etapa'})`}
            onClick={() => setTipOpen(!tipOpen)}
          >
            <Info size={17} />
          </button>
        )}
      </header>
      <p className="flow-caption">{caption}</p>
      {why && tipOpen && (
        <p className="flow-why-text" id={tipId}>
          {why}
        </p>
      )}
      {children}
    </article>
  );
}

/** Seta com a operação criptográfica no meio. */
export function Connector({
  area,
  label,
  detail,
  dashed = false,
  reverse = false,
  horizontal = false,
}: {
  area: string;
  label?: ReactNode;
  detail?: ReactNode;
  dashed?: boolean;
  reverse?: boolean;
  horizontal?: boolean;
}) {
  return (
    <div
      className={`flow-connector ${horizontal ? 'horizontal' : ''} ${dashed ? 'dashed' : ''} ${reverse ? 'reverse' : ''}`}
      data-area={area}
      aria-hidden={!label}
    >
      {label && (
        <span className="op-chip">
          <strong>{label}</strong>
          {detail && <small>{detail}</small>}
        </span>
      )}
    </div>
  );
}

/** Bifurcação do HKDF: uma entrada, duas saídas independentes. */
export function Fork({ area, label, detail }: { area: string; label: string; detail: string }) {
  return (
    <div className="flow-fork" data-area={area}>
      <svg viewBox="0 0 100 200" preserveAspectRatio="none" aria-hidden="true">
        <path
          d="M0 100 H50 M50 50 V150 M50 50 H100 M50 150 H100"
          vectorEffect="non-scaling-stroke"
        />
      </svg>
      <span className="op-chip">
        <strong>{label}</strong>
        <small>{detail}</small>
      </span>
    </div>
  );
}

export function KeyPill({ children }: { children: ReactNode }) {
  return <span className="key-pill">{children}</span>;
}

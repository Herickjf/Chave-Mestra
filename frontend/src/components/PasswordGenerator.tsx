import { useId, useState } from 'react';
import { Copy, ShieldCheck, Shuffle } from 'lucide-react';
import { defaultGenerator, generatePassword, type GeneratorOptions } from '../crypto/generator';
import { copySecret } from '../utils/clipboard';
import { Alert } from './Alert';

export function PasswordGenerator({ onUse }: { onUse?: (password: string) => void }) {
  const id = useId();
  const [options, setOptions] = useState<GeneratorOptions>(defaultGenerator);
  const [result, setResult] = useState(() => generatePassword(defaultGenerator));
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const regenerate = (next = options) => {
    setMessage('');
    try {
      setResult(generatePassword(next));
      setError('');
    } catch {
      setResult({ password: '', entropy: 0 });
      setError('Selecione ao menos uma classe de caracteres.');
    }
  };
  const update = (key: keyof GeneratorOptions, value: number | boolean) => {
    const next = { ...options, [key]: value };
    setOptions(next);
    regenerate(next);
  };
  return (
    <div className="generator-grid">
      <section className="panel generator-result">
        <div className="round-icon">
          <Shuffle size={24} />
        </div>
        <span className="eyebrow">SENHA GERADA</span>
        <output className="generated-password" aria-label="Senha gerada">
          {result.password || '—'}
        </output>
        <div className="generator-actions">
          {onUse ? (
            <button
              type="button"
              className="button primary"
              disabled={!result.password}
              onClick={() => onUse(result.password)}
            >
              Usar esta senha
            </button>
          ) : (
            <button
              type="button"
              className="button primary"
              disabled={!result.password}
              onClick={() => void copySecret(result.password, setMessage)}
            >
              <Copy size={18} /> Copiar senha
            </button>
          )}
          <button type="button" className="button secondary" onClick={() => regenerate()}>
            <Shuffle size={18} /> Gerar outra
          </button>
        </div>
        <div className="entropy">
          <ShieldCheck size={18} /> Entropia estimada: {result.entropy} bits
        </div>
        {error && <Alert>{error}</Alert>}
        {message && <Alert kind="success">{message}</Alert>}
      </section>
      <section className="panel generator-options">
        <h2>Personalize sua senha</h2>
        <p className="muted">Ajuste o comprimento e os tipos de caracteres.</p>
        <label className="range-label" htmlFor={`${id}-length`}>
          Comprimento <strong>{options.length} caracteres</strong>
        </label>
        <input
          id={`${id}-length`}
          type="range"
          min="8"
          max="128"
          value={options.length}
          onChange={(e) => update('length', Number(e.target.value))}
        />
        <div className="option-list">
          {(
            [
              ['lower', 'Letras minúsculas', 'a b c'],
              ['upper', 'Letras maiúsculas', 'A B C'],
              ['digits', 'Números', '1 2 3'],
              ['symbols', 'Símbolos', '! @ #'],
              ['excludeAmbiguous', 'Evitar caracteres parecidos', '0 O l I'],
            ] as const
          ).map(([key, label, hint]) => (
            <label className="option-row" key={key}>
              <span>
                <strong>{label}</strong>
                <small>{hint}</small>
              </span>
              <input
                type="checkbox"
                checked={options[key]}
                onChange={(e) => update(key, e.target.checked)}
              />
            </label>
          ))}
        </div>
      </section>
    </div>
  );
}

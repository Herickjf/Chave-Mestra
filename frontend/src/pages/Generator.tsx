import { PasswordGenerator } from '../components/PasswordGenerator';

export function Generator() {
  return (
    <>
      <div className="page-heading">
        <div>
          <span className="eyebrow">CRIE COM CONFIANÇA</span>
          <h1>
            Gerador de senhas<span className="heading-star">✳</span>
          </h1>
          <p>Senhas únicas e fortes, criadas com aleatoriedade segura.</p>
        </div>
      </div>
      <PasswordGenerator />
    </>
  );
}

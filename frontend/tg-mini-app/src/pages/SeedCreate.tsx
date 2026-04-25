import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useSelfCustodyStore } from '../stores/selfCustody';
import Button from '../components/Button';

export default function SeedCreate() {
  const navigate = useNavigate();
  const { generateWallet } = useSelfCustodyStore();
  const [mnemonic, setMnemonic] = useState('');
  const [words, setWords] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    (async () => {
      const m = await generateWallet();
      setMnemonic(m);
      setWords(m.split(' '));
      setLoading(false);
    })();
  }, []);

  if (loading) {
    return (
      <div className="page" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', height: '80vh' }}>
        <div style={{ textAlign: 'center' }}>
          <div style={{ fontSize: 32, marginBottom: 12 }}>🔐</div>
          <div style={{ color: 'var(--text-2)' }}>Генерация ключей...</div>
        </div>
      </div>
    );
  }

  return (
    <div className="page" style={{ paddingTop: 24 }}>
      <div style={{ textAlign: 'center', marginBottom: 20 }}>
        <h1 style={{ fontSize: 20, fontWeight: 800, marginBottom: 8 }}>Seed-фраза</h1>
        <p style={{ fontSize: 13, color: 'var(--text-2)', lineHeight: 1.5 }}>
          Запишите эти 24 слова на бумаге. Не делайте скриншот!
        </p>
      </div>

      <div className="card" style={{ marginBottom: 16, padding: 16 }}>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px 16px' }}>
          {words.map((word, i) => (
            <div key={i} style={{
              display: 'flex', gap: 8, alignItems: 'center',
              padding: '8px 12px', borderRadius: 8, background: 'var(--surface-2)',
            }}>
              <span style={{ fontSize: 11, color: 'var(--text-2)', width: 20, textAlign: 'right' }}>{i + 1}.</span>
              <span style={{ fontSize: 14, fontWeight: 600, fontFamily: 'monospace' }}>{word}</span>
            </div>
          ))}
        </div>
      </div>

      <div style={{
        background: 'rgba(255, 165, 0, 0.1)', borderRadius: 12,
        padding: 14, marginBottom: 16, fontSize: 12, color: '#FFA500', lineHeight: 1.5,
      }}>
        ⚠️ Без этих слов восстановить кошелёк невозможно. Мы не храним ваши ключи.
      </div>

      <Button onClick={() => navigate('/wallet/seed-verify', { state: { mnemonic } })}>
        Я записал(а) — продолжить
      </Button>
    </div>
  );
}

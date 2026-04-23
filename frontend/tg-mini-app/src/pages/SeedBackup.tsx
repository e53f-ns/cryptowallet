import { useState } from 'react';
import { useSelfCustodyStore } from '../stores/selfCustody';
import PinPad from '../components/PinPad';
import Button from '../components/Button';

type Phase = 'warning' | 'pin' | 'show' | 'wipe-confirm';

export default function SeedBackup() {
  const { exportMnemonic, wipe, hasSelfCustody } = useSelfCustodyStore();
  const [phase, setPhase] = useState<Phase>('warning');
  const [words, setWords] = useState<string[]>([]);
  const [wipeInput, setWipeInput] = useState('');
  const [error, setError] = useState('');

  if (!hasSelfCustody) {
    return (
      <div className="page" style={{ textAlign: 'center', paddingTop: 100 }}>
        <div style={{ fontSize: 48, marginBottom: 12 }}>🔒</div>
        <p style={{ color: 'var(--text-2)' }}>Нет self-custody кошелька</p>
      </div>
    );
  }

  async function handlePin(pin: string) {
    try {
      const mnemonic = await exportMnemonic(pin);
      setWords(mnemonic.split(' '));
      setPhase('show');
    } catch {
      setError('Неверный PIN');
      setPhase('pin');
    }
  }

  async function handleWipe() {
    const ok = await wipe(wipeInput);
    if (ok) {
      setPhase('warning');
      setWords([]);
    } else {
      setError('Seed-фраза не совпадает');
    }
  }

  if (phase === 'pin') {
    return <PinPad mode="verify" title="Введите PIN" onSuccess={handlePin} />;
  }

  if (phase === 'wipe-confirm') {
    return (
      <div className="page" style={{ paddingTop: 24 }}>
        <div style={{ textAlign: 'center', marginBottom: 20 }}>
          <div style={{ fontSize: 48, marginBottom: 12 }}>🗑️</div>
          <h1 style={{ fontSize: 20, fontWeight: 800, color: 'var(--error)' }}>Удалить кошелёк</h1>
          <p style={{ fontSize: 13, color: 'var(--text-2)', marginTop: 8 }}>
            Введите seed-фразу полностью для подтверждения удаления
          </p>
        </div>
        <textarea
          value={wipeInput}
          onChange={(e) => { setWipeInput(e.target.value); setError(''); }}
          rows={4}
          placeholder="word1 word2 word3 ..."
          style={{
            width: '100%', padding: 14, borderRadius: 12, border: '1px solid var(--border)',
            background: 'var(--surface-2)', color: 'var(--text-1)', fontSize: 13,
            fontFamily: 'monospace', resize: 'none', outline: 'none', marginBottom: 12,
            boxSizing: 'border-box',
          }}
        />
        {error && <div style={{ color: 'var(--error)', fontSize: 13, marginBottom: 12 }}>{error}</div>}
        <Button variant="danger" onClick={handleWipe}>Удалить навсегда</Button>
      </div>
    );
  }

  if (phase === 'show') {
    return (
      <div className="page" style={{ paddingTop: 24 }}>
        <h1 style={{ fontSize: 20, fontWeight: 800, textAlign: 'center', marginBottom: 16 }}>Ваша seed-фраза</h1>

        <div style={{
          background: 'rgba(255, 165, 0, 0.1)', borderRadius: 12,
          padding: 14, marginBottom: 16, fontSize: 12, color: '#FFA500', lineHeight: 1.5,
        }}>
          ⚠️ Без seed-фразы восстановить кошелёк невозможно. Мы не храним ваши ключи.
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

        <Button variant="danger" onClick={() => setPhase('wipe-confirm')} style={{ marginTop: 16 }}>
          Удалить кошелёк
        </Button>
      </div>
    );
  }

  return (
    <div className="page" style={{ paddingTop: 24 }}>
      <div style={{ textAlign: 'center', marginBottom: 24 }}>
        <div style={{ fontSize: 48, marginBottom: 12 }}>🔐</div>
        <h1 style={{ fontSize: 20, fontWeight: 800 }}>Seed-фраза</h1>
      </div>

      <div style={{
        background: 'rgba(255, 0, 0, 0.08)', borderRadius: 12,
        padding: 16, marginBottom: 20, fontSize: 13, color: 'var(--error)', lineHeight: 1.6,
      }}>
        Никому не показывайте seed-фразу. Любой, кто её знает, получит полный доступ к вашим средствам.
      </div>

      <Button onClick={() => setPhase('pin')}>Показать seed-фразу</Button>
    </div>
  );
}

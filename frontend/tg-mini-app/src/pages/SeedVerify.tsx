import { useState, useMemo } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { useSelfCustodyStore } from '../stores/selfCustody';
import { api } from '../api/client';
import { toast } from '../stores/toast';
import PinPad from '../components/PinPad';
import Button from '../components/Button';

type Phase = 'verify' | 'pin' | 'saving';

export default function SeedVerify() {
  const navigate = useNavigate();
  const location = useLocation();
  const mnemonic: string = (location.state as any)?.mnemonic || '';
  const words = mnemonic.split(' ');
  const { saveAndEncrypt } = useSelfCustodyStore();

  const [phase, setPhase] = useState<Phase>('verify');
  const [selected, setSelected] = useState<Record<number, string>>({});
  const [error, setError] = useState('');

  const checkIndices = useMemo(() => {
    const indices: number[] = [];
    while (indices.length < 3) {
      const idx = Math.floor(Math.random() * 24);
      if (!indices.includes(idx)) indices.push(idx);
    }
    return indices.sort((a, b) => a - b);
  }, []);

  const optionsFor = useMemo(() => {
    const map: Record<number, string[]> = {};
    for (const idx of checkIndices) {
      const correct = words[idx];
      const others = words.filter((_, i) => i !== idx);
      const shuffled = others.sort(() => Math.random() - 0.5).slice(0, 3);
      map[idx] = [correct, ...shuffled].sort(() => Math.random() - 0.5);
    }
    return map;
  }, [checkIndices]);

  function selectWord(idx: number, word: string) {
    setSelected((prev) => ({ ...prev, [idx]: word }));
    setError('');
    try { (window as any).Telegram?.WebApp?.HapticFeedback?.impactOccurred('light'); } catch {}
  }

  function verifyWords() {
    for (const idx of checkIndices) {
      if (selected[idx] !== words[idx]) {
        setError('Неправильное слово. Проверьте seed-фразу.');
        try { (window as any).Telegram?.WebApp?.HapticFeedback?.notificationOccurred('error'); } catch {}
        return;
      }
    }
    setPhase('pin');
  }

  async function handlePinCreate(pin: string) {
    setPhase('saving');
    try {
      const address = await saveAndEncrypt(mnemonic, pin);
      await api.post('/wallet/register-address', { network: 'TRON_USDT', address });
      toast.success('Кошелёк создан!');
      navigate('/');
    } catch (err: any) {
      toast.error(err?.message || 'Ошибка создания');
      setPhase('pin');
    }
  }

  if (!mnemonic) {
    return (
      <div className="page" style={{ textAlign: 'center', paddingTop: 100 }}>
        <p>Ошибка: seed-фраза не найдена</p>
        <Button onClick={() => navigate('/wallet/seed-create')}>Начать заново</Button>
      </div>
    );
  }

  if (phase === 'pin') {
    return <PinPad mode="create" title="Создайте PIN" subtitle="6 цифр для защиты seed-фразы" onSuccess={handlePinCreate} />;
  }

  if (phase === 'saving') {
    return (
      <div className="page" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', height: '80vh' }}>
        <div style={{ textAlign: 'center' }}>
          <div style={{ fontSize: 32, marginBottom: 12 }}>🔐</div>
          <div style={{ color: 'var(--text-2)' }}>Шифрование и сохранение...</div>
        </div>
      </div>
    );
  }

  return (
    <div className="page" style={{ paddingTop: 24 }}>
      <div style={{ textAlign: 'center', marginBottom: 24 }}>
        <h1 style={{ fontSize: 20, fontWeight: 800, marginBottom: 8 }}>Подтвердите seed</h1>
        <p style={{ fontSize: 13, color: 'var(--text-2)' }}>Выберите правильное слово для каждой позиции</p>
      </div>

      {checkIndices.map((idx) => (
        <div key={idx} className="card" style={{ marginBottom: 12, padding: 16 }}>
          <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--text-2)', marginBottom: 10 }}>
            Слово #{idx + 1}
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
            {optionsFor[idx].map((word) => (
              <button
                key={word}
                onClick={() => selectWord(idx, word)}
                style={{
                  padding: '10px 12px', borderRadius: 10, border: 'none',
                  fontSize: 14, fontFamily: 'monospace', fontWeight: 600, cursor: 'pointer',
                  background: selected[idx] === word ? 'var(--primary)' : 'var(--surface-2)',
                  color: selected[idx] === word ? '#fff' : 'var(--text-1)',
                }}
              >
                {word}
              </button>
            ))}
          </div>
        </div>
      ))}

      {error && (
        <div style={{ color: 'var(--error)', fontSize: 13, textAlign: 'center', marginBottom: 12 }}>{error}</div>
      )}

      <Button disabled={Object.keys(selected).length < 3} onClick={verifyWords}>
        Подтвердить
      </Button>
    </div>
  );
}

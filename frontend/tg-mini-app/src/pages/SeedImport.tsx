import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useSelfCustodyStore } from '../stores/selfCustody';
import { api } from '../api/client';
import { toast } from '../stores/toast';
import PinPad from '../components/PinPad';
import Button from '../components/Button';

type Phase = 'input' | 'pin' | 'saving';

export default function SeedImport() {
  const navigate = useNavigate();
  const { importWallet, saveAndEncrypt } = useSelfCustodyStore();
  const [words, setWords] = useState<string[]>(Array(24).fill(''));
  const [phase, setPhase] = useState<Phase>('input');
  const [address, setAddress] = useState('');
  const [error, setError] = useState('');
  const [mnemonic, setMnemonic] = useState('');

  function updateWord(index: number, value: string) {
    const updated = [...words];
    updated[index] = value.toLowerCase().trim();
    setWords(updated);
    setError('');
  }

  async function handleVerify() {
    const m = words.join(' ');
    try {
      const addr = await importWallet(m);
      setMnemonic(m);
      setAddress(addr);
      setPhase('pin');
    } catch (err: any) {
      setError(err?.message || 'Неверная seed-фраза');
    }
  }

  async function handlePin(pin: string) {
    setPhase('saving');
    try {
      await saveAndEncrypt(mnemonic, pin);
      await api.post('/wallet/register-address', { network: 'TRON_USDT', address });
      toast.success('Кошелёк импортирован!');
      navigate('/');
    } catch (err: any) {
      toast.error(err?.message || 'Ошибка');
      setPhase('pin');
    }
  }

  if (phase === 'pin') {
    return <PinPad mode="create" title="Создайте PIN" subtitle={`Адрес: ${address.slice(0, 8)}...${address.slice(-6)}`} onSuccess={handlePin} />;
  }

  if (phase === 'saving') {
    return (
      <div className="page" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', height: '80vh' }}>
        <div style={{ textAlign: 'center', color: 'var(--text-2)' }}>Импорт...</div>
      </div>
    );
  }

  const allFilled = words.every((w) => w.length >= 2);

  return (
    <div className="page" style={{ paddingTop: 24 }}>
      <h1 style={{ fontSize: 20, fontWeight: 800, textAlign: 'center', marginBottom: 8 }}>Импорт seed</h1>
      <p style={{ fontSize: 13, color: 'var(--text-2)', textAlign: 'center', marginBottom: 20 }}>
        Введите 24 слова вашей seed-фразы
      </p>

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, marginBottom: 16 }}>
        {words.map((word, i) => (
          <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <span style={{ fontSize: 11, color: 'var(--text-2)', width: 22, textAlign: 'right' }}>{i + 1}.</span>
            <input
              type="text"
              value={word}
              onChange={(e) => updateWord(i, e.target.value)}
              autoComplete="off"
              autoCapitalize="off"
              style={{
                flex: 1, padding: '8px 10px', borderRadius: 8, border: '1px solid var(--border)',
                background: 'var(--surface-2)', color: 'var(--text-1)', fontSize: 13,
                fontFamily: 'monospace', outline: 'none',
              }}
            />
          </div>
        ))}
      </div>

      {error && <div style={{ color: 'var(--error)', fontSize: 13, textAlign: 'center', marginBottom: 12 }}>{error}</div>}

      <Button disabled={!allFilled} onClick={handleVerify}>Импортировать</Button>
    </div>
  );
}

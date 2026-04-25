import { useState, useEffect } from 'react';

interface PinPadProps {
  mode: 'create' | 'verify';
  title?: string;
  subtitle?: string;
  onSuccess: (pin: string) => void;
  onCancel?: () => void;
}

async function hashPin(pin: string): Promise<string> {
  const encoder = new TextEncoder();
  const data = encoder.encode(pin + 'rw_pin_v1');
  const buffer = await crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(buffer))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export default function PinPad({ mode, title, subtitle, onSuccess, onCancel }: PinPadProps) {
  const [pin, setPin] = useState('');
  const [confirmPin, setConfirmPin] = useState('');
  const [phase, setPhase] = useState<'enter' | 'confirm'>('enter');
  const [error, setError] = useState('');

  function haptic() {
    try { (window as any).Telegram?.WebApp?.HapticFeedback?.impactOccurred('light'); } catch {}
  }

  function hapticError() {
    try { (window as any).Telegram?.WebApp?.HapticFeedback?.notificationOccurred('error'); } catch {}
  }

  useEffect(() => {
    if (mode === 'create') {
      if (phase === 'enter' && pin.length === 4) {
        // Move to confirm phase
        setTimeout(() => setPhase('confirm'), 200);
        return;
      }
      if (phase === 'confirm' && confirmPin.length === 4) {
        if (confirmPin !== pin) {
          hapticError();
          setError('PIN-коды не совпадают. Начните заново.');
          setTimeout(() => {
            setPin('');
            setConfirmPin('');
            setPhase('enter');
            setError('');
          }, 1200);
        } else {
          hashPin(pin).then((hash) => {
            localStorage.setItem('rw_pin_hash', hash);
            onSuccess(pin);
          });
        }
      }
    } else {
      // verify mode
      if (pin.length === 4) {
        hashPin(pin).then((hash) => {
          const stored = localStorage.getItem('rw_pin_hash');
          if (!stored || stored === hash) {
            // No stored PIN or correct PIN
            onSuccess(pin);
          } else {
            hapticError();
            setError('Неверный PIN');
            setTimeout(() => { setPin(''); setError(''); }, 800);
          }
        });
      }
    }
  }, [pin, confirmPin, phase]);

  function handleDigit(key: string) {
    haptic();
    if (mode === 'create' && phase === 'confirm') {
      if (confirmPin.length >= 4) return;
      setConfirmPin((p) => p + key);
    } else {
      if (pin.length >= 4) return;
      setPin((p) => p + key);
    }
  }

  function handleBackspace() {
    haptic();
    if (mode === 'create' && phase === 'confirm') {
      setConfirmPin((p) => p.slice(0, -1));
    } else {
      setPin((p) => p.slice(0, -1));
    }
  }

  const currentValue = mode === 'create' && phase === 'confirm' ? confirmPin : pin;
  const displayTitle = title ?? (mode === 'create' ? 'Создайте PIN' : 'Введите PIN');
  const displaySub = mode === 'create' && phase === 'confirm'
    ? 'Повторите PIN для подтверждения'
    : subtitle ?? (mode === 'create' ? 'Запомните PIN — восстановить нельзя' : '');

  return (
    <div className="pinpad-wrap">
      <h2 className="pinpad-title">{displayTitle}</h2>
      {displaySub && <p className="pinpad-sub">{displaySub}</p>}

      <div className="pin-dots">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className={`pin-dot ${currentValue.length > i ? 'filled' : ''} ${error ? 'error' : ''}`} />
        ))}
      </div>

      {error && <p className="pinpad-error">{error}</p>}

      <div className="pin-pad">
        {['1','2','3','4','5','6','7','8','9','','0','⌫'].map((key, i) => (
          <button
            key={i}
            className="pin-key"
            disabled={!key}
            onClick={() => {
              if (key === '⌫') handleBackspace();
              else if (key) handleDigit(key);
            }}
          >
            {key}
          </button>
        ))}
      </div>

      {onCancel && (
        <button className="pinpad-cancel" onClick={onCancel}>
          Отмена
        </button>
      )}
    </div>
  );
}

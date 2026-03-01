import { useState, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../api/client';
import { v4 as uuid } from 'uuid';

type Step = 'method' | 'amount' | 'details' | 'preview' | 'pin' | 'processing' | 'success' | 'error' | 'kyc-required';

export default function Withdraw() {
  const [step, setStep] = useState<Step>('method');
  const [methods, setMethods] = useState<any>(null);
  const [selectedMethod, setSelectedMethod] = useState<string>('');
  const [amount, setAmount] = useState('');
  const [details, setDetails] = useState('');
  const [bankName, setBankName] = useState('');
  const [preview, setPreview] = useState<any>(null);
  const [pin, setPin] = useState('');
  const [error, setError] = useState('');
  const [timer, setTimer] = useState(30);
  const idempotencyKey = useRef(uuid());
  const navigate = useNavigate();

  useEffect(() => {
    loadMethods();
  }, []);

  useEffect(() => {
    if (step === 'preview' && timer > 0) {
      const t = setTimeout(() => setTimer(timer - 1), 1000);
      return () => clearTimeout(t);
    }
    if (step === 'preview' && timer === 0) {
      setError('Курс истёк');
      setStep('error');
    }
  }, [step, timer]);

  async function loadMethods() {
    try {
      const data = await api.get('/withdrawal/methods');
      setMethods(data);
      if (!data.available) setStep('kyc-required');
    } catch (err: any) {
      setError(err.message);
    }
  }

  async function handlePreview() {
    const amt = parseFloat(amount);
    if (!amt || amt < 500) { setError('Минимум 500 ₽'); return; }

    try {
      const data = await api.post('/withdrawal/preview', {
        amount: amt,
        network: 'TRON_USDT',
        method: { type: selectedMethod, details, bankName: bankName || undefined },
      });
      setPreview(data);
      setTimer(data.expiresIn);
      setStep('preview');
    } catch (err: any) {
      setError(err.message);
      setStep('error');
    }
  }

  async function handleConfirm() {
    if (!preview || pin.length < 4) return;
    setStep('processing');
    try {
      await api.post('/withdrawal/confirm', {
        withdrawalId: preview.withdrawalId,
        pin,
      }, { headers: { 'Idempotency-Key': idempotencyKey.current } });
      // Poll status
      for (let i = 0; i < 60; i++) {
        await new Promise(r => setTimeout(r, 2000));
        try {
          const st = await api.get(`/withdrawal/${preview.withdrawalId}/status`);
          if (st.status === 'COMPLETED') { setStep('success'); return; }
          if (['FAILED', 'CANCELLED'].includes(st.status)) { setError('Вывод не удался'); setStep('error'); return; }
        } catch {}
      }
      setStep('success'); // Assume processing
    } catch (err: any) {
      setError(err.message);
      setStep('error');
    }
  }

  function handlePinDigit(d: string) {
    if (pin.length >= 4) return;
    const newPin = pin + d;
    setPin(newPin);
    if (newPin.length === 4) setTimeout(handleConfirm, 200);
  }

  const fmt = (n: number) => n.toLocaleString('ru-RU');

  return (
    <div className="page withdraw">
      {/* KYC Required */}
      {step === 'kyc-required' && (
        <div className="kyc-center fade-in-up">
          <div className="kyc-icon">🔒</div>
          <h2>Нужна верификация</h2>
          <p className="kyc-desc">Для вывода средств пройдите KYC-верификацию</p>
          <button className="pay-btn" onClick={() => navigate('/kyc')}>Пройти KYC 🪪</button>
          <button className="cancel-btn" onClick={() => navigate('/')}>Назад</button>
        </div>
      )}

      {/* Select Method */}
      {step === 'method' && methods && (
        <div className="fade-in-up">
          <h1>Вывод средств</h1>
          <p className="subtitle">Выберите способ</p>

          {methods.methods?.map((m: any) => (
            <button
              key={m.type}
              className={`method-card ${selectedMethod === m.type ? 'active' : ''}`}
              onClick={() => { setSelectedMethod(m.type); setStep('amount'); }}
            >
              <span className="method-icon">{m.icon}</span>
              <div className="method-info">
                <div className="method-label">{m.label}</div>
                <div className="method-meta">Комиссия: {m.fee} · {m.estimatedTime}</div>
              </div>
              <span className="method-arrow">→</span>
            </button>
          ))}

          {methods.savedMethods?.length > 0 && (
            <>
              <h3 style={{ fontSize: 14, margin: '20px 0 10px', color: 'var(--text2)' }}>Сохранённые</h3>
              {methods.savedMethods.map((m: any) => (
                <button
                  key={m.id}
                  className="method-card saved"
                  onClick={() => {
                    setSelectedMethod(m.type);
                    setDetails(m.details);
                    setBankName(m.bankName || '');
                    setStep('amount');
                  }}
                >
                  <span className="method-icon">{m.type === 'SBP' ? '📱' : '💳'}</span>
                  <div className="method-info">
                    <div className="method-label">{m.details}</div>
                    <div className="method-meta">{m.bankName || m.type}</div>
                  </div>
                </button>
              ))}
            </>
          )}
        </div>
      )}

      {/* Amount */}
      {step === 'amount' && (
        <div className="fade-in-up">
          <h1>Сумма вывода</h1>
          <div className="amount-input-wrap">
            <input
              type="number"
              className="amount-input"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              placeholder="0"
              autoFocus
            />
            <span className="amount-currency">₽</span>
          </div>
          <p className="amount-hint">Мин. {fmt(500)} ₽ · Комиссия {methods?.fee}</p>

          <div className="amount-presets">
            {[1000, 3000, 5000, 10000, 50000].map(v => (
              <button key={v} className="preset-btn" onClick={() => setAmount(v.toString())}>
                {fmt(v)}
              </button>
            ))}
          </div>

          {selectedMethod === 'SBP' && !details && (
            <div className="field-wrap">
              <label>Номер телефона</label>
              <input
                value={details}
                onChange={(e) => setDetails(e.target.value)}
                placeholder="+7 999 123-45-67"
                className="field-input"
              />
            </div>
          )}

          {selectedMethod === 'CARD' && !details && (
            <div className="field-wrap">
              <label>Номер карты</label>
              <input
                value={details}
                onChange={(e) => setDetails(e.target.value)}
                placeholder="0000 0000 0000 0000"
                className="field-input"
              />
            </div>
          )}

          <button className="pay-btn" onClick={handlePreview} disabled={!amount || parseFloat(amount) < 500}>
            Далее →
          </button>
          <button className="cancel-btn" onClick={() => setStep('method')}>← Назад</button>
          {error && <p className="error-text">{error}</p>}
        </div>
      )}

      {/* Preview */}
      {step === 'preview' && preview && (
        <div className="fade-in-up">
          <h1>Подтверждение</h1>
          <div className="preview-card">
            <div className="preview-recipient">{preview.method.type === 'SBP' ? '📱' : '💳'} {preview.method.details}</div>
            <div className="preview-fiat">{fmt(preview.netAmount)} ₽</div>
            <div className="preview-divider" />
            <div className="preview-row"><span>Сумма</span><span>{fmt(preview.fiatAmount)} ₽</span></div>
            <div className="preview-row"><span>Комиссия ({preview.feePercent})</span><span>−{fmt(preview.fee)} ₽</span></div>
            <div className="preview-row"><span>К получению</span><span>{fmt(preview.netAmount)} ₽</span></div>
            <div className="preview-divider" />
            <div className="preview-row"><span>Списание</span><span>{preview.cryptoAmount} USDT</span></div>
            <div className="preview-row"><span>Курс</span><span>1 USDT = {preview.rate} ₽</span></div>
            <div className="preview-row"><span>Срок</span><span>{preview.estimatedTime}</span></div>
          </div>
          <div className={`timer ${timer <= 10 ? 'warning' : ''}`}>⏱ Курс: {timer} сек</div>
          <button className="pay-btn" onClick={() => { setPin(''); setStep('pin'); }}>Подтвердить вывод</button>
          <button className="cancel-btn" onClick={() => navigate('/')}>Отмена</button>
        </div>
      )}

      {/* PIN */}
      {step === 'pin' && (
        <div className="pin-screen fade-in-up">
          <h2>Введите PIN</h2>
          <p className="pin-hint">Вывод {fmt(preview?.netAmount || 0)} ₽</p>
          <div className="pin-dots">
            {[0,1,2,3].map(i => <div key={i} className={`pin-dot ${pin.length > i ? 'filled' : ''}`} />)}
          </div>
          <div className="pin-pad">
            {['1','2','3','4','5','6','7','8','9','','0','⌫'].map(k => (
              <button key={k} className="pin-key" onClick={() => k === '⌫' ? setPin(pin.slice(0,-1)) : k && handlePinDigit(k)} disabled={!k}>{k}</button>
            ))}
          </div>
        </div>
      )}

      {/* Processing */}
      {step === 'processing' && (
        <div className="processing-screen fade-in-up">
          <div className="spinner">💸</div>
          <h2>Отправляем...</h2>
          <p className="status-text">{preview?.estimatedTime}</p>
        </div>
      )}

      {/* Success */}
      {step === 'success' && (
        <div className="success-screen fade-in-up">
          <div className="success-icon">✅</div>
          <h2>Вывод отправлен!</h2>
          <div className="success-amount">{fmt(preview?.netAmount || 0)} ₽</div>
          <p className="success-recipient">{preview?.method?.details}</p>
          <button className="pay-btn" onClick={() => navigate('/')}>На главную 🏠</button>
        </div>
      )}

      {/* Error */}
      {step === 'error' && (
        <div className="error-screen fade-in-up">
          <div className="error-icon">❌</div>
          <h2>Ошибка</h2>
          <p className="error-text">{error}</p>
          <button className="pay-btn" onClick={() => { setStep('method'); setError(''); setPin(''); idempotencyKey.current = uuid(); }}>Попробовать снова</button>
          <button className="cancel-btn" onClick={() => navigate('/')}>На главную</button>
        </div>
      )}
    </div>
  );
}

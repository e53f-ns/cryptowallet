import { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../api/client';

type KycStep = 'loading' | 'none' | 'pending' | 'verified' | 'rejected' | 'sdk';

interface KycStatus {
  status: string;
  level: number;
  verifiedAt: string | null;
  rejectReason: string | null;
  limits: {
    perTx: number;
    daily: number;
    monthly: number;
    dailyCount: number;
    label: string;
  };
}

export default function Kyc() {
  const [step, setStep] = useState<KycStep>('loading');
  const [status, setStatus] = useState<KycStatus | null>(null);
  const [error, setError] = useState('');
  const navigate = useNavigate();

  useEffect(() => {
    loadStatus();
  }, []);

  async function loadStatus() {
    try {
      const data = await api.get('/kyc/status');
      setStatus(data);

      switch (data.status) {
        case 'NONE': setStep('none'); break;
        case 'PENDING':
        case 'ON_HOLD': setStep('pending'); break;
        case 'VERIFIED':
        case 'BASIC':
        case 'FULL': setStep('verified'); break;
        case 'REJECTED':
        case 'ERROR': setStep('rejected'); break;
        default: setStep('none');
      }
    } catch (err: any) {
      setError(err.message);
      setStep('none');
    }
  }

  async function startKyc() {
    try {
      setStep('sdk');
      const { accessToken, levelName } = await api.post('/kyc/init', {});

      // Load Sumsub WebSDK
      // @ts-ignore
      if (window.SumsubWebSdk) {
        // @ts-ignore
        const snsWebSdkInstance = window.SumsubWebSdk.init(accessToken, () => {
          // Token expiry handler — re-init
          return api.post('/kyc/init', {}).then((d: any) => d.accessToken);
        })
          .withConf({
            lang: 'ru',
            theme: 'dark',
          })
          .withOptions({ addViewportTag: false, adaptIframeHeight: true })
          .on('idCheck.onStepCompleted', (payload: any) => {
            console.log('[KYC SDK] Step completed:', payload);
          })
          .on('idCheck.onError', (error: any) => {
            console.error('[KYC SDK] Error:', error);
            setError('Ошибка верификации. Попробуйте снова.');
            setStep('rejected');
          })
          .build();

        snsWebSdkInstance.launch('#sumsub-websdk-container');
      } else {
        // SDK not loaded — show placeholder
        console.warn('[KYC] Sumsub SDK not loaded');
      }
    } catch (err: any) {
      setError(err.message);
      setStep('none');
    }
  }

  const fmt = (n: number) => n.toLocaleString('ru-RU');

  return (
    <div className="page kyc">
      {/* LOADING */}
      {step === 'loading' && (
        <div className="kyc-center">
          <div className="spinner">⏳</div>
          <p>Загрузка...</p>
        </div>
      )}

      {/* NOT STARTED */}
      {step === 'none' && (
        <div className="kyc-screen">
          <div className="kyc-hero">
            <div className="kyc-icon">🪪</div>
            <h1>Верификация</h1>
            <p className="kyc-desc">
              Пройдите KYC для увеличения лимитов и полного доступа к функциям кошелька.
            </p>
          </div>

          <div className="kyc-levels">
            <div className="kyc-level current">
              <div className="level-badge">📵</div>
              <div className="level-name">Без KYC</div>
              <div className="level-limit">до {fmt(1000)} ₽/транзакция</div>
              <div className="level-limit">до {fmt(5000)} ₽/день</div>
            </div>
            <div className="kyc-arrow">→</div>
            <div className="kyc-level target">
              <div className="level-badge">✅</div>
              <div className="level-name">Basic KYC</div>
              <div className="level-limit">до {fmt(50000)} ₽/транзакция</div>
              <div className="level-limit">до {fmt(150000)} ₽/день</div>
            </div>
            <div className="kyc-arrow">→</div>
            <div className="kyc-level">
              <div className="level-badge">⭐</div>
              <div className="level-name">Full KYC</div>
              <div className="level-limit">до {fmt(300000)} ₽/транзакция</div>
              <div className="level-limit">до {fmt(1000000)} ₽/день</div>
            </div>
          </div>

          <div className="kyc-requirements">
            <h3>Что нужно:</h3>
            <ul>
              <li>📄 Паспорт или водительское</li>
              <li>🤳 Селфи с документом</li>
              <li>⏱ ~2 минуты</li>
            </ul>
          </div>

          <button className="pay-btn" onClick={startKyc}>
            Начать верификацию 🪪
          </button>

          {error && <p className="error-text">{error}</p>}
        </div>
      )}

      {/* SDK */}
      {step === 'sdk' && (
        <div className="kyc-screen">
          <h2>Верификация</h2>
          <div id="sumsub-websdk-container" style={{ minHeight: 400, width: '100%' }}>
            <div className="kyc-center">
              <p style={{ color: 'var(--text2)', fontSize: 12 }}>
                Sumsub SDK загружается...
              </p>
              <p style={{ color: 'var(--text2)', fontSize: 10, marginTop: 8 }}>
                (В dev-режиме SDK недоступен. Webhook обновит статус.)
              </p>
            </div>
          </div>
          <button className="cancel-btn" onClick={() => { setStep('none'); loadStatus(); }}>
            ← Назад
          </button>
        </div>
      )}

      {/* PENDING */}
      {step === 'pending' && (
        <div className="kyc-screen">
          <div className="kyc-center">
            <div className="kyc-icon">⏳</div>
            <h2>Проверка документов</h2>
            <p className="kyc-desc">
              Ваши документы на проверке. Обычно это занимает 5-15 минут.
            </p>
            <div className="kyc-status-badge pending">На проверке</div>
          </div>
          <button className="pay-btn" onClick={loadStatus}>
            Обновить статус 🔄
          </button>
        </div>
      )}

      {/* VERIFIED */}
      {step === 'verified' && status && (
        <div className="kyc-screen">
          <div className="kyc-center">
            <div className="kyc-icon">✅</div>
            <h2>Верифицирован!</h2>
            <div className="kyc-status-badge verified">
              {status.limits.label}
            </div>
          </div>

          <div className="kyc-limits-card">
            <h3>Ваши лимиты:</h3>
            <div className="limit-row">
              <span>Транзакция</span>
              <span>до {fmt(status.limits.perTx)} ₽</span>
            </div>
            <div className="limit-row">
              <span>В день</span>
              <span>до {fmt(status.limits.daily)} ₽</span>
            </div>
            <div className="limit-row">
              <span>В месяц</span>
              <span>до {fmt(status.limits.monthly)} ₽</span>
            </div>
            <div className="limit-row">
              <span>Платежей/день</span>
              <span>до {status.limits.dailyCount}</span>
            </div>
          </div>

          {status.level < 2 && (
            <button className="pay-btn" onClick={startKyc}>
              Повысить до Full KYC ⭐
            </button>
          )}

          <button className="cancel-btn" onClick={() => navigate('/')}>
            На главную
          </button>
        </div>
      )}

      {/* REJECTED */}
      {step === 'rejected' && (
        <div className="kyc-screen">
          <div className="kyc-center">
            <div className="kyc-icon">❌</div>
            <h2>Верификация отклонена</h2>
            {status?.rejectReason && (
              <p className="kyc-desc">{status.rejectReason}</p>
            )}
          </div>

          <div className="kyc-retry-tips">
            <h3>Что делать:</h3>
            <ul>
              <li>📸 Убедитесь, что фото чёткое</li>
              <li>💡 Хорошее освещение</li>
              <li>📄 Все данные читаемы</li>
            </ul>
          </div>

          <button className="pay-btn" onClick={startKyc}>
            Попробовать снова 🔄
          </button>
          <button className="cancel-btn" onClick={() => navigate('/')}>
            На главную
          </button>
        </div>
      )}
    </div>
  );
}

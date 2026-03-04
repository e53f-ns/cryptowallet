# CryptoWallet — Financial Plan (36M, draft)

> Важно: это управленческая модель для инвест-питча. Часть параметров — assumptions до получения полноценных pilot-фактов.

## 1) Базовые assumptions

- Старт платных операций: Месяц 1
- Средний чек: 120 USDT
- Средний take-rate: 1.10%
- Переменные издержки (rails + processing + risk ops): 0.42% GMV
- Net revenue margin: 0.68% GMV
- Churn merchants (месячный): 4%
- Рост активных мерчантов: от 20 (M1) до 1,200 (M36)

## 2) Сценарии

### Conservative
- GMV рост медленнее на 35%
- Take-rate 0.95%
- Выход на операционный breakeven: ~M30

### Base
- Плановый рост как ниже
- Breakeven: ~M24–M26

### Aggressive
- Рост x1.4 к base
- Take-rate 1.20%
- Breakeven: ~M19–M21

## 3) Base-case P&L (квартально, USD)

| Период | GMV | Net Revenue (0.68%) | OPEX | EBITDA |
|---|---:|---:|---:|---:|
| Q1 | 1,200,000 | 8,160 | 180,000 | -171,840 |
| Q2 | 2,400,000 | 16,320 | 195,000 | -178,680 |
| Q3 | 4,200,000 | 28,560 | 225,000 | -196,440 |
| Q4 | 6,600,000 | 44,880 | 255,000 | -210,120 |
| Q5 | 10,200,000 | 69,360 | 285,000 | -215,640 |
| Q6 | 14,400,000 | 97,920 | 315,000 | -217,080 |
| Q7 | 19,200,000 | 130,560 | 345,000 | -214,440 |
| Q8 | 25,200,000 | 171,360 | 375,000 | -203,640 |
| Q9 | 32,400,000 | 220,320 | 405,000 | -184,680 |
| Q10 | 41,400,000 | 281,520 | 440,000 | -158,480 |
| Q11 | 52,200,000 | 354,960 | 470,000 | -115,040 |
| Q12 | 64,800,000 | 440,640 | 500,000 | -59,360 |

Комментарий: при данном net margin и структуре OPEX нужен либо больший GMV, либо доп. monetization layers (SaaS/enterprise) для раннего breakeven.

## 4) Revenue bridge (как ускорить breakeven)

1. Поднять blended take-rate на +20–35 bps для high-touch сегментов.
2. Добавить fixed monthly plan (например 199–499 USD) для PRO мерчантов.
3. Снизить variable cost за счёт bank routing optimization.
4. Уменьшить manual review ratio через улучшение risk scoring.

## 5) Burn & Runway

- Текущий target burn (первые 12 месяцев): 60–75k USD / мес
- Рекомендуемый runway на pre-seed: 18 месяцев + 3 месяца safety buffer
- Следовательно, целевой объём raise (оценочно): 1.4–1.8M USD

## 6) Use of proceeds (пример)

- Engineering + Product: 40%
- Security/Compliance/Legal: 20%
- GTM/Partnerships: 25%
- Ops + Reserve: 15%

## 7) Investor metrics dashboard (обязательные)

- Monthly GMV
- Net revenue %
- Transaction success rate
- Settlement SLA (p50/p95)
- Fraud loss % GMV
- Manual review ratio
- Merchant retention
- CAC payback (для acquisition channels)

## 8) Что обновить перед отправкой инвесторам

- Подставить реальные pilot цифры (AOV, success rate, churn, conversion)
- Отдельно показать sensitivity analysis (take-rate, GMV growth, OPEX)
- Подтвердить assumptions ссылками на фактические данные/контракты

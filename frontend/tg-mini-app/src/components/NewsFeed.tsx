import { useState, useEffect, useRef, type CSSProperties } from 'react';
import { Text, colors, spacing, radii, fontSize, fontWeight, fontFamily } from '../design-system';
import { api } from '../api/client';

// ─── Types ────────────────────────────────────────────────────────────────────

interface NewsItem {
  id: string;
  category: string;
  title: string;
  time: string;
}

// ─── Category gradients ───────────────────────────────────────────────────────

const categoryGradients: Record<string, string> = {
  market:   'linear-gradient(135deg, #1a237e 0%, #283593 100%)',
  platform: 'linear-gradient(135deg, #004d40 0%, #00695c 100%)',
  crypto:   'linear-gradient(135deg, #4a148c 0%, #6a1b9a 100%)',
  promo:    'linear-gradient(135deg, #b71c1c 0%, #c62828 100%)',
};

const categoryLabels: Record<string, string> = {
  market:   'Рынок',
  platform: 'Платформа',
  crypto:   'Крипто',
  promo:    'Акция',
};

// ─── Inject keyframes ─────────────────────────────────────────────────────────

function ensureNewsFeedStyles() {
  if (typeof document === 'undefined') return;
  if (document.getElementById('news-feed-styles')) return;
  const style = document.createElement('style');
  style.id = 'news-feed-styles';
  style.textContent = `
    .news-scroll::-webkit-scrollbar { display: none; }
    .news-scroll { -ms-overflow-style: none; scrollbar-width: none; }
  `;
  document.head.appendChild(style);
}

// ═══════════════════════════════════════════════════════════════════════════════

export default function NewsFeed() {
  const [news, setNews] = useState<NewsItem[]>([]);
  const scrollRef = useRef<HTMLDivElement>(null);
  const autoScrollTimer = useRef<ReturnType<typeof setInterval> | null>(null);
  const pauseTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const isPaused = useRef(false);

  useEffect(() => {
    ensureNewsFeedStyles();
    loadNews();
  }, []);

  // Auto-scroll every 4s
  useEffect(() => {
    if (news.length <= 1) return;

    const startAutoScroll = () => {
      autoScrollTimer.current = setInterval(() => {
        if (isPaused.current) return;
        const el = scrollRef.current;
        if (!el) return;

        const cardWidth = 260 + 12; // card + gap
        const maxScroll = el.scrollWidth - el.clientWidth;
        const nextPos = el.scrollLeft + cardWidth;

        if (nextPos >= maxScroll) {
          el.scrollTo({ left: 0, behavior: 'smooth' });
        } else {
          el.scrollTo({ left: nextPos, behavior: 'smooth' });
        }
      }, 4000);
    };

    startAutoScroll();
    return () => {
      if (autoScrollTimer.current) clearInterval(autoScrollTimer.current);
      if (pauseTimer.current) clearTimeout(pauseTimer.current);
    };
  }, [news]);

  async function loadNews() {
    try {
      const data = await api.get('/news');
      if (Array.isArray(data)) setNews(data);
    } catch {
      // silent fail
    }
  }

  function handleUserScroll() {
    isPaused.current = true;
    if (pauseTimer.current) clearTimeout(pauseTimer.current);
    pauseTimer.current = setTimeout(() => {
      isPaused.current = false;
    }, 5000);
  }

  if (news.length === 0) return null;

  const containerStyle: CSSProperties = {
    position: 'relative',
  };

  const scrollStyle: CSSProperties = {
    display: 'flex',
    gap: spacing[3],
    overflowX: 'auto',
    scrollSnapType: 'x mandatory',
    WebkitOverflowScrolling: 'touch',
    paddingBottom: spacing[1],
  };

  const cardStyle = (category: string): CSSProperties => ({
    flexShrink: 0,
    width: 260,
    height: 90,
    borderRadius: radii.lg,
    background: categoryGradients[category] || categoryGradients.market,
    padding: `${spacing[3]}px ${spacing[4]}px`,
    display: 'flex',
    flexDirection: 'column',
    justifyContent: 'space-between',
    scrollSnapAlign: 'start',
    cursor: 'pointer',
    position: 'relative',
    overflow: 'hidden',
  });

  const fadeLeftStyle: CSSProperties = {
    position: 'absolute',
    top: 0,
    left: 0,
    width: 20,
    height: '100%',
    background: `linear-gradient(90deg, ${colors.background}, transparent)`,
    pointerEvents: 'none',
    zIndex: 1,
  };

  const fadeRightStyle: CSSProperties = {
    position: 'absolute',
    top: 0,
    right: 0,
    width: 20,
    height: '100%',
    background: `linear-gradient(270deg, ${colors.background}, transparent)`,
    pointerEvents: 'none',
    zIndex: 1,
  };

  return (
    <div style={containerStyle}>
      <div style={fadeLeftStyle} />
      <div style={fadeRightStyle} />
      <div
        ref={scrollRef}
        className="news-scroll"
        style={scrollStyle}
        onTouchStart={handleUserScroll}
        onMouseDown={handleUserScroll}
      >
        {news.map((item) => (
          <div key={item.id} style={cardStyle(item.category)}>
            {/* Decorative circle */}
            <div style={{
              position: 'absolute',
              top: -20,
              right: -20,
              width: 70,
              height: 70,
              borderRadius: '50%',
              background: 'rgba(255,255,255,0.08)',
              pointerEvents: 'none',
            }} />
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <span style={{
                fontSize: fontSize.xs,
                fontWeight: fontWeight.semibold,
                fontFamily,
                color: 'rgba(255,255,255,0.7)',
                textTransform: 'uppercase',
                letterSpacing: '0.5px',
              }}>
                {categoryLabels[item.category] || item.category}
              </span>
              <span style={{
                fontSize: fontSize.xs,
                fontFamily,
                color: 'rgba(255,255,255,0.5)',
              }}>
                {item.time}
              </span>
            </div>
            <Text size="sm" weight="semibold" style={{
              color: '#FFFFFF',
              lineHeight: 1.3,
              display: '-webkit-box',
              WebkitLineClamp: 2,
              WebkitBoxOrient: 'vertical',
              overflow: 'hidden',
            }}>
              {item.title}
            </Text>
          </div>
        ))}
      </div>
    </div>
  );
}

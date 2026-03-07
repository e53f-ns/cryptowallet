import { Controller, Get } from '@nestjs/common';
import { ApiTags, ApiOperation } from '@nestjs/swagger';

interface NewsItem {
  id: string;
  category: 'market' | 'platform' | 'promo' | 'crypto';
  title: string;
  time: string;
}

const NEWS: NewsItem[] = [
  { id: '1', category: 'market', title: 'USDT укрепился на 0.3% за сутки', time: '2ч назад' },
  { id: '2', category: 'market', title: 'Объём P2P торгов вырос на 12% за неделю', time: '4ч назад' },
  { id: '3', category: 'platform', title: 'Новые лимиты для верифицированных пользователей', time: '6ч назад' },
  { id: '4', category: 'crypto', title: 'TON показал рост 5% за последние 24 часа', time: '8ч назад' },
  { id: '5', category: 'promo', title: 'RightWallet: комиссия снижена до 1.5%', time: '1д назад' },
];

@ApiTags('News')
@Controller('news')
export class NewsController {
  @Get()
  @ApiOperation({ summary: 'Get news feed (hardcoded for now)' })
  getNews() {
    return NEWS;
  }
}

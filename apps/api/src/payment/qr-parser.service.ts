import { Injectable } from '@nestjs/common';

export interface ParsedQr {
  isValid: boolean;
  recipient?: string;
  amount?: number;
  currency?: string;
  bankName?: string;
  purpose?: string;
  raw: string;
}

@Injectable()
export class QrParserService {
  /**
   * Парсит QR-код кассы / СБП
   * Поддерживает:
   * - СБП QR (https://qr.nspk.ru/...)
   * - EMV QR Code (стандарт для POS-терминалов)
   */
  parse(qrData: string): ParsedQr {
    // СБП QR формат
    if (qrData.includes('qr.nspk.ru')) {
      return this.parseSbpQr(qrData);
    }

    // EMV QR Code Specification
    if (qrData.startsWith('000')) {
      return this.parseEmvQr(qrData);
    }

    // Простой формат: amount:recipient
    if (qrData.includes(':')) {
      const parts = qrData.split(':');
      if (parts.length >= 2 && !isNaN(Number(parts[0]))) {
        return {
          isValid: true,
          amount: Number(parts[0]),
          recipient: parts[1],
          currency: 'RUB',
          raw: qrData,
        };
      }
    }

    return { isValid: false, raw: qrData };
  }

  private parseSbpQr(url: string): ParsedQr {
    try {
      const parsed = new URL(url);
      const params = parsed.searchParams;

      return {
        isValid: true,
        recipient: params.get('bankMemberId') || parsed.pathname.split('/').pop() || '',
        amount: params.get('sum') ? Number(params.get('sum')) / 100 : undefined,
        currency: params.get('cur') || 'RUB',
        bankName: params.get('bankName') || undefined,
        purpose: params.get('purpose') || undefined,
        raw: url,
      };
    } catch {
      return { isValid: false, raw: url };
    }
  }

  private parseEmvQr(data: string): ParsedQr {
    // Simplified EMV TLV parser
    try {
      const tags: Record<string, string> = {};
      let pos = 0;

      while (pos < data.length - 4) {
        const tag = data.substring(pos, pos + 2);
        const len = parseInt(data.substring(pos + 2, pos + 4));
        if (isNaN(len)) break;
        const value = data.substring(pos + 4, pos + 4 + len);
        tags[tag] = value;
        pos += 4 + len;
      }

      return {
        isValid: true,
        recipient: tags['59'] || tags['58'] || '', // Merchant name / country
        amount: tags['54'] ? Number(tags['54']) : undefined,
        currency: tags['53'] === '643' ? 'RUB' : tags['53'] || 'RUB',
        raw: data,
      };
    } catch {
      return { isValid: false, raw: data };
    }
  }
}

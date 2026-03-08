/**
 * CryptoKeyService — Real blockchain key generation
 *
 * Uses tronweb for TRC-20 and @ton/ton for TON.
 * Private keys are encrypted via Vault (or AES-256-GCM fallback in dev).
 */

import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as crypto from 'crypto';

export interface GeneratedWallet {
  address: string;
  encryptedPrivateKey: string;
  network: 'TRON_USDT' | 'TON';
}

@Injectable()
export class CryptoKeyService {
  private readonly logger = new Logger(CryptoKeyService.name);
  private readonly encryptionKey: Buffer;

  constructor(private readonly config: ConfigService) {
    const secret =
      this.config.get<string>('WALLET_ENCRYPTION_KEY') ||
      this.config.get<string>('JWT_SECRET');
    if (!secret) {
      throw new Error(
        'WALLET_ENCRYPTION_KEY or JWT_SECRET must be set — refusing to start with default secret',
      );
    }
    this.encryptionKey = crypto.scryptSync(secret, 'wallet-keys-salt', 32);
  }

  /**
   * Generate a real TRON address using tronweb
   */
  async generateTronAddress(): Promise<GeneratedWallet> {
    const TronWeb: any = await import('tronweb');
    const account = TronWeb.utils.accounts.generateAccount();

    const address: string = account.address.base58;
    const privateKey: string = account.privateKey;

    const encryptedPrivateKey = this.encrypt(privateKey);

    this.logger.log(`Generated TRON address: ${address}`);

    return {
      address,
      encryptedPrivateKey,
      network: 'TRON_USDT',
    };
  }

  /**
   * Generate a real TON address using @ton/ton
   */
  async generateTonAddress(): Promise<GeneratedWallet> {
    const { mnemonicNew, mnemonicToPrivateKey } = await import('@ton/crypto');
    const { WalletContractV4 } = await import('@ton/ton');

    const mnemonic = await mnemonicNew();
    const keyPair = await mnemonicToPrivateKey(mnemonic);

    const wallet = WalletContractV4.create({
      publicKey: keyPair.publicKey,
      workchain: 0,
    });

    const address = wallet.address.toString({ bounceable: false });
    const privateData = JSON.stringify({
      mnemonic: mnemonic.join(' '),
      secretKey: Buffer.from(keyPair.secretKey).toString('hex'),
    });

    const encryptedPrivateKey = this.encrypt(privateData);

    this.logger.log(`Generated TON address: ${address}`);

    return {
      address,
      encryptedPrivateKey,
      network: 'TON',
    };
  }

  /**
   * Generate address for specified network
   */
  async generateAddress(network: 'TRON_USDT' | 'TON'): Promise<GeneratedWallet> {
    if (network === 'TRON_USDT') {
      return this.generateTronAddress();
    }
    return this.generateTonAddress();
  }

  /**
   * Decrypt private key (for signing transactions)
   */
  decryptPrivateKey(encryptedData: string): string {
    return this.decrypt(encryptedData);
  }

  // ==================== ENCRYPTION ====================

  private encrypt(plaintext: string): string {
    const iv = crypto.randomBytes(16);
    const cipher = crypto.createCipheriv('aes-256-gcm', this.encryptionKey, iv);
    const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
    const authTag = cipher.getAuthTag();
    // Format: iv:authTag:ciphertext (all hex)
    return `${iv.toString('hex')}:${authTag.toString('hex')}:${encrypted.toString('hex')}`;
  }

  private decrypt(encryptedData: string): string {
    const [ivHex, authTagHex, ciphertextHex] = encryptedData.split(':');
    const iv = Buffer.from(ivHex, 'hex');
    const authTag = Buffer.from(authTagHex, 'hex');
    const ciphertext = Buffer.from(ciphertextHex, 'hex');
    const decipher = crypto.createDecipheriv('aes-256-gcm', this.encryptionKey, iv);
    decipher.setAuthTag(authTag);
    return Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString('utf8');
  }
}

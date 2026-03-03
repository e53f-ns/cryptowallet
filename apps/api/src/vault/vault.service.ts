/**
 * Vault Service — Key Management via HashiCorp Vault
 *
 * Responsibilities:
 * 1. Generate blockchain keys (TRON/TON) via Vault Transit engine
 * 2. Sign transactions WITHOUT exposing private keys to application memory
 * 3. Encrypt/decrypt sensitive data via Transit engine
 * 4. Role-based access: API gets read/encrypt, Worker gets sign
 * 5. Key rotation support
 * 6. Audit logging (Vault-native)
 *
 * Architecture:
 *   App → Vault API → Transit Engine (sign) → signed blob back
 *   Private key NEVER leaves Vault boundary
 *
 * Vault Setup (dev mode for testing):
 *   vault server -dev
 *   vault secrets enable transit
 *   vault secrets enable -version=2 kv-v2
 *   vault audit enable file file_path=/var/log/vault/audit.log
 */

import { Injectable, OnModuleInit, Logger } from '@nestjs/common';

interface VaultConfig {
  address: string;
  token: string;      // In production: AppRole auth, not static token
  namespace?: string;
}

interface GeneratedAddress {
  address: string;
  keyName: string;    // Vault key reference (NOT the private key)
  network: 'TRON' | 'TON';
}

interface SignResult {
  signature: string;
  keyVersion: number;
}

@Injectable()
export class VaultService implements OnModuleInit {
  private readonly logger = new Logger(VaultService.name);
  private config: VaultConfig;
  private initialized = false;

  constructor() {
    this.config = {
      address: process.env.VAULT_ADDR || 'http://127.0.0.1:8200',
      token: process.env.VAULT_TOKEN || '',
      namespace: process.env.VAULT_NAMESPACE,
    };
  }

  async onModuleInit() {
    try {
      await this.healthCheck();
      await this.ensureEngines();
      this.initialized = true;
      this.logger.log('Vault connected and engines ready');
    } catch (err) {
      const msg = `Vault not available: ${(err as Error).message}`;
      if ((process.env.NODE_ENV || 'development') === 'production') {
        this.logger.error(`${msg}. FAIL-FAST in production.`);
        throw new Error('Vault is required in production');
      }
      this.logger.warn(`${msg}. Running in DEGRADED mode (dev only).`);
      this.initialized = false;
    }
  }

  // ============ HEALTH ============

  async healthCheck(): Promise<boolean> {
    const res = await this.vaultRequest('GET', '/v1/sys/health');
    if (!res.initialized || res.sealed) {
      throw new Error(`Vault unhealthy: initialized=${res.initialized}, sealed=${res.sealed}`);
    }
    return true;
  }

  isAvailable(): boolean {
    return this.initialized;
  }

  // ============ KEY GENERATION ============

  /**
   * Generate a new blockchain key pair via Vault Transit.
   * The private key NEVER leaves Vault.
   * Returns: address + Vault key reference
   */
  async generateKey(userId: string, network: 'TRON' | 'TON'): Promise<GeneratedAddress> {
    this.requireVault();

    const keyName = `wallet_${network.toLowerCase()}_${userId}_${Date.now()}`;
    const keyType = network === 'TRON' ? 'ecdsa-p256' : 'ed25519';

    // Create key in Transit engine
    await this.vaultRequest('POST', `/v1/transit/keys/${keyName}`, {
      type: keyType,
      exportable: false,           // CRITICAL: key cannot be exported
      allow_plaintext_backup: false, // CRITICAL: no plaintext backup
      deletion_allowed: false,      // Prevent accidental deletion
    });

    // Get the public key to derive address
    const keyInfo = await this.vaultRequest('GET', `/v1/transit/keys/${keyName}`);
    const latestVersion = keyInfo.data.latest_version;
    const publicKey = keyInfo.data.keys[latestVersion]?.public_key;

    if (!publicKey) {
      throw new Error(`Failed to get public key for ${keyName}`);
    }

    // Derive blockchain address from public key
    const address = this.deriveAddress(publicKey, network);

    // Store key metadata in KV v2 (NOT the private key — just the mapping)
    await this.vaultRequest('POST', `/v1/kv-v2/data/wallets/${userId}/${network.toLowerCase()}`, {
      data: {
        keyName,
        address,
        network,
        createdAt: new Date().toISOString(),
        keyVersion: latestVersion,
      },
    });

    this.logger.log(`Generated ${network} key for user ${userId}: ${keyName} → ${address}`);

    return { address, keyName, network };
  }

  // ============ TRANSACTION SIGNING ============

  /**
   * Sign a transaction hash via Vault Transit.
   * The private key NEVER enters application memory.
   */
  async signTransaction(keyName: string, txHash: string): Promise<SignResult> {
    this.requireVault();

    // Convert hex hash to base64 for Vault Transit
    const inputBase64 = Buffer.from(txHash, 'hex').toString('base64');

    const res = await this.vaultRequest('POST', `/v1/transit/sign/${keyName}`, {
      input: inputBase64,
      hash_algorithm: 'sha2-256',
      prehashed: true, // txHash is already hashed
    });

    if (!res.data?.signature) {
      throw new Error(`Sign failed for ${keyName}`);
    }

    // Vault returns: vault:v1:base64signature
    const parts = res.data.signature.split(':');
    const version = parseInt(parts[1].replace('v', ''));
    const signature = parts[2]; // base64 encoded signature

    return { signature, keyVersion: version };
  }

  // ============ ENCRYPT / DECRYPT ============

  /**
   * Encrypt sensitive data (e.g., user PII for KYC).
   * Uses a dedicated encryption key, separate from signing keys.
   */
  async encrypt(plaintext: string, context: string = 'default'): Promise<string> {
    this.requireVault();

    await this.ensureEncryptionKey();

    const res = await this.vaultRequest('POST', '/v1/transit/encrypt/app-data', {
      plaintext: Buffer.from(plaintext).toString('base64'),
      context: Buffer.from(context).toString('base64'),
    });

    return res.data.ciphertext; // vault:v1:xxxxx
  }

  async decrypt(ciphertext: string, context: string = 'default'): Promise<string> {
    this.requireVault();

    const res = await this.vaultRequest('POST', '/v1/transit/decrypt/app-data', {
      ciphertext,
      context: Buffer.from(context).toString('base64'),
    });

    return Buffer.from(res.data.plaintext, 'base64').toString('utf-8');
  }

  // ============ KEY ROTATION ============

  /**
   * Rotate a signing key.
   * Old key versions remain valid for verification.
   * New transactions use the latest version.
   */
  async rotateKey(keyName: string): Promise<{ newVersion: number }> {
    this.requireVault();

    await this.vaultRequest('POST', `/v1/transit/keys/${keyName}/rotate`);

    const keyInfo = await this.vaultRequest('GET', `/v1/transit/keys/${keyName}`);
    const newVersion = keyInfo.data.latest_version;

    this.logger.log(`Rotated key ${keyName} → v${newVersion}`);
    return { newVersion };
  }

  /**
   * Set minimum decryption/signing version (retire old key versions).
   * This is part of key rotation hygiene.
   */
  async setMinKeyVersion(keyName: string, minVersion: number): Promise<void> {
    this.requireVault();

    await this.vaultRequest('POST', `/v1/transit/keys/${keyName}/config`, {
      min_decryption_version: minVersion,
      min_encryption_version: minVersion,
    });

    this.logger.log(`Set min version for ${keyName} → v${minVersion}`);
  }

  // ============ SECRET MANAGEMENT ============

  /**
   * Store a secret in KV v2 (e.g., API keys, configs).
   */
  async storeSecret(path: string, data: Record<string, any>): Promise<void> {
    this.requireVault();
    await this.vaultRequest('POST', `/v1/kv-v2/data/${path}`, { data });
  }

  async getSecret(path: string): Promise<Record<string, any> | null> {
    this.requireVault();
    try {
      const res = await this.vaultRequest('GET', `/v1/kv-v2/data/${path}`);
      return res.data?.data || null;
    } catch {
      return null;
    }
  }

  // ============ POLICIES (Setup) ============

  /**
   * Create role-based policies for API and Worker services.
   * API: read keys, encrypt/decrypt (NO sign)
   * Worker: sign, read keys (NO key creation)
   */
  async setupPolicies(): Promise<void> {
    this.requireVault();

    // API Policy: read + encrypt, NO sign
    const apiPolicy = `
path "transit/keys/*" {
  capabilities = ["read", "list"]
}
path "transit/encrypt/app-data" {
  capabilities = ["update"]
}
path "transit/decrypt/app-data" {
  capabilities = ["update"]
}
path "kv-v2/data/wallets/*" {
  capabilities = ["create", "read", "update", "list"]
}
path "kv-v2/data/config/*" {
  capabilities = ["read"]
}
`;

    // Worker Policy: sign + read, NO key creation/deletion
    const workerPolicy = `
path "transit/sign/*" {
  capabilities = ["update"]
}
path "transit/verify/*" {
  capabilities = ["update"]
}
path "transit/keys/*" {
  capabilities = ["read"]
}
path "kv-v2/data/wallets/*" {
  capabilities = ["read"]
}
`;

    // Admin Policy: full transit + kv access
    const adminPolicy = `
path "transit/*" {
  capabilities = ["create", "read", "update", "delete", "list"]
}
path "kv-v2/*" {
  capabilities = ["create", "read", "update", "delete", "list"]
}
path "sys/audit/*" {
  capabilities = ["read", "list"]
}
`;

    await this.vaultRequest('PUT', '/v1/sys/policies/acl/cw-api', {
      policy: apiPolicy,
    });
    await this.vaultRequest('PUT', '/v1/sys/policies/acl/cw-worker', {
      policy: workerPolicy,
    });
    await this.vaultRequest('PUT', '/v1/sys/policies/acl/cw-admin', {
      policy: adminPolicy,
    });

    this.logger.log('Vault policies created: cw-api, cw-worker, cw-admin');
  }

  // ============ PRIVATE ============

  private requireVault() {
    if (!this.initialized) {
      throw new Error('Vault is not available. Key operations are disabled.');
    }
  }

  private async ensureEngines() {
    // Check if transit engine is enabled
    try {
      await this.vaultRequest('GET', '/v1/sys/mounts');
    } catch {
      // In dev mode, engines might not be mounted yet
      try {
        await this.vaultRequest('POST', '/v1/sys/mounts/transit', {
          type: 'transit',
        });
      } catch { /* Already mounted */ }

      try {
        await this.vaultRequest('POST', '/v1/sys/mounts/kv-v2', {
          type: 'kv',
          options: { version: '2' },
        });
      } catch { /* Already mounted */ }
    }
  }

  private async ensureEncryptionKey() {
    try {
      await this.vaultRequest('GET', '/v1/transit/keys/app-data');
    } catch {
      await this.vaultRequest('POST', '/v1/transit/keys/app-data', {
        type: 'aes256-gcm96',
        derived: true,          // Context-dependent encryption
        exportable: false,
        deletion_allowed: false,
      });
    }
  }

  private deriveAddress(publicKeyPem: string, network: 'TRON' | 'TON'): string {
    // In production: use TronWeb / TON SDK to derive address from public key
    // For Vault integration, the public key is available (but NOT the private key)

    const crypto = require('crypto');
    const pubKeyHash = crypto.createHash('sha256').update(publicKeyPem).digest('hex');

    if (network === 'TRON') {
      // Simplified: T + first 33 chars of hash
      return 'T' + pubKeyHash.slice(0, 33);
    } else {
      // Simplified: EQ + first 46 chars of base64
      return 'EQ' + Buffer.from(pubKeyHash, 'hex').toString('base64url').slice(0, 46);
    }
  }

  private async vaultRequest(method: string, path: string, body?: any): Promise<any> {
    const url = `${this.config.address}${path}`;
    const headers: Record<string, string> = {
      'X-Vault-Token': this.config.token,
      'Content-Type': 'application/json',
    };
    if (this.config.namespace) {
      headers['X-Vault-Namespace'] = this.config.namespace;
    }

    const init: RequestInit = { method, headers };
    if (body && method !== 'GET') {
      init.body = JSON.stringify(body);
    }

    const res = await globalThis.fetch(url, init);

    if (!res.ok) {
      const text = await res.text().catch(() => '');
      throw new Error(`Vault ${method} ${path}: ${res.status} ${text}`);
    }

    if (res.status === 204) return {};
    return res.json();
  }
}

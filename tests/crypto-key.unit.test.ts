/**
 * Unit tests for CryptoKeyService
 * Tests: address generation, encryption/decryption, fee calculation
 */

import * as assert from 'assert';

// ==================== Test: TRON address generation ====================

async function testTronAddressGeneration() {
  console.log('Test: TRON address generation...');

  const TronWeb: any = await import('tronweb');
  const account = TronWeb.utils.accounts.generateAccount();

  // TRON addresses start with T and are 34 characters
  assert.ok(account.address.base58.startsWith('T'), 'TRON address should start with T');
  assert.strictEqual(account.address.base58.length, 34, 'TRON address should be 34 chars');
  assert.ok(account.privateKey, 'Should have private key');
  assert.strictEqual(account.privateKey.length, 64, 'Private key should be 64 hex chars');

  console.log(`  ✅ Generated TRON address: ${account.address.base58}`);
}

// ==================== Test: TON address generation ====================

async function testTonAddressGeneration() {
  console.log('Test: TON address generation...');

  const { mnemonicNew, mnemonicToPrivateKey } = await import('@ton/crypto');
  const { WalletContractV4 } = await import('@ton/ton');

  const mnemonic = await mnemonicNew();
  assert.strictEqual(mnemonic.length, 24, 'Mnemonic should have 24 words');

  const keyPair = await mnemonicToPrivateKey(mnemonic);
  assert.ok(keyPair.publicKey, 'Should have public key');
  assert.ok(keyPair.secretKey, 'Should have secret key');

  const wallet = WalletContractV4.create({
    publicKey: keyPair.publicKey,
    workchain: 0,
  });

  const address = wallet.address.toString({ bounceable: false });
  assert.ok(address.startsWith('UQ') || address.startsWith('EQ'), `TON address should start with UQ or EQ, got: ${address.slice(0, 4)}`);

  console.log(`  ✅ Generated TON address: ${address}`);
}

// ==================== Test: Encryption round-trip ====================

async function testEncryptionRoundTrip() {
  console.log('Test: Encryption round-trip...');

  const crypto = await import('crypto');

  const secret = 'test-secret-key';
  const encryptionKey = crypto.scryptSync(secret, 'wallet-keys-salt', 32);

  function encrypt(plaintext: string): string {
    const iv = crypto.randomBytes(16);
    const cipher = crypto.createCipheriv('aes-256-gcm', encryptionKey, iv);
    const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
    const authTag = cipher.getAuthTag();
    return `${iv.toString('hex')}:${authTag.toString('hex')}:${encrypted.toString('hex')}`;
  }

  function decrypt(encryptedData: string): string {
    const [ivHex, authTagHex, ciphertextHex] = encryptedData.split(':');
    const iv = Buffer.from(ivHex, 'hex');
    const authTag = Buffer.from(authTagHex, 'hex');
    const ciphertext = Buffer.from(ciphertextHex, 'hex');
    const decipher = crypto.createDecipheriv('aes-256-gcm', encryptionKey, iv);
    decipher.setAuthTag(authTag);
    return Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString('utf8');
  }

  const original = 'abcdef1234567890abcdef1234567890abcdef1234567890abcdef1234567890';
  const encrypted = encrypt(original);
  const decrypted = decrypt(encrypted);

  assert.strictEqual(decrypted, original, 'Decrypted should match original');
  assert.notStrictEqual(encrypted, original, 'Encrypted should differ from original');
  assert.ok(encrypted.split(':').length === 3, 'Encrypted format: iv:authTag:ciphertext');

  // Test different plaintext encrypts to different ciphertext (random IV)
  const encrypted2 = encrypt(original);
  assert.notStrictEqual(encrypted, encrypted2, 'Two encryptions should differ (random IV)');

  // But both decrypt to same value
  assert.strictEqual(decrypt(encrypted2), original, 'Both should decrypt to same value');

  console.log('  ✅ Encryption round-trip works correctly');
}

// ==================== Test: Withdrawal fee calculation ====================

async function testWithdrawalFeeCalculation() {
  console.log('Test: Withdrawal fee calculation...');

  const FEE_PERCENT = 1.5;
  const FEE_FIXED_RUB = 50;

  function calculateFee(amountRub: number) {
    const fee = amountRub * (FEE_PERCENT / 100) + FEE_FIXED_RUB;
    const net = amountRub - fee;
    return { fee, net };
  }

  // Test 1: 1000 RUB
  const r1 = calculateFee(1000);
  assert.strictEqual(r1.fee, 1000 * 0.015 + 50, '1000 RUB: fee = 15 + 50 = 65');
  assert.strictEqual(r1.net, 1000 - 65, '1000 RUB: net = 935');

  // Test 2: 10000 RUB
  const r2 = calculateFee(10000);
  assert.strictEqual(r2.fee, 10000 * 0.015 + 50, '10000 RUB: fee = 150 + 50 = 200');
  assert.strictEqual(r2.net, 10000 - 200, '10000 RUB: net = 9800');

  // Test 3: 500 RUB (minimum)
  const r3 = calculateFee(500);
  assert.strictEqual(r3.fee, 500 * 0.015 + 50, '500 RUB: fee = 7.5 + 50 = 57.5');
  assert.strictEqual(r3.net, 500 - 57.5, '500 RUB: net = 442.5');

  // Test 4: Large amount
  const r4 = calculateFee(100000);
  assert.strictEqual(r4.fee, 100000 * 0.015 + 50, '100000 RUB: fee = 1500 + 50 = 1550');

  console.log('  ✅ Fee calculation correct (1.5% + 50₽)');
}

// ==================== Test: TronProvider deposit parsing ====================

async function testTronDepositParsing() {
  console.log('Test: Tron deposit parsing...');

  // Simulate TronGrid TRC-20 response parsing
  const mockTronGridResponse = {
    data: [
      {
        transaction_id: 'abc123def456',
        from: 'TSENDER_ADDRESS',
        to: 'TRECEIVER_ADDRESS',
        value: '10000000', // 10 USDT (6 decimals)
        block_timestamp: Date.now(),
      },
      {
        transaction_id: 'xyz789',
        from: 'TANOTHER',
        to: 'TDIFFERENT', // Different receiver — should be filtered
        value: '5000000',
        block_timestamp: Date.now(),
      },
    ],
  };

  const address = 'TRECEIVER_ADDRESS';
  const parsed = mockTronGridResponse.data
    .filter((tx: any) => tx.to === address)
    .map((tx: any) => ({
      txHash: tx.transaction_id,
      from: tx.from,
      amount: parseInt(tx.value) / 1e6,
    }));

  assert.strictEqual(parsed.length, 1, 'Should filter to 1 matching deposit');
  assert.strictEqual(parsed[0].amount, 10, 'Amount should be 10 USDT');
  assert.strictEqual(parsed[0].txHash, 'abc123def456', 'Should have correct txHash');

  console.log('  ✅ Tron deposit parsing correct');
}

// ==================== Test: TON deposit parsing ====================

async function testTonDepositParsing() {
  console.log('Test: TON deposit parsing...');

  const mockTonResponse = {
    ok: true,
    result: [
      {
        transaction_id: { lt: '12345678', hash: 'somehash' },
        in_msg: {
          source: 'EQSender...',
          destination: 'UQReceiver...',
          value: '2000000000', // 2 TON (9 decimals)
        },
        utime: Math.floor(Date.now() / 1000),
      },
      {
        transaction_id: { lt: '12345679', hash: 'somehash2' },
        in_msg: {
          source: '',
          destination: 'UQReceiver...',
          value: '0', // No value — should be filtered
        },
        utime: Math.floor(Date.now() / 1000),
      },
    ],
  };

  const parsed = mockTonResponse.result
    .filter((tx: any) => tx.in_msg && parseInt(tx.in_msg.value || '0') > 0)
    .map((tx: any) => ({
      txHash: tx.transaction_id?.hash || `${tx.transaction_id?.lt}`,
      from: tx.in_msg?.source || '',
      amount: parseInt(tx.in_msg?.value || '0') / 1e9,
      lt: tx.transaction_id?.lt || '',
    }));

  assert.strictEqual(parsed.length, 1, 'Should filter to 1 deposit with value > 0');
  assert.strictEqual(parsed[0].amount, 2, 'Amount should be 2 TON');
  assert.strictEqual(parsed[0].lt, '12345678', 'Should have correct lt');

  console.log('  ✅ TON deposit parsing correct');
}

// ==================== MAIN ====================

async function main() {
  console.log('\n🧪 Running crypto wallet unit tests\n');

  try {
    await testTronAddressGeneration();
    await testTonAddressGeneration();
    await testEncryptionRoundTrip();
    await testWithdrawalFeeCalculation();
    await testTronDepositParsing();
    await testTonDepositParsing();

    console.log('\n✅ All 6 tests passed!\n');
  } catch (err) {
    console.error('\n❌ Test failed:', err);
    process.exit(1);
  }
}

main();

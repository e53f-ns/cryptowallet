import * as bcrypt from 'bcryptjs';
import { PinService } from '../apps/api/src/auth/pin.service';

function assert(cond: boolean, msg: string) {
  if (!cond) throw new Error(msg);
}

async function run() {
  const pin = '1234';
  const pinHash = await bcrypt.hash(pin, 10);

  const user: any = {
    id: 'u1',
    pinHash,
    pinSalt: 'salt',
    pinAttempts: 0,
    pinLockedAt: null,
  };

  const prisma: any = {
    user: {
      findUnique: async () => ({ ...user }),
      update: async ({ data }: any) => {
        Object.assign(user, data);
        return { ...user };
      },
    },
  };

  const redis: any = {};
  const service = new PinService(prisma, redis);

  // 1) invalid pin increments attempts
  let r = await service.verifyPin('u1', '0000');
  assert(!r.valid, 'invalid pin should be rejected');
  assert(user.pinAttempts === 1, 'attempts should increment to 1');

  // 2) lock after 5 attempts
  for (let i = 0; i < 4; i++) await service.verifyPin('u1', '0000');
  assert(user.pinAttempts === 5, 'attempts should reach 5');
  assert(!!user.pinLockedAt, 'pin should be locked');

  // 3) correct pin while locked should throw
  let lockedThrown = false;
  try {
    await service.verifyPin('u1', '1234');
  } catch {
    lockedThrown = true;
  }
  assert(lockedThrown, 'locked pin should throw');

  // 4) unlock manually and verify correct pin resets attempts
  user.pinLockedAt = null;
  user.pinAttempts = 2;
  r = await service.verifyPin('u1', '1234');
  assert(r.valid, 'correct pin should be accepted');
  assert(user.pinAttempts === 0, 'attempts should reset to 0');

  console.log('PIN verify unit: PASS');
}

run().catch((e) => {
  console.error(e);
  process.exit(1);
});

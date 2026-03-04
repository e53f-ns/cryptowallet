import { AdminRoleGuard } from '../apps/api/src/common/guards/admin-role.guard';

function assert(cond: boolean, msg: string) { if (!cond) throw new Error(msg); }

function ctxWithUser(user: any): any {
  return {
    switchToHttp: () => ({
      getRequest: () => ({ user }),
    }),
  };
}

(async function run() {
  const guard = new AdminRoleGuard();

  // non-admin => throw
  let forbidden = false;
  try {
    guard.canActivate(ctxWithUser({ id: 'u1', role: 'user' }));
  } catch {
    forbidden = true;
  }
  assert(forbidden, 'non-admin must be forbidden');

  // admin => pass
  const ok = guard.canActivate(ctxWithUser({ id: 'a1', role: 'admin' }));
  assert(ok === true, 'admin must pass');

  console.log('Admin RBAC unit: PASS');
})();

import { useEffect, useRef } from 'react';
import { useSelfCustodyStore } from '../stores/selfCustody';

export function useAutoLock() {
  const { isUnlocked, lock } = useSelfCustodyStore();
  const timerRef = useRef<ReturnType<typeof setTimeout>>();

  useEffect(() => {
    if (!isUnlocked) return;

    function handleVisibility() {
      if (document.hidden) {
        timerRef.current = setTimeout(lock, 30_000);
      } else {
        if (timerRef.current) clearTimeout(timerRef.current);
      }
    }

    function handleUnload() {
      lock();
    }

    document.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('pagehide', handleUnload);
    window.addEventListener('beforeunload', handleUnload);

    return () => {
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('pagehide', handleUnload);
      window.removeEventListener('beforeunload', handleUnload);
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, [isUnlocked, lock]);
}

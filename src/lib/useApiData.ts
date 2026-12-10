
import { useEffect, useState } from 'react';
import { errorMessage } from './api';

export function useApiData<T>(load: () => Promise<T>) {
  const [result, setResult] = useState<{ load: typeof load; data?: T; error?: string }>();
  useEffect(() => {
    let active = true;
    load().then(
      data => { if (active) setResult({ load, data }); },
      error => { if (active) setResult({ load, error: errorMessage(error) }); },
    );
    return () => { active = false; };
  }, [load]);

  return result?.load === load ? { ...result, loading: false } : { data: undefined, error: undefined, loading: true };
}

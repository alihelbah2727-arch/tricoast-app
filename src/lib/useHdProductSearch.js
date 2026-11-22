import { useCallback, useEffect, useRef, useState } from 'react';
import { base44 } from '@/api/base44Client';

const MIN_LEN = 2;

/**
 * Live Home Depot Canada product search shared by every material selector in the
 * app (quote builder, purchasing, rough materials). Typing debounces one search
 * per settled query; picking a result is up to the caller.
 *
 * Returns { query, setQuery, results, loading, error, search, reset }.
 * Each result carries { name, sku, unit_price, availability, product_url }.
 */
export default function useHdProductSearch({ enabled = true, debounceMs = 700 } = {}) {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const activeQuery = useRef('');
  const lastAutoQuery = useRef('');

  const search = useCallback(async (rawQuery) => {
    const q = String(rawQuery ?? '').trim();
    if (q.length < MIN_LEN) return;
    activeQuery.current = q;
    setLoading(true);
    setError('');
    setResults([]);
    try {
      const res = await base44.functions.invoke('searchHomeDepotProduct', { query: q });
      if (activeQuery.current !== q) return;
      const list = res?.data?.results || [];
      setResults(list);
      if (!list.length) setError(`No homedepot.ca products matched “${q}”.`);
    } catch (e) {
      if (activeQuery.current !== q) return;
      setError('Home Depot search failed — try again.');
    } finally {
      if (activeQuery.current === q) setLoading(false);
    }
  }, []);

  // Debounced search while typing — one call per settled query.
  useEffect(() => {
    if (!enabled) return;
    const q = query.trim();
    if (q.length < MIN_LEN) return;
    if (lastAutoQuery.current === q) return;
    const timer = setTimeout(() => {
      lastAutoQuery.current = q;
      search(q);
    }, debounceMs);
    return () => clearTimeout(timer);
  }, [query, enabled, debounceMs, search]);

  const reset = useCallback(() => {
    setResults([]);
    setError('');
    setQuery('');
    lastAutoQuery.current = '';
  }, []);

  return { query, setQuery, results, loading, error, search, reset };
}
import { useMutation, useQueryClient } from '@tanstack/react-query';

/**
 * useOptimisticMutation
 * ---------------------
 * A thin wrapper around useMutation that applies an optimistic update to one or
 * more cached queries, then rolls back on error and invalidates (refetches the
 * active ones) on settle so the server is the source of truth.
 *
 * The realtime sync layer already invalidates on entity-change events, so this
 * is only needed for mutations where showing the user's own change instantly
 * (before the server round-trip + event) is worth the rollback risk.
 *
 * @param {object} opts
 * @param {Function} opts.mutationFn     async (variables) => result
 * @param {Array[]}  opts.optimisticKeys  query-key prefixes to patch optimistically
 * @param {Function} opts.applyOptimistic  (cachedData, variables) => patchedData
 * @param {Array[]}  opts.invalidateKeys   optional extra prefixes to invalidate on settle
 */
export function useOptimisticMutation({
  mutationFn,
  optimisticKeys = [],
  applyOptimistic,
  invalidateKeys = [],
  ...rest
}) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn,
    onMutate: async (variables) => {
      if (!applyOptimistic || !optimisticKeys.length) return {};
      const snapshots = [];
      await Promise.all(
        optimisticKeys.map(async (key) => {
          await queryClient.cancelQueries({ queryKey: key });
          const prev = queryClient.getQueriesData({ queryKey: key });
          snapshots.push({ key, prev });
          queryClient.setQueriesData({ queryKey: key }, (old) => applyOptimistic(old, variables));
        })
      );
      return { snapshots };
    },
    onError: (_err, _vars, context) => {
      // Roll back every patched query to its pre-mutation snapshot.
      (context?.snapshots || []).forEach(({ key, prev }) => {
        queryClient.setQueriesData({ queryKey: key, exact: false }, prev);
      });
    },
    onSettled: () => {
      invalidateKeys.forEach((key) => {
        queryClient.invalidateQueries({ queryKey: key, refetchType: 'active' });
      });
    },
    ...rest,
  });
}

export default useOptimisticMutation;
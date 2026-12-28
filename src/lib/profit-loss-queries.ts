import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { ProfitLossRecordInput } from "./profit-loss";
import {
  createProfitLossRecord,
  deleteProfitLossRecord,
  listProfitLossRecords,
  updateProfitLossRecord,
} from "./profit-loss";

export const profitLossQueryKey = ["profit-loss-records"] as const;

export function useProfitLossRecords() {
  return useQuery({
    queryKey: profitLossQueryKey,
    queryFn: () => listProfitLossRecords(),
  });
}

function useRecordMutation<TInput>(mutationFn: (input: TInput) => Promise<unknown>) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: profitLossQueryKey }),
  });
}

export function useCreateProfitLossRecord() {
  return useRecordMutation((input: ProfitLossRecordInput) => createProfitLossRecord(input));
}

export function useUpdateProfitLossRecord() {
  return useRecordMutation(({ id, input }: { id: string; input: ProfitLossRecordInput }) =>
    updateProfitLossRecord(id, input),
  );
}

export function useDeleteProfitLossRecord() {
  return useRecordMutation((id: string) => deleteProfitLossRecord(id));
}

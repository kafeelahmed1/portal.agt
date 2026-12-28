import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useAccount } from "@/components/app/AccountControls";
import type { ProfitLossRecordInput } from "./profit-loss";
import {
  createProfitLossRecord,
  deleteProfitLossRecord,
  listProfitLossRecords,
  updateProfitLossRecord,
} from "./profit-loss-cloud";

export const profitLossQueryKey = ["profit-loss-records"] as const;

export function useProfitLossRecords() {
  const { user, access } = useAccount();
  return useQuery({
    queryKey: [...profitLossQueryKey, user?.id],
    queryFn: ({ signal }) => listProfitLossRecords(signal),
    enabled: !!user && access?.status === "approved",
    refetchInterval: 30_000,
    refetchOnWindowFocus: true,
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

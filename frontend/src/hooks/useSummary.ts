import { useQuery } from "@tanstack/react-query";
import { getAnomalies, getSummary } from "../api";

export const useSummary = (refetchInterval: number | false = false) => useQuery({ queryKey: ["summary"], queryFn: getSummary, refetchInterval });
export const useAnomalies = (refetchInterval: number | false = false) => useQuery({ queryKey: ["anomalies"], queryFn: getAnomalies, refetchInterval });

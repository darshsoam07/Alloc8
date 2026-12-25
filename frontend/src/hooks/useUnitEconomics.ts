import { useQuery } from "@tanstack/react-query";
import { getUnit } from "../api";

export const useUnitEconomics = (by: string, refetchInterval: number | false = false) =>
  useQuery({ queryKey: ["u", by], queryFn: () => getUnit(by), refetchInterval });

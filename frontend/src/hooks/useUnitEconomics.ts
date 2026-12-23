import { useQuery } from "@tanstack/react-query";
import { getUnit } from "../api";

export const useUnitEconomics = (by: string) =>
  useQuery({ queryKey: ["u", by], queryFn: () => getUnit(by) });

import { useQuery } from "@tanstack/react-query";
import { getCosts } from "../api";

export const useCosts = (groupBy: string) =>
  useQuery({ queryKey: ["c", groupBy], queryFn: () => getCosts(groupBy) });

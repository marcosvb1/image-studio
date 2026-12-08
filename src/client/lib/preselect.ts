import { z } from "zod";
import { getAssets } from "@/serverFunctions/assets";

export const preselectSearch = z.object({ assets: z.string().optional() });

/** The member's own images named in `?assets=a,b`. */
export async function preselected(ids: string | undefined) {
  const wanted = ids?.split(",").filter(Boolean) ?? [];
  if (wanted.length === 0) return [];
  const mine = await getAssets({ data: {} });
  return mine
    .filter((a) => wanted.includes(a.id))
    .map((a) => ({ id: a.id, name: a.name }));
}

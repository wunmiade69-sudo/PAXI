import { z } from "zod";
import { getContractSecurity } from "../contractSecurity";
import { publicProcedure, router } from "../_core/trpc";

export const securityRouter = router({
  /** Real contract security check (GoPlus-backed) - used for the PAXI Shield
   * badge/panel before a user sends/swaps into an unfamiliar token. Public -
   * this is safety information, not something that needs login to see. */
  checkContract: publicProcedure
    .input(z.object({ network: z.string(), contractAddress: z.string() }))
    .query(async ({ input }) => {
      return getContractSecurity(input.network, input.contractAddress);
    }),
});

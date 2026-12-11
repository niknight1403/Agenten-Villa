import { COOKIE_NAME } from "@shared/const";
import { getSessionCookieOptions } from "./_core/cookies";
import { systemRouter } from "./_core/systemRouter";
import { publicProcedure, router } from "./_core/trpc";
import { agentRouter } from "./agent-router";
import { profileRouter } from "./profile-router";
import { projectRouter } from "./project-router";
import { testRunRouter } from "./test-run-router";
import { villaRouter } from "./villa-router";
import { controllerRouter } from "./controller";
import { demoRouter } from "./demo-router";
import { telemetryRouter } from "./telemetry-router";

import { dotWorkspaceRouter } from "./dot-workspace";

export const appRouter = router({
  // if you need to use socket.io, read and register route in server/_core/index.ts, all api should start with '/api/' so that the gateway can route correctly
  system: systemRouter,
  agent: agentRouter,
  profile: profileRouter,
  project: projectRouter,
  run: testRunRouter,
  villa: villaRouter,
  demo: demoRouter,
  controller: controllerRouter,
  telemetry: telemetryRouter,
  dotWorkspace: dotWorkspaceRouter,
  auth: router({
    me: publicProcedure.query(opts => opts.ctx.user),
    logout: publicProcedure.mutation(({ ctx }) => {
      const cookieOptions = getSessionCookieOptions(ctx.req);
      ctx.res.clearCookie(COOKIE_NAME, { ...cookieOptions, maxAge: -1 });
      return {
        success: true,
      } as const;
    }),
  }),
});

export type AppRouter = typeof appRouter;

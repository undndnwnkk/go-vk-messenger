import { setupServer } from "msw/node";

import { realtimeServer } from "./realtime";

export const server = setupServer(realtimeServer.handler);

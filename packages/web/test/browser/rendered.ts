import { act } from "react";

/**
 * Makes a change, waits until React has rendered it and run its effects, and returns what the
 * change returned. Waiting a few animation frames instead is not enough: now and then WebKit
 * draws three of them before React gets its turn. It is for a change that nothing else waits
 * for: a step of the fake clock, an event sent by hand, or React taking over a server's HTML.
 */
export async function rendered<Result>(change: () => Result): Promise<Result> {
  const environment = globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean };
  const before = environment.IS_REACT_ACT_ENVIRONMENT;
  environment.IS_REACT_ACT_ENVIRONMENT = true;
  try {
    return await act(async () => change());
  } finally {
    environment.IS_REACT_ACT_ENVIRONMENT = before;
  }
}

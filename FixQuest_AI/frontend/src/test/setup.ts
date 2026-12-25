import "@testing-library/jest-dom/vitest";
import { configure, cleanup } from "@testing-library/react";
import { afterEach } from "vitest";

import { tokenStore } from "../lib/api/client";

// The component suite runs several jsdom workers in parallel; give async UI
// queries a little more headroom so schedule contention cannot fail assertions.
configure({ asyncUtilTimeout: 5000 });

afterEach(() => {
  cleanup();
  tokenStore.clear();
});

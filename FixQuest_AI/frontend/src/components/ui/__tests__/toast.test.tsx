import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";

import { ToastProvider, useToast } from "../Toast";

function ToastHarness() {
  const { toast } = useToast();
  return (
    <div>
      <button
        type="button"
        onClick={() =>
          toast({
            title: "Record saved",
            description: "The design system toast is working.",
            variant: "success",
            durationMs: 60_000,
          })
        }
      >
        Notify
      </button>
      <button
        type="button"
        onClick={() => toast({ title: "Something failed", variant: "error" })}
      >
        Fail
      </button>
    </div>
  );
}

describe("toast pattern", () => {
  it("announces a toast and allows dismissal", async () => {
    const user = userEvent.setup();
    render(
      <ToastProvider>
        <ToastHarness />
      </ToastProvider>,
    );

    await user.click(screen.getByRole("button", { name: "Notify" }));
    expect(screen.getByRole("status")).toHaveTextContent("Record saved");

    await user.click(screen.getByRole("button", { name: "Dismiss notification" }));
    expect(screen.queryByText("Record saved")).not.toBeInTheDocument();
  });

  it("uses the alert role for error toasts", async () => {
    const user = userEvent.setup();
    render(
      <ToastProvider>
        <ToastHarness />
      </ToastProvider>,
    );

    await user.click(screen.getByRole("button", { name: "Fail" }));
    expect(screen.getByRole("alert")).toHaveTextContent("Something failed");
  });
});

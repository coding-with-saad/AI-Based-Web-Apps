import { useState } from "react";
import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { renderWithProviders } from "../../../test/render";
import { MobileNav } from "../MobileNav";

function renderNav(open: boolean, onClose: () => void) {
  return renderWithProviders(<MobileNav open={open} onClose={onClose} />);
}

describe("mobile navigation", () => {
  it("renders an accessible dialog and closes with Escape", async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    renderNav(true, onClose);

    expect(screen.getByRole("dialog", { name: "Navigation" })).toBeInTheDocument();
    await user.keyboard("{Escape}");
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("closes from the visible close control", async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    renderNav(true, onClose);

    const closeButtons = screen.getAllByRole("button", { name: "Close navigation" });
    await user.click(closeButtons[closeButtons.length - 1]);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("renders nothing while closed", () => {
    renderNav(false, vi.fn());
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("returns focus to the opener when the drawer closes", async () => {
    const user = userEvent.setup();

    function Harness() {
      const [open, setOpen] = useState(false);
      return (
        <>
          <button type="button" onClick={() => setOpen(true)}>
            Open navigation
          </button>
          <MobileNav open={open} onClose={() => setOpen(false)} />
        </>
      );
    }

    renderWithProviders(<Harness />);
    const opener = screen.getByRole("button", { name: "Open navigation" });
    await user.click(opener);
    expect(screen.getByRole("dialog", { name: "Navigation" })).toBeInTheDocument();

    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog", { name: "Navigation" })).not.toBeInTheDocument();
    expect(opener).toHaveFocus();
  });
});

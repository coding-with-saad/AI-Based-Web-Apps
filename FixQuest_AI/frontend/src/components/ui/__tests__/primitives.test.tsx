import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { Button } from "../Button";
import { EmptyState } from "../EmptyState";
import { FormField, Input } from "../Input";

describe("design system primitives", () => {
  it("calls the button handler and can be disabled", async () => {
    const onClick = vi.fn();
    const user = userEvent.setup();
    const { rerender } = render(<Button onClick={onClick}>Save</Button>);

    await user.click(screen.getByRole("button", { name: "Save" }));
    expect(onClick).toHaveBeenCalledTimes(1);

    rerender(
      <Button onClick={onClick} disabled>
        Save
      </Button>,
    );
    await user.click(screen.getByRole("button", { name: "Save" }));
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it("marks a loading button busy and disabled", () => {
    render(<Button loading>Working</Button>);
    const button = screen.getByRole("button", { name: "Working" });
    expect(button).toBeDisabled();
    expect(button).toHaveAttribute("aria-busy", "true");
  });

  it("links form labels, hints, and errors accessibly", () => {
    render(
      <FormField id="name" label="Appliance name" hint="Keep it short." error="Required." required>
        <Input id="name" invalid />
      </FormField>,
    );

    const input = screen.getByLabelText(/Appliance name/);
    expect(input).toHaveAttribute("aria-invalid", "true");
    // The error text is automatically associated with the control.
    expect(input).toHaveAttribute("aria-describedby", "name-error");
    expect(screen.getByRole("alert")).toHaveTextContent("Required.");
    expect(screen.getByRole("alert")).toHaveAttribute("id", "name-error");
  });

  it("renders an empty state with a working action", () => {
    render(
      <EmptyState
        title="Nothing here"
        description="Records will appear later."
        action={<Button>Add record</Button>}
      />,
    );
    expect(screen.getByText("Nothing here")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Add record" })).toBeEnabled();
  });
});

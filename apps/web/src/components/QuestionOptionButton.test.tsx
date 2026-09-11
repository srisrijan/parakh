import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QuestionOptionButton } from "./QuestionOptionButton";

describe("QuestionOptionButton", () => {
  it("renders its label and calls onClick when tapped", async () => {
    const onClick = vi.fn();
    render(<QuestionOptionButton index={0} text="In-order" onClick={onClick} />);

    const button = screen.getByRole("button", { name: /in-order/i });
    await userEvent.click(button);

    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it("is not clickable once disabled (locked after answering)", async () => {
    const onClick = vi.fn();
    render(<QuestionOptionButton index={0} text="In-order" onClick={onClick} disabled />);

    const button = screen.getByRole("button", { name: /in-order/i });
    expect(button).toBeDisabled();
    await userEvent.click(button);
    expect(onClick).not.toHaveBeenCalled();
  });
});

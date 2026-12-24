import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import { MenuButton } from "./MenuButton";

function renderMenu() {
  const selected: string[] = [];
  const actions = ["Reply", "Edit", "Delete"].map((label) => ({
    id: label.toLowerCase(),
    label,
    icon: "more" as const,
    onSelect: () => {
      selected.push(label);
    },
  }));
  render(
    <>
      <MenuButton label="Message actions" icon="more" actions={actions} />
      <p>Outside</p>
    </>,
  );
  return { selected, button: screen.getByRole("button", { name: "Message actions" }) };
}

test("keyboard opens the menu, moves focus, and Escape returns focus to the button", async () => {
  const user = userEvent.setup();
  const { button } = renderMenu();
  expect(button).toHaveAttribute("aria-haspopup", "menu");
  expect(button).toHaveAttribute("aria-expanded", "false");

  button.focus();
  await user.keyboard("{ArrowDown}");
  expect(button).toHaveAttribute("aria-expanded", "true");
  expect(screen.getByRole("menu", { name: "Message actions" })).toHaveAttribute(
    "id",
    button.getAttribute("aria-controls"),
  );
  expect(screen.getByRole("menuitem", { name: "Reply" })).toHaveFocus();

  await user.keyboard("{ArrowDown}");
  expect(screen.getByRole("menuitem", { name: "Edit" })).toHaveFocus();
  await user.keyboard("{End}");
  expect(screen.getByRole("menuitem", { name: "Delete" })).toHaveFocus();
  await user.keyboard("{ArrowDown}");
  expect(screen.getByRole("menuitem", { name: "Reply" })).toHaveFocus();
  await user.keyboard("{ArrowUp}");
  expect(screen.getByRole("menuitem", { name: "Delete" })).toHaveFocus();
  await user.keyboard("{Home}");
  expect(screen.getByRole("menuitem", { name: "Reply" })).toHaveFocus();

  await user.keyboard("{Escape}");
  expect(screen.queryByRole("menu")).not.toBeInTheDocument();
  expect(button).toHaveFocus();
});

test("Enter selects the focused item and closes the menu", async () => {
  const user = userEvent.setup();
  const { button, selected } = renderMenu();

  button.focus();
  await user.keyboard("{ArrowDown}{ArrowDown}{Enter}");

  expect(selected).toEqual(["Edit"]);
  expect(screen.queryByRole("menu")).not.toBeInTheDocument();
  expect(button).toHaveFocus();
});

test("clicking outside closes the menu without selecting", async () => {
  const user = userEvent.setup();
  const { button, selected } = renderMenu();

  await user.click(button);
  expect(screen.getByRole("menu")).toBeInTheDocument();
  await user.click(screen.getByText("Outside"));

  expect(screen.queryByRole("menu")).not.toBeInTheDocument();
  expect(selected).toEqual([]);
});

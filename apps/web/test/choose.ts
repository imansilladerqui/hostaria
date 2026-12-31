import { fireEvent } from "@testing-library/react";

/** Types into a field, or picks from a list. */
export const set = (element: HTMLElement, value: string) => {
  if (element.getAttribute("role") !== "combobox") {
    fireEvent.change(element, { target: { value } });
    return;
  }
  // Our own list: open it and press the option.
  fireEvent.click(element);
  fireEvent.click(document.querySelector(`[role="option"][data-value="${value}"]`) as Element);
};

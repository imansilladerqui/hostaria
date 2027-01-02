// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { MemoryCard } from "@/modules/assistant/memoryCard";
import { MemoryList } from "@/modules/assistant/memoryList";
import { filled, opened } from "@/modules/assistant/openForm";
import { fakeApi } from "./server";

afterEach(cleanup);

describe("memory on screen", () => {
  it("is saved as the person leaves it", async () => {
    const path = "POST /api/hotels/h1/assistant/memories";
    const sent = fakeApi({ [path]: { id: "m1", note: "Shorter" } });
    const onKept = vi.fn();
    const onDone = vi.fn();
    render(<MemoryCard hotelId="h1" note="Short" onKept={onKept} onDone={onDone} />);
    fireEvent.change(screen.getByLabelText("Note"), { target: { value: "Shorter" } });
    fireEvent.click(screen.getByRole("button", { name: "Remember" }));
    await waitFor(() => expect(onDone).toHaveBeenCalled());
    expect(sent).toContainEqual({ call: path, body: { note: "Shorter" } });
    expect(onKept).toHaveBeenCalledWith({ id: "m1", note: "Shorter" });
  });

  it("lists what is remembered, each to forget", () => {
    const onRemove = vi.fn();
    const memory = { id: "m1", note: "Short answers" };
    render(<MemoryList memories={[memory]} disabled={false} onRemove={onRemove} />);
    fireEvent.click(screen.getByRole("button", { name: "Forget: Short answers" }));
    expect(onRemove).toHaveBeenCalledWith(memory);
  });

  it("is never filled from later messages", () => {
    const form = { kind: "memory", note: "Short" } as const;
    expect(opened(form)).toBeUndefined();
    expect(filled(form, form, document.createElement("div"))).toBe(form);
  });
});

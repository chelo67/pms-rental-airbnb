import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import Page from "@/app/page";
import { Providers } from "@/app/providers";

describe("App routing", () => {
  it("renders the home page without falling back to not found", () => {
    render(
      <Providers>
        <Page />
      </Providers>,
    );

    expect(screen.getAllByText(/Loft Botánico/i).length).toBeGreaterThan(0);
  });
});

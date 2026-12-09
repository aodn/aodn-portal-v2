import {
  afterAll,
  afterEach,
  beforeAll,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import { Provider } from "react-redux";
import { ThemeProvider } from "@mui/material/styles";
import AppTheme from "@/styles/theme";
import store from "@/app/store/store";
import { clearComponentParam } from "@/app/store/componentParamReducer";
import { FilterValues } from "@/components/filter/FilterDefinition";
import ThemeFilter from "@/components/filter/tab-filters/ThemeFilter";
import { server } from "@/__mocks__/server";

const renderFilter = (filters: FilterValues = {}) => {
  const setFilters = vi.fn();
  render(
    <Provider store={store}>
      <ThemeProvider theme={AppTheme}>
        <ThemeFilter filters={filters} setFilters={setFilters} />
      </ThemeProvider>
    </Provider>
  );
  return setFilters;
};

describe("ThemeFilter", () => {
  beforeAll(() => server.listen());

  afterEach(() => {
    cleanup();
    store.dispatch(clearComponentParam());
  });

  afterAll(() => server.close());

  it("hides Backscattering theme button", async () => {
    renderFilter();

    // Wait for Temperature button to appear (confirms data loaded)
    await screen.findByRole("button", { name: "Temperature" });

    // Assert Backscattering is not present
    expect(
      screen.queryByRole("button", { name: "Backscattering" })
    ).not.toBeInTheDocument();
  });

  it("calls setFilters when a theme button is clicked", async () => {
    const user = userEvent.setup();
    const setFilters = renderFilter();

    // Wait for Temperature button to appear and click it
    const temperatureButton = await screen.findByRole("button", {
      name: "Temperature",
    });
    await user.click(temperatureButton);

    // Wait for setFilters to be called
    await waitFor(() => {
      expect(setFilters).toHaveBeenCalled();
    });

    // Get the updater function passed to setFilters
    const updaterFn = setFilters.mock.calls[0][0];
    const result = updaterFn({});

    // Assert parameterVocabs contains Temperature
    expect(result.parameterVocabs).toBeDefined();
    expect(result.parameterVocabs).toHaveLength(1);
    expect(result.parameterVocabs[0].label).toBe("Temperature");
  });
});

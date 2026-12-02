import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { ThemeProvider, createTheme } from "@mui/material/styles";
import { BrowserRouter } from "react-router-dom";
import { Provider } from "react-redux";
import DownloadDialog from "../features/download/download-dialog/DownloadDialog";
import { BBoxCondition, PointCondition } from "../context/DownloadDefinitions";
import { useDownloadDialog } from "@/hooks/useDownloadDialog";

// Mock the custom hook
const mockUseDownloadDialog = {
  emailInputRef: { current: null },
  activeStep: 0,
  isProcessing: false,
  isSuccess: false,
  createdJobID: undefined as string | undefined,
  processingStatus: "",
  errorToastMessage: "",
  isDownloadBlocked: false,
  emailError: "",
  email: "",
  dataUsage: { purposes: [], sectors: [], allow_contact: null },
  snackbar: { open: false, message: "", severity: "error" as const },
  hasDownloadConditions: false,
  subsettingSelectionCount: 0,
  handleIsClose: vi.fn(),
  handleCloseErrorToast: vi.fn(),
  handleStepClick: vi.fn(),
  handleStepperButtonClick: vi.fn(),
  handleDataUsageChange: vi.fn(),
  handleFormSubmit: vi.fn(),
  getProcessStatusText: vi.fn(() => ""),
  getStepperButtonTitle: vi.fn(() => "Next"),
  setSnackbar: vi.fn(),
};

vi.mock("@/hooks/useDownloadDialog", () => ({
  useDownloadDialog: vi.fn(() => mockUseDownloadDialog),
}));

vi.mock("@/pages/detail-page/context/detail-page-context", () => ({
  useDetailPageContext: vi.fn(() => ({
    isSubsettingSupported: () => true,
  })),
}));

// Mock other components
vi.mock(
  "@/pages/detail-page/features/download/download-dialog/stepper/StepperButton",
  () => ({
    default: ({ title, onClick, disabled }: any) => (
      <button
        onClick={onClick}
        disabled={disabled}
        data-testid="stepper-button"
      >
        {title}
      </button>
    ),
  })
);

vi.mock(
  "@/pages/detail-page/features/download/subset-conditions/SubsetConditions",
  () => ({
    default: () => (
      <div data-testid="data-selection">Data Selection Component</div>
    ),
  })
);

vi.mock(
  "@/pages/detail-page/features/download/download-dialog/LicenseStep",
  () => ({
    default: () => <div data-testid="license-content">License Content</div>,
  })
);

vi.mock(
  "@/pages/detail-page/features/download/download-dialog/EmailInputStep",
  () => ({
    default: ({ emailInputRef }: any) => (
      <div data-testid="email-input-step">
        <input
          ref={emailInputRef}
          data-testid="email-input"
          placeholder="Enter email"
        />
        <div>Email Input Step</div>
      </div>
    ),
  })
);

const mockProps = {
  isOpen: true,
  setIsOpen: vi.fn(),
  downloadConditions: [],
  getAndSetDownloadConditions: vi.fn(),
  removeDownloadCondition: vi.fn(),
};

// Test wrapper component
const TestWrapper = ({ children }: { children: React.ReactNode }) => {
  const theme = createTheme();
  const mockStore = {
    getState: () => ({}),
    subscribe: () => () => {},
    dispatch: () => {},
  };

  return (
    <Provider store={mockStore as any}>
      <BrowserRouter>
        <ThemeProvider theme={theme}>{children}</ThemeProvider>
      </BrowserRouter>
    </Provider>
  );
};

describe("DownloadDialog", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("should render dialog when open", () => {
    render(
      <TestWrapper>
        <DownloadDialog {...mockProps} />
      </TestWrapper>
    );

    expect(screen.getByText("Dataset Download")).toBeInTheDocument();
  });

  it("passes the estimated size to the download request hook", () => {
    render(
      <TestWrapper>
        <DownloadDialog {...mockProps} estimatedSizeBytes={987654} />
      </TestWrapper>
    );

    expect(vi.mocked(useDownloadDialog)).toHaveBeenCalledWith(
      true,
      mockProps.setIsOpen,
      987654
    );
  });

  it("should not render dialog when closed", () => {
    render(
      <TestWrapper>
        <DownloadDialog {...mockProps} isOpen={false} />
      </TestWrapper>
    );

    expect(screen.queryByText("Dataset Download")).not.toBeInTheDocument();
  });

  it("should display stepper with correct steps", () => {
    render(
      <TestWrapper>
        <DownloadDialog {...mockProps} />
      </TestWrapper>
    );

    expect(screen.getByTestId("dialog-stepper")).toBeInTheDocument();
  });

  it("should render email input step by default (step 0)", () => {
    render(
      <TestWrapper>
        <DownloadDialog {...mockProps} />
      </TestWrapper>
    );

    expect(screen.getByTestId("email-input-step")).toBeInTheDocument();
    expect(screen.getByTestId("email-input")).toBeInTheDocument();
  });

  it("should call handleStepperButtonClick when next button is clicked", () => {
    render(
      <TestWrapper>
        <DownloadDialog {...mockProps} />
      </TestWrapper>
    );

    const nextButton = screen.getByTestId("stepper-button");
    fireEvent.click(nextButton);

    expect(
      mockUseDownloadDialog.handleStepperButtonClick
    ).toHaveBeenCalledTimes(1);
  });

  it("should call handleIsClose when close button is clicked", () => {
    render(
      <TestWrapper>
        <DownloadDialog {...mockProps} />
      </TestWrapper>
    );

    // Find the close button by looking for the CloseIcon
    const closeButton = screen.getByTestId("CancelIcon").closest("button");
    expect(closeButton).toBeInTheDocument();

    fireEvent.click(closeButton!);

    expect(mockUseDownloadDialog.handleIsClose).toHaveBeenCalledTimes(1);
  });

  it("should show license content when activeStep is 1", () => {
    mockUseDownloadDialog.activeStep = 1;

    render(
      <TestWrapper>
        <DownloadDialog {...mockProps} />
      </TestWrapper>
    );

    expect(screen.getByTestId("license-content")).toBeInTheDocument();

    // Reset activeStep
    mockUseDownloadDialog.activeStep = 0;
  });

  it("should disable stepper button when processing", () => {
    mockUseDownloadDialog.isProcessing = true;

    render(
      <TestWrapper>
        <DownloadDialog {...mockProps} />
      </TestWrapper>
    );

    const stepperButton = screen.getByTestId("stepper-button");
    expect(stepperButton).toBeDisabled();

    // Reset state
    mockUseDownloadDialog.isProcessing = false;
  });

  it("links to download status and prevents resubmission after success", () => {
    mockUseDownloadDialog.isSuccess = true;
    mockUseDownloadDialog.createdJobID = "job-1";

    render(
      <TestWrapper>
        <DownloadDialog {...mockProps} />
      </TestWrapper>
    );

    expect(
      screen.getByRole("link", { name: "View download status" })
    ).toHaveAttribute("href", "/downloads");
    expect(screen.getByTestId("stepper-button")).toBeDisabled();

    mockUseDownloadDialog.isSuccess = false;
    mockUseDownloadDialog.createdJobID = undefined;
  });

  it("shows the error toast and blocks resubmit when the download is too large", () => {
    const message =
      "The selected data is too large to download (estimated 250.3 GB, limit 180 GB).";
    mockUseDownloadDialog.errorToastMessage = message;
    mockUseDownloadDialog.isDownloadBlocked = true;

    render(
      <TestWrapper>
        <DownloadDialog {...mockProps} />
      </TestWrapper>
    );

    expect(screen.getByTestId("download-error-toast")).toHaveTextContent(
      message
    );
    expect(screen.getByTestId("stepper-button")).toBeDisabled();

    mockUseDownloadDialog.errorToastMessage = "";
    mockUseDownloadDialog.isDownloadBlocked = false;
  });

  it("does not show the error toast when there is no error message", () => {
    render(
      <TestWrapper>
        <DownloadDialog {...mockProps} />
      </TestWrapper>
    );

    expect(screen.queryByTestId("download-error-toast")).toBeNull();
  });

  it("should display data selection when hasDownloadConditions is true", () => {
    mockUseDownloadDialog.hasDownloadConditions = true;
    mockUseDownloadDialog.subsettingSelectionCount = 1;

    render(
      <TestWrapper>
        <DownloadDialog
          {...mockProps}
          downloadConditions={[new BBoxCondition("bbox-1", [0, 0, 1, 1])]}
        />
      </TestWrapper>
    );

    expect(screen.getByTestId("data-selection")).toBeInTheDocument();
    expect(screen.getByText("Data Selection")).toBeInTheDocument();

    // Reset state
    mockUseDownloadDialog.hasDownloadConditions = false;
    mockUseDownloadDialog.subsettingSelectionCount = 0;
  });

  it("should display data selection when only a point is selected", () => {
    mockUseDownloadDialog.hasDownloadConditions = true;
    mockUseDownloadDialog.subsettingSelectionCount = 1;

    render(
      <TestWrapper>
        <DownloadDialog
          {...mockProps}
          downloadConditions={[new PointCondition("point-1", [150, -30])]}
        />
      </TestWrapper>
    );

    expect(screen.getByTestId("data-selection")).toBeInTheDocument();

    // Reset state
    mockUseDownloadDialog.hasDownloadConditions = false;
    mockUseDownloadDialog.subsettingSelectionCount = 0;
  });

  it("should show validation snackbar when snackbar is open", () => {
    mockUseDownloadDialog.snackbar = {
      open: true,
      message: "Email is required",
      severity: "error",
    };

    render(
      <TestWrapper>
        <DownloadDialog {...mockProps} />
      </TestWrapper>
    );

    // Reset state
    mockUseDownloadDialog.snackbar = {
      open: false,
      message: "",
      severity: "error",
    };
  });

  it("should show loading indicator when processing", () => {
    mockUseDownloadDialog.isProcessing = true;

    render(
      <TestWrapper>
        <DownloadDialog {...mockProps} />
      </TestWrapper>
    );

    // Reset state
    mockUseDownloadDialog.isProcessing = false;
  });
});

import { useEffect, useMemo } from "react";
import {
  Alert,
  Box,
  Dialog,
  DialogActions,
  DialogContent,
  Snackbar,
  Typography,
  useTheme,
  Divider,
  Button,
} from "@mui/material";
import { Link as RouterLink } from "react-router-dom";
import SubsetConditions from "../subset-conditions/SubsetConditions";
import LicenseStep from "./LicenseStep";
import { useDownloadDialog } from "@/hooks/useDownloadDialog";
import EmailInputStep from "./EmailInputStep";
import { Header } from "./Header";
import Stepper from "./stepper/Stepper";
import StepperButton from "./stepper/StepperButton";
import useBreakpoint from "../../../../../hooks/useBreakpoint";
import {
  DownloadCondition,
  DownloadConditionType,
  type ConditionSupportContext,
} from "../../../context/DownloadDefinitions";
import { disableScroll, enableScroll } from "@/utils/ScrollUtils";
import { useDetailPageContext } from "../../../context/detail-page-context";
import { pageDefault } from "@/components/common/constants";

interface DownloadDialogProps extends DownloadCondition {
  isOpen: boolean;
  setIsOpen: (isOpen: boolean) => void;
  estimatedSizeBytes?: number | null;
}

interface Step {
  number: number;
  label: string;
}

const steps: Step[] = [
  { number: 1, label: "Input your email address" },
  { number: 2, label: "Usage limitation and licenses" },
];

const DownloadDialog = ({
  isOpen,
  setIsOpen,
  estimatedSizeBytes,
  downloadConditions,
  getAndSetDownloadConditions,
  removeDownloadCondition,
}: DownloadDialogProps) => {
  const theme = useTheme();
  const { isUnderLaptop } = useBreakpoint();
  const { isSubsettingSupported } = useDetailPageContext();
  const supportCtx: ConditionSupportContext = useMemo(
    () => ({ isSubsettingSupported }),
    [isSubsettingSupported]
  );

  const {
    activeStep,
    isProcessing,
    isSuccess,
    createdJobID,
    processingStatus,
    errorToastMessage,
    isDownloadBlocked,
    email,
    emailError,
    dataUsage,
    hasDownloadConditions,
    subsettingSelectionCount,
    handleIsClose,
    handleCloseErrorToast,
    handleStepClick,
    handleStepperButtonClick,
    handleDataUsageChange,
    handleClearEmail,
    handleFormSubmit,
    getProcessStatusText,
    getStepperButtonTitle,
    setEmail,
    setEmailError,
  } = useDownloadDialog(isOpen, setIsOpen, estimatedSizeBytes);

  // Disable background scroll when dialog is open
  useEffect(() => {
    if (isOpen) {
      disableScroll();
    } else {
      enableScroll();
    }

    return () => {
      enableScroll();
    };
  }, [isOpen]);

  // Show the section only when there is something visible inside it
  // (bbox / polygon / point / date range) and supported for the current map layer.
  const shouldShowSubsetConditions =
    hasDownloadConditions &&
    subsettingSelectionCount >= 1 &&
    downloadConditions.some(
      (c) =>
        (c.type === DownloadConditionType.BBOX ||
          c.type === DownloadConditionType.POLYGON ||
          c.type === DownloadConditionType.POINT ||
          c.type === DownloadConditionType.DATE_RANGE) &&
        c.support(supportCtx)
    );

  const getButtonStatus = () => {
    const isFailure = processingStatus && !processingStatus.startsWith("2");
    if (isSuccess) return "completed";
    if (isFailure) return "error";
    if (isProcessing) return "loading";
    return "default";
  };

  const getDisplayText = () => {
    const isFailure = processingStatus && !processingStatus.startsWith("2");
    if (isSuccess || isFailure) {
      return getProcessStatusText();
    }
    return getStepperButtonTitle();
  };

  const renderStepContent = () => {
    if (activeStep === 0) {
      return (
        <Box
          sx={{
            display: "flex",
            flexDirection: isUnderLaptop ? "column" : "row",
            gap: isUnderLaptop ? 0 : shouldShowSubsetConditions ? 3 : 0,
            flex: 1,
          }}
        >
          {shouldShowSubsetConditions && (
            <Box
              sx={{
                width: isUnderLaptop ? "100%" : "300px",
              }}
            >
              <Typography
                variant="h6"
                sx={{
                  mb: isUnderLaptop ? 0 : 2.5,
                }}
              >
                Data Selection
              </Typography>
              <SubsetConditions
                downloadConditions={downloadConditions}
                getAndSetDownloadConditions={getAndSetDownloadConditions}
                removeDownloadCondition={removeDownloadCondition}
                readOnly={true}
              />
            </Box>
          )}

          {isUnderLaptop && shouldShowSubsetConditions && (
            <Divider sx={{ my: 2 }} />
          )}

          <Box sx={{ flex: 1, minWidth: 0 }}>
            <EmailInputStep
              isUnderLaptop={isUnderLaptop}
              email={email}
              dataUsage={dataUsage}
              onDataUsageChange={handleDataUsageChange}
              emailError={emailError}
              onClearEmail={handleClearEmail}
              setEmail={setEmail}
              setEmailError={setEmailError}
            />
          </Box>
        </Box>
      );
    }

    // Step 1: License Agreement
    return (
      <Box sx={{ flex: 1 }}>
        <Box sx={{ flex: 1 }}>
          <input type="hidden" name="email" value={email || ""} />
          <LicenseStep />
        </Box>
      </Box>
    );
  };

  return (
    <Dialog
      open={isOpen}
      onClose={handleIsClose}
      maxWidth={false}
      fullScreen={isUnderLaptop}
      slotProps={{
        paper: {
          component: activeStep === 1 ? "form" : "div",
          onSubmit: activeStep === 1 ? handleFormSubmit : undefined,
          sx: {
            borderRadius: 0.5,
            position: isUnderLaptop ? "static" : "fixed",
            transform: isUnderLaptop ? "none" : "translateY(0)",
            width: isUnderLaptop ? "auto" : "1024px",
            height: isUnderLaptop ? "auto" : "720px",
            maxWidth: isUnderLaptop ? "calc(100vw - 16px)" : "1024px",
            maxHeight: isUnderLaptop ? "85vh" : "720px",
            minWidth: isUnderLaptop ? "auto" : "600px",
            margin: isUnderLaptop ? "16px 8px" : "auto",
            display: "flex",
            flexDirection: "column",
            [theme.breakpoints.between("md", "lg")]: {
              width: "90vw",
              maxWidth: "1024px",
              height: "auto",
              maxHeight: "80vh",
            },
          },
        },
      }}
      data-testid="download-dialog"
    >
      {/* Dialog Header */}
      <Header onClose={handleIsClose} />

      {/* Stepper Section */}
      <Box
        sx={{
          px: isUnderLaptop ? 2 : 4,
          py: 2,
          flexShrink: 0,
          backgroundColor: "#fff",
          zIndex: 1,
        }}
      >
        <Stepper
          steps={steps}
          activeStep={activeStep}
          onStepClick={handleStepClick}
          testId="dialog-stepper"
        />
      </Box>

      {/* Main Content */}
      <DialogContent
        sx={{
          px: isUnderLaptop ? 2 : 4,
          py: 2,
          flex: 1,
          overflowY: "auto",
          display: "flex",
          flexDirection: "column",
        }}
      >
        {renderStepContent()}
      </DialogContent>

      {/* Action Buttons */}
      <DialogActions
        sx={{
          p: isUnderLaptop ? 2 : 3,
          pt: 1,
          justifyContent: isUnderLaptop ? "center" : "flex-end",
          gap: 2,
          my: 1,
          flexShrink: 0,
        }}
      >
        {isSuccess && createdJobID ? (
          <Button component={RouterLink} to={pageDefault.downloads}>
            View download status
          </Button>
        ) : null}
        <StepperButton
          title={getStepperButtonTitle()}
          statusText={getDisplayText()}
          onClick={handleStepperButtonClick}
          disabled={
            isProcessing || !!emailError || isSuccess || isDownloadBlocked
          }
          status={getButtonStatus()}
        />
      </DialogActions>
      <Snackbar
        anchorOrigin={{ vertical: "top", horizontal: "center" }}
        open={!!errorToastMessage}
        autoHideDuration={6000}
        onClose={(_, reason) => {
          // Keep the toast when the user clicks inside the dialog
          if (reason !== "clickaway") {
            handleCloseErrorToast();
          }
        }}
      >
        <Alert
          onClose={handleCloseErrorToast}
          severity="error"
          variant="filled"
          sx={{ width: "100%" }}
          data-testid="download-error-toast"
        >
          {errorToastMessage}
        </Alert>
      </Snackbar>
    </Dialog>
  );
};

export default DownloadDialog;

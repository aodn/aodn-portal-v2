import {
  useState,
  useRef,
  useCallback,
  useEffect,
  useMemo,
  FormEvent,
  startTransition,
} from "react";
import { useParams } from "react-router-dom";
import { isNetworkError, isRetryableError } from "axios-retry";
import { useAppDispatch } from "@/app/store/hooks";
import { DataUsageInformation } from "@/pages/detail-page/features/download/download-dialog/DataUsageForm";
import { useDetailPageContext } from "@/pages/detail-page/context/detail-page-context";
import {
  getDateConditionFrom,
  getFormatFrom,
  getKeyFrom,
  getMultiPolygonFrom,
} from "@/utils/DownloadConditionUtils";
import {
  DatasetDownloadRequest,
  DownloadConditionType,
  getValidEstimatedSizeBytes,
} from "@/pages/detail-page/context/DownloadDefinitions";
import { processDatasetDownload } from "@/services/api/downloadApi";
import { trackCustomEvent } from "@/analytics/customEventTracker";
import { AnalyticsEvent } from "@/analytics/analyticsEvents";
import { calculateBboxes } from "@/analytics/downloadCODataEvent";
import { MultiPolygon } from "geojson";
import { pageDefault } from "@/components/common/constants";
import {
  DownloadExecutionResponse,
  getSubmittedDownloadJobID,
} from "@/app/store/DownloadStatusDefinitions";
import { addTrackedDownloadId } from "@/utils/DownloadStorageUtils";
import {
  formatUtcDateTime,
  toAppDayjs,
  toUtcEndOfDay,
  toUtcStartOfDay,
} from "@/utils/DateUtils";

// ================== CONSTANTS ==================
const STATUS_CODES = {
  TIMEOUT: "408",
  SERVER_ERROR: "500",
  SUCCESS: "200",
  TOO_LARGE: "422",
} as const;

const STATUS_MESSAGES = {
  TIMEOUT: "Request timeout! Please try again later",
  SERVER_ERROR: "Server error! Please try again later",
  SUCCESS: "Download email will be sent shortly.",
  DATASET_ERROR: "Dataset unavailable! Please try again later",
  // The per-user concurrency limit was hit; this is a hard rejection, not a
  // queue - the request has no jobID and must be retried later by the user.
  LIMIT_REACHED:
    "You already have 10 downloads in progress. Please wait for one to finish before starting another.",
  TOO_LARGE: "Selected data is too large to download",
  // Toast text when the 422 reply has no message of its own.
  TOO_LARGE_DETAIL:
    "The selected data is too large to download. Please reduce the date range or area and try again.",
} as const;

const TIMEOUT_LIMIT = 8000;

export const useDownloadDialog = (
  isOpen: boolean,
  setIsOpen: (isOpen: boolean) => void,
  estimatedSizeBytes?: number | null
) => {
  // ================== DEPENDENCIES & CONTEXT ==================
  const { uuid } = useParams<{ uuid: string }>();
  const dispatch = useAppDispatch();
  const { downloadConditions, collection, downloadService } =
    useDetailPageContext();

  // ================== STATE MANAGEMENT ==================
  const [activeStep, setActiveStep] = useState(0);
  const [isProcessing, setIsProcessing] = useState(false);
  const [isSuccess, setIsSuccess] = useState(false);
  const [createdJobID, setCreatedJobID] = useState<string | undefined>();
  const [processingStatus, setProcessingStatus] = useState<string>("");
  const [errorToastMessage, setErrorToastMessage] = useState<string>("");
  const [email, setEmail] = useState<string>("");
  const [dataUsage, setDataUsage] = useState<DataUsageInformation>({
    purposes: [],
    sectors: [],
    allow_contact: null,
  });
  const [emailError, setEmailError] = useState<string>("");

  // ================== COMPUTED VALUES ==================
  const {
    hasDownloadConditions,
    subsettingSelectionCount,
    dateRange,
    multiPolygon,
    format,
    key,
  } = useMemo(() => {
    const hasDownloadConditions =
      downloadConditions && downloadConditions.length > 0;
    const subsettingSelectionCount =
      downloadConditions?.filter(
        (condition) => condition.type !== DownloadConditionType.FORMAT
      ).length || 0;
    const dateRange = getDateConditionFrom(downloadConditions);
    const multiPolygon = getMultiPolygonFrom(downloadConditions);
    const format = getFormatFrom(downloadConditions);
    const key = getKeyFrom(downloadConditions);

    return {
      hasDownloadConditions,
      subsettingSelectionCount,
      dateRange,
      multiPolygon,
      format,
      key,
    };
  }, [downloadConditions]);

  // ================== TRY AVOID REF eslint CHECK indicate bad coding ==================
  const latestValuesRef = useRef({
    dataUsage,
    dateRange,
    format,
    multiPolygon,
    key,
    subsettingSelectionCount,
  });

  // ================== VALIDATION HELPERS ==================
  const isEmailValid = useCallback((emailValue: string): boolean => {
    if (!emailValue.trim()) {
      setEmailError("Please enter your email address.");
      return false;
    }

    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(emailValue)) {
      setEmailError("Please enter a valid email address.");
      return false;
    }

    setEmailError("");
    return true;
  }, []);

  // ================== INITIALIZATION - Only when dialog opens ==================
  useEffect(() => {
    if (!isOpen) return;

    startTransition(() => {
      // Reset all state when dialog opens
      setActiveStep(0);
      setProcessingStatus("");
      setErrorToastMessage("");
      setIsSuccess(false);
      setCreatedJobID(undefined);
      setIsProcessing(false);

      // Load saved data from localStorage
      try {
        const savedEmail = localStorage.getItem("download_dialog_email") || "";
        const savedDataUsageString = localStorage.getItem(
          "download_dialog_dataUsage"
        );

        setEmail(savedEmail);

        if (savedDataUsageString) {
          try {
            const savedDataUsage = JSON.parse(savedDataUsageString);
            setDataUsage(savedDataUsage);
          } catch {
            setDataUsage({
              purposes: [],
              sectors: [],
              allow_contact: null,
            });
          }
        } else {
          setDataUsage({
            purposes: [],
            sectors: [],
            allow_contact: null,
          });
        }
      } catch (error) {
        console.warn("Error loading saved data:", error);
      }
    });
  }, [isOpen]); // Only depend on isOpen

  // ================== SYNC LATEST VALUES ==================
  useEffect(() => {
    // Sync ref values
    latestValuesRef.current = {
      dataUsage,
      dateRange,
      format,
      multiPolygon,
      key,
      subsettingSelectionCount,
    };
  }, [
    email,
    activeStep,
    dataUsage,
    dateRange,
    format,
    multiPolygon,
    key,
    subsettingSelectionCount,
  ]);
  // ================== PROCESSING TIMEOUT ==================
  useEffect(() => {
    if (!isProcessing) return;

    const timer = setTimeout(() => {
      setProcessingStatus(STATUS_CODES.TIMEOUT);
      setIsProcessing(false);
    }, TIMEOUT_LIMIT);

    return () => clearTimeout(timer);
  }, [isProcessing]);

  // ================== DIALOG MANAGEMENT ==================
  const handleIsClose = useCallback(() => {
    setIsSuccess(false);
    setCreatedJobID(undefined);
    setProcessingStatus("");
    setErrorToastMessage("");
    setActiveStep(0);
    setEmail("");
    setEmailError("");
    setDataUsage({
      purposes: [],
      sectors: [],
      allow_contact: null,
    });
    setIsProcessing(false);

    // Clear localStorage
    try {
      // localStorage.removeItem("download_dialog_email");
      // localStorage.removeItem("download_dialog_dataUsage");
    } catch (error) {
      console.warn("Error clearing localStorage:", error);
    }

    setIsOpen(false);
  }, [setIsOpen]);

  // ================== STEP NAVIGATION ==================
  const handleStepChange = useCallback(
    (targetStep: number) => {
      const currentEmailValue = email || "";

      // Validate email when moving forward from step 0
      if (activeStep === 0 && targetStep > 0) {
        if (!isEmailValid(currentEmailValue)) {
          return;
        }
        setEmail(currentEmailValue);
        // Save to localStorage
        try {
          localStorage.setItem("download_dialog_email", currentEmailValue);
        } catch (error) {
          console.warn("Error saving email:", error);
        }
      }

      // Save email when staying on step 0
      if (activeStep === 0 && targetStep === 0 && currentEmailValue) {
        setEmail(currentEmailValue);
        try {
          localStorage.setItem("download_dialog_email", currentEmailValue);
        } catch (error) {
          console.warn("Error saving email:", error);
        }
      }

      setActiveStep(targetStep);

      // Restore email input value when returning to step 0
      if (targetStep === 0) {
        setTimeout(() => {
          const savedEmail =
            localStorage.getItem("download_dialog_email") || email;
          if (savedEmail) {
            setEmail(savedEmail);
          }
        }, 0);
      }
    },
    [activeStep, email, isEmailValid]
  );

  const handleStepClick = useCallback(
    (step: number) => {
      handleStepChange(step);
    },
    [handleStepChange]
  );

  // ================== DATA USAGE MANAGEMENT ==================
  const handleDataUsageChange = useCallback(
    (newDataUsage: DataUsageInformation) => {
      const currentEmail = email || "";

      setDataUsage(newDataUsage);

      // Save to localStorage immediately
      try {
        localStorage.setItem(
          "download_dialog_dataUsage",
          JSON.stringify(newDataUsage)
        );

        if (currentEmail) {
          localStorage.setItem("download_dialog_email", currentEmail);
          if (email !== currentEmail) {
            setEmail(currentEmail);
          }
        }
      } catch (error) {
        console.warn("Error saving data usage:", error);
      }
    },
    [email]
  );

  // ================== DOWNLOAD REQUEST PROCESSING ==================
  const submitJob = useCallback(
    (emailToSubmit: string) => {
      if (!uuid) {
        setIsProcessing(false);
        return;
      }

      const normalizedEmail = emailToSubmit.toLowerCase();

      // Get latest values from ref
      const { dataUsage, dateRange, format, multiPolygon, key } =
        latestValuesRef.current;
      const validEstimatedSizeBytes =
        getValidEstimatedSizeBytes(estimatedSizeBytes);

      const request: DatasetDownloadRequest = {
        inputs: {
          uuid: uuid,
          key: key,
          recipient: normalizedEmail,
          start_date:
            dateRange.start === "non-specified"
              ? dateRange.start
              : formatUtcDateTime(toUtcStartOfDay(toAppDayjs(dateRange.start))),
          end_date:
            dateRange.end === "non-specified"
              ? dateRange.end
              : formatUtcDateTime(toUtcEndOfDay(toAppDayjs(dateRange.end))),
          multi_polygon: multiPolygon,
          output_format: format,
          data_usage: dataUsage,
          collection_title: collection?.title || "",
          full_metadata_link: `${window.location.origin}${pageDefault.details}/${uuid}`,
          ...(validEstimatedSizeBytes !== undefined && {
            estimated_size_bytes: validEstimatedSizeBytes,
          }),
        },
        outputs: {},
        subscriber: {
          successUri: "place_holder",
          inProgressUri: "place_holder",
          failedUri: "place_holder",
        },
      };

      dispatch(
        processDatasetDownload({
          ...request,
          // 429 here means this recipient is already at the per-user
          // concurrency limit - a stable rejection, not transient server
          // load. The shared instance's default retryCondition treats 429
          // as retryable (10x exponential back-off, up to ~17 minutes),
          // which would leave the user staring at a spinner instead of the
          // "you're at your limit" message.
          retryCondition: (error) =>
            error.response?.status !== 429 &&
            (isNetworkError(error) ||
              isRetryableError(error) ||
              error.code === "ECONNABORTED"),
        })
      )
        .unwrap()
        .then((response: DownloadExecutionResponse) => {
          const statusCode = response?.status?.message;
          const jobID = getSubmittedDownloadJobID(response);

          if (jobID) {
            const isTracked = addTrackedDownloadId(jobID);
            setCreatedJobID(isTracked ? jobID : undefined);
            setProcessingStatus(statusCode);
            setIsSuccess(true);
          } else if (statusCode) {
            setProcessingStatus(
              statusCode === STATUS_CODES.SUCCESS
                ? STATUS_CODES.SERVER_ERROR
                : statusCode
            );
          } else {
            console.error("Internal server error.");
            setProcessingStatus(STATUS_CODES.SERVER_ERROR);
          }
          setIsProcessing(false);
        })
        .catch((error: { statusCode?: number; details?: string }) => {
          // Rejected via ErrorBoundary's errorHandling()/rejectWithValue(),
          // which carries the real HTTP status as statusCode - e.g. 429 when
          // the recipient is already at the per-user concurrency limit.
          if (error?.statusCode?.toString() === STATUS_CODES.TOO_LARGE) {
            // errorHandling() puts the server's message in details.
            setErrorToastMessage(
              error.details || STATUS_MESSAGES.TOO_LARGE_DETAIL
            );
          }
          if (error?.statusCode) {
            setProcessingStatus(error.statusCode.toString());
          } else {
            console.error("Internal server error.");
            setProcessingStatus(STATUS_CODES.SERVER_ERROR);
          }
          setIsProcessing(false);
        });
    },
    [uuid, dispatch, collection, estimatedSizeBytes]
  );

  // ================== FORM SUBMISSION HANDLERS ==================
  const handleClearEmail = useCallback(() => {
    setEmail("");
    setEmailError("");

    try {
      localStorage.removeItem("download_dialog_email");
    } catch (error) {
      console.warn("Error clearing email:", error);
    }
  }, []);

  const handleFormSubmit = useCallback(
    (event: FormEvent) => {
      event.preventDefault();

      setIsProcessing(true);
      const formData = new FormData(event.currentTarget as HTMLFormElement);
      const formJson = Object.fromEntries((formData as any).entries());
      const emailFromForm = formJson.email;

      if (emailFromForm) {
        submitJob(emailFromForm);
      } else {
        setIsProcessing(false);
      }
    },
    [submitJob]
  );

  const handleStepperButtonClick = useCallback(() => {
    // Step 0: Navigate to license agreement
    if (activeStep === 0) {
      handleStepChange(1);
      return;
    }

    // Step 1: Submit download request
    const emailToSubmit = email;

    if (!isEmailValid(emailToSubmit)) {
      return;
    }

    // Get latest values from ref
    const {
      dataUsage,
      dateRange,
      format,
      multiPolygon,
      subsettingSelectionCount,
    } = latestValuesRef.current;

    const wholeGlobe: MultiPolygon = {
      type: "MultiPolygon",
      coordinates: [
        [
          [
            [-180, 90],
            [-180, -90],
            [180, -90],
            [180, 90],
            [-180, 90],
          ],
        ],
      ],
    };

    const multiPolygonToTrack =
      typeof multiPolygon === "string" ? wholeGlobe : multiPolygon;
    // Track download event with obfuscated email (. becomes *, @ becomes #)
    const bboxes = calculateBboxes(multiPolygonToTrack);

    trackCustomEvent(AnalyticsEvent.DOWNLOAD_CO_DATA, {
      dataset_uuid: uuid,
      email: emailToSubmit.replace(/\./g, "*").replace("@", "#"),
      purposes: dataUsage.purposes,
      sectors: dataUsage.sectors,
      allow_contact: dataUsage.allow_contact,
      start_date: dateRange.start,
      end_date: dateRange.end,
      format: format,
      // Which download card was used, e.g. "OriginalNetcdfs" or "CloudOptimised"
      download_service: downloadService,
      ...(subsettingSelectionCount > 0 &&
        Object.keys(bboxes).length > 0 &&
        bboxes),
      ...(subsettingSelectionCount > 0 && {
        spatial_extent_count: multiPolygonToTrack?.coordinates?.length || 0,
      }),
      subsetting_count: subsettingSelectionCount,
    });

    setIsProcessing(true);
    submitJob(emailToSubmit);
  }, [
    activeStep,
    email,
    handleStepChange,
    submitJob,
    isEmailValid,
    uuid,
    downloadService,
  ]);

  // ================== UI HELPERS ==================
  const getProcessStatusText = useCallback((): string => {
    if (!processingStatus) return "";

    if (processingStatus === STATUS_CODES.TIMEOUT) {
      return STATUS_MESSAGES.TIMEOUT;
    }
    if (/^5\d{2}$/.test(processingStatus)) {
      return STATUS_MESSAGES.SERVER_ERROR;
    }
    if (/^2\d{2}$/.test(processingStatus)) {
      return STATUS_MESSAGES.SUCCESS;
    }
    if (processingStatus === "429") {
      return STATUS_MESSAGES.LIMIT_REACHED;
    }
    if (processingStatus === STATUS_CODES.TOO_LARGE) {
      return STATUS_MESSAGES.TOO_LARGE;
    }
    if (/^4\d{2}$/.test(processingStatus)) {
      return processingStatus === "400"
        ? STATUS_MESSAGES.DATASET_ERROR
        : "Request failed! Please try again later";
    }
    return "Something went wrong";
  }, [processingStatus]);

  const handleCloseErrorToast = useCallback(() => {
    setErrorToastMessage("");
  }, []);

  // A too-large download fails the same way every time, so block resubmit
  // until the dialog is reopened with a smaller selection.
  const isDownloadBlocked = processingStatus === STATUS_CODES.TOO_LARGE;

  const getStepperButtonTitle = useCallback(() => {
    if (activeStep === 0) {
      return "Next";
    } else {
      return "I understand, process download";
    }
  }, [activeStep]);

  return {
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
  };
};

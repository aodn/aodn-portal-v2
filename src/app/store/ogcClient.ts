import axios, { AxiosRequestConfig } from "axios";
import axiosRetry, {
  IAxiosRetryConfig,
  isNetworkError,
  isRetryableError,
} from "axios-retry";
import { trackHttpRequestError } from "@/analytics/httpRequestErrEvent";

// ---------------------------------------------------------------------
// 1. Create a **dedicated** axios instance for the OGC endpoint
//     (you can reuse the default `axios` if you want global retries)
export const ogcAxiosWithRetry = axios.create({
  baseURL: "/api/v1",
  timeout: 15_000,
});

// 2. Attach retry logic
axiosRetry(ogcAxiosWithRetry, {
  retries: 10,
  retryDelay: (retryCount) => {
    // exponential back-off: start with 1000ms
    return 1000 * Math.pow(2, retryCount - 1);
  },

  // -----------------------------------------------------------------
  // 3. **Which errors should trigger a retry?**
  // -----------------------------------------------------------------
  retryCondition: (error) => {
    // 1. Network / DNS / timeout errors
    if (isNetworkError(error)) return true;

    // 2. 5xx server errors + a few 4xx that are usually transient
    if (error.response) {
      const code = error.response.status;
      return code >= 500 || [408, 429].includes(code);
    }

    // 3. Timeout (axios sets `code: 'ECONNABORTED'`)
    if (error.code === "ECONNABORTED") return true;

    // 4. Any other retryable error flagged by axios-retry
    return isRetryableError(error);
  },
});

// Centralized HTTP error tracking — fires once per final failure
// (after retries), so every request through this instance is covered.
ogcAxiosWithRetry.interceptors.response.use(
  (response) => response,
  (error) => {
    trackHttpRequestError(error);
    return Promise.reject(error);
  }
);

/**
 * Optional per-request override of the ogcAxiosWithRetry retry count. Mix it
 * into a thunk argument, then use withRetryOptions() to split it from the
 * request so it is not sent to the backend as a query parameter.
 */
export type RetryOptions = IAxiosRetryConfig &
  // Statuses to treat as a normal answer instead of an error, so they are
  // not logged as HTTP errors. Defaults to axios (2xx only).
  Pick<AxiosRequestConfig, "validateStatus">;

export type WithApiOptions<T> = T & RetryOptions;

export const withRetryOptions = <T extends object>({
  retries,
  retryDelay,
  retryCondition,
  validateStatus,
  ...request
}: WithApiOptions<T>) => ({
  request: request as Omit<WithApiOptions<T>, keyof RetryOptions>,
  // Empty when nothing is set, so the ogcAxiosWithRetry defaults apply
  retryConfig: {
    ...(retries !== undefined ||
    retryDelay !== undefined ||
    retryCondition !== undefined
      ? {
          "axios-retry": {
            ...(retries !== undefined && { retries }),
            ...(retryDelay !== undefined && { retryDelay }),
            ...(retryCondition !== undefined && { retryCondition }),
          } as IAxiosRetryConfig,
        }
      : {}),
    ...(validateStatus !== undefined && { validateStatus }),
  },
});

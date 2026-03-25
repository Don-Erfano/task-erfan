import axios, {
  AxiosError,
  InternalAxiosRequestConfig,
  AxiosRequestConfig,
} from "axios";
import { IMiddleware } from "./interface";
import nookies from "nookies";
import { INetworkResponse } from "@/services";

export default class AuthMiddleware implements IMiddleware {
  private isRefreshing = false;
  private failedQueue: Array<{
    resolve: (value?: any) => void;
    reject: (error: any) => void;
    config: InternalAxiosRequestConfig;
  }> = [];

  private readonly tokenKey = "token";
  private readonly refreshTokenKey = "refreshToken";

  private get fallbackUrl(): string {
    const fallback = process.env.NEXT_PUBLIC_FALLBACK || "login";
    const origin = typeof window !== "undefined" ? window.location.origin : "";
    return `${origin}/${fallback}`;
  }

  private handleAuthFailure() {
    nookies.destroy(null, this.tokenKey);
    nookies.destroy(null, this.refreshTokenKey);
    if (typeof window !== "undefined") {
      window.location.replace(this.fallbackUrl);
    }
  }

  private processQueue(error: any, token: string | null = null) {
    this.failedQueue.forEach(({ resolve, reject, config }) => {
      if (error) {
        reject(error);
      } else if (token) {
        config.headers = config.headers || {};
        config.headers.Authorization = `Bearer ${token}`;
        resolve(config);
      }
    });
    this.failedQueue = [];
  }

  async onRequest(
    config: InternalAxiosRequestConfig,
  ): Promise<InternalAxiosRequestConfig> {
    if (typeof window !== "undefined") {
      const cookies = nookies.get();
      const token = cookies[this.tokenKey];
      if (token && config.headers) {
        config.headers.Authorization = `Bearer ${token}`;
      }
    }
    return config;
  }

  async onResponseError(
    error: AxiosError<INetworkResponse<null>>,
  ): Promise<AxiosRequestConfig | void> {
    const originalRequest = error.config as InternalAxiosRequestConfig & {
      _retry?: boolean;
    };

    if (!originalRequest || !error.response) {
      return Promise.reject(error);
    }

    const status = error.response.status;

    if (status === 401 && !originalRequest._retry) {
      originalRequest._retry = true;

      const cookies = nookies.get();
      const refreshToken = cookies[this.refreshTokenKey];

      if (!refreshToken) {
        this.handleAuthFailure();
        return Promise.reject(error);
      }

      if (this.isRefreshing) {
        return new Promise((resolve, reject) => {
          this.failedQueue.push({ resolve, reject, config: originalRequest });
        });
      }

      this.isRefreshing = true;
      try {
        const refreshRoute = process.env.NEXT_PUBLIC_REFRESH_TOKEN_ROUTE;
        if (!refreshRoute) {
          throw new Error("Refresh token route is not defined");
        }

        const resp = await axios.post(
          refreshRoute,
          {},
          {
            headers: { Authorization: `Bearer ${refreshToken}` },
            withCredentials: true,
          },
        );

        const newToken = resp.data.token;
        if (!newToken) throw new Error("Invalid refresh token response");

        nookies.set(null, this.tokenKey, newToken, { path: "/" });
        this.processQueue(null, newToken);

        originalRequest.headers = originalRequest.headers || {};
        originalRequest.headers.Authorization = `Bearer ${newToken}`;
        return originalRequest;
      } catch (refreshError) {
        this.processQueue(refreshError, null);
        this.handleAuthFailure();
        return Promise.reject(refreshError);
      } finally {
        this.isRefreshing = false;
      }
    }

    return Promise.reject(error);
  }
}

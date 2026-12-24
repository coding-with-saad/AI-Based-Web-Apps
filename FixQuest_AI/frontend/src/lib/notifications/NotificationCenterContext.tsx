import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import type { ReactNode } from "react";

import { notificationsApi } from "../api/endpoints";

interface NotificationCenterValue {
  unreadCount: number;
  unreadLoading: boolean;
  refreshUnreadCount: () => Promise<void>;
  setUnreadCount: (count: number) => void;
}

const defaultValue: NotificationCenterValue = {
  unreadCount: 0,
  unreadLoading: false,
  refreshUnreadCount: async () => undefined,
  setUnreadCount: () => undefined,
};

const NotificationCenterContext =
  createContext<NotificationCenterValue>(defaultValue);

export function NotificationCenterProvider({ children }: { children: ReactNode }) {
  const [unreadCount, setUnreadCountState] = useState(0);
  const [unreadLoading, setUnreadLoading] = useState(true);
  const requestId = useRef(0);

  const setUnreadCount = useCallback((count: number) => {
    setUnreadCountState(Math.max(0, count));
  }, []);

  const refreshUnreadCount = useCallback(async () => {
    const current = ++requestId.current;
    setUnreadLoading(true);
    try {
      const response = await notificationsApi.unreadCount();
      if (current === requestId.current) {
        setUnreadCountState(Math.max(0, response.unread_count));
      }
    } catch {
      // The badge is supplementary; keep the last known count and let the
      // notification center surface any actionable loading error.
    } finally {
      if (current === requestId.current) {
        setUnreadLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    void refreshUnreadCount();
  }, [refreshUnreadCount]);

  const value = useMemo<NotificationCenterValue>(
    () => ({ unreadCount, unreadLoading, refreshUnreadCount, setUnreadCount }),
    [unreadCount, unreadLoading, refreshUnreadCount, setUnreadCount],
  );

  return (
    <NotificationCenterContext.Provider value={value}>
      {children}
    </NotificationCenterContext.Provider>
  );
}

export function useNotificationCenter(): NotificationCenterValue {
  return useContext(NotificationCenterContext);
}

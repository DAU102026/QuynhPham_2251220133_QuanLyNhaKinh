import { useState, useCallback } from "react";

export default function useAsyncAction(options = {}) {
  const { onSuccess, onError } = options;
  const [isLoading, setIsLoading] = useState(false);
  const [activeItemId, setActiveItemId] = useState(null);
  const [error, setError] = useState(null);

  const execute = useCallback(
    async (asyncFn, itemId = null) => {
      setIsLoading(true);
      if (itemId !== null) setActiveItemId(itemId);
      setError(null);

      try {
        const result = await asyncFn();
        if (typeof onSuccess === "function") {
          onSuccess(result);
        }
        return { success: true, data: result };
      } catch (err) {
        const errMsg =
          err?.response?.data?.message ||
          err?.message ||
          "Đã có lỗi xảy ra trong quá trình xử lý.";
        setError(errMsg);
        if (typeof onError === "function") {
          onError(errMsg, err);
        }
        return { success: false, error: errMsg };
      } finally {
        setIsLoading(false);
        setActiveItemId(null);
      }
    },
    [onSuccess, onError]
  );

  const clearError = useCallback(() => setError(null), []);

  return {
    execute,
    isLoading,
    setIsLoading,
    activeItemId,
    isItemLoading: (id) => activeItemId === id,
    error,
    clearError,
  };
}

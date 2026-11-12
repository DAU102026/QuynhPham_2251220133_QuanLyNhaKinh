import React, { useState, useEffect, useRef } from "react";
import { subscribeApiLoading } from "../../api/client";
import "./TopLoadingBar.css";

export default function TopLoadingBar() {
  const [progress, setProgress] = useState(0);
  const [isActive, setIsActive] = useState(false);
  const timerRef = useRef(null);
  const maxWaitTimerRef = useRef(null);

  const finishLoading = () => {
    if (timerRef.current) clearInterval(timerRef.current);
    if (maxWaitTimerRef.current) clearTimeout(maxWaitTimerRef.current);
    setProgress(100);
    setTimeout(() => {
      setIsActive(false);
      setTimeout(() => setProgress(0), 150);
    }, 180);
  };

  useEffect(() => {
    const unsubscribe = subscribeApiLoading((isLoading) => {
      if (timerRef.current) clearInterval(timerRef.current);
      if (maxWaitTimerRef.current) clearTimeout(maxWaitTimerRef.current);

      if (isLoading) {
        setIsActive(true);
        setProgress((prev) => (prev < 40 ? 40 : prev));

        // Tự động tăng tốc tiến độ lên 95% mượt mà
        timerRef.current = setInterval(() => {
          setProgress((prev) => {
            if (prev >= 92) {
              clearInterval(timerRef.current);
              return 95;
            }
            return prev + Math.floor(Math.random() * 15 + 8);
          });
        }, 60);

        // Watchdog Timeout: Tự động hoàn tất sau tối đa 2.2 giây để không bao giờ treo vạch xanh trên đầu trang
        maxWaitTimerRef.current = setTimeout(() => {
          finishLoading();
        }, 2200);
      } else {
        finishLoading();
      }
    });

    return () => {
      unsubscribe();
      if (timerRef.current) clearInterval(timerRef.current);
      if (maxWaitTimerRef.current) clearTimeout(maxWaitTimerRef.current);
    };
  }, []);

  return (
    <div
      className={`top-loading-bar-container ${isActive ? "is-active" : ""}`}
      aria-hidden="true"
    >
      <div
        className="top-loading-bar-progress"
        style={{ width: `${progress}%` }}
      >
        <div className="top-loading-bar-glow" />
      </div>
    </div>
  );
}
